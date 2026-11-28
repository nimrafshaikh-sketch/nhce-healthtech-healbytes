from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import IsDoctor, IsPatient, IsReceptionist, IsSelfPatient

from .models import Appointment
from .permissions import IsAppointmentDoctor
from .serializers import AppointmentSerializer, AppointmentWriteSerializer


def _notify_appointment_created(appointment, *, created_by):
    """Fires the in-app notification for a newly-booked appointment to
    whichever side (doctor and/or patient) didn't just create it themselves -
    e.g. a receptionist booking notifies both; a doctor booking their own
    patient only notifies the patient. Mirrors the create_notification
    pattern used elsewhere (apps.labtests.tasks), but run synchronously since
    it's a single cheap DB write with no external I/O."""
    from apps.notifications.models import Notification
    from apps.notifications.services import create_notification

    when = appointment.scheduled_at.strftime("%b %d, %Y %I:%M %p")

    if appointment.doctor_id != created_by.id:
        create_notification(
            user=appointment.doctor,
            notification_type=Notification.NotificationType.APPOINTMENT,
            title=f"New appointment with {appointment.patient.full_name}",
            body=f"Scheduled for {when}." + (f" Reason: {appointment.reason}" if appointment.reason else ""),
            related_object_type="appointment",
            related_object_id=appointment.id,
        )

    patient_user_id = appointment.patient.user_id
    if patient_user_id and patient_user_id != created_by.id:
        create_notification(
            user=appointment.patient.user,
            notification_type=Notification.NotificationType.APPOINTMENT,
            title="New appointment scheduled",
            body=f"With Dr. {appointment.doctor.get_full_name() or appointment.doctor.email} on {when}.",
            related_object_type="appointment",
            related_object_id=appointment.id,
        )


@extend_schema_view(
    get=extend_schema(tags=["Appointments"], summary="List appointments (Doctor: own, Receptionist: all, "
                                                        "Patient: own)"),
    post=extend_schema(tags=["Appointments"], summary="Book an appointment (Doctor: own patients only, "
                                                         "Receptionist: any patient/doctor)"),
)
class AppointmentListCreateView(generics.ListCreateAPIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [permissions.IsAuthenticated(), (IsDoctor | IsReceptionist | IsPatient)()]
        return [permissions.IsAuthenticated(), (IsDoctor | IsReceptionist | IsPatient)()]

    def get_serializer_class(self):
        return AppointmentWriteSerializer if self.request.method == "POST" else AppointmentSerializer

    def get_queryset(self):
        user = self.request.user
        qs = Appointment.objects.select_related("patient", "doctor")
        if user.is_doctor:
            qs = qs.filter(doctor=user)
        elif user.is_patient:
            qs = qs.filter(patient__user=user)
        # receptionist: unfiltered (serves the whole clinic)
        patient_id = self.request.query_params.get("patient")
        if patient_id and str(patient_id).isdigit():
            qs = qs.filter(patient_id=int(patient_id))
        doctor_id = self.request.query_params.get("doctor")
        if doctor_id and str(doctor_id).isdigit():
            qs = qs.filter(doctor_id=int(doctor_id))
        appt_status = self.request.query_params.get("status")
        if appt_status:
            qs = qs.filter(status=appt_status.lower())
        date_str = self.request.query_params.get("date")
        if date_str:
            qs = qs.filter(scheduled_at__date=date_str)
        elif self.request.query_params.get("today") in ("1", "true", "True"):
            qs = qs.filter(scheduled_at__date=timezone.localdate())
        return qs

    def perform_create(self, serializer):
        user = self.request.user
        if getattr(user, "is_patient", False):
            patient = user.patient_profile
            appointment = serializer.save(
                created_by=user,
                patient=patient,
                status=Appointment.Status.REQUESTED,
            )
            # Notify receptionists about the new patient appointment request
            from apps.accounts.models import User as AccountUser
            from apps.notifications.models import Notification
            from apps.notifications.services import create_notification
            when = appointment.scheduled_at.strftime("%b %d, %Y %I:%M %p")
            for rec in AccountUser.objects.filter(role=AccountUser.Role.RECEPTIONIST, is_active=True):
                create_notification(
                    user=rec,
                    notification_type=Notification.NotificationType.APPOINTMENT,
                    title=f"Appointment request from {patient.full_name}",
                    body=f"Requested with Dr. {appointment.doctor.get_full_name() or appointment.doctor.email} for {when}.",
                    related_object_type="appointment",
                    related_object_id=appointment.id,
                )
            _notify_appointment_created(appointment, created_by=user)
            return

        if user.is_doctor:
            patient = serializer.validated_data.get("patient")
            if not patient:
                raise ValidationError({"patient": "Patient is required."})
            if patient.doctor_id != user.id:
                raise PermissionDenied("You can only book appointments for your own patients.")
            if serializer.validated_data["doctor"].id != user.id:
                raise ValidationError({"doctor": "Doctors can only book appointments with themselves."})
        else:
            if not serializer.validated_data.get("patient"):
                raise ValidationError({"patient": "Patient is required."})
        # receptionist: no restriction - any patient/doctor combination
        appointment = serializer.save(created_by=user)
        _notify_appointment_created(appointment, created_by=user)


@extend_schema(tags=["Appointments"], summary="Retrieve/reschedule/update status of an appointment "
                                                "(Doctor: own appointments, Receptionist: any, "
                                                "Patient: read-only own)")
class AppointmentDetailView(generics.RetrieveUpdateAPIView):
    queryset = Appointment.objects.select_related("patient", "doctor")

    def get_serializer_class(self):
        return AppointmentSerializer if self.request.method == "GET" else AppointmentWriteSerializer

    def get_permissions(self):
        if self.request.method == "GET":
            return [
                permissions.IsAuthenticated(),
                ((IsDoctor & IsAppointmentDoctor) | IsReceptionist | (IsPatient & IsSelfPatient))(),
            ]
        return [permissions.IsAuthenticated(), ((IsDoctor & IsAppointmentDoctor) | IsReceptionist)()]


@extend_schema(tags=["Appointments"], summary="Patient confirms their own scheduled appointment",
               request=None, responses=AppointmentSerializer)
class AppointmentConfirmView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def post(self, request, pk):
        appointment = get_object_or_404(Appointment, pk=pk, patient__user=request.user)
        if appointment.status != Appointment.Status.SCHEDULED:
            return Response(
                {"detail": f"Cannot confirm an appointment with status '{appointment.status}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.CONFIRMED
        appointment.save(update_fields=["status"])
        return Response(AppointmentSerializer(appointment).data)


@extend_schema(tags=["Appointments"], summary="Patient cancels their own appointment",
               request=None, responses=AppointmentSerializer)
class AppointmentCancelView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def post(self, request, pk):
        appointment = get_object_or_404(Appointment, pk=pk, patient__user=request.user)
        if appointment.status not in (
            Appointment.Status.REQUESTED,
            Appointment.Status.SCHEDULED,
            Appointment.Status.CONFIRMED,
        ):
            return Response(
                {"detail": f"Cannot cancel an appointment with status '{appointment.status}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.CANCELLED
        appointment.save(update_fields=["status"])
        return Response(AppointmentSerializer(appointment).data)


@extend_schema(tags=["Appointments"], summary="Patient requests rescheduling of their own appointment",
               responses=AppointmentSerializer)
class AppointmentRescheduleRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def post(self, request, pk):
        appointment = get_object_or_404(Appointment, pk=pk, patient__user=request.user)
        if appointment.status not in (
            Appointment.Status.REQUESTED,
            Appointment.Status.SCHEDULED,
            Appointment.Status.CONFIRMED,
        ):
            return Response(
                {"detail": f"Cannot reschedule an appointment with status '{appointment.status}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        scheduled_at = request.data.get("scheduled_at")
        if not scheduled_at:
            return Response({"scheduled_at": "New date and time is required."}, status=status.HTTP_400_BAD_REQUEST)
        serializer = AppointmentWriteSerializer(
            instance=appointment,
            data={"scheduled_at": scheduled_at, "status": Appointment.Status.REQUESTED},
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        from apps.accounts.models import User as AccountUser
        from apps.notifications.models import Notification
        from apps.notifications.services import create_notification
        when = updated.scheduled_at.strftime("%b %d, %Y %I:%M %p")
        for rec in AccountUser.objects.filter(role=AccountUser.Role.RECEPTIONIST, is_active=True):
            create_notification(
                user=rec,
                notification_type=Notification.NotificationType.APPOINTMENT,
                title=f"Reschedule request from {updated.patient.full_name}",
                body=f"Requested new time: {when} with Dr. {updated.doctor.get_full_name() or updated.doctor.email}.",
                related_object_type="appointment",
                related_object_id=updated.id,
            )
        return Response(AppointmentSerializer(updated).data)


@extend_schema(tags=["Appointments"], summary="Receptionist checks in a patient and assigns a queue number",
               request=None, responses=AppointmentSerializer)
class AppointmentCheckInView(APIView):
    permission_classes = [permissions.IsAuthenticated, (IsReceptionist | IsDoctor)]

    def post(self, request, pk):
        with transaction.atomic():
            appointment = get_object_or_404(Appointment.objects.select_for_update(), pk=pk)
            if appointment.status not in (Appointment.Status.SCHEDULED, Appointment.Status.CONFIRMED):
                return Response(
                    {"detail": f"Cannot check in an appointment with status '{appointment.status}'."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if appointment.checked_in_at is not None:
                return Response(
                    {"detail": "Patient is already checked in for this appointment."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            appt_date = timezone.localtime(appointment.scheduled_at).date()
            max_q = (
                Appointment.objects.filter(scheduled_at__date=appt_date)
                .aggregate(m=Max("queue_number"))["m"]
                or 0
            )
            appointment.queue_number = max_q + 1
            appointment.checked_in_at = timezone.now()
            appointment.status = Appointment.Status.WAITING
            appointment.save(update_fields=["queue_number", "checked_in_at", "status", "updated_at"])

        from apps.notifications.models import Notification
        from apps.notifications.services import create_notification

        if appointment.patient.user_id:
            create_notification(
                user=appointment.patient.user,
                notification_type=Notification.NotificationType.APPOINTMENT,
                title=f"Checked in — Queue #{appointment.queue_number}",
                body=f"You are checked in for your appointment with Dr. {appointment.doctor.get_full_name() or appointment.doctor.email}.",
                related_object_type="appointment",
                related_object_id=appointment.id,
            )
        create_notification(
            user=appointment.doctor,
            notification_type=Notification.NotificationType.APPOINTMENT,
            title=f"{appointment.patient.full_name} checked in (Queue #{appointment.queue_number})",
            body="Patient is waiting for consultation.",
            related_object_type="appointment",
            related_object_id=appointment.id,
        )
        return Response(AppointmentSerializer(appointment).data)


@extend_schema(tags=["Appointments"], summary="Receptionist dashboard live overview statistics")
class ReceptionistOverviewView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsReceptionist]

    def get(self, request):
        from apps.patients.models import Patient
        from apps.patients.serializers import AdministrativePatientSerializer

        today = timezone.localdate()
        todays_appts = Appointment.objects.filter(scheduled_at__date=today).exclude(
            status=Appointment.Status.CANCELLED
        )
        new_patients = Patient.objects.filter(created_at__date=today).order_by("-created_at")
        return Response(
            {
                "todays_appointments": todays_appts.count(),
                "patients_checked_in": todays_appts.filter(checked_in_at__isnull=False).count(),
                "waiting_patients": todays_appts.filter(
                    status__in=[Appointment.Status.CHECKED_IN, Appointment.Status.WAITING]
                ).count(),
                "new_registrations_today": new_patients.count(),
                "new_registrations_list": AdministrativePatientSerializer(new_patients, many=True).data,
            }
        )

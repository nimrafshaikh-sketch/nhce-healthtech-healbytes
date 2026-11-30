from datetime import timedelta
from rest_framework import serializers

from apps.accounts.models import User

from .models import Appointment


class AppointmentSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    doctor_name = serializers.CharField(source="doctor.get_full_name", read_only=True)

    class Meta:
        model = Appointment
        fields = [
            "id", "patient", "patient_name", "doctor", "doctor_name", "created_by",
            "scheduled_at", "duration_minutes", "reason", "status",
            "queue_number", "checked_in_at", "notes",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_by", "status", "queue_number", "checked_in_at", "created_at", "updated_at"]


_ALLOWED_TRANSITIONS = {
    Appointment.Status.REQUESTED: {
        Appointment.Status.SCHEDULED,
        Appointment.Status.CONFIRMED,
        Appointment.Status.CANCELLED,
        Appointment.Status.REJECTED,
    },
    Appointment.Status.SCHEDULED: {
        Appointment.Status.REQUESTED,
        Appointment.Status.CONFIRMED,
        Appointment.Status.CHECKED_IN,
        Appointment.Status.WAITING,
        Appointment.Status.WITH_DOCTOR,
        Appointment.Status.COMPLETED,
        Appointment.Status.CANCELLED,
        Appointment.Status.NO_SHOW,
    },
    Appointment.Status.CONFIRMED: {
        Appointment.Status.REQUESTED,
        Appointment.Status.CHECKED_IN,
        Appointment.Status.WAITING,
        Appointment.Status.WITH_DOCTOR,
        Appointment.Status.COMPLETED,
        Appointment.Status.CANCELLED,
        Appointment.Status.NO_SHOW,
    },
    Appointment.Status.CHECKED_IN: {
        Appointment.Status.WAITING,
        Appointment.Status.WITH_DOCTOR,
        Appointment.Status.COMPLETED,
        Appointment.Status.CANCELLED,
        Appointment.Status.NO_SHOW,
    },
    Appointment.Status.WAITING: {
        Appointment.Status.WITH_DOCTOR,
        Appointment.Status.COMPLETED,
        Appointment.Status.CANCELLED,
        Appointment.Status.NO_SHOW,
    },
    Appointment.Status.WITH_DOCTOR: {
        Appointment.Status.COMPLETED,
        Appointment.Status.CANCELLED,
    },
    Appointment.Status.COMPLETED: set(),
    Appointment.Status.CANCELLED: set(),
    Appointment.Status.REJECTED: set(),
    Appointment.Status.NO_SHOW: set(),
}


class AppointmentWriteSerializer(serializers.ModelSerializer):
    """Used for both create (Doctor: own patients / Receptionist: any / Patient: self request)
    and update/reschedule - see apps.appointments.views for who's allowed which.
    """
    doctor = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(role=User.Role.DOCTOR))
    patient = serializers.PrimaryKeyRelatedField(
        queryset=__import__("apps.patients.models", fromlist=["Patient"]).Patient.objects.all(),
        required=False,
    )

    class Meta:
        model = Appointment
        fields = ["id", "patient", "doctor", "scheduled_at", "duration_minutes", "reason", "notes", "status"]
        read_only_fields = ["id"]

    def validate(self, attrs):
        doctor = attrs.get("doctor") or getattr(self.instance, "doctor", None)
        scheduled_at = attrs.get("scheduled_at") or getattr(self.instance, "scheduled_at", None)
        duration = attrs.get("duration_minutes") or getattr(self.instance, "duration_minutes", 30)
        new_status = attrs.get("status") or getattr(self.instance, "status", Appointment.Status.SCHEDULED)

        if self.instance is not None and "status" in attrs:
            current_status = self.instance.status
            if new_status != current_status:
                allowed = _ALLOWED_TRANSITIONS.get(current_status, set())
                if new_status not in allowed:
                    raise serializers.ValidationError(
                        {"status": f"Cannot transition appointment from '{current_status}' to '{new_status}'."}
                    )

        # Skip overlap check when cancelling/rejecting/marking no-show/completing without rescheduling
        if doctor and scheduled_at and new_status not in (
            Appointment.Status.CANCELLED,
            Appointment.Status.REJECTED,
            Appointment.Status.NO_SHOW,
            Appointment.Status.COMPLETED,
        ):
            new_end = scheduled_at + timedelta(minutes=duration or 30)
            active_qs = Appointment.objects.filter(doctor=doctor).exclude(
                status__in=[
                    Appointment.Status.CANCELLED,
                    Appointment.Status.NO_SHOW,
                    Appointment.Status.COMPLETED,
                ]
            )
            if self.instance is not None:
                active_qs = active_qs.exclude(pk=self.instance.pk)
            for existing in active_qs.filter(scheduled_at__date=scheduled_at.date()):
                existing_end = existing.scheduled_at + timedelta(minutes=existing.duration_minutes or 30)
                if scheduled_at < existing_end and new_end > existing.scheduled_at:
                    raise serializers.ValidationError(
                        {"scheduled_at": "Doctor already has another appointment overlapping this time slot."}
                    )
        return attrs

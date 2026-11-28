from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import generics, permissions
from rest_framework.exceptions import ValidationError

from apps.core.permissions import IsDoctor, IsDoctorOfPatient, IsPatient, IsReceptionist

from .models import Patient
from .serializers import (
    AdministrativePatientSerializer,
    PatientCreateSerializer,
    PatientSerializer,
    ReceptionistPatientCreateSerializer,
)

from rest_framework.views import APIView
from rest_framework.response import Response
from apps.appointments.models import Appointment
from apps.appointments.serializers import AppointmentSerializer
from apps.medical_history.models import MedicalHistory
from apps.qr.models import QRAccessGrant
from rest_framework import serializers

class MedicalHistorySerializer(serializers.ModelSerializer):
    recorded_by_name = serializers.CharField(source="recorded_by.get_full_name", read_only=True)
    class Meta:
        model = MedicalHistory
        fields = ["id", "diagnosis", "treatment", "notes", "recorded_by", "recorded_by_name", "recorded_at", "symptoms", "allergies", "previous_relevant_records"]



@extend_schema_view(
    get=extend_schema(
        tags=["Patients"],
        summary="List (optionally search) patients belonging to the logged-in doctor",
        parameters=[
            OpenApiParameter(
                "search", str, required=False,
                description="Case-insensitive partial match against the patient's full name "
                             "or phone number, scoped to this doctor's own patients only.",
            ),
        ],
    ),
    post=extend_schema(tags=["Patients"], summary="Add a new patient + caretaker details "
                                                     "(Doctor: self, or Receptionist: picks a doctor)"),
)
class PatientListCreateView(generics.ListCreateAPIView):
    """GET stays doctor-only (own patients) - receptionist has no bare
    "list all patients" here, per the non-enumeration principle; they use
    PatientSearchView instead. POST is open to both Doctor and Receptionist,
    with a different serializer per role (see get_serializer_class).

    GET also accepts an optional `?search=` param so the doctor-side patient
    list can be filtered server-side (name or phone, case-insensitive partial
    match) instead of only ever fetching the full list and filtering in the
    browser - the list is already scoped to this doctor's own patients, so
    this never exposes any patient outside that set."""

    def get_permissions(self):
        if self.request.method == "POST":
            return [permissions.IsAuthenticated(), (IsDoctor | IsReceptionist)()]
        return [permissions.IsAuthenticated(), IsDoctor()]

    def get_serializer_class(self):
        if self.request.method != "POST":
            return PatientSerializer
        # getattr guard: AnonymousUser (schema generation, unauthenticated
        # requests before permission checks run) has no is_receptionist.
        if getattr(self.request.user, "is_receptionist", False):
            return ReceptionistPatientCreateSerializer
        return PatientCreateSerializer

    def get_queryset(self):
        queryset = Patient.objects.filter(doctor=self.request.user)
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(full_name__icontains=search) | Q(phone_number__icontains=search)
            )
        return queryset.order_by("full_name")


@extend_schema(tags=["Patients"], summary="Retrieve/update/delete a single patient (Doctor only, own patients)")
class PatientDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PatientSerializer
    permission_classes = [permissions.IsAuthenticated, IsDoctor, IsDoctorOfPatient]
    queryset = Patient.objects.all()


@extend_schema(tags=["Patients"], summary="Get the logged-in patient's own profile")
class MyPatientProfileView(generics.RetrieveAPIView):
    serializer_class = PatientSerializer
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def get_object(self):
        return get_object_or_404(Patient, user=self.request.user)


@extend_schema(
    tags=["Patients"],
    summary="Receptionist: search patients by ID, phone number, full name, or name + date of birth",
    description="Requires `patient_id`, `phone_number`, `full_name`, or both `name` and `date_of_birth`.",
    parameters=[
        OpenApiParameter("patient_id", int, required=False),
        OpenApiParameter("phone_number", str, required=False),
        OpenApiParameter("full_name", str, required=False),
        OpenApiParameter("name", str, required=False),
        OpenApiParameter("date_of_birth", str, required=False, description="YYYY-MM-DD"),
    ],
    responses=AdministrativePatientSerializer,
)
class PatientSearchView(generics.ListAPIView):
    serializer_class = AdministrativePatientSerializer
    permission_classes = [permissions.IsAuthenticated, IsReceptionist]

    def get_queryset(self):
        patient_id = self.request.query_params.get("patient_id", "").strip()
        phone_number = self.request.query_params.get("phone_number", "").strip()
        full_name = self.request.query_params.get("full_name", "").strip()
        name = self.request.query_params.get("name", "").strip()
        date_of_birth = self.request.query_params.get("date_of_birth", "").strip()

        if patient_id:
            if not patient_id.isdigit():
                return Patient.objects.none()
            return Patient.objects.filter(pk=int(patient_id))
        if phone_number:
            return Patient.objects.filter(phone_number__icontains=phone_number)
        if full_name:
            return Patient.objects.filter(full_name__iexact=full_name)
        if name and date_of_birth:
            return Patient.objects.filter(full_name__icontains=name, date_of_birth=date_of_birth)
        raise ValidationError(
            "Provide 'patient_id', 'phone_number', 'full_name', or both 'name' and 'date_of_birth' to search."
        )


@extend_schema(tags=["Patients"], summary="Get patient's full clinical history (visits, conditions)")
class PatientHistoryView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsDoctor]

    def get(self, request, pk):
        patient = get_object_or_404(Patient, pk=pk)
        user = request.user
        
        is_primary = patient.doctor_id == user.id
        has_qr_access = QRAccessGrant.has_active_grant(patient=patient, doctor=user)
        
        if not (is_primary or has_qr_access):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("You are not authorized to view this patient's history.")

        appointments = Appointment.objects.filter(patient=patient, status__in=[Appointment.Status.COMPLETED, Appointment.Status.CONFIRMED, Appointment.Status.SCHEDULED]).order_by("-scheduled_at")
        history = MedicalHistory.objects.filter(patient=patient).order_by("-recorded_at")

        return Response({
            "visits": AppointmentSerializer(appointments, many=True).data,
            "conditions": MedicalHistorySerializer(history, many=True).data
        })


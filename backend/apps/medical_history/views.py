"""
Views for MedicalHistory, CancerDiagnosis, and GeneticTest records.

Authorization rules:
- Doctors: can view/create/update for their own patients only.
  (QR-verified consulting doctors can view — not create/update.)
- Patients: can read their own records only.
- Receptionist / Lab Tech: no access.
"""
import logging
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import IsDoctor, IsPatient
from apps.patients.models import Patient
from apps.qr.models import QRAccessGrant
from .models import CancerDiagnosis, GeneticTest, MedicalHistory
from .serializers import CancerDiagnosisSerializer, GeneticTestSerializer, MedicalHistorySerializer

logger = logging.getLogger(__name__)


def _get_authorized_patient(user, patient_id):
    """Return Patient if user is authorized to view their records, else raise 403."""
    patient = get_object_or_404(Patient, pk=patient_id)
    if getattr(user, "is_doctor", False):
        if patient.doctor_id != user.id:
            if not QRAccessGrant.has_active_grant(patient=patient, doctor=user):
                raise PermissionDenied("You are not authorized to access this patient's medical history.")
    elif getattr(user, "is_patient", False):
        if not hasattr(user, "patient_profile") or user.patient_profile.id != patient.id:
            raise PermissionDenied("You cannot access another patient's medical history.")
    else:
        raise PermissionDenied("Non-clinical staff cannot access medical history.")
    return patient


def _assert_primary_doctor(user, patient):
    """Raise 403 if user is not the primary assigned doctor (write operations)."""
    if not getattr(user, "is_doctor", False) or patient.doctor_id != user.id:
        raise PermissionDenied("Only the assigned doctor can create or update medical history records.")


# ---------------------------------------------------------------------------
# MedicalHistory CRUD
# ---------------------------------------------------------------------------

class MedicalHistoryListCreateView(generics.ListCreateAPIView):
    serializer_class = MedicalHistorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        patient_id = self.kwargs.get("patient_id") or self.request.query_params.get("patient")
        if patient_id:
            patient = _get_authorized_patient(user, patient_id)
            return MedicalHistory.objects.filter(patient=patient)
        # Patient accessing own records without specifying patient_id
        if getattr(user, "is_patient", False):
            try:
                return MedicalHistory.objects.filter(patient=user.patient_profile)
            except Exception:
                return MedicalHistory.objects.none()
        # Doctor: list all their patients' histories (rarely used without patient_id filter)
        if getattr(user, "is_doctor", False):
            return MedicalHistory.objects.filter(patient__doctor=user)
        return MedicalHistory.objects.none()

    def perform_create(self, serializer):
        user = self.request.user
        patient_id = self.request.data.get("patient") or self.kwargs.get("patient_id")
        patient = get_object_or_404(Patient, pk=patient_id)
        _assert_primary_doctor(user, patient)
        serializer.save(recorded_by=user, patient=patient)


class MedicalHistoryDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = MedicalHistorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        user = self.request.user
        obj = get_object_or_404(MedicalHistory, pk=self.kwargs["pk"])
        _get_authorized_patient(user, obj.patient_id)
        return obj

    def perform_update(self, serializer):
        _assert_primary_doctor(self.request.user, serializer.instance.patient)
        serializer.save()

    def perform_destroy(self, instance):
        _assert_primary_doctor(self.request.user, instance.patient)
        instance.delete()


# ---------------------------------------------------------------------------
# CancerDiagnosis CRUD
# ---------------------------------------------------------------------------

class CancerDiagnosisListCreateView(generics.ListCreateAPIView):
    serializer_class = CancerDiagnosisSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        patient_id = self.kwargs.get("patient_id") or self.request.query_params.get("patient")
        if patient_id:
            patient = _get_authorized_patient(user, patient_id)
            return CancerDiagnosis.objects.filter(patient=patient)
        if getattr(user, "is_patient", False):
            try:
                return CancerDiagnosis.objects.filter(patient=user.patient_profile)
            except Exception:
                return CancerDiagnosis.objects.none()
        if getattr(user, "is_doctor", False):
            return CancerDiagnosis.objects.filter(patient__doctor=user)
        return CancerDiagnosis.objects.none()

    def perform_create(self, serializer):
        user = self.request.user
        patient_id = self.request.data.get("patient") or self.kwargs.get("patient_id")
        patient = get_object_or_404(Patient, pk=patient_id)
        _assert_primary_doctor(user, patient)
        serializer.save(recorded_by=user, patient=patient)


class CancerDiagnosisDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = CancerDiagnosisSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        user = self.request.user
        obj = get_object_or_404(CancerDiagnosis, pk=self.kwargs["pk"])
        _get_authorized_patient(user, obj.patient_id)
        return obj

    def perform_update(self, serializer):
        _assert_primary_doctor(self.request.user, serializer.instance.patient)
        serializer.save()

    def perform_destroy(self, instance):
        _assert_primary_doctor(self.request.user, instance.patient)
        instance.delete()


# ---------------------------------------------------------------------------
# GeneticTest CRUD
# ---------------------------------------------------------------------------

class GeneticTestListCreateView(generics.ListCreateAPIView):
    serializer_class = GeneticTestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        patient_id = self.kwargs.get("patient_id") or self.request.query_params.get("patient")
        if patient_id:
            patient = _get_authorized_patient(user, patient_id)
            return GeneticTest.objects.filter(patient=patient)
        if getattr(user, "is_patient", False):
            try:
                return GeneticTest.objects.filter(patient=user.patient_profile)
            except Exception:
                return GeneticTest.objects.none()
        if getattr(user, "is_doctor", False):
            return GeneticTest.objects.filter(patient__doctor=user)
        return GeneticTest.objects.none()

    def perform_create(self, serializer):
        user = self.request.user
        patient_id = self.request.data.get("patient") or self.kwargs.get("patient_id")
        patient = get_object_or_404(Patient, pk=patient_id)
        _assert_primary_doctor(user, patient)
        serializer.save(recorded_by=user, patient=patient)


class GeneticTestDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = GeneticTestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        user = self.request.user
        obj = get_object_or_404(GeneticTest, pk=self.kwargs["pk"])
        _get_authorized_patient(user, obj.patient_id)
        return obj

    def perform_update(self, serializer):
        _assert_primary_doctor(self.request.user, serializer.instance.patient)
        serializer.save()

    def perform_destroy(self, instance):
        _assert_primary_doctor(self.request.user, instance.patient)
        instance.delete()


# ---------------------------------------------------------------------------
# Unified Patient Medical Record summary (all in one for patient dashboard)
# ---------------------------------------------------------------------------

class PatientMedicalRecordView(APIView):
    """Single endpoint that returns all clinical record categories for a patient.

    Returns:
      - medical_history: list
      - cancer_diagnoses: list (empty if none)
      - genetic_tests: list (empty if none)

    Used by the patient dashboard and doctor PatientProfile to populate the
    full medical history panel without 3 separate API calls.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, patient_id):
        patient = _get_authorized_patient(request.user, patient_id)
        return Response({
            "patient_id": patient.id,
            "medical_history": MedicalHistorySerializer(
                MedicalHistory.objects.filter(patient=patient), many=True
            ).data,
            "cancer_diagnoses": CancerDiagnosisSerializer(
                CancerDiagnosis.objects.filter(patient=patient), many=True
            ).data,
            "genetic_tests": GeneticTestSerializer(
                GeneticTest.objects.filter(patient=patient), many=True
            ).data,
        })


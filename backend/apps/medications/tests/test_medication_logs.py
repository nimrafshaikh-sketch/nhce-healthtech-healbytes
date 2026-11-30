from datetime import date
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.medications.models import Medication, MedicationLog
from apps.patients.models import Patient

User = get_user_model()


class MedicationLogIdempotencyTests(APITestCase):
    def setUp(self):
        self.doctor = User.objects.create_user(
            username="doc_medlog",
            email="doc_medlog@test.local",
            password="Password123!",
            role="doctor",
        )
        self.patient_user = User.objects.create_user(
            username="pat_medlog",
            email="pat_medlog@test.local",
            password="Password123!",
            role="patient",
        )
        self.other_patient_user = User.objects.create_user(
            username="other_medlog",
            email="other_medlog@test.local",
            password="Password123!",
            role="patient",
        )
        self.patient = Patient.objects.create(
            user=self.patient_user,
            doctor=self.doctor,
            full_name="Test Patient",
        )
        self.other_patient = Patient.objects.create(
            user=self.other_patient_user,
            doctor=self.doctor,
            full_name="Other Patient",
        )
        self.med = Medication.objects.create(
            patient=self.patient,
            prescribed_by=self.doctor,
            name="Metformin",
            dosage="500mg",
            frequency="twice_daily",
            start_date=date(2026, 1, 1),
            reminder_times=["08:00", "20:00"],
        )
        self.other_med = Medication.objects.create(
            patient=self.other_patient,
            prescribed_by=self.doctor,
            name="Atorvastatin",
            dosage="10mg",
            frequency="once_daily",
            start_date=date(2026, 1, 1),
            reminder_times=["20:00"],
        )

    def test_duplicate_log_updates_existing_instead_of_duplicating(self):
        self.client.force_authenticate(user=self.patient_user)
        payload = {
            "medication": self.med.id,
            "log_date": "2026-11-30",
            "scheduled_time": "08:00",
            "status": "taken",
        }
        r1 = self.client.post("/api/medications/logs/", payload, format="json")
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)

        # Second submission for same slot updates status rather than creating duplicate
        payload["status"] = "missed"
        r2 = self.client.post("/api/medications/logs/", payload, format="json")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(r2.data["id"], r1.data["id"])
        self.assertEqual(r2.data["status"], "missed")
        self.assertEqual(
            MedicationLog.objects.filter(
                patient=self.patient,
                medication=self.med,
                log_date="2026-11-30",
            ).count(),
            1,
        )

    def test_null_scheduled_time_is_also_idempotent(self):
        self.client.force_authenticate(user=self.patient_user)
        payload = {
            "medication": self.med.id,
            "log_date": "2026-11-30",
            "status": "taken",
        }
        r1 = self.client.post("/api/medications/logs/", payload, format="json")
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)

        r2 = self.client.post("/api/medications/logs/", payload, format="json")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(MedicationLog.objects.filter(patient=self.patient).count(), 1)

    def test_filter_logs_by_log_date(self):
        self.client.force_authenticate(user=self.patient_user)
        self.client.post(
            "/api/medications/logs/",
            {"medication": self.med.id, "log_date": "2026-11-29", "scheduled_time": "08:00", "status": "taken"},
            format="json",
        )
        self.client.post(
            "/api/medications/logs/",
            {"medication": self.med.id, "log_date": "2026-11-30", "scheduled_time": "08:00", "status": "taken"},
            format="json",
        )
        res = self.client.get("/api/medications/logs/?log_date=2026-11-30")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        items = res.data if isinstance(res.data, list) else res.data.get("results", [])
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["log_date"], "2026-11-30")

    def test_cannot_log_another_patients_medication(self):
        self.client.force_authenticate(user=self.patient_user)
        res = self.client.post(
            "/api/medications/logs/",
            {"medication": self.other_med.id, "log_date": "2026-11-30", "status": "taken"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

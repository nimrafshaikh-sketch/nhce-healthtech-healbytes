from datetime import time, timedelta
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.checkins.models import DailyCheckin
from apps.core.test_utils import auth_headers, make_doctor, make_patient_user
from apps.medications.models import Medication, MedicationLog
from apps.patients.models import Patient


class MyAnalyticsCalculationTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor()
        self.patient_user = make_patient_user(email="analytics_pat@test.local")
        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Analytics Patient",
        )

    def test_insufficient_data_when_no_medications_and_zero_checkins(self):
        resp = self.client.get("/api/analytics/me/", **auth_headers(self.patient_user))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["medications"]["adherence"]["status"], "insufficient_data")
        self.assertIsNone(resp.data["medications"]["adherence"]["adherence_pct"])
        self.assertEqual(resp.data["checkins"]["last_7_days"]["completed_days"], 0)
        self.assertEqual(resp.data["checkins"]["last_7_days"]["consistency_pct"], 0)

    def test_medication_adherence_uses_actual_logs_and_distinguishes_zero_from_insufficient(self):
        today = timezone.localdate()
        med = Medication.objects.create(
            patient=self.patient,
            prescribed_by=self.doctor,
            name="Lisinopril",
            dosage="10mg",
            frequency="once_daily",
            start_date=today - timedelta(days=3),  # 4 active days in 7-day window -> 4 expected doses
            reminder_times=["08:00"],
            is_active=True,
        )

        # With 0 logs, adherence is 0% (not insufficient_data)
        resp_zero = self.client.get("/api/analytics/me/", **auth_headers(self.patient_user))
        self.assertEqual(resp_zero.data["medications"]["adherence"]["status"], "available")
        self.assertEqual(resp_zero.data["medications"]["adherence"]["expected_doses"], 4)
        self.assertEqual(resp_zero.data["medications"]["adherence"]["taken_doses"], 0)
        self.assertEqual(resp_zero.data["medications"]["adherence"]["adherence_pct"], 0)

        # Log 2 taken doses
        MedicationLog.objects.create(
            patient=self.patient, medication=med, log_date=today, scheduled_time=time(8, 0), status="taken"
        )
        MedicationLog.objects.create(
            patient=self.patient, medication=med, log_date=today - timedelta(days=1), scheduled_time=time(8, 0), status="taken"
        )

        resp_half = self.client.get("/api/analytics/me/", **auth_headers(self.patient_user))
        self.assertEqual(resp_half.data["medications"]["adherence"]["taken_doses"], 2)
        self.assertEqual(resp_half.data["medications"]["adherence"]["adherence_pct"], 50)

    def test_seven_day_checkin_consistency_counts_only_last_seven_days(self):
        today = timezone.localdate()
        # Create oldest first and backdate before creating newer ones (checkin_date has auto_now_add=True)
        ancient = DailyCheckin.objects.create(patient=self.patient, ai_risk_level="low")
        DailyCheckin.objects.filter(pk=ancient.pk).update(checkin_date=today - timedelta(days=10))

        older = DailyCheckin.objects.create(patient=self.patient, ai_risk_level="medium")
        DailyCheckin.objects.filter(pk=older.pk).update(checkin_date=today - timedelta(days=2))

        DailyCheckin.objects.create(patient=self.patient, ai_risk_level="low")

        resp = self.client.get("/api/analytics/me/", **auth_headers(self.patient_user))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        last7 = resp.data["checkins"]["last_7_days"]
        self.assertEqual(last7["completed_days"], 2)
        self.assertEqual(last7["total_days"], 7)
        self.assertEqual(last7["consistency_pct"], 29)
        self.assertEqual(len(last7["daily_status"]), 7)

from datetime import timedelta
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.appointments.models import Appointment
from apps.core.test_utils import auth_headers, make_doctor, make_patient_user
from apps.patients.models import Patient


class DoctorAppointmentTransitionTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor(email="appt_doc@test.local", username="appt_doc")
        self.other_doctor = make_doctor(email="appt_other@test.local", username="appt_other")
        self.patient_user = make_patient_user(email="appt_pat@test.local", username="appt_pat")
        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Appt Patient",
        )
        self.appt = Appointment.objects.create(
            patient=self.patient,
            doctor=self.doctor,
            created_by=self.doctor,
            scheduled_at=timezone.now() + timedelta(hours=2),
            reason="Follow-up",
            status=Appointment.Status.SCHEDULED,
        )

    def test_doctor_can_start_and_complete_consultation(self):
        url = f"/api/appointments/{self.appt.id}/"
        r1 = self.client.patch(url, {"status": "with_doctor"}, format="json", **auth_headers(self.doctor))
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.data["status"], "with_doctor")

        r2 = self.client.patch(url, {"status": "completed"}, format="json", **auth_headers(self.doctor))
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(r2.data["status"], "completed")

        # Invalid transition from terminal completed -> with_doctor
        r3 = self.client.patch(url, {"status": "with_doctor"}, format="json", **auth_headers(self.doctor))
        self.assertEqual(r3.status_code, status.HTTP_400_BAD_REQUEST)

    def test_other_doctor_cannot_update_appointment(self):
        url = f"/api/appointments/{self.appt.id}/"
        resp = self.client.patch(url, {"status": "with_doctor"}, format="json", **auth_headers(self.other_doctor))
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

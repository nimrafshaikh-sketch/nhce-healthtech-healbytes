from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.alerts.models import Alert
from apps.core.test_utils import auth_headers, make_doctor, make_patient_user
from apps.patients.models import Patient

User = get_user_model()


class PatientAlertPermissionAndSyncTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor()
        self.patient_user = make_patient_user(email="p1_alert@test.local")
        self.other_patient_user = make_patient_user(email="p2_alert@test.local")
        self.receptionist = User.objects.create_user(
            username="recep_alert",
            email="recep_alert@test.local",
            password="Password123!",
            role="receptionist",
        )

        self.patient = Patient.objects.create(doctor=self.doctor, user=self.patient_user, full_name="Patient One")
        self.other_patient = Patient.objects.create(doctor=self.doctor, user=self.other_patient_user, full_name="Patient Two")

        self.own_alert = Alert.objects.create(
            patient=self.patient,
            severity="high",
            recipient_role="doctor_and_caretaker",
            reason="High fever reported",
        )
        self.other_alert = Alert.objects.create(
            patient=self.other_patient,
            severity="medium",
            recipient_role="caretaker",
            reason="Mild dizziness",
        )

    def test_patient_retrieves_only_own_alerts(self):
        resp = self.client.get(reverse("alert-list"), **auth_headers(self.patient_user))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        items = resp.data.get("results", resp.data)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["id"], self.own_alert.id)

    def test_unauthenticated_access_denied(self):
        resp = self.client.get(reverse("alert-list"))
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_receptionist_denied_clinical_alerts(self):
        resp = self.client.get(reverse("alert-list"), **auth_headers(self.receptionist))
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_doctor_retains_authorized_alert_access(self):
        resp = self.client.get(reverse("alert-list"), **auth_headers(self.doctor))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        items = resp.data.get("results", resp.data)
        self.assertEqual(len(items), 2)

    def test_patient_cannot_acknowledge_or_resolve_alerts(self):
        ack_resp = self.client.post(
            reverse("alert-acknowledge", args=[self.own_alert.id]),
            **auth_headers(self.patient_user),
        )
        self.assertEqual(ack_resp.status_code, status.HTTP_403_FORBIDDEN)

        res_resp = self.client.post(
            reverse("alert-resolve", args=[self.own_alert.id]),
            **auth_headers(self.patient_user),
        )
        self.assertEqual(res_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_resolved_status_reflected_to_patient_after_doctor_resolves(self):
        doc_resp = self.client.post(
            reverse("alert-resolve", args=[self.own_alert.id]),
            **auth_headers(self.doctor),
        )
        self.assertEqual(doc_resp.status_code, status.HTTP_200_OK)

        pat_resp = self.client.get(reverse("alert-list"), **auth_headers(self.patient_user))
        self.assertEqual(pat_resp.status_code, status.HTTP_200_OK)
        items = pat_resp.data.get("results", pat_resp.data)
        self.assertEqual(items[0]["status"], "resolved")

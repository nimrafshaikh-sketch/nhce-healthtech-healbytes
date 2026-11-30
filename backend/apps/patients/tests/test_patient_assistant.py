from unittest.mock import MagicMock, patch
import requests
from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.core.test_utils import auth_headers, make_doctor, make_patient_user
from apps.patients.models import Patient

User = get_user_model()


class PatientAssistantEndpointTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor()
        self.patient_user = make_patient_user(email="chat_pat@test.local")
        self.other_patient_user = make_patient_user(email="chat_other@test.local")
        self.receptionist = User.objects.create_user(
            username="chat_recep",
            email="chat_recep@test.local",
            password="Password123!",
            role="receptionist",
        )
        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Chat Patient",
        )
        self.other_patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.other_patient_user,
            full_name="Other Patient",
        )

    def test_unauthenticated_rejected(self):
        resp = self.client.post("/api/analytics/patient-assistant/", {"message": "Hello"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_doctor_and_receptionist_rejected(self):
        r_doc = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "Hello"},
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(r_doc.status_code, status.HTTP_403_FORBIDDEN)

        r_rec = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "Hello"},
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(r_rec.status_code, status.HTTP_403_FORBIDDEN)

    def test_empty_and_oversized_messages_rejected(self):
        headers = auth_headers(self.patient_user)
        r_empty = self.client.post("/api/analytics/patient-assistant/", {"message": "   "}, format="json", **headers)
        self.assertEqual(r_empty.status_code, status.HTTP_400_BAD_REQUEST)

        r_big = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "x" * 2001},
            format="json",
            **headers,
        )
        self.assertEqual(r_big.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(AI_ENGINE_URL="http://ai-engine.test")
    @patch("requests.post")
    def test_authenticated_patient_forwards_own_patient_id_ignoring_spoofed_id(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "request_id": "req-1",
            "reply": "You have no upcoming appointments.",
            "tool_calls": [],
            "model_version": "gemini-test",
        }
        mock_post.return_value = mock_resp

        resp = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "What is my next appointment?", "patient_id": self.other_patient.id},
            format="json",
            **auth_headers(self.patient_user),
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["reply"], "You have no upcoming appointments.")
        sent_payload = mock_post.call_args.kwargs["json"]
        self.assertEqual(sent_payload["patient_id"], str(self.patient.id))

    @override_settings(AI_ENGINE_URL="http://ai-engine.test")
    @patch("requests.post", side_effect=requests.Timeout("timed out"))
    def test_ai_engine_timeout_returns_504_without_secrets(self, _mock_post):
        resp = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "Check my meds"},
            format="json",
            **auth_headers(self.patient_user),
        )
        self.assertEqual(resp.status_code, status.HTTP_504_GATEWAY_TIMEOUT)
        self.assertNotIn("gemini", resp.data["detail"].lower())

    @override_settings(AI_ENGINE_URL="http://ai-engine.test")
    @patch("requests.post")
    def test_ai_engine_500_returns_503_without_internal_details(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.text = "Internal secret key error"
        mock_post.return_value = mock_resp

        resp = self.client.post(
            "/api/analytics/patient-assistant/",
            {"message": "Check my meds"},
            format="json",
            **auth_headers(self.patient_user),
        )
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertNotIn("secret", resp.data["detail"].lower())

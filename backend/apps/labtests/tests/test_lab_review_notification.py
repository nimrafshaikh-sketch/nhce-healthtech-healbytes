from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.core.test_utils import auth_headers, make_doctor, make_lab_tech, make_patient_user
from apps.labtests.models import LabTestRequest, LabTestResult
from apps.notifications.models import Notification
from apps.patients.models import Patient


class LabReviewNotificationTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor(email="labrev_doc@test.local", username="labrev_doc")
        self.other_doctor = make_doctor(email="labrev_other@test.local", username="labrev_other")
        self.lab_tech = make_lab_tech(email="labrev_tech@test.local", username="labrev_tech")
        self.patient_user = make_patient_user(email="labrev_pat@test.local", username="labrev_pat")
        self.other_patient_user = make_patient_user(email="labrev_otherpat@test.local", username="labrev_otherpat")

        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Lab Review Patient",
        )
        self.req = LabTestRequest.objects.create(
            patient=self.patient,
            requested_by=self.doctor,
            assigned_lab_tech=self.lab_tech,
            test_name=LabTestRequest.TestName.HBA1C,
            status=LabTestRequest.Status.COMPLETED,
        )
        self.result = LabTestResult.objects.create(
            request=self.req,
            recorded_by=self.lab_tech,
            result_text="HbA1c 9.8% CRITICAL_SENSITIVE_VALUE",
        )

    def test_doctor_review_creates_single_patient_notification_without_sensitive_values(self):
        url = reverse("labtest-result-review", args=[self.result.id])
        with self.captureOnCommitCallbacks(execute=True):
            resp = self.client.post(url, **auth_headers(self.doctor))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        notifs = Notification.objects.filter(
            user=self.patient_user,
            notification_type=Notification.NotificationType.LAB_RESULT_READY,
        )
        self.assertEqual(notifs.count(), 1)
        notif = notifs.first()
        self.assertNotIn("9.8%", notif.body)
        self.assertNotIn("CRITICAL_SENSITIVE_VALUE", notif.body)
        self.assertEqual(Notification.objects.filter(user=self.other_patient_user).count(), 0)

        # Second review call must not duplicate notification
        with self.captureOnCommitCallbacks(execute=True):
            resp2 = self.client.post(url, **auth_headers(self.doctor))
        self.assertEqual(resp2.status_code, status.HTTP_200_OK)
        self.assertEqual(notifs.count(), 1)

    def test_unauthorized_actor_cannot_review_or_trigger_notification(self):
        url = reverse("labtest-result-review", args=[self.result.id])
        r_other_doc = self.client.post(url, **auth_headers(self.other_doctor))
        self.assertEqual(r_other_doc.status_code, status.HTTP_404_NOT_FOUND)

        r_pat = self.client.post(url, **auth_headers(self.patient_user))
        self.assertEqual(r_pat.status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(Notification.objects.filter(user=self.patient_user).count(), 0)

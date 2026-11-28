from datetime import timedelta
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.core.test_utils import auth_headers, make_doctor, make_patient_user, make_receptionist
from apps.patients.models import Patient


class ReceptionistWorkflowTests(APITestCase):
    def setUp(self):
        self.receptionist = make_receptionist(email="rec_wf@example.com")
        self.doctor = make_doctor(email="doc_rec_wf@example.com")
        self.patient_user = make_patient_user(email="pat_rec_wf@example.com")
        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Alice Reception",
            date_of_birth="1990-05-15",
            phone_number="+15550199",
            medical_notes="CONFIDENTIAL_CLINICAL_NOTE",
        )

    def test_duplicate_patient_registration_prevented(self):
        # Same phone_number rejected
        resp1 = self.client.post(
            reverse("patient-list-create"),
            data={
                "doctor": self.doctor.id,
                "full_name": "Different Name",
                "date_of_birth": "1992-01-01",
                "gender": "female",
                "phone_number": "+15550199",
            },
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(resp1.status_code, status.HTTP_400_BAD_REQUEST)

        # Same name + DOB rejected
        resp2 = self.client.post(
            reverse("patient-list-create"),
            data={
                "doctor": self.doctor.id,
                "full_name": "Alice Reception",
                "date_of_birth": "1990-05-15",
                "gender": "female",
                "phone_number": "+15550999",
            },
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(resp2.status_code, status.HTTP_400_BAD_REQUEST)

    def test_enhanced_search_and_permission_restrictions(self):
        # Search by patient_id
        r_id = self.client.get(
            f"{reverse('patient-search')}?patient_id={self.patient.id}",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(r_id.status_code, status.HTTP_200_OK)
        id_results = r_id.data.get("results", r_id.data) if isinstance(r_id.data, dict) else r_id.data
        self.assertEqual(len(id_results), 1)
        self.assertNotIn("medical_notes", id_results[0])

        # Search by full_name
        r_name = self.client.get(
            f"{reverse('patient-search')}?full_name=Alice Reception",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(r_name.status_code, status.HTTP_200_OK)
        name_results = r_name.data.get("results", r_name.data) if isinstance(r_name.data, dict) else r_name.data
        self.assertEqual(len(name_results), 1)

        # Receptionist denied access to clinical records & documents
        r_med_hist = self.client.get(
            reverse("patient-medical-records", args=[self.patient.id]),
            **auth_headers(self.receptionist),
        )
        self.assertEqual(r_med_hist.status_code, status.HTTP_403_FORBIDDEN)

        r_docs = self.client.get(
            f"{reverse('document-list-create')}?patient={self.patient.id}",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(r_docs.status_code, status.HTTP_200_OK)
        docs_list = r_docs.data.get("results", r_docs.data) if isinstance(r_docs.data, dict) else r_docs.data
        self.assertEqual(len(docs_list), 0)

    def test_booking_double_booking_reschedule_checkin_and_queue_sync(self):
        slot = (timezone.now() + timedelta(hours=2)).replace(second=0, microsecond=0)

        # 1. Book appointment
        book_resp = self.client.post(
            reverse("appointment-list-create"),
            data={
                "patient": self.patient.id,
                "doctor": self.doctor.id,
                "scheduled_at": slot.isoformat(),
                "duration_minutes": 30,
                "reason": "Routine Follow-up",
            },
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(book_resp.status_code, status.HTTP_201_CREATED, book_resp.data)
        appt_id = book_resp.data["id"]

        # 2. Double booking prevented for overlapping slot
        overlap_resp = self.client.post(
            reverse("appointment-list-create"),
            data={
                "patient": self.patient.id,
                "doctor": self.doctor.id,
                "scheduled_at": (slot + timedelta(minutes=15)).isoformat(),
                "duration_minutes": 30,
                "reason": "Overlap",
            },
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(overlap_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Reschedule appointment
        new_slot = slot + timedelta(hours=1)
        resched = self.client.patch(
            reverse("appointment-detail", args=[appt_id]),
            data={"scheduled_at": new_slot.isoformat()},
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(resched.status_code, status.HTTP_200_OK)

        # 4. Check-in assigns queue number & prevents duplicate check-in
        ci = self.client.post(
            reverse("appointment-check-in", args=[appt_id]),
            **auth_headers(self.receptionist),
        )
        self.assertEqual(ci.status_code, status.HTTP_200_OK, ci.data)
        self.assertEqual(ci.data["queue_number"], 1)
        self.assertEqual(ci.data["status"], "waiting")

        dup_ci = self.client.post(
            reverse("appointment-check-in", args=[appt_id]),
            **auth_headers(self.receptionist),
        )
        self.assertEqual(dup_ci.status_code, status.HTTP_400_BAD_REQUEST)

        # 5. Patient sees updated status & queue_number
        pat_appts = self.client.get(reverse("appointment-list-create"), **auth_headers(self.patient_user))
        self.assertEqual(pat_appts.status_code, status.HTTP_200_OK)
        items = pat_appts.data.get("results", pat_appts.data) if isinstance(pat_appts.data, dict) else pat_appts.data
        self.assertEqual(items[0]["queue_number"], 1)
        self.assertEqual(items[0]["status"], "waiting")

        # 6. Transition queue status -> with_doctor -> completed
        wd = self.client.patch(
            reverse("appointment-detail", args=[appt_id]),
            data={"status": "with_doctor"},
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(wd.status_code, status.HTTP_200_OK)
        self.assertEqual(wd.data["status"], "with_doctor")

        # 7. Overview stats
        ov = self.client.get(reverse("appointment-receptionist-overview"), **auth_headers(self.receptionist))
        self.assertEqual(ov.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(ov.data["patients_checked_in"], 1)

        # Non-receptionist cannot access receptionist overview
        ov_denied = self.client.get(reverse("appointment-receptionist-overview"), **auth_headers(self.patient_user))
        self.assertEqual(ov_denied.status_code, status.HTTP_403_FORBIDDEN)

    def test_patient_appointment_request_reschedule_and_receptionist_confirm(self):
        slot = (timezone.now() + timedelta(days=1)).replace(second=0, microsecond=0)

        # 1. Patient requests an appointment
        req_resp = self.client.post(
            reverse("appointment-list-create"),
            data={
                "doctor": self.doctor.id,
                "scheduled_at": slot.isoformat(),
                "duration_minutes": 30,
                "reason": "Lab review",
            },
            format="json",
            **auth_headers(self.patient_user),
        )
        self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED, req_resp.data)
        self.assertEqual(req_resp.data["status"], "requested")
        appt_id = req_resp.data["id"]

        # 2. Receptionist sees and confirms the request
        conf_resp = self.client.patch(
            reverse("appointment-detail", args=[appt_id]),
            data={"status": "confirmed"},
            format="json",
            **auth_headers(self.receptionist),
        )
        self.assertEqual(conf_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(conf_resp.data["status"], "confirmed")

        # 3. Patient requests reschedule
        new_slot = slot + timedelta(hours=3)
        resched_req = self.client.post(
            reverse("appointment-request-reschedule", args=[appt_id]),
            data={"scheduled_at": new_slot.isoformat()},
            format="json",
            **auth_headers(self.patient_user),
        )
        self.assertEqual(resched_req.status_code, status.HTTP_200_OK, resched_req.data)
        self.assertEqual(resched_req.data["status"], "requested")


from datetime import date
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.core.test_utils import auth_headers, make_doctor, make_patient_user
from apps.documents.models import MedicalDocument
from apps.medical_history.models import CancerDiagnosis, GeneticTest, MedicalHistory
from apps.medications.models import Medication, MedicationLog, Prescription
from apps.patients.models import Patient


class EndToEndDoctorPatientWorkflowTests(APITestCase):
    def setUp(self):
        self.doctor = make_doctor(email="doc_workflow@example.com")
        self.other_doctor = make_doctor(email="other_doc@example.com")
        self.patient_a_user = make_patient_user(email="patient_a_wf@example.com")
        self.patient_b_user = make_patient_user(email="patient_b_wf@example.com")

        self.patient_a = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_a_user,
            full_name="Workflow Patient A",
            blood_group="O+",
        )
        self.patient_b = Patient.objects.create(
            doctor=self.other_doctor,
            user=self.patient_b_user,
            full_name="Workflow Patient B",
        )

    def test_patient_uploads_prescription_doctor_verifies_and_patient_logs_dose(self):
        # 1. Doctor cannot upload documents
        doc_attempt = self.client.post(
            reverse("document-list-create"),
            data={
                "patient": self.patient_a.id,
                "title": "Blocked Doctor Upload",
                "document_type": "PRESCRIPTION",
                "file": SimpleUploadedFile("rx.txt", b"Metformin 500mg twice daily", content_type="text/plain"),
            },
            format="multipart",
            **auth_headers(self.doctor),
        )
        self.assertEqual(doc_attempt.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Patient uploads prescription
        upload_resp = self.client.post(
            reverse("document-list-create"),
            data={
                "title": "My Metformin Rx",
                "document_type": "PRESCRIPTION",
                "report_date": "2026-11-01",
                "file": SimpleUploadedFile(
                    "rx.txt",
                    b"Rx: Metformin 500mg twice daily after meals for 30 days",
                    content_type="text/plain",
                ),
            },
            format="multipart",
            **auth_headers(self.patient_a_user),
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_201_CREATED, upload_resp.data)
        doc_id = upload_resp.data["id"]
        self.assertEqual(upload_resp.data["extraction_status"], MedicalDocument.ExtractionStatus.REVIEW_REQUIRED)
        self.assertEqual(Medication.objects.filter(patient=self.patient_a).count(), 0)

        # 3. Assigned doctor sees the uploaded prescription
        doc_list = self.client.get(
            f"{reverse('document-list-create')}?patient={self.patient_a.id}",
            **auth_headers(self.doctor),
        )
        self.assertEqual(doc_list.status_code, status.HTTP_200_OK)
        doc_ids = [d["id"] for d in (doc_list.data.get("results", doc_list.data) if isinstance(doc_list.data, dict) else doc_list.data)]
        self.assertIn(doc_id, doc_ids)

        # 4. Doctor verifies and corrects extracted prescription
        verify_resp = self.client.post(
            reverse("document-verify-prescription", args=[doc_id]),
            data={
                "name": "Metformin",
                "dosage": "500mg",
                "frequency": "twice_daily",
                "instructions": "Take after breakfast and dinner",
                "start_date": "2026-11-01",
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertIn(verify_resp.status_code, (status.HTTP_200_OK, status.HTTP_201_CREATED), verify_resp.data)

        med = Medication.objects.get(patient=self.patient_a, name="Metformin")
        self.assertEqual(med.dosage, "500mg")

        # 5. Patient logs medication adherence
        log_resp = self.client.post(
            reverse("medication-log-list-create"),
            data={
                "medication": med.id,
                "log_date": date.today().isoformat(),
                "status": "taken",
            },
            format="json",
            **auth_headers(self.patient_a_user),
        )
        self.assertEqual(log_resp.status_code, status.HTTP_201_CREATED, log_resp.data)
        self.assertEqual(MedicationLog.objects.filter(patient=self.patient_a, medication=med, status="taken").count(), 1)

    def test_cancer_genetic_and_medical_history_synchronization_and_isolation(self):
        MedicalHistory.objects.create(
            patient=self.patient_a,
            diagnosis="Type 2 Diabetes",
            treatment="Metformin + lifestyle",
            surgery_history=["Appendectomy (2018)"],
        )
        CancerDiagnosis.objects.create(
            patient=self.patient_a,
            cancer_type="Breast Carcinoma",
            primary_location="Left breast",
            stage="Stage II",
        )
        GeneticTest.objects.create(
            patient=self.patient_a,
            test_name="BRCA Panel",
            gene_name="BRCA1",
            germline_somatic="germline",
            variant_classification="pathogenic",
            test_result="Positive for BRCA1 c.68_69delAG",
        )

        # Doctor can view Patient A's unified records
        url = reverse("patient-medical-records", args=[self.patient_a.id])
        doc_resp = self.client.get(url, **auth_headers(self.doctor))
        self.assertEqual(doc_resp.status_code, status.HTTP_200_OK, doc_resp.data)
        self.assertEqual(len(doc_resp.data["medical_history"]), 1)
        self.assertEqual(len(doc_resp.data["cancer_diagnoses"]), 1)
        self.assertEqual(len(doc_resp.data["genetic_tests"]), 1)

        # Patient A can view their own unified records
        pat_resp = self.client.get(url, **auth_headers(self.patient_a_user))
        self.assertEqual(pat_resp.status_code, status.HTTP_200_OK)

        # Patient B CANNOT view Patient A's unified records
        cross_resp = self.client.get(url, **auth_headers(self.patient_b_user))
        self.assertEqual(cross_resp.status_code, status.HTTP_403_FORBIDDEN)


class DoctorStructuredMedicalRecordsTests(APITestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        User = get_user_model()
        self.doctor = make_doctor(email="sr_doc@example.com", username="sr_doc")
        self.other_doctor = make_doctor(email="sr_other@example.com", username="sr_other")
        self.patient_user = make_patient_user(email="sr_pat@example.com", username="sr_pat")
        self.other_patient_user = make_patient_user(email="sr_patb@example.com", username="sr_patb")
        self.receptionist = User.objects.create_user(
            username="sr_recep",
            email="sr_recep@example.com",
            password="Password123!",
            role="receptionist",
        )

        self.patient = Patient.objects.create(
            doctor=self.doctor,
            user=self.patient_user,
            full_name="Structured Patient",
        )
        self.other_patient = Patient.objects.create(
            doctor=self.other_doctor,
            user=self.other_patient_user,
            full_name="Other Structured Patient",
        )
        self.own_doc = MedicalDocument.objects.create(
            patient=self.patient,
            uploaded_by=self.patient_user,
            document_type=MedicalDocument.DocumentType.GENETIC_REPORT,
            title="BRCA Panel PDF",
            file=SimpleUploadedFile("brca.txt", b"BRCA1 test report", content_type="text/plain"),
        )
        self.other_doc = MedicalDocument.objects.create(
            patient=self.other_patient,
            uploaded_by=self.other_patient_user,
            document_type=MedicalDocument.DocumentType.GENETIC_REPORT,
            title="Other Patient Report",
            file=SimpleUploadedFile("other.txt", b"Other report", content_type="text/plain"),
        )

    def test_primary_doctor_creates_all_three_records_and_patient_sees_same_ids(self):
        h_resp = self.client.post(
            reverse("medical-history-list"),
            data={
                "patient": self.patient.id,
                "diagnosis": "Hypertension",
                "treatment": "Amlodipine 5mg",
                "symptoms": ["Headache"],
                "allergies": ["Penicillin"],
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(h_resp.status_code, status.HTTP_201_CREATED, h_resp.data)

        c_resp = self.client.post(
            reverse("cancer-diagnosis-list"),
            data={
                "patient": self.patient.id,
                "cancer_type": "Breast Carcinoma",
                "primary_location": "Left breast",
                "diagnosis_date": "2026-10-01",
                "stage": "Stage IIA",
                "treatment_intent": "Curative",
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(c_resp.status_code, status.HTTP_201_CREATED, c_resp.data)

        g_resp = self.client.post(
            reverse("genetic-test-list"),
            data={
                "patient": self.patient.id,
                "test_name": "BRCA1/2 Panel",
                "gene_name": "BRCA1",
                "germline_somatic": "germline",
                "variant_classification": "pathogenic",
                "testing_date": "2026-10-15",
                "source_document": self.own_doc.id,
                "test_result": "Pathogenic variant detected",
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(g_resp.status_code, status.HTTP_201_CREATED, g_resp.data)

        # Patient retrieves the exact same record IDs
        pat_records = self.client.get(
            reverse("patient-medical-records", args=[self.patient.id]),
            **auth_headers(self.patient_user),
        )
        self.assertEqual(pat_records.status_code, status.HTTP_200_OK)
        self.assertEqual(pat_records.data["medical_history"][0]["id"], h_resp.data["id"])
        self.assertEqual(pat_records.data["cancer_diagnoses"][0]["id"], c_resp.data["id"])
        self.assertEqual(pat_records.data["genetic_tests"][0]["id"], g_resp.data["id"])
        self.assertEqual(pat_records.data["genetic_tests"][0]["source_document"], self.own_doc.id)

    def test_unauthorized_actors_cannot_create_structured_records(self):
        for url_name, payload in (
            ("medical-history-list", {"patient": self.patient.id, "diagnosis": "Test"}),
            ("cancer-diagnosis-list", {"patient": self.patient.id, "cancer_type": "Test"}),
            ("genetic-test-list", {"patient": self.patient.id, "test_name": "Test"}),
        ):
            for actor in (self.other_doctor, self.patient_user, self.receptionist):
                resp = self.client.post(reverse(url_name), data=payload, format="json", **auth_headers(actor))
                self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN, f"{url_name} allowed {actor.role}")

    def test_genetic_test_rejects_other_patients_source_document(self):
        resp = self.client.post(
            reverse("genetic-test-list"),
            data={
                "patient": self.patient.id,
                "test_name": "BRCA1/2",
                "source_document": self.other_doc.id,
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_fields_rejected(self):
        resp = self.client.post(
            reverse("genetic-test-list"),
            data={
                "patient": self.patient.id,
                "test_name": "BRCA1/2",
                "germline_somatic": "invalid_choice",
            },
            format="json",
            **auth_headers(self.doctor),
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


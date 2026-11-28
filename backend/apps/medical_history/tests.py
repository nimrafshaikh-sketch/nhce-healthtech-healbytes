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


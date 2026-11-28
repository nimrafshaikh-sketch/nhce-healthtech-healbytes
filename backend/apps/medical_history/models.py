from django.conf import settings
from django.db import models

from apps.core.models import TimeStampedModel


class MedicalHistory(TimeStampedModel):
    """Historical medical records for a patient (general diagnosis, treatment, notes)."""

    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="medical_history")

    diagnosis = models.TextField(blank=True, null=True)
    treatment = models.TextField(blank=True, null=True)
    notes = models.TextField(blank=True, null=True)

    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    recorded_at = models.DateTimeField(auto_now_add=True)

    symptoms = models.JSONField(default=list, blank=True, null=True)
    allergies = models.JSONField(default=list, blank=True, null=True)
    previous_relevant_records = models.JSONField(default=list, blank=True, null=True)

    # Additional history fields
    surgery_history = models.JSONField(
        default=list, blank=True, null=True,
        help_text='List of past surgeries: [{"name": "Appendectomy", "date": "2020-01-15", "notes": "..."}]',
    )

    class Meta:
        ordering = ["-recorded_at"]

    def __str__(self):
        patient_name = getattr(self.patient, "full_name", "Unknown")
        date_str = self.recorded_at.date() if self.recorded_at else ""
        return f"History for {patient_name} on {date_str}"


class CancerDiagnosis(TimeStampedModel):
    """Optional cancer-specific diagnosis record for a patient.

    Not all patients will have this record. Fields are optional to support
    different cancer types and varying completeness of documentation.
    """

    patient = models.ForeignKey(
        "patients.Patient", on_delete=models.CASCADE, related_name="cancer_diagnoses"
    )
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="recorded_cancer_diagnoses",
    )

    # Core cancer fields
    cancer_type = models.CharField(max_length=200, blank=True, help_text='e.g. "Breast Cancer", "Lung Adenocarcinoma"')
    primary_location = models.CharField(max_length=200, blank=True, help_text='Anatomical primary site')
    diagnosis_date = models.DateField(null=True, blank=True)
    stage = models.CharField(max_length=50, blank=True, help_text='e.g. "Stage IIA", "T2N1M0"')
    grade = models.CharField(max_length=50, blank=True, help_text='e.g. "Grade 2", "High Grade"')

    # Pathology
    histopathology = models.TextField(blank=True, help_text='Histopathological findings')
    biopsy_findings = models.TextField(blank=True)
    biopsy_date = models.DateField(null=True, blank=True)

    # Tumour
    tumour_size = models.CharField(max_length=100, blank=True, help_text='e.g. "2.3 cm"')
    tumour_markers = models.JSONField(
        default=dict, blank=True,
        help_text='e.g. {"ER": "Positive", "PR": "Negative", "HER2": "Positive"}',
    )

    # Metastasis
    has_metastasis = models.BooleanField(null=True, blank=True, help_text="None = unknown")
    metastasis_sites = models.JSONField(default=list, blank=True, help_text='List of metastasis sites')

    # Treatment status
    treatment_intent = models.CharField(
        max_length=50, blank=True,
        help_text='e.g. "Curative", "Palliative", "Adjuvant"',
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-diagnosis_date", "-created_at"]

    def __str__(self):
        return f"{self.cancer_type or 'Cancer'} diagnosis for {getattr(self.patient, 'full_name', 'Unknown')}"


class GeneticTest(TimeStampedModel):
    """Genetic test result record for a patient.

    Optional — not all patients have genetic testing. Each row represents
    one test / one gene finding.
    """

    class GermlineType(models.TextChoices):
        GERMLINE = "germline", "Germline"
        SOMATIC = "somatic", "Somatic"
        UNKNOWN = "unknown", "Unknown"

    class VariantClassification(models.TextChoices):
        PATHOGENIC = "pathogenic", "Pathogenic"
        LIKELY_PATHOGENIC = "likely_pathogenic", "Likely Pathogenic"
        UNCERTAIN = "uncertain", "Uncertain Significance"
        LIKELY_BENIGN = "likely_benign", "Likely Benign"
        BENIGN = "benign", "Benign"

    patient = models.ForeignKey(
        "patients.Patient", on_delete=models.CASCADE, related_name="genetic_tests"
    )
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="recorded_genetic_tests",
    )

    test_name = models.CharField(max_length=200, blank=True, help_text='e.g. "BRCA1/2 Panel", "Oncotype DX"')
    gene_name = models.CharField(max_length=100, blank=True, help_text='e.g. "BRCA1", "EGFR"')
    genetic_variant = models.CharField(max_length=300, blank=True, help_text='Variant notation, e.g. "c.5266dupC"')
    germline_somatic = models.CharField(
        max_length=20, choices=GermlineType.choices, default=GermlineType.UNKNOWN,
    )
    variant_classification = models.CharField(
        max_length=30, choices=VariantClassification.choices, blank=True,
    )
    test_result = models.TextField(blank=True, help_text='Overall test result or clinical interpretation')
    testing_date = models.DateField(null=True, blank=True)

    # Optional link to original uploaded report
    source_document = models.ForeignKey(
        "documents.MedicalDocument",
        on_delete=models.SET_NULL, null=True, blank=True,
        related_name="genetic_tests",
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-testing_date", "-created_at"]

    def __str__(self):
        return f"{self.test_name or 'Genetic Test'} — {self.gene_name or 'Unknown Gene'} for {getattr(self.patient, 'full_name', 'Unknown')}"

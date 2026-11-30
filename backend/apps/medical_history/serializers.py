from rest_framework import serializers
from .models import CancerDiagnosis, GeneticTest, MedicalHistory


class MedicalHistorySerializer(serializers.ModelSerializer):
    recorded_by_name = serializers.CharField(source="recorded_by.get_full_name", read_only=True)

    class Meta:
        model = MedicalHistory
        fields = [
            "id", "patient", "diagnosis", "treatment", "notes",
            "recorded_by", "recorded_by_name", "recorded_at",
            "symptoms", "allergies", "previous_relevant_records", "surgery_history",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "recorded_by", "recorded_at", "created_at", "updated_at"]


class CancerDiagnosisSerializer(serializers.ModelSerializer):
    recorded_by_name = serializers.CharField(source="recorded_by.get_full_name", read_only=True)

    class Meta:
        model = CancerDiagnosis
        fields = [
            "id", "patient", "recorded_by", "recorded_by_name",
            "cancer_type", "primary_location", "diagnosis_date", "stage", "grade",
            "histopathology", "biopsy_findings", "biopsy_date",
            "tumour_size", "tumour_markers",
            "has_metastasis", "metastasis_sites",
            "treatment_intent", "notes",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "recorded_by", "created_at", "updated_at"]


class GeneticTestSerializer(serializers.ModelSerializer):
    recorded_by_name = serializers.CharField(source="recorded_by.get_full_name", read_only=True)

    class Meta:
        model = GeneticTest
        fields = [
            "id", "patient", "recorded_by", "recorded_by_name",
            "test_name", "gene_name", "genetic_variant",
            "germline_somatic", "variant_classification",
            "test_result", "testing_date",
            "source_document", "notes",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "recorded_by", "created_at", "updated_at"]

    def validate(self, attrs):
        patient = attrs.get("patient") or getattr(self.instance, "patient", None)
        source_doc = attrs.get("source_document")
        if source_doc is not None and patient is not None and source_doc.patient_id != patient.id:
            raise serializers.ValidationError(
                {"source_document": "Source document must belong to the same patient."}
            )
        return attrs


from rest_framework import serializers

from .models import Medication, MedicationLog, MedicationReminderLog, Prescription


class MedicationSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    prescribed_by_name = serializers.CharField(source="prescribed_by.get_full_name", read_only=True)

    class Meta:
        model = Medication
        fields = [
            "id", "patient", "patient_name", "prescribed_by", "prescribed_by_name",
            "name", "dosage", "frequency", "instructions", "route", "start_date", "end_date",
            "reminder_times", "reminders_enabled", "is_active",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "prescribed_by", "created_at", "updated_at"]


    def validate_reminder_times(self, value):
        import re
        pattern = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
        for t in value:
            if not isinstance(t, str) or not pattern.match(t):
                raise serializers.ValidationError(f'"{t}" is not a valid "HH:MM" 24h time.')
        return value

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if end and start and end < start:
            raise serializers.ValidationError("end_date cannot be before start_date.")
        return attrs


class MedicationReminderLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = MedicationReminderLog
        fields = ["id", "medication", "scheduled_for", "sent_at", "acknowledged_at"]
        read_only_fields = fields


class MedicationLogSerializer(serializers.ModelSerializer):
    medication_name = serializers.CharField(source="medication.name", read_only=True)
    medication_dosage = serializers.CharField(source="medication.dosage", read_only=True)

    class Meta:
        model = MedicationLog
        fields = [
            "id", "medication", "medication_name", "medication_dosage",
            "patient", "log_date", "scheduled_time", "status", "confirmed_at", "notes",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "patient", "created_at", "updated_at"]
        # Uniqueness per (medication, log_date, scheduled_time) is enforced in
        # the DB and handled idempotently via update_or_create in the view.
        validators = []


class PrescriptionSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    doctor_name = serializers.CharField(source="doctor.get_full_name", read_only=True)
    corrects_prescription_id = serializers.IntegerField(source="corrects_prescription.id", read_only=True, allow_null=True)

    class Meta:
        model = Prescription
        fields = [
            "id", "patient", "patient_name", "doctor", "doctor_name",
            "medication_name", "dosage", "frequency", "duration", "route", "instructions",
            "prescription_date", "status", "corrects_prescription", "corrects_prescription_id",
            "source_document",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "doctor", "corrects_prescription_id", "created_at", "updated_at"]


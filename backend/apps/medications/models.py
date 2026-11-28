from django.conf import settings
from django.db import models

from apps.core.models import TimeStampedModel


class Medication(TimeStampedModel):
    """A medication prescribed by a Doctor to a Patient, with dosage/frequency
    and a date range. Reminders are derived from `frequency_per_day` +
    `reminder_times` by Celery Beat (see apps.medications.tasks).
    """

    class Frequency(models.TextChoices):
        ONCE_DAILY = "once_daily", "Once daily"
        TWICE_DAILY = "twice_daily", "Twice daily"
        THREE_TIMES_DAILY = "three_times_daily", "Three times daily"
        WEEKLY = "weekly", "Weekly"
        AS_NEEDED = "as_needed", "As needed"

    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="medications")
    prescribed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name="prescribed_medications", limit_choices_to={"role": "doctor"},
    )

    name = models.CharField(max_length=200)
    dosage = models.CharField(max_length=100, help_text='e.g. "500mg"')
    frequency = models.CharField(max_length=20, choices=Frequency.choices)
    instructions = models.TextField(blank=True, help_text='e.g. "after food"')
    route = models.CharField(max_length=100, blank=True, help_text='e.g. "Oral", "IV", "Topical"')

    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True, help_text="Blank = ongoing")

    reminder_times = models.JSONField(
        default=list,
        help_text='List of "HH:MM" 24h local times to send a reminder each active day, e.g. ["08:00", "20:00"]',
    )
    reminders_enabled = models.BooleanField(default=True)

    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.dosage}) - {self.patient.full_name}"

    def is_active_on(self, date):
        if not self.is_active:
            return False
        if date < self.start_date:
            return False
        if self.end_date and date > self.end_date:
            return False
        return True


class MedicationReminderLog(TimeStampedModel):
    """One row per reminder actually dispatched, so Celery Beat's periodic
    task doesn't send duplicates and the patient/doctor can see reminder history.
    """
    medication = models.ForeignKey(Medication, on_delete=models.CASCADE, related_name="reminder_logs")
    scheduled_for = models.DateTimeField()
    sent_at = models.DateTimeField(auto_now_add=True)
    acknowledged_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-scheduled_for"]
        constraints = [
            models.UniqueConstraint(fields=["medication", "scheduled_for"], name="unique_medication_reminder_slot")
        ]


class Prescription(TimeStampedModel):
    """A doctor-issued prescription for a patient.

    Immutable after creation — corrections create a new Prescription with
    corrects_prescription FK pointing at the previous version.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        ACTIVE = "active", "Active"
        SUPERSEDED = "superseded", "Superseded by correction"
        CANCELLED = "cancelled", "Cancelled"

    patient = models.ForeignKey("patients.Patient", on_delete=models.CASCADE, related_name="prescriptions")
    doctor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name="prescriptions_issued", limit_choices_to={"role": "doctor"},
    )

    medication_name = models.CharField(max_length=200)
    dosage = models.CharField(max_length=100)
    frequency = models.CharField(max_length=100)
    duration = models.CharField(max_length=100, blank=True)
    route = models.CharField(max_length=100, blank=True, help_text='e.g. "Oral", "IV", "Topical"')
    instructions = models.TextField(blank=True)

    prescription_date = models.DateField(null=True, blank=True, help_text="Date the prescription was written")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    # Version / correction chain — when a doctor corrects a prescription,
    # the old one is marked SUPERSEDED and the new one points back to it.
    corrects_prescription = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="corrected_by",
        help_text="Pointer to the prescription this one replaces (correction chain)",
    )

    # Optional link to the source document (OCR-verified prescription)
    source_document = models.ForeignKey(
        "documents.MedicalDocument",
        on_delete=models.SET_NULL, null=True, blank=True,
        related_name="issued_prescriptions",
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.medication_name} prescribed to {self.patient.full_name} by Dr. {getattr(self.doctor, 'last_name', self.doctor)}"



class MedicationLog(TimeStampedModel):
    """Per-dose medication adherence log.

    One row per scheduled dose per day. Created when a patient marks a medication
    as taken or missed. Separate from MedicationReminderLog (which tracks
    reminder *dispatches*) — this tracks *patient-confirmed* adherence.
    """

    class Status(models.TextChoices):
        TAKEN = "taken", "Taken"
        MISSED = "missed", "Missed"
        SKIPPED = "skipped", "Skipped"

    medication = models.ForeignKey(Medication, on_delete=models.CASCADE, related_name="adherence_logs")
    patient = models.ForeignKey(
        "patients.Patient", on_delete=models.CASCADE, related_name="medication_logs",
    )
    log_date = models.DateField(help_text="Calendar date this log entry is for")
    scheduled_time = models.TimeField(null=True, blank=True, help_text="Scheduled reminder time for this dose")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.TAKEN)
    confirmed_at = models.DateTimeField(null=True, blank=True, help_text="When the patient confirmed the action")
    notes = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-log_date", "-confirmed_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["medication", "log_date", "scheduled_time"],
                name="unique_medication_log_per_slot",
            )
        ]

    def __str__(self):
        return f"{self.medication.name} — {self.status} on {self.log_date} (Patient #{self.patient_id})"

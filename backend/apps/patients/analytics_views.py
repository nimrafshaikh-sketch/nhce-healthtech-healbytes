"""Basic history/analytics and AI history summary endpoints.

Doctor can view any of their assigned patients; a patient can only view their own.
"""
from datetime import timedelta
from django.db.models import Count
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.alerts.models import Alert
from apps.appointments.models import Appointment
from apps.checkins.ai_client import get_patient_history_summary
from apps.checkins.models import DailyCheckin
from apps.core.permissions import IsDoctor, IsPatient
from apps.medications.models import Medication, MedicationLog, MedicationReminderLog, Prescription

from .models import Patient


class CheckinAnalyticsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    by_risk_level = serializers.DictField(child=serializers.IntegerField())


class MedicationAnalyticsSerializer(serializers.Serializer):
    active_count = serializers.IntegerField()
    reminders_sent = serializers.IntegerField()
    reminders_acknowledged = serializers.IntegerField()


class AlertAnalyticsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    open = serializers.IntegerField()
    by_severity = serializers.DictField(child=serializers.IntegerField())


class PatientAnalyticsSerializer(serializers.Serializer):
    patient_id = serializers.IntegerField()
    checkins = CheckinAnalyticsSerializer()
    medications = MedicationAnalyticsSerializer()
    alerts = AlertAnalyticsSerializer()
    most_recent_lab_result = serializers.JSONField(allow_null=True, required=False)
    most_recent_prescription = serializers.JSONField(allow_null=True, required=False)
    days_since_last_checkin = serializers.IntegerField(allow_null=True, required=False)


def _build_analytics(patient):
    from django.utils import timezone
    from apps.labtests.models import LabTestResult

    checkins = DailyCheckin.objects.filter(patient=patient)
    reminders = MedicationReminderLog.objects.filter(medication__patient=patient)
    alerts = Alert.objects.filter(patient=patient)

    latest_checkin = checkins.order_by("-checkin_date", "-created_at").first()
    days_since = (timezone.localdate() - latest_checkin.checkin_date).days if latest_checkin else None

    latest_lab = (
        LabTestResult.objects.filter(request__patient=patient)
        .select_related("request")
        .order_by("-created_at")
        .first()
    )
    most_recent_lab = None
    if latest_lab:
        most_recent_lab = {
            "id": latest_lab.id,
            "request_id": latest_lab.request_id,
            "test_name": latest_lab.request.get_test_name_display() if hasattr(latest_lab.request, "get_test_name_display") else str(latest_lab.request.test_name),
            "status": latest_lab.request.status,
            "result_text": latest_lab.result_text,
            "reviewed_at": latest_lab.reviewed_at.isoformat() if latest_lab.reviewed_at else None,
            "created_at": latest_lab.created_at.isoformat() if latest_lab.created_at else None,
        }

    latest_prescription = Prescription.objects.filter(patient=patient).order_by("-created_at").first()
    most_recent_prescription_data = None
    if latest_prescription:
        most_recent_prescription_data = {
            "id": latest_prescription.id,
            "medication_name": latest_prescription.medication_name,
            "dosage": latest_prescription.dosage,
            "frequency": latest_prescription.frequency,
            "doctor": latest_prescription.doctor.get_full_name() if latest_prescription.doctor else None,
            "created_at": latest_prescription.created_at.isoformat() if latest_prescription.created_at else None,
        }

    # Last 7 days check-in consistency (distinct calendar days)
    today = timezone.localdate()
    window_start = today - timedelta(days=6)
    recent_checkins = list(
        checkins.filter(checkin_date__gte=window_start, checkin_date__lte=today)
        .order_by("checkin_date", "-created_at")
    )
    risk_by_day = {}
    for c in recent_checkins:
        if c.checkin_date not in risk_by_day:
            risk_by_day[c.checkin_date] = c.ai_risk_level

    daily_status = []
    for offset in range(7):
        day = window_start + timedelta(days=offset)
        daily_status.append({
            "date": day.isoformat(),
            "completed": day in risk_by_day,
            "risk_level": risk_by_day.get(day),
        })
    completed_days = len(risk_by_day)
    consistency_pct = round((completed_days / 7) * 100)

    # Medication adherence over the last 7 days from actual Medication + MedicationLog records
    meds = list(Medication.objects.filter(patient=patient))
    expected_doses = 0
    for med in meds:
        if med.frequency == Medication.Frequency.AS_NEEDED:
            continue
        if not med.is_active and not med.end_date:
            continue
        doses_per_day = len(med.reminder_times) if med.reminder_times else (
            2 if med.frequency == Medication.Frequency.TWICE_DAILY
            else 3 if med.frequency == Medication.Frequency.THREE_TIMES_DAILY
            else 1
        )
        for offset in range(7):
            day = window_start + timedelta(days=offset)
            if day < med.start_date:
                continue
            if med.end_date and day > med.end_date:
                continue
            if not med.is_active and (not med.end_date or day > med.end_date):
                continue
            expected_doses += doses_per_day

    raw_logs = MedicationLog.objects.filter(
        patient=patient,
        log_date__gte=window_start,
        log_date__lte=today,
    ).order_by("-confirmed_at", "-created_at")

    seen_slots = set()
    taken_doses = 0
    missed_doses = 0
    for log in raw_logs:
        slot_key = (log.medication_id, log.log_date, log.scheduled_time)
        if slot_key in seen_slots:
            continue
        seen_slots.add(slot_key)
        if log.status == MedicationLog.Status.TAKEN:
            taken_doses += 1
        elif log.status == MedicationLog.Status.MISSED:
            missed_doses += 1

    if expected_doses > 0:
        adherence_pct = min(100, round((taken_doses / expected_doses) * 100))
        adherence_status = "available"
    else:
        adherence_pct = None
        adherence_status = "insufficient_data"

    appts = Appointment.objects.filter(patient=patient)
    upcoming_statuses = [
        Appointment.Status.REQUESTED,
        Appointment.Status.SCHEDULED,
        Appointment.Status.CONFIRMED,
        Appointment.Status.CHECKED_IN,
        Appointment.Status.WAITING,
        Appointment.Status.WITH_DOCTOR,
    ]

    return {
        "patient_id": patient.id,
        "checkins": {
            "total": checkins.count(),
            "by_risk_level": dict(
                checkins.values_list("ai_risk_level").annotate(count=Count("id")).order_by()
            ),
            "last_7_days": {
                "completed_days": completed_days,
                "total_days": 7,
                "consistency_pct": consistency_pct,
                "period_days": 7,
                "daily_status": daily_status,
            },
        },
        "medications": {
            "active_count": Medication.objects.filter(patient=patient, is_active=True).count(),
            "reminders_sent": reminders.count(),
            "reminders_acknowledged": reminders.filter(acknowledged_at__isnull=False).count(),
            "adherence": {
                "adherence_pct": adherence_pct,
                "taken_doses": taken_doses,
                "expected_doses": expected_doses,
                "missed_doses": missed_doses,
                "period_days": 7,
                "status": adherence_status,
            },
        },
        "appointments": {
            "total": appts.count(),
            "upcoming": appts.filter(status__in=upcoming_statuses).count(),
            "completed": appts.filter(status=Appointment.Status.COMPLETED).count(),
            "cancelled": appts.filter(status=Appointment.Status.CANCELLED).count(),
        },
        "alerts": {
            "total": alerts.count(),
            "open": alerts.filter(status=Alert.Status.OPEN).count(),
            "by_severity": dict(
                alerts.values_list("severity").annotate(count=Count("id")).order_by()
            ),
        },
        "days_since_last_checkin": days_since,
        "most_recent_lab_result": most_recent_lab,
        "most_recent_prescription": most_recent_prescription_data,
    }


@extend_schema(tags=["Analytics"], summary="Doctor: aggregate counters for one of their patients",
               responses=PatientAnalyticsSerializer)
class PatientAnalyticsView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsDoctor]

    def get(self, request, patient_id):
        patient = get_object_or_404(Patient, id=patient_id, doctor=request.user)
        return Response(_build_analytics(patient))


@extend_schema(tags=["Analytics"], summary="Patient: aggregate counters for the logged-in patient",
               responses=PatientAnalyticsSerializer)
class MyAnalyticsView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def get(self, request):
        patient = get_object_or_404(Patient, user=request.user)
        return Response(_build_analytics(patient))


from apps.patients.clinical_brief import build_clinical_brief


@extend_schema(tags=["Analytics"], summary="Doctor: AI-computed clinical history summary & grounded brief for an assigned patient")
class PatientAISummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsDoctor]

    def get(self, request, patient_id):
        patient = get_object_or_404(Patient, id=patient_id, doctor=request.user)
        clinical_brief_data = build_clinical_brief(patient)
        ai_engine_summary = get_patient_history_summary(patient)

        result = {
            **clinical_brief_data,
            "ai_engine_summary": ai_engine_summary,
        }
        if ai_engine_summary and "history" in ai_engine_summary:
            result["history"] = ai_engine_summary["history"]
            result["request_id"] = ai_engine_summary.get("request_id")
        return Response(result)


@extend_schema(tags=["Analytics"], summary="Patient: AI-computed clinical history summary for self")
class MyAISummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def get(self, request):
        patient = get_object_or_404(Patient, user=request.user)
        clinical_brief_data = build_clinical_brief(patient)
        ai_engine_summary = get_patient_history_summary(patient)

        result = {
            **clinical_brief_data,
            "ai_engine_summary": ai_engine_summary,
        }
        if ai_engine_summary and "history" in ai_engine_summary:
            result["history"] = ai_engine_summary["history"]
            result["request_id"] = ai_engine_summary.get("request_id")
        return Response(result)


from apps.patients.timeline import build_patient_timeline


@extend_schema(tags=["Analytics"], summary="Doctor: unified chronological Patient Timeline for an assigned patient")
class PatientTimelineView(APIView):
    """Phase 4 - deterministic aggregation of real events (appointments,
    prescriptions, labs, check-ins, AI evaluations, documents) into one
    chronological view. See apps.patients.timeline module docstring."""
    permission_classes = [permissions.IsAuthenticated, IsDoctor]

    def get(self, request, patient_id):
        patient = get_object_or_404(Patient, id=patient_id, doctor=request.user)
        return Response(build_patient_timeline(patient))


@extend_schema(tags=["Analytics"], summary="Patient: unified chronological timeline for self")
class MyTimelineView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def get(self, request):
        patient = get_object_or_404(Patient, user=request.user)
        return Response(build_patient_timeline(patient, include_unreleased_labs=False))


class PatientAssistantRequestSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=2000, allow_blank=False, trim_whitespace=True)
    conversation_history = serializers.ListField(
        child=serializers.DictField(),
        required=False,
        default=list,
        max_length=10,
    )


@extend_schema(
    tags=["Analytics"],
    summary="Patient: authenticated Care Assistant backed by AI Engine",
    request=PatientAssistantRequestSerializer,
)
class PatientAssistantView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsPatient]

    def post(self, request):
        import logging
        import uuid
        import requests
        from django.conf import settings

        logger = logging.getLogger(__name__)
        patient = get_object_or_404(Patient, user=request.user)

        serializer = PatientAssistantRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = serializer.validated_data["message"]

        raw_history = serializer.validated_data.get("conversation_history") or []
        sanitized_history = []
        for turn in raw_history[-10:]:
            role = turn.get("role")
            text = turn.get("text")
            if role in ("user", "agent") and isinstance(text, str) and text.strip():
                sanitized_history.append({"role": role, "text": text.strip()[:2000]})

        ai_engine_url = (getattr(settings, "AI_ENGINE_URL", "") or "").strip().rstrip("/")
        if not ai_engine_url:
            return Response(
                {"detail": "The Care Assistant service is not configured."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if not auth_header and request.auth:
            auth_header = f"Bearer {request.auth}"

        headers = {}
        if auth_header:
            headers["Authorization"] = auth_header

        request_id = f"pat-chat-{uuid.uuid4().hex[:12]}"
        payload = {
            "request_id": request_id,
            "message": message,
            "patient_id": str(patient.id),
            "conversation_history": sanitized_history,
        }
        timeout = max(int(getattr(settings, "AI_ENGINE_TIMEOUT_SECONDS", 15)), 15)

        try:
            resp = requests.post(
                f"{ai_engine_url}/api/v1/agents/patient",
                json=payload,
                headers=headers,
                timeout=timeout,
            )
        except requests.Timeout:
            logger.warning("PatientAssistantView timed out waiting for AI Engine (request_id=%s)", request_id)
            return Response(
                {"detail": "The Care Assistant timed out. Please try again."},
                status=status.HTTP_504_GATEWAY_TIMEOUT,
            )
        except requests.RequestException as exc:
            logger.warning("PatientAssistantView connection error (%s, request_id=%s)", type(exc).__name__, request_id)
            return Response(
                {"detail": "The Care Assistant is temporarily unavailable. Please try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if resp.status_code >= 500:
            logger.warning("PatientAssistantView upstream %s (request_id=%s)", resp.status_code, request_id)
            return Response(
                {"detail": "The Care Assistant is temporarily unavailable. Please try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if resp.status_code >= 400:
            return Response(
                {"detail": "Could not process your request. Please rephrase and try again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            data = resp.json()
        except ValueError:
            return Response(
                {"detail": "Invalid response from Care Assistant."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "request_id": data.get("request_id", request_id),
                "reply": data.get("reply", ""),
                "tool_calls": data.get("tool_calls", []),
                "model_version": data.get("model_version"),
            },
            status=status.HTTP_200_OK,
        )

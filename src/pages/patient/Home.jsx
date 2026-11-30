import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Sun,
  Sunset,
  Moon,
  Clock,
  UploadCloud,
  CalendarDays,
  Pill,
  FileText,
  History,
  ClipboardCheck,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import Avatar from "../../components/ui/Avatar";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Skeleton from "../../components/ui/Skeleton";
import ErrorState from "../../components/ui/ErrorState";
import EmptyState from "../../components/ui/EmptyState";
import NotificationBell from "../../components/layout/NotificationBell";
import RiskBadge from "../../components/healthcare/RiskBadge";
import DocumentUploadModal from "../../components/healthcare/DocumentUploadModal";
import DocumentSummaryModal, {
  formatDocumentType,
  getDocumentStatusMeta,
} from "../../components/patient/DocumentSummaryModal";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { formatDayLabel, formatTime, isSameLocalDay } from "../../utils/dateUtils";
import { getMedications } from "../../api/medication.api";
import { getDocuments, getDocumentViewUrl } from "../../api/documents.api";
import { getMedicationLogs, logMedicationDose } from "../../api/medicalHistory.api";
import { getMyAppointments } from "../../api/appointment.api";
import { getMyTimeline } from "../../api/analytics.api";
import { USE_MOCK } from "../../api/client";

const STATUS_COPY = {
  LOW: {
    title: "You're doing well today",
    note: "Your care team will continue monitoring your progress.",
  },
  MEDIUM: {
    title: "We noticed something worth monitoring",
    note: "Your care team has been informed and is keeping an eye on things.",
  },
  HIGH: {
    title: "Your care team has been notified",
    note: "Please follow any instructions from your healthcare provider.",
  },
  PENDING: {
    title: "Check-in queued for assessment",
    note: "Your latest check-in was saved and is awaiting automated review.",
  },
  UNAVAILABLE: {
    title: "Check-in saved",
    note: "Your care team has your latest check-in on file.",
  },
  NONE: {
    title: "Ready for your daily check-in",
    note: "Submit your check-in so your care team can monitor your progress.",
  },
};

const TIME_ICON = { MORNING: Sun, AFTERNOON: Sunset, EVENING: Moon };

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function PatientHome() {
  const { user } = useAuth();
  const { currentPatient, getMedicationsForPatient, getCheckinsForPatient, markMedicationStatus } = useData();
  const [liveMedications, setLiveMedications] = useState(null);
  const [todayLogs, setTodayLogs] = useState([]);
  const [medError, setMedError] = useState(null);
  const [pendingSlots, setPendingSlots] = useState({});
  const [upcomingAppointment, setUpcomingAppointment] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState(null);
  const [timelineEvents, setTimelineEvents] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [summaryDoc, setSummaryDoc] = useState(null);
  const navigate = useNavigate();

  const todayStr = new Date().toLocaleDateString("en-CA");

  const loadDocuments = useCallback(() => {
    if (USE_MOCK) {
      setDocsLoading(false);
      return;
    }
    setDocsLoading(true);
    setDocsError(null);
    getDocuments()
      .then((docs) => {
        setDocuments(Array.isArray(docs) ? docs : []);
      })
      .catch((err) => {
        setDocsError(err?.message || "Could not load your medical documents.");
      })
      .finally(() => setDocsLoading(false));
  }, []);

  const loadMedicationsAndLogs = useCallback(() => {
    if (USE_MOCK) return;
    Promise.all([
      getMedications(),
      getMedicationLogs({ log_date: todayStr }),
    ])
      .then(([meds, logs]) => {
        setLiveMedications(Array.isArray(meds) ? meds : []);
        setTodayLogs(Array.isArray(logs) ? logs : []);
      })
      .catch(console.error);
  }, [todayStr]);

  const loadTimeline = useCallback(() => {
    if (USE_MOCK) return;
    setTimelineLoading(true);
    getMyTimeline()
      .then((data) => {
        const events = Array.isArray(data?.events) ? data.events : [];
        // Exclude DOCUMENT_UPLOADED to avoid duplicating the My Medical Documents section
        setTimelineEvents(events.filter((e) => e.event_type !== "DOCUMENT_UPLOADED"));
      })
      .catch(() => {
        // Fallback handled gracefully via check-ins if timeline fails
      })
      .finally(() => setTimelineLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    loadDocuments();
    loadTimeline();
    loadMedicationsAndLogs();

    if (!USE_MOCK) {
      getMyAppointments()
        .then((appts) => {
          if (!active) return;
          const upcoming = (appts || [])
            .filter(
              (a) =>
                ["REQUESTED", "SCHEDULED", "CONFIRMED", "CHECKED_IN", "WAITING", "WITH_DOCTOR"].includes(a.status) &&
                a.scheduledAt &&
                a.scheduledAt > new Date(Date.now() - 3600 * 1000 * 6)
            )
            .sort((a, b) => a.scheduledAt - b.scheduledAt)[0];
          setUpcomingAppointment(upcoming || null);
        })
        .catch(console.error);
    }

    const handleFocus = () => {
      loadDocuments();
      loadMedicationsAndLogs();
      loadTimeline();
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadDocuments, loadMedicationsAndLogs, loadTimeline]);

  const patient = currentPatient || {};
  const patientId = currentPatient?.id ?? user?.patient_id ?? (USE_MOCK ? user?.id : null);
  const displayName = patient.name || user?.name || user?.first_name || "Patient";
  const displayInitials = patient.avatarInitials || user?.avatarInitials;
  const checkins = patientId ? getCheckinsForPatient(patientId) : [];

  const handleToggleTake = async (e, dose) => {
    e.stopPropagation();
    const { id: medicationId, status: currentStatus, slotTime, slotKey } = dose;
    if (pendingSlots[slotKey]) return;

    const newStatus = currentStatus === "TAKEN" ? "PENDING" : "TAKEN";
    setMedError(null);

    if (USE_MOCK) {
      const now = new Date();
      setLiveMedications((prev) => {
        const source = prev !== null ? prev : getMedicationsForPatient(patientId);
        return source.map((m) =>
          m.id === medicationId ? { ...m, status: newStatus, takenAt: newStatus === "TAKEN" ? now : null } : m
        );
      });
      await markMedicationStatus(medicationId, newStatus).catch(console.error);
      return;
    }

    setPendingSlots((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const savedLog = await logMedicationDose({
        medication: medicationId,
        log_date: todayStr,
        scheduled_time: slotTime || "08:00",
        status: newStatus === "TAKEN" ? "taken" : "missed",
      });
      setTodayLogs((prev) => {
        const filtered = prev.filter((l) => l.id !== savedLog.id);
        return [savedLog, ...filtered];
      });
    } catch (err) {
      setMedError(err?.message || "Could not save medication status. Please try again.");
    } finally {
      setPendingSlots((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
    }
  };

  const rawMeds = liveMedications !== null ? liveMedications : getMedicationsForPatient(patientId);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const activeMeds = (rawMeds || []).filter((m) => {
    if (m.is_active === false) return false;
    const endDateStr = m.endDate || m.end_date;
    if (endDateStr) {
      const end = new Date(endDateStr);
      end.setHours(0, 0, 0, 0);
      if (end < today) return false;
    }
    return true;
  });

  const logBySlot = new Map();
  for (const log of todayLogs) {
    const timeKey = log.scheduled_time ? String(log.scheduled_time).slice(0, 5) : "default";
    logBySlot.set(`${log.medication}-${timeKey}`, log);
  }

  // Expand multi-dose medications into daily schedule slots
  const scheduledDoses = [];
  activeMeds.forEach((m) => {
    const times =
      m.reminder_times && m.reminder_times.length > 0
        ? m.reminder_times
        : m.frequency === "twice_daily"
        ? ["08:00", "20:00"]
        : ["08:00"];

    times.forEach((t) => {
      const [h, min] = t.split(":");
      const hour = parseInt(h, 10);
      const ampm = hour >= 12 ? "PM" : "AM";
      const hour12 = hour % 12 || 12;
      const slotTimeStr = `${hour12}:${min} ${ampm}`;
      const slotType = hour < 12 ? "MORNING" : hour < 17 ? "AFTERNOON" : "EVENING";
      const matchedLog = logBySlot.get(`${m.id}-${t}`) || logBySlot.get(`${m.id}-default`);
      const hydratedStatus = matchedLog
        ? String(matchedLog.status).toUpperCase()
        : m.status || "PENDING";
      const hydratedTakenAt = matchedLog?.confirmed_at || m.takenAt || null;

      scheduledDoses.push({
        ...m,
        status: hydratedStatus,
        takenAt: hydratedTakenAt,
        slotTime: t,
        slotKey: `${m.id}-${t}`,
        slotTimeStr,
        slotType,
        hourSort: hour * 60 + parseInt(min, 10),
      });
    });
  });

  scheduledDoses.sort((a, b) => a.hourSort - b.hourSort);

  const latestCheckin = checkins[0] || null;
  const checkedInToday = Boolean(
    (patient.lastCheckIn && isSameLocalDay(patient.lastCheckIn)) ||
      checkins.some((c) => isSameLocalDay(c.date) || isSameLocalDay(c.checkinDate))
  );
  const effectiveRiskLevel = latestCheckin?.riskLevel || patient.riskLevel || (patient.lastCheckIn ? "UNAVAILABLE" : "NONE");
  const status = STATUS_COPY[effectiveRiskLevel] || STATUS_COPY.NONE;
  const hasRealRiskBadge = ["LOW", "MEDIUM", "HIGH"].includes(effectiveRiskLevel);
  const pendingDocsCount = documents.filter((d) => d.extraction_status === "review_required").length;
  const recentDocuments = documents.slice(0, 3);
  const recentActivities = timelineEvents.slice(0, 5);

  return (
    <div className="flex-1 px-5 pb-6 pt-8">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-lg font-semibold text-ink-900">
              {greeting()}, {displayName.split(" ")[0]}
            </p>
            {patientId && (
              <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-800">
                ID #{patientId}
              </span>
            )}
          </div>
          <p className="text-sm text-ink-500">Let&apos;s take care of your health today.</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <Avatar name={displayName} initials={displayInitials} />
        </div>
      </div>

      {/* Daily Check-in Status Card */}
      <div className="mt-4 rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                checkedInToday ? "bg-emerald-50 text-emerald-700" : "bg-brand-50 text-brand-700"
              }`}
            >
              <ClipboardCheck size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink-900">{status.title}</p>
                {hasRealRiskBadge && <RiskBadge level={effectiveRiskLevel} size="sm" />}
              </div>
              <p className="text-xs text-ink-500">
                {checkedInToday
                  ? "Today's check-in completed"
                  : latestCheckin?.date
                  ? `Last check-in: ${formatDayLabel(latestCheckin.date)}`
                  : "No check-in submitted today"}
              </p>
            </div>
          </div>
          <Badge tone={checkedInToday ? "success" : "warning"} size="sm">
            {checkedInToday ? "Done Today" : "Pending"}
          </Badge>
        </div>

        <p className="text-xs text-ink-600">
          {latestCheckin?.recommendation || latestCheckin?.reason || status.note}
        </p>

        {!checkedInToday && (
          <Button
            variant="primary"
            size="sm"
            fullWidth
            leftIcon={<ClipboardCheck size={15} />}
            onClick={() => navigate("/patient/check-in")}
          >
            Complete Daily Check-in
          </Button>
        )}
      </div>

      {/* Quick Action Boxes: Upload Documents & Appointments */}
      <div className="mt-4 space-y-3">
        <button
          type="button"
          onClick={() => navigate("/patient/appointments")}
          className="flex w-full items-center gap-3.5 rounded-2xl border border-ink-300/15 bg-white p-4 text-left shadow-card transition hover:border-brand-300"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <CalendarDays size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-ink-900">Appointments</p>
              {upcomingAppointment?.queueNumber != null && (
                <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold text-white">
                  Queue #{upcomingAppointment.queueNumber}
                </span>
              )}
            </div>
            {upcomingAppointment || (USE_MOCK && patient.nextFollowUp) ? (
              <p className="truncate text-xs text-ink-500">
                {upcomingAppointment
                  ? `${upcomingAppointment.doctorName || "Doctor"} · ${formatDayLabel(upcomingAppointment.scheduledAt)} ${formatTime(upcomingAppointment.scheduledAt)} (${upcomingAppointment.status.replace(/_/g, " ")})`
                  : `${patient.nextFollowUp.doctorName} · ${formatDayLabel(patient.nextFollowUp.date)}`}
              </p>
            ) : (
              <p className="text-xs text-ink-500">No upcoming appointments · Tap to view all</p>
            )}
          </div>
          <ArrowRight size={16} className="shrink-0 text-ink-400" />
        </button>
      </div>

      {/* Pending Document Verification Indicator */}
      {pendingDocsCount > 0 && (
        <button
          type="button"
          onClick={() => navigate("/patient/documents")}
          className="mt-3 flex w-full items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs text-amber-900"
        >
          <span className="flex items-center gap-2 font-medium">
            <FileText size={15} className="text-amber-700" />
            {pendingDocsCount} uploaded {pendingDocsCount === 1 ? "document" : "documents"} pending doctor verification
          </span>
          <ArrowRight size={14} className="text-amber-700" />
        </button>
      )}

      {/* Quick Access */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[
          { label: "Book Visit", to: "/patient/appointments", icon: CalendarDays },
          { label: "Medicines", to: "/patient/medicines", icon: Pill },
          { label: "History", to: "/patient/history", icon: History },
        ].map(({ label, to, icon: Icon }) => (
          <button
            key={to}
            type="button"
            onClick={() => navigate(to)}
            className="flex flex-col items-center gap-1.5 rounded-2xl border border-ink-300/15 bg-white py-3 px-2 text-xs font-semibold text-ink-800 shadow-card transition hover:border-brand-300"
          >
            <Icon size={17} className="text-brand-700" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* My Medical Documents */}
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink-900">My Medical Documents</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              <UploadCloud size={13} /> Upload
            </button>
            <button
              type="button"
              onClick={() => navigate("/patient/documents")}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              View all &rarr;
            </button>
          </div>
        </div>

        {docsLoading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : docsError ? (
          <ErrorState message={docsError} onRetry={loadDocuments} />
        ) : recentDocuments.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No medical documents uploaded"
            description="Upload prescriptions, lab reports, or scans to view them here or read an extracted summary."
            action={
              <Button size="sm" leftIcon={<UploadCloud size={15} />} onClick={() => setUploadOpen(true)}>
                Upload Document
              </Button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {recentDocuments.map((doc) => {
              const statusMeta = getDocumentStatusMeta(doc);
              const StatusIcon = statusMeta.icon;
              return (
                <div
                  key={doc.id}
                  className="rounded-2xl border border-ink-300/15 bg-white p-3.5 shadow-card space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                        <FileText size={17} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-900">{doc.title}</p>
                        <p className="text-xs text-ink-500">
                          {formatDocumentType(doc.document_type)} · Uploaded{" "}
                          {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : "—"}
                        </p>
                        {doc.verified_by_name && (
                          <p className="text-[11px] text-emerald-700">
                            Reviewed by Dr. {doc.verified_by_name}
                          </p>
                        )}
                      </div>
                    </div>
                    <Badge tone={statusMeta.tone} size="sm" className="shrink-0 gap-1">
                      <StatusIcon size={11} />
                      {statusMeta.label}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setSummaryDoc(doc)}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                    >
                      <Sparkles size={12} /> View Summary
                    </button>
                    <a
                      href={getDocumentViewUrl(doc.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-700 hover:bg-canvas-soft"
                    >
                      View Document <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}

            {documents.length > recentDocuments.length && (
              <button
                type="button"
                onClick={() => navigate("/patient/documents")}
                className="w-full rounded-xl border border-ink-200 bg-white py-2 text-xs font-semibold text-brand-700 hover:bg-canvas-soft"
              >
                View all {documents.length} documents &rarr;
              </button>
            )}
          </div>
        )}
      </div>

      {/* Today's Medications */}
      <div className="mt-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-ink-900">Today&apos;s Medications</h2>
          <button
            type="button"
            onClick={() => navigate("/patient/medicines")}
            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            View all &rarr;
          </button>
        </div>

        <div className="space-y-2.5">
          {medError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {medError}
            </div>
          )}
          {scheduledDoses.length === 0 && (
            <div className="rounded-2xl border border-dashed border-ink-200 bg-white/60 p-5 text-center">
              <p className="text-sm font-medium text-ink-600">You have no active prescriptions.</p>
            </div>
          )}

          {scheduledDoses.map((dose) => {
            const Icon = TIME_ICON[dose.slotType] || Sun;
            const isDone = dose.status === "TAKEN";

            return (
              <div
                key={dose.slotKey}
                onClick={() => navigate("/patient/medicines")}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 shadow-card transition ${
                  isDone ? "bg-emerald-50/40 border-emerald-200" : "bg-white border-ink-300/15 hover:border-brand-300"
                }`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full ${
                    isDone ? "bg-emerald-100 text-emerald-700" : "bg-canvas-soft text-ink-500"
                  }`}
                >
                  <Icon size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-ink-900">
                      {dose.name} - {dose.dosage}
                    </p>
                    <span className="shrink-0 text-[10px] font-semibold text-brand-700 bg-brand-50 border border-brand-200/70 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Clock size={10} /> {dose.slotTimeStr}
                    </span>
                  </div>
                  <p className="truncate text-xs text-ink-500 mt-0.5">
                    {dose.instructions || "Take as prescribed"}
                  </p>
                  {isDone && (
                    <p className="text-[11px] font-semibold text-emerald-700 mt-1 flex items-center gap-1">
                      <CheckCircle2 size={12} /> Taken at {dose.takenAt ? formatTime(dose.takenAt) : dose.slotTimeStr}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={Boolean(pendingSlots[dose.slotKey])}
                  title={isDone ? "Dose taken" : "Mark as taken"}
                  onClick={(e) => handleToggleTake(e, dose)}
                  className={`p-2 rounded-xl border transition disabled:opacity-50 ${
                    isDone
                      ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                      : "bg-white text-ink-400 border-ink-200 hover:border-brand-500 hover:text-brand-600"
                  }`}
                >
                  <Check size={16} strokeWidth={2.5} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Activity Timeline Preview */}
      <div className="mt-6 rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-400">Recent Activity</h2>
          <button
            type="button"
            onClick={() => navigate("/patient/history")}
            className="text-xs font-semibold text-brand-700 hover:underline"
          >
            Full History
          </button>
        </div>

        {timelineLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : recentActivities.length > 0 ? (
          <div className="space-y-2.5">
            {recentActivities.map((ev, idx) => (
              <div key={`${ev.event_type}-${ev.source?.id ?? idx}`} className="flex gap-2.5 text-xs">
                <div className="flex flex-col items-center">
                  <span className="mt-1.5 h-2 w-2 rounded-full bg-brand-500" />
                  {idx !== recentActivities.length - 1 && <span className="mt-1 w-px flex-1 bg-ink-300/20" />}
                </div>
                <div className="pb-1 min-w-0">
                  <p className="font-medium text-ink-900 truncate">{ev.title}</p>
                  {ev.detail && <p className="text-ink-500 truncate">{ev.detail}</p>}
                  <p className="text-[11px] text-ink-400">{formatDayLabel(ev.date)}</p>
                </div>
              </div>
            ))}
          </div>
        ) : checkins.length > 0 ? (
          <div className="space-y-1.5 text-xs text-ink-700">
            {checkins.slice(0, 3).map((c) => (
              <p key={c.id}>
                <span className="font-semibold">Check-in:</span> {formatDayLabel(c.date)} · Risk: {c.riskLevel || "Pending"}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-xs text-ink-400">No recent activity recorded yet.</p>
        )}
      </div>

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          loadDocuments();
          loadTimeline();
        }}
      />

      <DocumentSummaryModal
        open={Boolean(summaryDoc)}
        onClose={() => setSummaryDoc(null)}
        documentId={summaryDoc?.id}
        initialDocument={summaryDoc}
      />
    </div>
  );
}

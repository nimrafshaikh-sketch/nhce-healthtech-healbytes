import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, CheckCircle2, Sun, Sunset, Moon, Clock, UploadCloud, CalendarDays, Pill, FileText, History } from "lucide-react";
import Avatar from "../../components/ui/Avatar";
import NotificationBell from "../../components/layout/NotificationBell";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { formatDayLabel, formatDateTime, formatTime, isSameLocalDay } from "../../utils/dateUtils";
import { getMedications } from "../../api/medication.api";
import { getDocuments } from "../../api/documents.api";
import { logMedicationDose } from "../../api/medicalHistory.api";
import { getMyAppointments } from "../../api/appointment.api";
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
const RISK_LABEL = {
  LOW: "Low Risk",
  MEDIUM: "Medium Risk",
  HIGH: "High Risk",
  PENDING: "Pending Review",
  UNAVAILABLE: "Not Assessed",
  NONE: "No Check-in Yet",
};
const RISK_TONE = {
  LOW: "bg-risk-low-bg text-risk-low",
  MEDIUM: "bg-risk-medium-bg text-risk-medium",
  HIGH: "bg-risk-high-bg text-risk-high",
  PENDING: "bg-ink-900/5 text-ink-600",
  UNAVAILABLE: "bg-ink-900/5 text-ink-500",
  NONE: "bg-ink-900/5 text-ink-500",
};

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
  const [upcomingAppointment, setUpcomingAppointment] = useState(null);
  const [documents, setDocuments] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    if (!USE_MOCK) {
      getMedications()
        .then((data) => {
          if (active) setLiveMedications(Array.isArray(data) ? data : []);
        })
        .catch(console.error);

      getDocuments()
        .then((docs) => {
          if (active) setDocuments(Array.isArray(docs) ? docs : []);
        })
        .catch(() => {});

      getMyAppointments()
        .then((appts) => {
          if (!active) return;
          const upcoming = (appts || [])
            .filter((a) => ["REQUESTED", "SCHEDULED", "CONFIRMED", "CHECKED_IN", "WAITING", "WITH_DOCTOR"].includes(a.status) && a.scheduledAt && a.scheduledAt > new Date(Date.now() - 3600 * 1000 * 6))
            .sort((a, b) => a.scheduledAt - b.scheduledAt)[0];
          setUpcomingAppointment(upcoming || null);
        })
        .catch(console.error);
    }
    return () => {
      active = false;
    };
  }, []);

  const patient = currentPatient || {};
  const patientId = currentPatient?.id ?? user?.patient_id ?? (USE_MOCK ? user?.id : null);
  const displayName = patient.name || user?.name || user?.first_name || "Patient";
  const displayInitials = patient.avatarInitials || user?.avatarInitials;
  const checkins = patientId ? getCheckinsForPatient(patientId) : [];

  const handleToggleTake = async (e, medicationId, currentStatus) => {
    e.stopPropagation();
    const newStatus = currentStatus === "TAKEN" ? "PENDING" : "TAKEN";
    const now = new Date();
    setLiveMedications((prev) => {
      const source = prev !== null ? prev : getMedicationsForPatient(patientId);
      return source.map((m) =>
        m.id === medicationId ? { ...m, status: newStatus, takenAt: newStatus === "TAKEN" ? now : null } : m
      );
    });
    try {
      await markMedicationStatus(medicationId, newStatus);
      if (!USE_MOCK) {
        const todayStr = new Date().toISOString().split("T")[0];
        await logMedicationDose({
          medication: medicationId,
          log_date: todayStr,
          status: newStatus === "TAKEN" ? "taken" : "missed",
        }).catch(() => {});
      }
    } catch (err) {
      console.error("Error marking status in Home:", err);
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

  // Expand multi-dose medications into daily schedule slots
  const scheduledDoses = [];
  activeMeds.forEach((m) => {
    const times = (m.reminder_times && m.reminder_times.length > 0)
      ? m.reminder_times
      : (m.frequency === "twice_daily" ? ["08:00", "20:00"] : ["08:00"]);

    times.forEach((t) => {
      const [h, min] = t.split(":");
      const hour = parseInt(h, 10);
      const ampm = hour >= 12 ? "PM" : "AM";
      const hour12 = hour % 12 || 12;
      const slotTimeStr = `${hour12}:${min} ${ampm}`;
      const slotType = hour < 12 ? "MORNING" : hour < 17 ? "AFTERNOON" : "EVENING";

      scheduledDoses.push({
        ...m,
        slotKey: `${m.id}-${t}`,
        slotTimeStr,
        slotType,
        hourSort: hour * 60 + parseInt(min, 10),
      });
    });
  });

  scheduledDoses.sort((a, b) => a.hourSort - b.hourSort);

  const checkedInToday = Boolean(
    (patient.lastCheckIn && isSameLocalDay(patient.lastCheckIn)) ||
      checkins.some((c) => isSameLocalDay(c.date) || isSameLocalDay(c.checkinDate))
  );
  const effectiveRiskLevel = patient.riskLevel || (patient.lastCheckIn ? "UNAVAILABLE" : "NONE");
  const status = STATUS_COPY[effectiveRiskLevel] || STATUS_COPY.NONE;
  const pendingDocsCount = documents.filter((d) => d.extraction_status === "review_required").length;
  const latestDoc = documents[0] || null;

  return (
    <div className="flex-1 px-5 pb-6 pt-8">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-lg font-semibold text-ink-900">
              {greeting()}, {displayName.split(" ")[0]} 👋
            </p>
            {patientId && (
              <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-800">
                ID #{patientId}
              </span>
            )}
          </div>
          <p className="text-sm text-ink-500">Let's take care of your health today.</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <Avatar name={displayName} initials={displayInitials} />
        </div>
      </div>

      {/* Quick Action Boxes: Upload Documents & Appointments */}
      <div className="mt-4 space-y-3">
        <button
          type="button"
          onClick={() => navigate("/patient/documents")}
          className="flex w-full items-center gap-3.5 rounded-2xl border border-ink-300/15 bg-white p-4 text-left shadow-card transition hover:border-brand-300"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <UploadCloud size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink-900">Upload Medical Reports &amp; Prescriptions</p>
            <p className="text-xs text-ink-500">Lab reports, prescriptions, scans — your doctor will review</p>
          </div>
          <ArrowRight size={16} className="shrink-0 text-ink-400" />
        </button>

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
                <div className={`flex h-9 w-9 items-center justify-center rounded-full ${
                  isDone ? "bg-emerald-100 text-emerald-700" : "bg-canvas-soft text-ink-500"
                }`}>
                  <Icon size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-ink-900">{dose.name} - {dose.dosage}</p>
                    <span className="shrink-0 text-[10px] font-semibold text-brand-700 bg-brand-50 border border-brand-200/70 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Clock size={10} /> ⏰ {dose.slotTimeStr}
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
                  title={isDone ? "Dose taken" : "Mark as taken"}
                  onClick={(e) => handleToggleTake(e, dose.id, dose.status)}
                  className={`p-2 rounded-xl border transition ${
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

      {/* Recent Medical Activity */}
      {(checkins.length > 0 || latestDoc) && (
        <div className="mt-6 rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-400">Recent Activity</h2>
            <button type="button" onClick={() => navigate("/patient/history")} className="text-xs font-semibold text-brand-700 hover:underline">
              Full History
            </button>
          </div>
          {latestDoc && (
            <p className="text-xs text-ink-700">
              <span className="font-semibold">Document:</span> {latestDoc.title} ({latestDoc.extraction_status?.replace(/_/g, " ") || latestDoc.processing_status})
            </p>
          )}
          {checkins[0] && (
            <p className="text-xs text-ink-700">
              <span className="font-semibold">Check-in:</span> {formatDayLabel(checkins[0].date)} · Risk: {checkins[0].riskLevel || "Pending"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

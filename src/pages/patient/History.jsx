import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileText,
  CalendarDays,
  Pill,
  ClipboardCheck,
  FlaskConical,
  Bell,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import AIHistorySummaryCard from "../../components/healthcare/AIHistorySummaryCard";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import ErrorState from "../../components/ui/ErrorState";
import Skeleton from "../../components/ui/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { getMyAISummary, getMyTimeline } from "../../api/analytics.api";
import { getPatientMedicalRecords } from "../../api/medicalHistory.api";
import { USE_MOCK } from "../../api/client";
import { formatDayLabel, formatTime } from "../../utils/dateUtils";

const TABS = [
  { key: "timeline", label: "Unified Timeline" },
  { key: "history", label: "Medical History" },
  { key: "cancer", label: "Cancer Info" },
  { key: "genetic", label: "Genetic Tests" },
];

const TIMELINE_FILTERS = [
  { key: "ALL", label: "All" },
  { key: "DOCUMENTS", label: "Documents" },
  { key: "APPOINTMENTS", label: "Appointments" },
  { key: "MEDICATIONS", label: "Medications" },
  { key: "CHECKINS", label: "Check-ins" },
  { key: "LABS", label: "Lab Results" },
  { key: "ALERTS", label: "Alerts" },
];

function getEventCategory(eventType) {
  switch (eventType) {
    case "MEDICAL_DOCUMENT_UPLOADED":
    case "MEDICAL_DOCUMENT_VERIFIED":
      return {
        category: "DOCUMENTS",
        label: "Document",
        icon: FileText,
        to: "/patient/documents",
        linkLabel: "View Documents",
        tone: "brand",
      };
    case "APPOINTMENT":
      return {
        category: "APPOINTMENTS",
        label: "Appointment",
        icon: CalendarDays,
        to: "/patient/appointments",
        linkLabel: "Appointments",
        tone: "info",
      };
    case "PRESCRIPTION_STARTED":
    case "PRESCRIPTION_ENDED":
      return {
        category: "MEDICATIONS",
        label: "Medication",
        icon: Pill,
        to: "/patient/medicines",
        linkLabel: "Medicines",
        tone: "success",
      };
    case "LAB_REQUESTED":
    case "LAB_RESULT":
      return {
        category: "LABS",
        label: "Lab Test",
        icon: FlaskConical,
        to: "/patient/labs",
        linkLabel: "Lab Results",
        tone: "neutral",
      };
    case "ALERT":
      return {
        category: "ALERTS",
        label: "Alert",
        icon: Bell,
        to: "/patient/alerts",
        linkLabel: "View Alerts",
        tone: "warning",
      };
    case "AI_RISK_EVALUATION":
    case "AI_FOLLOWUP_RECOMMENDATION":
      return {
        category: "CHECKINS",
        label: "AI Assessment",
        icon: Sparkles,
        to: "/patient/check-in",
        linkLabel: "Check-in",
        tone: "brand",
      };
    case "CHECK_IN":
    default:
      return {
        category: "CHECKINS",
        label: "Check-in",
        icon: ClipboardCheck,
        to: "/patient/check-in",
        linkLabel: "Check-in",
        tone: "neutral",
      };
  }
}

export default function PatientHistory() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { currentPatient } = useData();
  const patientId = currentPatient?.id ?? user?.patient_id ?? (USE_MOCK ? user?.id : null);

  const [aiSummary, setAiSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [timelineEvents, setTimelineEvents] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(!USE_MOCK);
  const [timelineError, setTimelineError] = useState(null);
  const [timelineFilter, setTimelineFilter] = useState("ALL");

  const [records, setRecords] = useState({ medical_history: [], cancer_diagnoses: [], genetic_tests: [] });
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("timeline");

  const loadTimeline = useCallback(() => {
    if (USE_MOCK) {
      setTimelineLoading(false);
      return;
    }
    setTimelineLoading(true);
    setTimelineError(null);
    getMyTimeline()
      .then((data) => {
        const raw = Array.isArray(data?.events) ? data.events : [];
        const seen = new Set();
        const deduped = [];
        for (const ev of raw) {
          const key = `${ev.event_type || ""}-${ev.source?.type || ""}-${ev.source?.id ?? ""}-${ev.date || ""}`;
          if (seen.has(key)) continue;
          seen.add(key);
          deduped.push(ev);
        }
        deduped.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
        setTimelineEvents(deduped);
      })
      .catch((err) => {
        console.error("Unified timeline fetch error:", err);
        setTimelineError(err?.message || "Could not load your medical timeline.");
      })
      .finally(() => setTimelineLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    setSummaryLoading(true);
    getMyAISummary()
      .then((data) => {
        if (active) setAiSummary(data);
      })
      .catch((err) => {
        console.error("AI history summary fetch error:", err);
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });

    loadTimeline();

    if (patientId) {
      setRecordsLoading(true);
      getPatientMedicalRecords(patientId)
        .then((data) => {
          if (active && data) {
            setRecords({
              medical_history: data.medical_history || [],
              cancer_diagnoses: data.cancer_diagnoses || [],
              genetic_tests: data.genetic_tests || [],
            });
          }
        })
        .catch((err) => console.error("Medical records fetch error:", err))
        .finally(() => {
          if (active) setRecordsLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [patientId, loadTimeline]);

  const filteredTimeline = useMemo(() => {
    if (timelineFilter === "ALL") return timelineEvents;
    return timelineEvents.filter((ev) => getEventCategory(ev.event_type).category === timelineFilter);
  }, [timelineEvents, timelineFilter]);

  return (
    <div className="flex-1 px-5 pb-6 pt-8 space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-ink-900">Health History</h1>
        <p className="mt-1 text-sm text-ink-500">
          Your unified medical timeline, centralized records, and AI trends.
        </p>
      </div>

      <AIHistorySummaryCard summary={aiSummary} loading={summaryLoading} />

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-ink-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === t.key
                ? "bg-brand-700 text-white"
                : "bg-white border border-ink-200 text-ink-600 hover:bg-canvas-soft"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "timeline" && (
        <div className="space-y-4">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            {TIMELINE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setTimelineFilter(f.key)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  timelineFilter === f.key
                    ? "bg-brand-50 text-brand-800 border border-brand-300"
                    : "bg-white border border-ink-200 text-ink-600 hover:bg-canvas-soft"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {timelineLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : timelineError ? (
            <ErrorState message={timelineError} onRetry={loadTimeline} />
          ) : timelineEvents.length === 0 ? (
            <EmptyState
              title="No timeline events yet"
              description="Your check-ins, appointments, prescriptions, documents, lab results, and alerts will appear here chronologically."
            />
          ) : filteredTimeline.length === 0 ? (
            <EmptyState
              title="No matching events"
              description="No timeline events match the selected category filter."
              action={
                <Button size="sm" variant="secondary" onClick={() => setTimelineFilter("ALL")}>
                  Show All Events
                </Button>
              }
            />
          ) : (
            <div>
              {filteredTimeline.map((ev, i) => {
                const meta = getEventCategory(ev.event_type);
                const Icon = meta.icon;
                const timeText = ev.date ? formatTime(ev.date) : "";

                return (
                  <div
                    key={`${ev.event_type}-${ev.source?.type || ""}-${ev.source?.id ?? i}-${ev.date}`}
                    className="flex gap-3"
                  >
                    <div className="flex flex-col items-center">
                      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                        <Icon size={14} />
                      </span>
                      {i !== filteredTimeline.length - 1 && (
                        <span className="mt-1 w-px flex-1 bg-ink-300/20" />
                      )}
                    </div>

                    <div className="mb-4 flex-1 rounded-2xl border border-ink-300/15 bg-white p-3.5 shadow-card space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone={meta.tone} size="sm">
                          {meta.label}
                        </Badge>
                        <span className="text-[11px] text-ink-400">
                          {ev.date ? formatDayLabel(ev.date) : "—"}
                          {timeText ? ` · ${timeText}` : ""}
                        </span>
                      </div>

                      <p className="text-sm font-semibold text-ink-900 break-words">
                        {ev.title || meta.label}
                      </p>

                      {ev.detail && (
                        <p className="text-xs text-ink-600 break-words">{ev.detail}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {ev.status ? (
                          <span className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
                            Status: {String(ev.status).replace(/_/g, " ")}
                          </span>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(meta.to)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                        >
                          {meta.linkLabel} <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "history" && (
        <div className="space-y-3">
          {recordsLoading ? (
            <p className="text-sm text-ink-400">Loading medical history…</p>
          ) : records.medical_history.length === 0 ? (
            <EmptyState title="No medical history recorded" description="Past conditions, surgeries, and allergies recorded by your care team will appear here." />
          ) : (
            records.medical_history.map((h) => (
              <div key={h.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2 text-xs">
                <p className="text-sm font-semibold text-ink-900">{h.diagnosis || "Medical Record"}</p>
                {h.recorded_at && <p className="text-ink-400">Recorded: {new Date(h.recorded_at).toLocaleDateString()}</p>}
                {h.treatment && <p className="text-ink-700"><strong>Treatment:</strong> {h.treatment}</p>}
                {h.notes && <p className="text-ink-700">{h.notes}</p>}
                {Array.isArray(h.allergies) && h.allergies.length > 0 && (
                  <p className="text-ink-700"><strong>Allergies:</strong> {h.allergies.join(", ")}</p>
                )}
                {Array.isArray(h.surgery_history) && h.surgery_history.length > 0 && (
                  <div className="pt-1">
                    <span className="font-semibold text-ink-600">Surgeries:</span>{" "}
                    {h.surgery_history.map((s) => (typeof s === "string" ? s : s.name || JSON.stringify(s))).join(", ")}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "cancer" && (
        <div className="space-y-3">
          {recordsLoading ? (
            <p className="text-sm text-ink-400">Loading oncology records…</p>
          ) : records.cancer_diagnoses.length === 0 ? (
            <EmptyState title="No cancer diagnosis records" description="Oncology diagnosis and staging details are only shown if applicable." />
          ) : (
            records.cancer_diagnoses.map((c) => (
              <div key={c.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-1.5 text-xs">
                <p className="text-sm font-semibold text-ink-900">{c.cancer_type || "Oncology Record"}</p>
                <div className="grid grid-cols-2 gap-2 text-ink-600 pt-1">
                  {c.primary_location && <p><strong>Location:</strong> {c.primary_location}</p>}
                  {c.stage && <p><strong>Stage:</strong> {c.stage}</p>}
                  {c.grade && <p><strong>Grade:</strong> {c.grade}</p>}
                  {c.diagnosis_date && <p><strong>Diagnosed:</strong> {new Date(c.diagnosis_date).toLocaleDateString()}</p>}
                </div>
                {c.histopathology && <p className="text-ink-700 pt-1"><strong>Histopathology:</strong> {c.histopathology}</p>}
                {c.biopsy_findings && <p className="text-ink-700"><strong>Biopsy:</strong> {c.biopsy_findings}</p>}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "genetic" && (
        <div className="space-y-3">
          {recordsLoading ? (
            <p className="text-sm text-ink-400">Loading genetic test records…</p>
          ) : records.genetic_tests.length === 0 ? (
            <EmptyState title="No genetic test records" description="Genetic testing results will appear here if performed." />
          ) : (
            records.genetic_tests.map((g) => (
              <div key={g.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-1.5 text-xs">
                <p className="text-sm font-semibold text-ink-900">{g.test_name} {g.gene_name ? `(${g.gene_name})` : ""}</p>
                <div className="grid grid-cols-2 gap-2 text-ink-600 pt-1">
                  {g.genetic_variant && <p><strong>Variant:</strong> {g.genetic_variant}</p>}
                  {g.germline_somatic && <p><strong>Type:</strong> {g.germline_somatic}</p>}
                  {g.variant_classification && <p><strong>Classification:</strong> {g.variant_classification}</p>}
                  {g.testing_date && <p><strong>Date:</strong> {new Date(g.testing_date).toLocaleDateString()}</p>}
                </div>
                {g.test_result && <p className="text-ink-700 pt-1"><strong>Result:</strong> {g.test_result}</p>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

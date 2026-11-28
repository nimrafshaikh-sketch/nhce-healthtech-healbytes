import React, { useState, useEffect } from "react";
import RiskBadge from "../../components/healthcare/RiskBadge";
import AIHistorySummaryCard from "../../components/healthcare/AIHistorySummaryCard";
import EmptyState from "../../components/ui/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { getMyAISummary } from "../../api/analytics.api";
import { getPatientMedicalRecords } from "../../api/medicalHistory.api";
import { USE_MOCK } from "../../api/client";
import { formatDayLabel, formatTime } from "../../utils/dateUtils";

const TABS = [
  { key: "timeline", label: "Check-in Timeline" },
  { key: "history", label: "Medical History" },
  { key: "cancer", label: "Cancer Info" },
  { key: "genetic", label: "Genetic Tests" },
];

export default function PatientHistory() {
  const { user } = useAuth();
  const { currentPatient, getCheckinsForPatient } = useData();
  const patientId = currentPatient?.id ?? user?.patient_id ?? (USE_MOCK ? user?.id : null);
  const checkins = patientId ? getCheckinsForPatient(patientId) : [];
  const [aiSummary, setAiSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [records, setRecords] = useState({ medical_history: [], cancer_diagnoses: [], genetic_tests: [] });
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("timeline");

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
  }, [patientId]);

  return (
    <div className="flex-1 px-5 pb-6 pt-8 space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-ink-900">Health History</h1>
        <p className="mt-1 text-sm text-ink-500">Your centralized medical record, cancer &amp; genetic history, and AI trends.</p>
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
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500 mb-4">Check-in Timeline</h2>
          {checkins.length ? (
            checkins.map((c, i) => (
              <div key={c.id} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="mt-1.5 h-2 w-2 rounded-full bg-brand-500" />
                  {i !== checkins.length - 1 && <span className="mt-1 w-px flex-1 bg-ink-300/20" />}
                </div>
                <div className="pb-5">
                  <p className="text-xs text-ink-300">
                    {formatDayLabel(c.date)}{formatTime(c.date) ? ` · ${formatTime(c.date)}` : ""}
                  </p>
                  <p className="text-sm font-medium text-ink-900">Daily Check-in</p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {c.symptoms?.length
                      ? c.symptoms.map((s) => (typeof s === "string" ? s : s.name)).join(", ")
                      : "No symptoms reported"}
                  </p>
                  {c.reason && <p className="mt-0.5 text-xs text-ink-500">{c.reason}</p>}
                  <div className="mt-1.5">
                    <RiskBadge level={c.riskLevel} size="sm" />
                  </div>
                </div>
              </div>
            ))
          ) : (
            <EmptyState title="No history yet" description="Your care activity will appear here." />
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

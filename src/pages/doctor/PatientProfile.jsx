import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  CalendarPlus,
  FlaskConical,
  FileText,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Camera,
} from "lucide-react";
import Topbar from "../../components/layout/Topbar";
import RiskBadge from "../../components/healthcare/RiskBadge";
import RiskScore from "../../components/healthcare/RiskScore";
import Avatar from "../../components/ui/Avatar";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import CheckinSummary from "../../components/healthcare/CheckinSummary";
import MedicationCard from "../../components/healthcare/MedicationCard";
import AIHistorySummaryCard from "../../components/healthcare/AIHistorySummaryCard";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import Input from "../../components/ui/Input";
import MedicationFormModal from "../../components/healthcare/MedicationFormModal";
import LabOrderModal from "../../components/healthcare/LabOrderModal";
import PrescriptionVerificationModal from "../../components/healthcare/PrescriptionVerificationModal";
import { useData } from "../../context/DataContext";
import { getPatientAISummary } from "../../api/analytics.api";
import { getPatientDetail, getPatientHistory } from "../../api/patients.api";
import { getPatientMedicalRecords } from "../../api/medicalHistory.api";
import { orderLabTest, getLabResultsForPatient, reviewLabResult } from "../../api/lab.api";
import { getDocuments, getDocumentViewUrl } from "../../api/documents.api";
import { getMedications, updateMedication } from "../../api/medication.api";
import { formatRelativeTime, formatDayLabel, formatTime } from "../../utils/dateUtils";
import { getPrescriptionsForPatient } from "../../api/prescription.api";
import { createAppointment } from "../../api/appointment.api";
import { useAuth } from "../../context/AuthContext";
import DoctorAgentChat from "../../components/doctor/DoctorAgentChat";
import {
  MedicalHistoryFormModal,
  CancerDiagnosisFormModal,
  GeneticTestFormModal,
} from "../../components/doctor/StructuredRecordModals";
import DocumentSummaryModal from "../../components/patient/DocumentSummaryModal";

const TABS = ["Overview", "Appointments", "History", "Cancer Info", "Genetic Tests", "AI Copilot", "Documents", "Check-ins", "Medications", "Prescriptions", "Labs"];

export default function PatientProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const {
    appointments = [],
    getPatientById,
    getCheckinsForPatient,
    getMedicationsForPatient,
    addMedication,
    markMedicationStatus,
    updateAppointmentStatus,
    refreshData,
  } = useData();

  const contextPatient = getPatientById(id);
  const [fetchedPatient, setFetchedPatient] = useState(null);
  const [patientLoading, setPatientLoading] = useState(false);
  const [fetchAttempted, setFetchAttempted] = useState(false);

  const patient = contextPatient || fetchedPatient;
  const effectiveId = patient?.id || (id && id !== "undefined" ? id : null);

  const checkins = getCheckinsForPatient(effectiveId) || [];
  const [liveMedications, setLiveMedications] = useState(null);
  const medications = liveMedications !== null ? liveMedications : getMedicationsForPatient(effectiveId) || [];

  const [tab, setTab] = useState(() => {
    const requested = searchParams.get("tab");
    return requested && TABS.includes(requested) ? requested : "Overview";
  });
  const [actionError, setActionError] = useState(null);
  const [apptBusyId, setApptBusyId] = useState(null);
  const [apptError, setApptError] = useState(null);

  useEffect(() => {
    const requested = searchParams.get("tab");
    if (requested && TABS.includes(requested)) {
      setTab(requested);
    }
  }, [searchParams]);
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedication, setEditingMedication] = useState(null);
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [verifyPrescriptionDoc, setVerifyPrescriptionDoc] = useState(null);
  const [summaryDoc, setSummaryDoc] = useState(null);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [cancerModalOpen, setCancerModalOpen] = useState(false);
  const [geneticModalOpen, setGeneticModalOpen] = useState(false);
  const [medicalRecords, setMedicalRecords] = useState({ medical_history: [], cancer_diagnoses: [], genetic_tests: [] });
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [followUpForm, setFollowUpForm] = useState({ date: "", time: "10:30", reason: "" });
  const [followUpSaving, setFollowUpSaving] = useState(false);
  const [followUpError, setFollowUpError] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [prescriptions, setPrescriptions] = useState([]);
  const [labs, setLabs] = useState([]);
  const [historyData, setHistoryData] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!id || id === "undefined") {
      setFetchAttempted(true);
      return;
    }
    if (!contextPatient) {
      setPatientLoading(true);
      getPatientDetail(id)
        .then((data) => {
          if (data) setFetchedPatient(data);
        })
        .catch((err) => {
          console.error("Error fetching patient detail:", err);
        })
        .finally(() => {
          setPatientLoading(false);
          setFetchAttempted(true);
        });
    } else {
      setFetchAttempted(true);
    }
  }, [id, contextPatient]);

  const fetchSummary = useCallback(() => {
    if (effectiveId && effectiveId !== "undefined") {
      setSummaryLoading(true);
      getPatientAISummary(effectiveId)
        .then((data) => setAiSummary(data))
        .catch(console.error)
        .finally(() => setSummaryLoading(false));
    }
  }, [effectiveId]);

  const fetchHistory = useCallback(() => {
    if (effectiveId && effectiveId !== "undefined") {
      setHistoryLoading(true);
      getPatientHistory(effectiveId)
        .then((data) => setHistoryData(data))
        .catch((err) => console.error("Error fetching patient history:", err))
        .finally(() => setHistoryLoading(false));
    }
  }, [effectiveId]);

  const fetchDocList = useCallback(() => {
    if (effectiveId && effectiveId !== "undefined") {
      setDocsLoading(true);
      getDocuments({ patientId: effectiveId })
        .then((data) => {
          const list = Array.isArray(data) ? data : data.results || [];
          setDocuments(list);
        })
        .catch((err) => console.error("Error fetching patient documents:", err))
        .finally(() => setDocsLoading(false));
    }
  }, [effectiveId]);

  const fetchPrescriptionsAndLabs = useCallback(async () => {
    if (effectiveId && effectiveId !== "undefined") {
      try {
        const pData = await getPrescriptionsForPatient(effectiveId);
        setPrescriptions(Array.isArray(pData) ? pData : []);
      } catch (e) {
        console.error("Error loading prescriptions:", e);
      }
      try {
        const lData = await getLabResultsForPatient(effectiveId);
        setLabs(Array.isArray(lData) ? lData : []);
      } catch (e) {
        console.error("Error loading labs:", e);
      }
    }
  }, [effectiveId]);

  const fetchMedications = useCallback(async () => {
    if (effectiveId && effectiveId !== "undefined") {
      try {
        const mData = await getMedications(effectiveId);
        setLiveMedications(Array.isArray(mData) ? mData : []);
      } catch (e) {
        console.error("Error loading medications:", e);
      }
    }
  }, [effectiveId]);

  const fetchMedicalRecords = useCallback(() => {
    if (effectiveId && effectiveId !== "undefined") {
      getPatientMedicalRecords(effectiveId)
        .then((data) => {
          if (data) {
            setMedicalRecords({
              medical_history: data.medical_history || [],
              cancer_diagnoses: data.cancer_diagnoses || [],
              genetic_tests: data.genetic_tests || [],
            });
          }
        })
        .catch((err) => console.error("Error fetching medical records:", err));
    }
  }, [effectiveId]);

  useEffect(() => {
    if (effectiveId) {
      fetchSummary();
      fetchHistory();
      fetchDocList();
      fetchPrescriptionsAndLabs();
      fetchMedications();
      fetchMedicalRecords();
    }
  }, [effectiveId, fetchSummary, fetchHistory, fetchDocList, fetchPrescriptionsAndLabs, fetchMedications, fetchMedicalRecords]);

  if (patientLoading || (!patient && !fetchAttempted)) {
    return (
      <>
        <Topbar title="Loading patient..." />
        <main className="flex flex-1 items-center justify-center p-12">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
            <p className="text-sm font-medium text-ink-500">Loading patient chart...</p>
          </div>
        </main>
      </>
    );
  }

  if (!patient) {
    return (
      <>
        <Topbar title="Patient not found" />
        <main className="flex-1 px-6 py-6">
          <button
            onClick={() => navigate("/doctor/patients")}
            className="mb-4 flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900"
          >
            <ArrowLeft size={15} /> Back to Patients
          </button>
          <EmptyState title="We couldn't find this patient" description="They may have been removed or the ID is invalid." />
        </main>
      </>
    );
  }

  async function handleScheduleFollowUp(e) {
    e.preventDefault();
    if (!followUpForm.date) return;
    const date = new Date(`${followUpForm.date}T${followUpForm.time || "10:00"}`);
    const reason = followUpForm.reason || "Follow-up review";

    setFollowUpSaving(true);
    setFollowUpError(null);
    try {
      await createAppointment({
        patientId: patient.id,
        doctorId: user?.id,
        scheduledAt: date.toISOString(),
        reason,
      });
      await refreshData?.();
      setFollowUpOpen(false);
      setFollowUpForm({ date: "", time: "10:30", reason: "" });
    } catch (err) {
      setFollowUpError(err.message || "Could not schedule this appointment. Please try again.");
    } finally {
      setFollowUpSaving(false);
    }
  }

  async function handleOrderLab({ testName, priority, notes }) {
    setActionError(null);
    try {
      await orderLabTest({ patientId: patient.id, testName, priority, notes });
      fetchSummary();
      fetchPrescriptionsAndLabs();
    } catch (err) {
      setActionError(err?.message || "Could not order lab test.");
    }
  }

  async function handleReviewLabResult(resultId) {
    setActionError(null);
    try {
      await reviewLabResult(resultId);
      fetchPrescriptionsAndLabs();
    } catch (err) {
      setActionError(err?.message || "Could not mark lab result as reviewed.");
    }
  }

  async function handleAppointmentTransition(apptId, nextStatus) {
    if (apptBusyId) return;
    if (nextStatus === "CANCELLED") {
      const confirmed = window.confirm("Cancel this appointment? The patient will see the cancelled status.");
      if (!confirmed) return;
    }
    setApptBusyId(apptId);
    setApptError(null);
    try {
      await updateAppointmentStatus(apptId, nextStatus);
      await refreshData?.();
    } catch (err) {
      setApptError(err?.message || "Could not update appointment status.");
    } finally {
      setApptBusyId(null);
    }
  }

  function handlePrescriptionVerified() {
    fetchDocList();
    fetchSummary();
    fetchPrescriptionsAndLabs();
    fetchMedications();
    if (refreshData) refreshData();
  }

  return (
    <>
      <Topbar title={patient.name} subtitle={patient.condition} />
      <main className="flex-1 px-6 py-6">
        <button
          onClick={() => navigate("/doctor/patients")}
          className="mb-4 flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900"
        >
          <ArrowLeft size={15} /> Patients
        </button>

        <div className="flex flex-col gap-4 rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={patient.name} initials={patient.avatarInitials} size="lg" />
            <div>
              <h1 className="text-lg font-semibold text-ink-900">{patient.name}</h1>
              <p className="text-sm text-ink-500">
                {patient.age ? `${patient.age} years` : "Age N/A"}
                {patient.condition ? ` · ${patient.condition}` : ""}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <RiskBadge level={patient.riskLevel} />
                {patient.riskScore != null && (
                  <span className="text-xs text-ink-400">AI Score {patient.riskScore}</span>
                )}
              </div>
              <p className="mt-1 text-xs text-ink-300">
                Last check-in: {patient.lastCheckIn ? formatRelativeTime(patient.lastCheckIn) : "No check-ins yet"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" leftIcon={<Plus size={15} />} onClick={() => setMedModalOpen(true)}>
              Add Medication
            </Button>
            <Button variant="secondary" leftIcon={<FlaskConical size={15} />} onClick={() => setLabModalOpen(true)}>
              Order Lab Test
            </Button>
            <Button variant="secondary" leftIcon={<CalendarPlus size={15} />} onClick={() => setFollowUpOpen(true)}>
              Schedule Follow-up
            </Button>
          </div>
        </div>

        <div className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-ink-300/15">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                tab === t ? "border-brand-700 text-brand-800" : "border-transparent text-ink-500 hover:text-ink-800"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {actionError && (
            <div role="alert" className="mb-4 rounded-xl border border-risk-high/30 bg-risk-high-bg px-4 py-3 text-sm text-risk-high">
              {actionError}
            </div>
          )}

          {tab === "Appointments" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink-900">Patient Appointments</h2>
                <Button size="sm" leftIcon={<CalendarPlus size={14} />} onClick={() => setFollowUpOpen(true)}>
                  Schedule Follow-up
                </Button>
              </div>

              {apptError && (
                <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-4 py-3 text-sm text-risk-high">
                  {apptError}
                </div>
              )}

              {(() => {
                const patientAppts = [...appointments]
                  .filter((a) => String(a.patientId || a.patient) === String(effectiveId))
                  .sort((a, b) => new Date(b.scheduledAt || 0) - new Date(a.scheduledAt || 0));

                if (!patientAppts.length) {
                  return (
                    <EmptyState
                      title="No appointments recorded"
                      description="Appointments booked by reception or follow-ups scheduled here will appear."
                      action={
                        <Button size="sm" onClick={() => setFollowUpOpen(true)}>
                          Schedule Follow-up
                        </Button>
                      }
                    />
                  );
                }

                return (
                  <div className="space-y-3">
                    {patientAppts.map((a) => {
                      const st = String(a.status || "SCHEDULED").toUpperCase();
                      const canStart = ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "WAITING"].includes(st);
                      const canComplete = ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "WAITING", "WITH_DOCTOR"].includes(st);
                      const canCancel = !["COMPLETED", "CANCELLED", "REJECTED", "NO_SHOW"].includes(st);
                      const isBusy = apptBusyId === a.id;

                      return (
                        <div key={a.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-ink-900">
                                  {a.reason || "Clinical Consultation"}
                                </p>
                                <Badge
                                  tone={
                                    st === "COMPLETED"
                                      ? "success"
                                      : st === "CANCELLED" || st === "REJECTED"
                                      ? "error"
                                      : st === "WITH_DOCTOR"
                                      ? "brand"
                                      : "warning"
                                  }
                                  size="sm"
                                >
                                  {st.replace(/_/g, " ")}
                                </Badge>
                                {a.queueNumber != null && (
                                  <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold text-white">
                                    Queue #{a.queueNumber}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-ink-500">
                                {a.scheduledAt ? `${formatDayLabel(a.scheduledAt)} · ${formatTime(a.scheduledAt)}` : "Date TBD"}
                                {a.doctorName ? ` · Dr. ${a.doctorName}` : ""}
                              </p>
                              {a.notes && <p className="mt-1 text-xs text-ink-600">{a.notes}</p>}
                            </div>
                          </div>

                          {(canStart || canComplete || canCancel) && (
                            <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-2.5">
                              {canStart && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  loading={isBusy}
                                  disabled={Boolean(apptBusyId)}
                                  onClick={() => handleAppointmentTransition(a.id, "WITH_DOCTOR")}
                                >
                                  Start Consultation
                                </Button>
                              )}
                              {canComplete && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  loading={isBusy}
                                  disabled={Boolean(apptBusyId)}
                                  onClick={() => handleAppointmentTransition(a.id, "COMPLETED")}
                                >
                                  Complete Consultation
                                </Button>
                              )}
                              {canCancel && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  loading={isBusy}
                                  disabled={Boolean(apptBusyId)}
                                  onClick={() => handleAppointmentTransition(a.id, "CANCELLED")}
                                >
                                  Cancel
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {tab === "Overview" && (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card lg:col-span-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-500">Current AI Assessment</h2>
                <div className="mt-4 flex items-start gap-5">
                  <RiskScore score={patient.riskScore} level={patient.riskLevel} size={84} />
                  <div className="flex-1">
                    <RiskBadge level={patient.riskLevel} />
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-300">Reason</p>
                    <p className="mt-1 text-sm text-ink-800">
                      {patient.reason || "No risk assessment recorded yet."}
                    </p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-300">Recommended Action</p>
                    <p className="mt-1 text-sm text-ink-800">
                      {patient.followUpAction || "Will appear after the next evaluated check-in."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-500">Medication Adherence</h2>
                <p className="mt-3 text-2xl font-bold text-ink-900">
                  {patient.medicationAdherencePct != null ? `${patient.medicationAdherencePct}%` : "No logs yet"}
                </p>
                <p className="text-xs text-ink-500">This week</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink-900/5">
                  <div
                    className="h-full rounded-full bg-brand-600"
                    style={{ width: `${patient.medicationAdherencePct ?? 0}%` }}
                  />
                </div>
              </div>

              {/* AI Clinical Brief & History Summary */}
              <div className="lg:col-span-3">
                <AIHistorySummaryCard summary={aiSummary} loading={summaryLoading} />
              </div>

              <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card lg:col-span-2">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Recent Check-ins</h2>
                {checkins.length ? (
                  <div className="space-y-3">
                    {checkins.slice(0, 3).map((c) => (
                      <CheckinSummary key={c.id} checkin={c} />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No check-ins yet" description="They will appear here once the patient checks in." />
                )}
              </div>

              <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Medical Summary</h2>
                <dl className="space-y-2.5 text-sm">
                  <div>
                    <dt className="text-xs text-ink-400">Diagnosis</dt>
                    <dd className="text-ink-800">{patient.diagnosis || "None documented"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-400">Allergies</dt>
                    <dd className="text-ink-800">{patient.allergies || "None documented"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-400">Caretaker</dt>
                    <dd className="text-ink-800">
                      {[patient.caretaker?.name, patient.caretaker?.relationship, patient.caretaker?.phone]
                        .filter(Boolean)
                        .join(" · ") || "Not added"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {tab === "History" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink-900">Longitudinal Clinical History</h2>
                  <p className="text-xs text-ink-500">
                    Chronological timeline of past visits, diagnosing doctors, and documented conditions.
                  </p>
                </div>
                <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setHistoryModalOpen(true)}>
                  Add Medical History
                </Button>
              </div>

              {medicalRecords.medical_history.length > 0 && (
                <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-500">
                    Structured Medical History ({medicalRecords.medical_history.length})
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {medicalRecords.medical_history.map((h) => (
                      <div key={h.id} className="rounded-xl border border-ink-100 bg-canvas-soft p-4 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-semibold text-ink-900">{h.diagnosis || "Medical Record"}</h4>
                          {h.recorded_at && (
                            <span className="text-ink-400">{new Date(h.recorded_at).toLocaleDateString()}</span>
                          )}
                        </div>
                        {h.treatment && <p className="text-ink-700"><strong>Treatment:</strong> {h.treatment}</p>}
                        {Array.isArray(h.symptoms) && h.symptoms.length > 0 && (
                          <p className="text-ink-700"><strong>Symptoms:</strong> {h.symptoms.join(", ")}</p>
                        )}
                        {Array.isArray(h.allergies) && h.allergies.length > 0 && (
                          <p className="text-ink-700"><strong>Allergies:</strong> {h.allergies.join(", ")}</p>
                        )}
                        {Array.isArray(h.surgery_history) && h.surgery_history.length > 0 && (
                          <p className="text-ink-700">
                            <strong>Surgeries:</strong>{" "}
                            {h.surgery_history.map((s) => (typeof s === "string" ? s : s.name || "")).filter(Boolean).join(", ")}
                          </p>
                        )}
                        {h.notes && <p className="text-ink-600">{h.notes}</p>}
                        <p className="text-ink-400 pt-1">
                          Recorded by: {h.recorded_by_name ? `Dr. ${h.recorded_by_name}` : "Clinician"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {historyLoading ? (
                <div className="flex justify-center p-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
                </div>
              ) : historyData && (historyData.visits?.length || historyData.conditions?.length) ? (
                <div className="space-y-8">
                  {historyData.conditions?.length > 0 && (
                    <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card">
                      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-ink-500">Documented Conditions</h3>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {historyData.conditions.map((cond) => (
                          <div key={cond.id} className="rounded-xl border border-ink-100 bg-canvas-soft p-4">
                            <div className="flex justify-between items-start mb-2">
                              <h4 className="font-semibold text-ink-900">{cond.diagnosis || "Undiagnosed condition"}</h4>
                              <span className="text-xs text-ink-500">{new Date(cond.recorded_at).toLocaleDateString()}</span>
                            </div>
                            <p className="text-sm text-ink-700 mb-2">{cond.notes || cond.treatment}</p>
                            <p className="text-xs text-ink-500 mt-2">Recorded by: {cond.recorded_by_name || "Unknown Doctor"}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {historyData.visits?.length > 0 && (
                    <div className="rounded-2xl border border-ink-300/15 bg-white p-6 shadow-card relative before:absolute before:inset-0 before:ml-[2.25rem] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-ink-200 before:to-transparent">
                      <h3 className="mb-6 text-sm font-semibold uppercase tracking-wide text-ink-500 relative z-10 bg-white inline-block pr-4">Visit Timeline</h3>
                      <div className="space-y-6">
                        {historyData.visits.map((visit) => (
                          <div key={visit.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                            <div className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-white bg-brand-500 text-white shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 shadow absolute left-2 md:left-1/2 -translate-x-1/2 z-10">
                              <span className="text-xs font-semibold">{new Date(visit.scheduled_at).getDate()}</span>
                            </div>
                            <div className="w-[calc(100%-3rem)] md:w-[calc(50%-2rem)] ml-auto md:ml-0 p-4 rounded-xl border border-ink-200 bg-white shadow-sm transition hover:shadow-md">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-brand-600">{new Date(visit.scheduled_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                <Badge variant={visit.status === 'completed' ? 'success' : 'neutral'} size="sm">{visit.status}</Badge>
                              </div>
                              <h4 className="font-semibold text-ink-900 mb-1">{visit.reason || "General Visit"}</h4>
                              <p className="text-sm text-ink-600 mb-3">{visit.notes}</p>
                              <div className="text-xs font-medium text-ink-500 bg-canvas-soft px-2 py-1 rounded inline-block">
                                Doctor: Dr. {visit.doctor_name || "Unknown"}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <EmptyState title="No history found" description="No visits or conditions have been recorded yet." />
              )}
            </div>
          )}

          {tab === "Cancer Info" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink-900">Oncology &amp; Cancer Diagnosis Records</h2>
                  <p className="text-xs text-ink-500">
                    Optional cancer staging, histopathology, biopsy, and tumour records for this patient.
                  </p>
                </div>
                <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setCancerModalOpen(true)}>
                  Add Cancer Diagnosis
                </Button>
              </div>
              {medicalRecords.cancer_diagnoses.length === 0 ? (
                <EmptyState
                  title="No cancer diagnosis recorded"
                  description="Cancer-specific fields are optional and only populated when applicable."
                  action={
                    <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setCancerModalOpen(true)}>
                      Add Cancer Diagnosis
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {medicalRecords.cancer_diagnoses.map((c) => (
                    <div key={c.id} className="rounded-2xl border border-ink-300/15 bg-white p-5 shadow-card space-y-2 text-xs">
                      <h3 className="text-sm font-bold text-ink-900">{c.cancer_type || "Oncology Record"}</h3>
                      <div className="grid grid-cols-2 gap-2 text-ink-600">
                        {c.primary_location && <p><strong>Location:</strong> {c.primary_location}</p>}
                        {c.diagnosis_date && <p><strong>Diagnosis Date:</strong> {new Date(c.diagnosis_date).toLocaleDateString()}</p>}
                        {c.stage && <p><strong>Stage:</strong> {c.stage}</p>}
                        {c.grade && <p><strong>Grade:</strong> {c.grade}</p>}
                        {c.tumour_size && <p><strong>Tumour Size:</strong> {c.tumour_size}</p>}
                        {c.treatment_intent && <p><strong>Intent:</strong> {c.treatment_intent}</p>}
                      </div>
                      {c.histopathology && <p className="text-ink-700 pt-1"><strong>Histopathology:</strong> {c.histopathology}</p>}
                      {c.biopsy_findings && <p className="text-ink-700"><strong>Biopsy:</strong> {c.biopsy_findings}</p>}
                      {c.has_metastasis && (
                        <p className="text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg">
                          <strong>Metastasis:</strong>{" "}
                          {Array.isArray(c.metastasis_sites) && c.metastasis_sites.length > 0
                            ? c.metastasis_sites.join(", ")
                            : "Present"}
                        </p>
                      )}
                      {c.recorded_by_name && (
                        <p className="text-ink-400">Recorded by: Dr. {c.recorded_by_name}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "Genetic Tests" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink-900">Genetic &amp; Genomic Test Records</h2>
                  <p className="text-xs text-ink-500">
                    Germline and somatic variant findings linked to patient-uploaded genetic reports.
                  </p>
                </div>
                <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setGeneticModalOpen(true)}>
                  Add Genetic Test
                </Button>
              </div>
              {medicalRecords.genetic_tests.length === 0 ? (
                <EmptyState
                  title="No genetic test records"
                  description="Genetic testing details are optional and appear here when available."
                  action={
                    <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setGeneticModalOpen(true)}>
                      Add Genetic Test
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {medicalRecords.genetic_tests.map((g) => {
                    const linkedDoc = g.source_document
                      ? documents.find((d) => String(d.id) === String(g.source_document))
                      : null;
                    return (
                    <div key={g.id} className="rounded-2xl border border-ink-300/15 bg-white p-5 shadow-card space-y-2 text-xs">
                      <h3 className="text-sm font-bold text-ink-900">
                        {g.test_name} {g.gene_name ? `(${g.gene_name})` : ""}
                      </h3>
                      <div className="grid grid-cols-2 gap-2 text-ink-600">
                        {g.genetic_variant && <p><strong>Variant:</strong> {g.genetic_variant}</p>}
                        {g.germline_somatic && <p><strong>Classification:</strong> {g.germline_somatic}</p>}
                        {g.variant_classification && <p><strong>Pathogenicity:</strong> {g.variant_classification}</p>}
                        {g.testing_date && <p><strong>Test Date:</strong> {new Date(g.testing_date).toLocaleDateString()}</p>}
                      </div>
                      {g.test_result && <p className="text-ink-700 pt-1"><strong>Result:</strong> {g.test_result}</p>}
                      {linkedDoc && (
                        <p className="text-brand-700">
                          <strong>Source Report:</strong> {linkedDoc.title}
                        </p>
                      )}
                      {g.recorded_by_name && (
                        <p className="text-ink-400">Recorded by: Dr. {g.recorded_by_name}</p>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "AI Copilot" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 to-indigo-50/60 p-5 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-ink-900">Dedicated AI Clinical Copilot Workspace</h2>
                    <p className="text-xs text-ink-600">
                      Chat with the patient's record in natural language. The Gemini engine autonomously queries live vitals, OCR prescriptions, lab results, and adherence metrics.
                    </p>
                  </div>
                </div>
              </div>
              <DoctorAgentChat patientId={patient.id} patientName={patient.name} />
            </div>
          )}

          {tab === "Documents" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-ink-900">Patient Clinical Documents &amp; Lab Reports</h2>
                  <p className="text-xs text-ink-500">
                    Patient-uploaded diagnostic files, prescriptions, and reports parsed with OCR for your review and verification.
                  </p>
                </div>
              </div>

              {docsLoading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="h-32 rounded-2xl bg-ink-100 animate-pulse" />
                  <div className="h-32 rounded-2xl bg-ink-100 animate-pulse" />
                </div>
              ) : documents.length ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {documents.map((doc) => {
                    const findings = doc.extracted_data?.clinical_findings || [];
                    const isCandidatePrescription =
                      doc.document_type === "PRESCRIPTION" ||
                      findings.some((f) => f.entity_type === "CANDIDATE_PRESCRIPTION");
                    const needsReview = doc.status === "REVIEW_REQUIRED" || (isCandidatePrescription && doc.status !== "VERIFIED");

                    return (
                      <div
                        key={doc.id}
                        className="rounded-2xl border border-ink-300/15 bg-white p-5 shadow-card space-y-3 flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <FileText size={18} className="text-brand-600 shrink-0" />
                              <h3 className="font-semibold text-sm text-ink-900">{doc.title}</h3>
                            </div>
                            <Badge
                              variant={
                                doc.status === "VERIFIED" || doc.status === "COMPLETED"
                                  ? "success"
                                  : doc.status === "REVIEW_REQUIRED"
                                  ? "warning"
                                  : "neutral"
                              }
                              size="sm"
                            >
                              {doc.status}
                            </Badge>
                          </div>

                          <p className="mt-1 text-xs text-ink-400">
                            {doc.document_type} · {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : ""}
                          </p>

                          {/* Extracted Findings Preview */}
                          {findings.length > 0 && (
                            <div className="mt-3 rounded-xl bg-canvas-soft/60 p-2.5 border border-ink-100 text-xs space-y-1">
                              <span className="font-semibold text-ink-500 text-[11px] uppercase tracking-wider">
                                Extracted Findings:
                              </span>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {findings.map((f, i) => (
                                  <span
                                    key={i}
                                    className="bg-white px-2 py-0.5 rounded border border-ink-200 text-ink-800 text-[11px] font-medium"
                                  >
                                    {f.entity_type === "BIOMARKER" && `${f.biomarker_name}: ${f.value} ${f.unit || ""}`}
                                    {f.entity_type === "CANDIDATE_PRESCRIPTION" && `Rx: ${f.drug_name} ${f.dosage || ""}`}
                                    {f.entity_type === "CLINICAL_NOTE" && f.text?.slice(0, 30)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="pt-2 border-t border-ink-100 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="primary"
                              className="text-xs"
                              onClick={() => setSummaryDoc(doc)}
                            >
                              <Sparkles size={13} className="mr-1 inline" />
                              View AI Summary
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="text-xs"
                              onClick={() => window.open(getDocumentViewUrl(doc.id), "_blank")}
                            >
                              <ExternalLink size={13} className="mr-1 inline" />
                              View Original Report
                            </Button>
                          </div>

                          {needsReview && (
                            <Button
                              size="sm"
                              className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
                              onClick={() => setVerifyPrescriptionDoc(doc)}
                            >
                              <ShieldCheck size={13} className="mr-1 inline" />
                              Review & Verify Rx
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="No clinical documents uploaded"
                  description="Documents uploaded by the patient (prescriptions, lab reports, scans, cancer/genetic reports) will appear here for review."
                />
              )}
            </div>
          )}

          {tab === "Check-ins" &&
            (checkins.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {checkins.map((c) => (
                  <CheckinSummary key={c.id} checkin={c} />
                ))}
              </div>
            ) : (
              <EmptyState title="No check-ins yet" description="Daily check-ins will appear here." />
            ))}

          {tab === "Medications" &&
            (medications.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {medications.map((m) => (
                  <MedicationCard
                    key={m.id}
                    medication={m}
                    readOnly={true}
                    onEdit={(med) => {
                      setEditingMedication(med);
                      setMedModalOpen(true);
                    }}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                title="No medications yet"
                description="Add a medication to get started."
                action={
                  <Button size="sm" onClick={() => setMedModalOpen(true)}>
                    Add Medication
                  </Button>
                }
              />
            ))}

          {tab === "Prescriptions" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-brand-200 shadow-sm">
                <div>
                  <h3 className="font-bold text-ink-900 flex items-center gap-2">
                    Verified Prescriptions &amp; Medication Orders
                    <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200">
                      Doctor-Verified Only
                    </span>
                  </h3>
                  <p className="text-xs text-ink-500 mt-0.5">
                    Prescriptions uploaded by the patient and verified in the Documents tab appear here as active orders.
                  </p>
                </div>
              </div>

              {prescriptions.length === 0 ? (
                <EmptyState
                  title="No verified prescriptions yet"
                  description="When the patient uploads a prescription, review and verify it in the Documents tab to activate medications."
                />
              ) : (
                prescriptions.map((p) => (
                  <div key={p.id} className="bg-white rounded-xl shadow-sm border border-brand-200 p-4">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-brand-800">Prescription Issued</h3>
                        {p.status && (
                          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            {p.status}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-ink-400">{new Date(p.date || p.created_at || Date.now()).toLocaleDateString()}</span>
                    </div>
                    <div className="space-y-2 mt-3">
                      {(p.medications || []).map((m, idx) => (
                        <div key={idx} className="bg-brand-50/70 p-3 rounded-lg border border-brand-100 flex justify-between items-center">
                          <div>
                            <p className="font-bold text-brand-900">{m.name} - {m.dosage}</p>
                            <p className="text-xs text-brand-700 mt-0.5">
                              {m.frequency} {m.duration ? `· ${m.duration}` : ""}
                            </p>
                          </div>
                          <span className="text-xs text-brand-700 bg-white/80 border border-brand-200 px-2 py-1 rounded font-medium">
                            {m.instructions || "No reminder schedule configured"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "Labs" && (
            <div className="space-y-4">
              {labs.length === 0 ? (
                <EmptyState
                  title="No lab results"
                  description="No lab results are available."
                  action={
                    <Button size="sm" onClick={() => setLabModalOpen(true)}>
                      Order Lab Test
                    </Button>
                  }
                />
              ) : (
                labs.map((res) => {
                  const result = res.result;
                  return (
                  <div key={res.id} className="bg-white rounded-xl shadow-sm border border-ink-200 p-5">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h3 className="font-bold text-ink-900">{res.test_name || res.testType || "Lab Test"}</h3>
                        <p className="text-xs text-ink-500">{new Date(res.created_at || res.date || Date.now()).toLocaleDateString()}</p>
                      </div>
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${res.status === 'completed' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                        {res.status === 'completed' ? 'Completed' : res.status || 'Pending'}
                      </span>
                    </div>
                    <div className="space-y-3 border-t border-ink-100 pt-4">
                      {result?.result_text && (
                        <div className="bg-canvas-soft p-3 rounded-lg border border-ink-100 text-sm text-ink-800 whitespace-pre-wrap">
                          {result.result_text}
                        </div>
                      )}
                      {result?.ai_status && (
                        <div className="flex justify-between items-center text-sm">
                          <span className="font-medium text-ink-700">AI reference-range read</span>
                          <div className="flex items-center gap-3">
                            <span className={`font-bold ${result.ai_status !== 'NORMAL' ? 'text-red-600' : 'text-ink-900'}`}>
                              {result.ai_numeric_value != null ? `${result.ai_numeric_value}${result.ai_unit}` : result.ai_status}
                            </span>
                            {result.ai_reference_range && (
                              <span className="text-xs text-ink-400 w-24 text-right">{result.ai_reference_range}</span>
                            )}
                          </div>
                        </div>
                      )}
                      {result?.ai_explanation && (
                        <div className="bg-brand-50 p-3 rounded-lg border border-brand-100 text-sm text-brand-800">
                          <strong>AI Summary:</strong> {result.ai_explanation}
                        </div>
                      )}
                      {result?.notes && (
                        <div className="text-xs text-ink-500">
                          <strong>Notes:</strong> {result.notes}
                        </div>
                      )}
                      {result && !result.reviewed_at && (
                        <div className="pt-1">
                          <Button size="sm" variant="secondary" onClick={() => handleReviewLabResult(result.id)}>
                            Mark Reviewed
                          </Button>
                        </div>
                      )}
                      {result?.reviewed_at && (
                        <div className="text-xs text-green-700 flex items-center gap-1">
                          <ShieldCheck size={12} /> Reviewed {new Date(result.reviewed_at).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          )}

        </div>
      </main>

      <MedicationFormModal
        open={medModalOpen}
        initialData={editingMedication}
        onClose={() => {
          setMedModalOpen(false);
          setEditingMedication(null);
        }}
        onSubmit={async (form) => {
          if (editingMedication) {
            await updateMedication(editingMedication.id, form);
          } else {
            await addMedication(patient.id, form);
          }
          fetchMedications();
          fetchPrescriptionsAndLabs();
          fetchSummary();
        }}
      />

      <LabOrderModal
        open={labModalOpen}
        onClose={() => setLabModalOpen(false)}
        onSubmit={handleOrderLab}
      />

      {verifyPrescriptionDoc && (
        <PrescriptionVerificationModal
          open={!!verifyPrescriptionDoc}
          onClose={() => setVerifyPrescriptionDoc(null)}
          document={verifyPrescriptionDoc}
          onVerified={handlePrescriptionVerified}
        />
      )}

      <MedicalHistoryFormModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        patientId={effectiveId}
        onSaved={() => {
          fetchMedicalRecords();
          fetchHistory();
        }}
      />

      <CancerDiagnosisFormModal
        open={cancerModalOpen}
        onClose={() => setCancerModalOpen(false)}
        patientId={effectiveId}
        onSaved={() => fetchMedicalRecords()}
      />

      <GeneticTestFormModal
        open={geneticModalOpen}
        onClose={() => setGeneticModalOpen(false)}
        patientId={effectiveId}
        patientDocuments={documents}
        onSaved={() => fetchMedicalRecords()}
      />

      <DocumentSummaryModal
        open={Boolean(summaryDoc)}
        onClose={() => {
          setSummaryDoc(null);
          fetchDocList();
        }}
        documentId={summaryDoc?.id}
        initialDocument={summaryDoc}
      />

      <Modal open={followUpOpen} onClose={() => setFollowUpOpen(false)} title="Schedule Follow-up">
        <form onSubmit={handleScheduleFollowUp} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Date"
              type="date"
              required
              value={followUpForm.date}
              onChange={(e) => setFollowUpForm((f) => ({ ...f, date: e.target.value }))}
            />
            <Input
              label="Time"
              type="time"
              value={followUpForm.time}
              onChange={(e) => setFollowUpForm((f) => ({ ...f, time: e.target.value }))}
            />
          </div>
          <Input
            label="Reason"
            placeholder="e.g. Post-op review"
            value={followUpForm.reason}
            onChange={(e) => setFollowUpForm((f) => ({ ...f, reason: e.target.value }))}
          />
          {followUpError && (
            <p className="rounded-lg border border-risk-high/30 bg-risk-high-bg px-3 py-2 text-sm text-risk-high">
              {followUpError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFollowUpOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={followUpSaving}>
              {followUpSaving ? "Scheduling…" : "Schedule"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

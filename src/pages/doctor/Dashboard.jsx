import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarCheck,
  Clock,
  Calendar,
  FileText,
  FlaskConical,
  Bell,
  ArrowRight,
  Play,
  CheckCircle2,
  UserCheck,
  AlertTriangle,
} from "lucide-react";
import Topbar from "../../components/layout/Topbar";
import AttentionCard from "../../components/healthcare/AttentionCard";
import InsightItem from "../../components/healthcare/InsightItem";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import ErrorState from "../../components/ui/ErrorState";
import Skeleton from "../../components/ui/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { getDocuments } from "../../api/documents.api";
import { getLabRequests } from "../../api/lab.api";
import { USE_MOCK } from "../../api/client";
import { formatDayLabel, formatTime, isSameLocalDay } from "../../utils/dateUtils";
import {
  categorizeDoctorAppointments,
  filterPendingPrescriptions,
  filterPendingLabResults,
  executeIndependentQueueFetch,
} from "./dashboardHelpers";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function apptStatusTone(status) {
  switch (status) {
    case "WITH_DOCTOR":
      return "brand";
    case "CHECKED_IN":
    case "WAITING":
      return "warning";
    case "CONFIRMED":
      return "success";
    case "COMPLETED":
      return "neutral";
    case "CANCELLED":
    case "REJECTED":
      return "error";
    default:
      return "info";
  }
}

export default function DoctorDashboard() {
  const { user } = useAuth();
  const {
    patients = [],
    alerts = [],
    appointments = [],
    loading,
    dataError,
    refreshData,
    updateAppointmentStatus,
  } = useData();
  const navigate = useNavigate();

  const [pendingDocs, setPendingDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(!USE_MOCK);
  const [docsError, setDocsError] = useState(null);
  const docsSeqRef = useRef(0);
  const docsInFlightRef = useRef(false);

  const [pendingLabs, setPendingLabs] = useState([]);
  const [labsLoading, setLabsLoading] = useState(!USE_MOCK);
  const [labsError, setLabsError] = useState(null);
  const labsSeqRef = useRef(0);
  const labsInFlightRef = useRef(false);

  const [apptBusyId, setApptBusyId] = useState(null);
  const [apptActionError, setApptActionError] = useState(null);

  const loadPrescriptionQueue = useCallback(async ({ skipIfInFlight = false } = {}) => {
    if (USE_MOCK) {
      setDocsLoading(false);
      return;
    }
    if (skipIfInFlight && docsInFlightRef.current) return;
    docsInFlightRef.current = true;
    try {
      await executeIndependentQueueFetch({
        fetcher: () => getDocuments(),
        filterFn: filterPendingPrescriptions,
        seqRef: docsSeqRef,
        setLoading: setDocsLoading,
        setError: setDocsError,
        setItems: setPendingDocs,
        fallbackError: "Could not load pending prescription verifications.",
      });
    } finally {
      docsInFlightRef.current = false;
    }
  }, []);

  const loadLabQueue = useCallback(async ({ skipIfInFlight = false } = {}) => {
    if (USE_MOCK) {
      setLabsLoading(false);
      return;
    }
    if (skipIfInFlight && labsInFlightRef.current) return;
    labsInFlightRef.current = true;
    try {
      await executeIndependentQueueFetch({
        fetcher: () => getLabRequests(),
        filterFn: filterPendingLabResults,
        seqRef: labsSeqRef,
        setLoading: setLabsLoading,
        setError: setLabsError,
        setItems: setPendingLabs,
        fallbackError: "Could not load lab results awaiting review.",
      });
    } finally {
      labsInFlightRef.current = false;
    }
  }, []);

  const loadClinicalQueues = useCallback(
    async (options = {}) => {
      await Promise.allSettled([
        loadPrescriptionQueue(options),
        loadLabQueue(options),
      ]);
    },
    [loadPrescriptionQueue, loadLabQueue]
  );

  useEffect(() => {
    loadClinicalQueues();
    const onFocus = () => {
      refreshData?.();
      loadClinicalQueues({ skipIfInFlight: true });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadClinicalQueues, refreshData]);

  async function handleApptTransition(e, apptId, nextStatus) {
    e.stopPropagation();
    if (apptBusyId) return;
    setApptBusyId(apptId);
    setApptActionError(null);
    try {
      await updateAppointmentStatus(apptId, nextStatus);
      await refreshData?.();
    } catch (err) {
      setApptActionError(err?.message || "Could not update appointment status.");
    } finally {
      setApptBusyId(null);
    }
  }

  const needingAttention = [...patients]
    .filter((p) => p.riskLevel === "MEDIUM" || p.riskLevel === "HIGH")
    .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0))
    .slice(0, 4);

  const {
    awaitingReceptionist,
    todaysConsultations,
    waitingOrInConsult,
    upcomingAppointments,
    completedToday,
  } = categorizeDoctorAppointments(appointments);

  const unresolvedAlerts = [...alerts]
    .filter((a) => a.status !== "RESOLVED" && a.rawStatus !== "resolved")
    .sort((a, b) => new Date(b.detectedAt) - new Date(a.detectedAt));

  const highPriorityAlerts = unresolvedAlerts
    .filter((a) => String(a.riskLevel || "").toUpperCase() === "HIGH")
    .slice(0, 4);

  const recentInsights = unresolvedAlerts
    .filter((a) => String(a.riskLevel || "").toUpperCase() !== "HIGH")
    .slice(0, 4);

  const stats = [
    { label: "Today's Consultations", value: todaysConsultations.length, icon: CalendarCheck },
    { label: "Waiting / In Consult", value: waitingOrInConsult.length, icon: UserCheck },
    { label: "Pending Clinical Reviews", value: pendingDocs.length + pendingLabs.length, icon: FileText },
    { label: "Open Alerts", value: unresolvedAlerts.length, icon: Bell },
  ];

  const renderAppointmentRow = (a) => {
    const targetPatientId = a.patientId || a.patient;
    const matchedPatient = targetPatientId
      ? patients.find((p) => String(p.id) === String(targetPatientId))
      : null;
    const patientDisplayName = a.patientName || a.patient_name || matchedPatient?.name || "Patient";
    const statusUpper = String(a.status || "SCHEDULED").toUpperCase();
    const isToday = a.scheduledAt && isSameLocalDay(a.scheduledAt);
    const canStart = ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "WAITING"].includes(statusUpper);
    const canComplete = ["WITH_DOCTOR", "CHECKED_IN", "WAITING", "CONFIRMED", "SCHEDULED"].includes(statusUpper);
    const isBusy = apptBusyId === a.id;

    return (
      <div
        key={a.id}
        onClick={() => targetPatientId && navigate(`/doctor/patients/${targetPatientId}?tab=Appointments`)}
        className="group cursor-pointer rounded-2xl border border-ink-100 bg-white p-4 shadow-card transition hover:border-brand-300 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isToday ? "bg-amber-100 text-amber-800" : "bg-brand-50 text-brand-700"
              }`}
            >
              <Calendar size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-ink-900">{patientDisplayName}</p>
                <Badge tone={apptStatusTone(statusUpper)} size="sm">
                  {statusUpper.replace(/_/g, " ")}
                </Badge>
                {a.queueNumber != null && (
                  <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold text-white">
                    Queue #{a.queueNumber}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-ink-500 mt-0.5">
                {a.reason || "Scheduled Consultation"}
              </p>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-xs font-semibold text-ink-700">{formatDayLabel(a.scheduledAt)}</p>
            <p className="text-xs text-ink-500 flex items-center justify-end gap-1 font-mono">
              <Clock size={11} /> {formatTime(a.scheduledAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-2.5">
          {canStart && statusUpper !== "WITH_DOCTOR" && (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Play size={12} />}
              loading={isBusy}
              disabled={Boolean(apptBusyId)}
              onClick={(e) => handleApptTransition(e, a.id, "WITH_DOCTOR")}
            >
              Start Consultation
            </Button>
          )}
          {canComplete && (
            <Button
              size="sm"
              variant="primary"
              leftIcon={<CheckCircle2 size={12} />}
              loading={isBusy}
              disabled={Boolean(apptBusyId)}
              onClick={(e) => handleApptTransition(e, a.id, "COMPLETED")}
            >
              Complete
            </Button>
          )}
          {targetPatientId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/doctor/patients/${targetPatientId}`);
              }}
            >
              View Patient
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Topbar
        title={`${greeting()}, ${user?.name?.split(" ")[0] || "Doctor"}`}
        subtitle="Clinical workspace: consultations, pending reviews, and patient alerts."
      />
      <main className="flex-1 space-y-8 px-6 py-6">
        {dataError && patients.length === 0 && (
          <ErrorState message={dataError} onRetry={refreshData} />
        )}

        {/* Today's Care Overview Stats */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-900">Today&apos;s Clinical Overview</h2>
            <button
              type="button"
              onClick={() => navigate("/doctor/patients")}
              className="text-sm font-medium text-brand-700 hover:underline flex items-center gap-1"
            >
              All Patients ({patients.length}) <ArrowRight size={14} />
            </button>
          </div>
          {loading && patients.length === 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map(({ label, value, icon: Icon }) => (
                <div key={label} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card">
                  <Icon size={16} className="text-brand-600" />
                  <p className="mt-2 text-xl font-bold text-ink-900">{value}</p>
                  <p className="text-xs text-ink-500">{label}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Priority 1: Needs Your Action */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">Priority 1</p>
              <h2 className="text-base font-semibold text-ink-900">Needs Your Action</h2>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Pending Prescription Verifications */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                  <FileText size={16} className="text-brand-700" />
                  Pending Prescription Verifications ({pendingDocs.length})
                </h3>
              </div>
              {docsLoading ? (
                <Skeleton className="h-28 w-full rounded-2xl" />
              ) : docsError ? (
                <ErrorState message={docsError} onRetry={() => loadPrescriptionQueue()} />
              ) : pendingDocs.length === 0 ? (
                <EmptyState
                  title="No prescriptions pending verification"
                  description="Uploaded patient prescriptions requiring review will appear here."
                />
              ) : (
                <div className="space-y-2.5">
                  {pendingDocs.slice(0, 5).map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-card"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-900">
                          {doc.patient_name || "Patient"} · {doc.title}
                        </p>
                        <p className="text-xs text-ink-500">
                          {doc.document_type?.replace(/_/g, " ")} · Uploaded{" "}
                          {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : "—"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/doctor/patients/${doc.patient}?tab=Documents`)}
                      >
                        Review Rx
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lab Results Awaiting Review */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                  <FlaskConical size={16} className="text-brand-700" />
                  Lab Results Awaiting Review ({pendingLabs.length})
                </h3>
              </div>
              {labsLoading ? (
                <Skeleton className="h-28 w-full rounded-2xl" />
              ) : labsError ? (
                <ErrorState message={labsError} onRetry={() => loadLabQueue()} />
              ) : pendingLabs.length === 0 ? (
                <EmptyState
                  title="No lab results awaiting review"
                  description="Completed lab results ready for doctor review and patient release will appear here."
                />
              ) : (
                <div className="space-y-2.5">
                  {pendingLabs.slice(0, 5).map((lab) => (
                    <div
                      key={lab.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-white p-4 shadow-card"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-900">
                          {lab.patient_name || "Patient"} · {lab.test_name}
                        </p>
                        <p className="text-xs text-ink-500">
                          Result available{" "}
                          {lab.result?.created_at ? new Date(lab.result.created_at).toLocaleDateString() : "—"} ·{" "}
                          <span className="font-medium text-amber-700">Unreviewed</span>
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/doctor/patients/${lab.patient}?tab=Labs`)}
                      >
                        Review Lab
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Unresolved High-Priority Alerts */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                <AlertTriangle size={16} className="text-risk-high" />
                Unresolved High-Priority Alerts ({highPriorityAlerts.length})
              </h3>
              <button
                type="button"
                onClick={() => navigate("/doctor/alerts")}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                Manage Alerts &rarr;
              </button>
            </div>
            {highPriorityAlerts.length > 0 ? (
              <div className="rounded-2xl border border-risk-high/20 bg-white p-5 shadow-card">
                {highPriorityAlerts.map((a, i) => (
                  <InsightItem
                    key={a.id}
                    alert={a}
                    isLast={i === highPriorityAlerts.length - 1}
                    onReview={() => navigate(`/doctor/patients/${a.patientId}`)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                title="No high-priority alerts"
                description="Critical unresolved clinical alerts requiring immediate review will appear here."
              />
            )}
          </div>
        </section>

        {apptActionError && (
          <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-4 py-3 text-sm text-risk-high">
            {apptActionError}
          </div>
        )}

        {/* Priority 2: Today's Schedule */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">Priority 2</p>
              <h2 className="text-base font-semibold text-ink-900">
                Today&apos;s Schedule ({todaysConsultations.length})
              </h2>
            </div>
            {waitingOrInConsult.length > 0 && (
              <Badge tone="warning" size="sm">
                {waitingOrInConsult.length} Waiting / In Consult
              </Badge>
            )}
          </div>

          {todaysConsultations.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">{todaysConsultations.map(renderAppointmentRow)}</div>
          ) : (
            <EmptyState
              title="No confirmed consultations today"
              description="Confirmed or checked-in consultations scheduled for today will appear here."
            />
          )}

          {completedToday.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">
                Completed Today ({completedToday.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {completedToday.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => (c.patientId || c.patient) && navigate(`/doctor/patients/${c.patientId || c.patient}?tab=Appointments`)}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-ink-100 bg-canvas-soft px-3.5 py-2 text-xs text-ink-600 hover:border-brand-200"
                  >
                    <span className="font-medium text-ink-800">{c.patientName || "Patient"}</span>
                    <span>Completed · {formatTime(c.scheduledAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Priority 3: Patient Overview */}
        <section className="space-y-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">Priority 3</p>
            <h2 className="text-base font-semibold text-ink-900">Patient Overview</h2>
          </div>

          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-ink-900">
                  Upcoming Confirmed Appointments ({upcomingAppointments.length})
                </h3>
                {upcomingAppointments.length ? (
                  <div className="space-y-3">{upcomingAppointments.map(renderAppointmentRow)}</div>
                ) : (
                  <EmptyState
                    title="No upcoming confirmed appointments"
                    description="Confirmed future appointments from reception or follow-ups will appear here."
                  />
                )}
              </div>

              {awaitingReceptionist.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-ink-200/70 bg-canvas-soft p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-600">
                      Awaiting Receptionist Confirmation ({awaitingReceptionist.length})
                    </h3>
                    <Badge tone="info" size="sm">Pending Front Desk</Badge>
                  </div>
                  <p className="text-xs text-ink-500">
                    Patient-requested appointments awaiting receptionist review. They move to your confirmed schedule once approved.
                  </p>
                  <div className="space-y-2">
                    {awaitingReceptionist.slice(0, 4).map((req) => {
                      const targetPatientId = req.patientId || req.patient;
                      const matchedPatient = targetPatientId
                        ? patients.find((p) => String(p.id) === String(targetPatientId))
                        : null;
                      const patientDisplayName = req.patientName || req.patient_name || matchedPatient?.name || "Patient";
                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink-900">{patientDisplayName}</p>
                            <p className="truncate text-ink-500">
                              {formatDayLabel(req.scheduledAt)} · {formatTime(req.scheduledAt)} · {req.reason || "Consultation request"}
                            </p>
                          </div>
                          {targetPatientId && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => navigate(`/doctor/patients/${targetPatientId}`)}
                            >
                              View Patient
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-6">
              {needingAttention.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                      <span className="flex h-2 w-2 rounded-full bg-red-500" />
                      Patients Needing Attention ({needingAttention.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => navigate("/doctor/patients")}
                      className="text-xs font-semibold text-brand-700 hover:underline"
                    >
                      View all &rarr;
                    </button>
                  </div>
                  <div className="space-y-3">
                    {needingAttention.map((p) => (
                      <AttentionCard key={p.id} patient={p} onReview={() => navigate(`/doctor/patients/${p.id}`)} />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink-900">
                    Recent Clinical Insights ({recentInsights.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate("/doctor/alerts")}
                    className="text-xs font-semibold text-brand-700 hover:underline"
                  >
                    All Alerts &rarr;
                  </button>
                </div>
                {recentInsights.length ? (
                  <div className="rounded-2xl border border-ink-300/15 bg-white p-5 shadow-card">
                    {recentInsights.map((a, i) => (
                      <InsightItem
                        key={a.id}
                        alert={a}
                        isLast={i === recentInsights.length - 1}
                        onReview={() => navigate(`/doctor/patients/${a.patientId}`)}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="No recent clinical insights"
                    description="Medium and low priority clinical insights will appear here."
                  />
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

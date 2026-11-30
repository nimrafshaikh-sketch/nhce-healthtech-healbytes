import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import Topbar from "../../components/layout/Topbar";
import AlertCard from "../../components/healthcare/AlertCard";
import EmptyState from "../../components/ui/EmptyState";
import ErrorState from "../../components/ui/ErrorState";
import Skeleton from "../../components/ui/Skeleton";
import { useData } from "../../context/DataContext";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "OPEN", label: "Open" },
  { key: "ACKNOWLEDGED", label: "Acknowledged" },
  { key: "HIGH", label: "High Risk" },
  { key: "MEDIUM", label: "Medium Risk" },
  { key: "RESOLVED", label: "Resolved" },
];

export default function Alerts() {
  const { alerts, loading, dataError, acknowledgeAlert, resolveAlert, refreshData } = useData();
  const navigate = useNavigate();
  const [filter, setFilter] = useState("ALL");
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    const onFocus = () => refreshData?.();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshData]);

  async function handleAcknowledge(alertId) {
    if (busyId) return;
    setBusyId(alertId);
    setActionError(null);
    try {
      await acknowledgeAlert(alertId);
      await refreshData?.();
    } catch (err) {
      setActionError(err?.message || "Could not acknowledge this alert.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolve(alertId) {
    if (busyId) return;
    setBusyId(alertId);
    setActionError(null);
    try {
      await resolveAlert(alertId);
      await refreshData?.();
    } catch (err) {
      setActionError(err?.message || "Could not resolve this alert.");
    } finally {
      setBusyId(null);
    }
  }

  const filtered = alerts
    .filter((a) => {
      const resolved = a.status === "RESOLVED" || a.rawStatus === "resolved";
      const acknowledged = !resolved && a.rawStatus === "acknowledged";
      if (filter === "ALL") return true;
      if (filter === "RESOLVED") return resolved;
      if (filter === "OPEN") return !resolved && !acknowledged;
      if (filter === "ACKNOWLEDGED") return acknowledged;
      return a.riskLevel === filter && !resolved;
    })
    .sort((a, b) => new Date(b.detectedAt) - new Date(a.detectedAt));

  return (
    <>
      <Topbar title="Alerts" subtitle="AI-detected health risks requiring attention." />
      <main className="flex-1 px-6 py-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                filter === f.key
                  ? "bg-brand-700 text-white"
                  : "border border-ink-300/25 bg-white text-ink-600 hover:bg-canvas-soft"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {actionError && (
          <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-4 py-3 text-sm text-risk-high">
            {actionError}
          </div>
        )}

        {loading && alerts.length === 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
          </div>
        ) : dataError && alerts.length === 0 ? (
          <ErrorState message={dataError} onRetry={refreshData} />
        ) : filtered.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((a) => (
              <AlertCard
                key={a.id}
                alert={a}
                busy={busyId === a.id}
                onReview={() => navigate(`/doctor/patients/${a.patientId}`)}
                onAcknowledge={() => handleAcknowledge(a.id)}
                onResolve={() => handleResolve(a.id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState icon={ShieldCheck} title="No alerts right now" description="All your patients are currently stable." />
        )}
      </main>
    </>
  );
}

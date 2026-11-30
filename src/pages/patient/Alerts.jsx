import React, { useState, useEffect, useCallback } from "react";
import { ShieldCheck, CheckCircle2, Clock, AlertCircle } from "lucide-react";
import RiskBadge from "../../components/healthcare/RiskBadge";
import Badge from "../../components/ui/Badge";
import EmptyState from "../../components/ui/EmptyState";
import ErrorState from "../../components/ui/ErrorState";
import Skeleton from "../../components/ui/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { getAlerts } from "../../api/alerts.api";
import { USE_MOCK } from "../../api/client";
import { formatDayLabel, formatRelativeTime } from "../../utils/dateUtils";

const STATUS_META = {
  open: { label: "Open", tone: "warning", icon: AlertCircle },
  acknowledged: { label: "Acknowledged by Doctor", tone: "info", icon: Clock },
  resolved: { label: "Resolved", tone: "success", icon: CheckCircle2 },
};

export default function PatientAlerts() {
  const { user } = useAuth();
  const { currentPatient, getAlertsForPatient } = useData();
  const patientId = currentPatient?.id ?? (USE_MOCK ? user?.id : null);

  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(!USE_MOCK);
  const [error, setError] = useState(null);

  const loadAlerts = useCallback(() => {
    if (USE_MOCK) {
      const mockList = [...getAlertsForPatient(patientId)].sort(
        (a, b) => new Date(b.detectedAt) - new Date(a.detectedAt)
      );
      setAlerts(mockList);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    getAlerts()
      .then((list) => {
        const sorted = (Array.isArray(list) ? list : []).sort(
          (a, b) => new Date(b.detectedAt) - new Date(a.detectedAt)
        );
        setAlerts(sorted);
      })
      .catch((err) => {
        console.error("Failed to load patient alerts:", err);
        setError(err?.message || "Could not load your alerts.");
      })
      .finally(() => setLoading(false));
  }, [patientId, getAlertsForPatient]);

  useEffect(() => {
    loadAlerts();
    const onFocus = () => loadAlerts();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadAlerts]);

  return (
    <div className="flex-1 px-5 pb-6 pt-8">
      <h1 className="text-lg font-semibold text-ink-900">Alerts</h1>
      <p className="mt-1 text-sm text-ink-500">Clinical alerts and follow-up updates for your care.</p>

      <div className="mt-6 space-y-3">
        {loading ? (
          <>
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </>
        ) : error ? (
          <ErrorState message={error} onRetry={loadAlerts} />
        ) : alerts.length ? (
          alerts.map((a) => {
            const rawStatus = a.rawStatus || (a.status === "RESOLVED" ? "resolved" : "open");
            const meta = STATUS_META[rawStatus] || STATUS_META.open;
            const StatusIcon = meta.icon;

            return (
              <div key={a.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RiskBadge level={a.riskLevel} size="sm" />
                    <Badge tone={meta.tone} size="sm" className="gap-1">
                      <StatusIcon size={11} />
                      {meta.label}
                    </Badge>
                  </div>
                  <span className="text-xs text-ink-400" title={a.detectedAt}>
                    {formatDayLabel(a.detectedAt)} · {formatRelativeTime(a.detectedAt)}
                  </span>
                </div>

                <p className="text-sm text-ink-800">{a.message || "Check-in alert raised for clinical review."}</p>

                {a.acknowledgedAt && (
                  <p className="text-[11px] text-ink-500">
                    Acknowledged {formatDayLabel(a.acknowledgedAt)}
                  </p>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState icon={ShieldCheck} title="No alerts right now" description="Everything looks stable." />
        )}
      </div>
    </div>
  );
}

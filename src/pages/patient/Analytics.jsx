import React, { useState, useEffect, useCallback } from "react";
import { CalendarDays, Pill, Activity, CheckCircle2 } from "lucide-react";
import HealthTrendCard from "../../components/healthcare/HealthTrendCard";
import Skeleton from "../../components/ui/Skeleton";
import ErrorState from "../../components/ui/ErrorState";
import EmptyState from "../../components/ui/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { getMyAnalytics } from "../../api/analytics.api";
import { USE_MOCK } from "../../api/client";

export default function PatientAnalytics() {
  const { user } = useAuth();
  const { currentPatient, getCheckinsForPatient } = useData();
  const patient = currentPatient || user || {};
  const patientId = currentPatient?.id ?? user?.patient_id ?? (USE_MOCK ? user?.id : null);
  const checkins = patientId ? getCheckinsForPatient(patientId) : [];

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(!USE_MOCK);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(() => {
    if (USE_MOCK) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    getMyAnalytics()
      .then((data) => setAnalytics(data))
      .catch((err) => {
        console.error("Failed to load patient analytics:", err);
        setError(err?.message || "Could not load your health insights.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAnalytics();
    const onFocus = () => loadAnalytics();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadAnalytics]);

  const latestRisk = checkins[0]?.riskLevel || patient.riskLevel || null;
  const direction = latestRisk === "MEDIUM" || latestRisk === "HIGH" ? "down" : "up";
  const trendLabel =
    latestRisk === "LOW"
      ? "Stable / Improving"
      : latestRisk === "MEDIUM"
      ? "Needs monitoring"
      : latestRisk === "HIGH"
      ? "Needs attention"
      : "Awaiting assessment";

  const last7 = analytics?.checkins?.last_7_days;
  const completedDays = last7?.completed_days ?? 0;
  const totalDays = last7?.total_days ?? 7;
  const consistencyPct = last7?.consistency_pct ?? 0;
  const dailyStatus = Array.isArray(last7?.daily_status) ? last7.daily_status : [];

  const adherence = analytics?.medications?.adherence;
  const hasAdherenceData = adherence?.status === "available" && adherence?.adherence_pct != null;
  const appointmentsStats = analytics?.appointments;
  const totalCheckins = analytics?.checkins?.total ?? checkins.length;

  return (
    <div className="flex-1 px-5 pb-6 pt-8 space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink-900">Insights</h1>
        <p className="mt-1 text-sm text-ink-500">Your health progress, medication adherence, and check-in consistency.</p>
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={loadAnalytics} />
      ) : !analytics && !USE_MOCK ? (
        <EmptyState
          icon={Activity}
          title="No analytics data available yet"
          description="Complete a daily check-in or log your medications to see your insights here."
        />
      ) : (
        <div className="space-y-3">
          <HealthTrendCard trend={trendLabel} direction={direction} />

          {/* 7-Day Check-in Consistency */}
          <div className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-400">
                Check-in Consistency (Last {totalDays} Days)
              </p>
              <span className="text-xs font-semibold text-brand-700">{consistencyPct}%</span>
            </div>

            <div className="flex items-baseline justify-between">
              <p className="text-lg font-semibold text-ink-900">
                {completedDays} of {totalDays} days
              </p>
              <span className="text-xs text-ink-500">{totalCheckins} total check-ins</span>
            </div>

            {dailyStatus.length > 0 && (
              <div className="grid grid-cols-7 gap-1.5 pt-1">
                {dailyStatus.map((d) => {
                  const dayLabel = new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
                  const riskTone =
                    !d.completed
                      ? "bg-ink-100 text-ink-400"
                      : d.risk_level === "high"
                      ? "bg-risk-high text-white"
                      : d.risk_level === "medium"
                      ? "bg-risk-medium text-white"
                      : "bg-risk-low text-white";
                  return (
                    <div key={d.date} className="flex flex-col items-center gap-1" title={`${d.date}: ${d.completed ? d.risk_level || "completed" : "no check-in"}`}>
                      <div className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold ${riskTone}`}>
                        {d.completed ? <CheckCircle2 size={13} /> : "·"}
                      </div>
                      <span className="text-[10px] text-ink-400">{dayLabel}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Medication Adherence */}
          <div className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-400">
                <Pill size={13} className="text-brand-700" /> Medication Adherence (Last {adherence?.period_days ?? 7} Days)
              </p>
              {analytics?.medications?.active_count != null && (
                <span className="text-xs text-ink-500">{analytics.medications.active_count} active</span>
              )}
            </div>

            {hasAdherenceData ? (
              <>
                <div className="flex items-baseline justify-between">
                  <p className="text-lg font-semibold text-ink-900">{adherence.adherence_pct}%</p>
                  <p className="text-xs text-ink-500">
                    {adherence.taken_doses} of {adherence.expected_doses} scheduled doses taken
                  </p>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, adherence.adherence_pct))}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-ink-500">
                Insufficient data — no scheduled medication doses in the last {adherence?.period_days ?? 7} days.
              </p>
            )}
          </div>

          {/* Appointment Statistics */}
          {appointmentsStats && (
            <div className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2.5">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-400">
                <CalendarDays size={13} className="text-brand-700" /> Appointments
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-canvas-soft py-2.5 px-2">
                  <p className="text-base font-semibold text-ink-900">{appointmentsStats.upcoming}</p>
                  <p className="text-[11px] text-ink-500">Upcoming</p>
                </div>
                <div className="rounded-xl bg-canvas-soft py-2.5 px-2">
                  <p className="text-base font-semibold text-ink-900">{appointmentsStats.completed}</p>
                  <p className="text-[11px] text-ink-500">Completed</p>
                </div>
                <div className="rounded-xl bg-canvas-soft py-2.5 px-2">
                  <p className="text-base font-semibold text-ink-900">{appointmentsStats.cancelled}</p>
                  <p className="text-[11px] text-ink-500">Cancelled</p>
                </div>
              </div>
            </div>
          )}

          {/* Recent Risk History */}
          <div className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-400">Recent Risk History</p>
            <div className="flex items-center gap-2">
              {checkins.length ? (
                [...checkins]
                  .slice(0, 7)
                  .reverse()
                  .map((c) => (
                    <span
                      key={c.id}
                      title={`${c.date}: ${c.riskLevel || "Pending"}`}
                      className={`h-3 w-3 rounded-full ${
                        c.riskLevel === "HIGH"
                          ? "bg-risk-high"
                          : c.riskLevel === "MEDIUM"
                          ? "bg-risk-medium"
                          : c.riskLevel === "LOW"
                          ? "bg-risk-low"
                          : "bg-ink-200"
                      }`}
                    />
                  ))
              ) : (
                <span className="text-sm text-ink-400">No check-ins yet</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

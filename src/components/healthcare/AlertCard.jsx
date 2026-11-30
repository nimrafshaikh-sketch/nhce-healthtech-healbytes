import React from "react";
import RiskBadge from "./RiskBadge";
import Badge from "../ui/Badge";
import Avatar from "../ui/Avatar";
import Button from "../ui/Button";
import { formatRelativeTime } from "../../utils/dateUtils";

export default function AlertCard({ alert, onReview, onAcknowledge, onResolve, busy = false }) {
  const resolved = alert.status === "RESOLVED" || alert.rawStatus === "resolved";
  const acknowledged = !resolved && alert.rawStatus === "acknowledged";
  const isOpen = !resolved && !acknowledged;

  return (
    <div
      className={`rounded-2xl border p-5 shadow-card ${
        resolved ? "border-ink-300/10 bg-canvas-soft/60" : "border-ink-300/15 bg-white"
      }`}
    >
      <div className="flex items-start gap-3">
        <Avatar name={alert.patientName} initials={alert.avatarInitials} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <RiskBadge level={alert.riskLevel} size="sm" />
            {resolved ? (
              <Badge tone="success" size="sm">Resolved</Badge>
            ) : acknowledged ? (
              <Badge tone="info" size="sm">Acknowledged</Badge>
            ) : (
              <Badge tone="warning" size="sm">Open</Badge>
            )}
          </div>
          <p className="mt-1.5 text-sm font-semibold text-ink-900">{alert.patientName}</p>
          <p className="mt-0.5 text-sm text-ink-600">{alert.message}</p>
          <p className="mt-2 text-xs text-ink-400">
            {alert.riskScore != null ? `AI Score ${alert.riskScore} · ` : ""}
            Detected {formatRelativeTime(alert.detectedAt)}
            {alert.acknowledgedAt ? ` · Acknowledged ${formatRelativeTime(alert.acknowledgedAt)}` : ""}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-300/10 pt-3">
        <Button size="sm" variant="secondary" onClick={onReview} disabled={busy}>
          Review Patient
        </Button>
        {isOpen && onAcknowledge && (
          <Button size="sm" variant="secondary" onClick={onAcknowledge} loading={busy} disabled={busy}>
            Acknowledge
          </Button>
        )}
        {!resolved && onResolve && (
          <Button size="sm" variant="ghost" onClick={onResolve} loading={busy} disabled={busy}>
            Mark Resolved
          </Button>
        )}
      </div>
    </div>
  );
}

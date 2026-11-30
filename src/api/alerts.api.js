import { apiFetch, USE_MOCK, mockDelay } from "./client.js";
import { ENDPOINTS } from "./endpoints.js";
import { getInitials } from "../services/mockService.js";

// GET /alerts/ (doctor-only, own patients) was defined in ENDPOINTS but
// never actually called from anywhere in the frontend - "Recent AI
// Insights" on the doctor dashboard and the whole doctor/patient Alerts
// pages only ever showed whatever was seeded into demoData or generated
// client-side during the current browser session (see context/DataContext.jsx
// submitCheckin), even against a real backend. This is the real fetch.
// Backend severity/status are lowercase and 3-state (open/acknowledged/
// resolved); the UI only distinguishes ACTIVE vs RESOLVED - both
// open+acknowledged map to ACTIVE. There's no numeric risk score on Alert
// itself (that lives on the originating DailyCheckin, not copied over), so
// riskScore is left null here rather than fabricated.
function normalizeAlert(raw) {
  const severityMap = { low: "LOW", medium: "MEDIUM", high: "HIGH" };
  return {
    id: raw.id,
    patientId: raw.patient,
    checkinId: raw.checkin ?? null,
    patientName: raw.patient_name || "Patient",
    avatarInitials: getInitials(raw.patient_name || ""),
    riskLevel: severityMap[raw.severity] || "LOW",
    riskScore: null,
    message: raw.reason || "",
    recipientRole: raw.recipient_role || "",
    detectedAt: raw.created_at,
    acknowledgedAt: raw.acknowledged_at || null,
    acknowledgedBy: raw.acknowledged_by ?? null,
    rawStatus: raw.status || "open",
    status: raw.status === "resolved" ? "RESOLVED" : "ACTIVE",
  };
}

export async function getAlerts() {
  if (USE_MOCK) {
    await mockDelay(200);
    return null; // caller keeps whatever's already in state (demo seed data)
  }
  const data = await apiFetch(ENDPOINTS.ALERTS);
  const list = Array.isArray(data) ? data : data.results || [];
  return list.map(normalizeAlert);
}

export async function acknowledgeAlert(alertId) {
  if (USE_MOCK) {
    await mockDelay(300);
    return { id: alertId, status: "acknowledged", acknowledged_at: new Date().toISOString() };
  }
  return apiFetch(ENDPOINTS.ALERT_ACKNOWLEDGE(alertId), { method: "POST" });
}

export async function resolveAlert(alertId) {
  if (USE_MOCK) {
    await mockDelay(300);
    return { id: alertId, status: "RESOLVED" };
  }
  // Was PUT - the backend view (AlertResolveView) only implements POST, so
  // this 405'd against the real backend every time.
  return apiFetch(ENDPOINTS.ALERT_RESOLVE(alertId), { method: "POST" });
}

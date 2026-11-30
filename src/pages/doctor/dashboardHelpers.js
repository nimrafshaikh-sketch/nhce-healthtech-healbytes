import { isSameLocalDay, parseDateInput } from "../../utils/dateUtils.js";

/**
 * Appointment statuses that represent confirmed/active clinical schedule items
 * for a doctor. Strictly excludes REQUESTED (awaiting receptionist review) and
 * terminal/inactive statuses.
 */
export const CONFIRMED_SCHEDULE_STATUSES = new Set([
  "SCHEDULED",
  "CONFIRMED",
  "CHECKED_IN",
  "WAITING",
  "WITH_DOCTOR",
]);

export const WAITING_APPT_STATUSES = new Set(["CHECKED_IN", "WAITING", "WITH_DOCTOR"]);

export const INACTIVE_APPT_STATUSES = new Set([
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
  "NO_SHOW",
]);

/**
 * Categorize doctor appointments into clinically accurate buckets:
 * - confirmedActive: SCHEDULED, CONFIRMED, CHECKED_IN, WAITING, WITH_DOCTOR
 * - todaysConsultations: confirmedActive scheduled for today's local date
 * - waitingOrInConsult: confirmedActive currently CHECKED_IN / WAITING / WITH_DOCTOR
 * - upcomingAppointments: confirmedActive strictly after end of today
 * - awaitingReceptionist: REQUESTED appointments not yet confirmed by reception
 * - completedToday: COMPLETED appointments scheduled for today
 */
export function categorizeDoctorAppointments(appointments = [], now = new Date()) {
  const list = Array.isArray(appointments) ? appointments : [];
  const refNow = parseDateInput(now) || new Date();
  const endOfToday = new Date(refNow);
  endOfToday.setHours(23, 59, 59, 999);

  const sorted = [...list]
    .filter((a) => a && a.scheduledAt && parseDateInput(a.scheduledAt))
    .sort((a, b) => parseDateInput(a.scheduledAt) - parseDateInput(b.scheduledAt));

  const confirmedActive = sorted.filter((a) =>
    CONFIRMED_SCHEDULE_STATUSES.has(String(a.status || "").toUpperCase())
  );

  const awaitingReceptionist = sorted.filter(
    (a) => String(a.status || "").toUpperCase() === "REQUESTED"
  );

  const todaysConsultations = confirmedActive.filter((a) =>
    isSameLocalDay(a.scheduledAt, refNow)
  );

  const waitingOrInConsult = confirmedActive.filter((a) =>
    WAITING_APPT_STATUSES.has(String(a.status || "").toUpperCase())
  );

  const upcomingAppointments = confirmedActive
    .filter((a) => parseDateInput(a.scheduledAt) > endOfToday)
    .slice(0, 6);

  const completedToday = sorted
    .filter(
      (a) =>
        String(a.status || "").toUpperCase() === "COMPLETED" &&
        isSameLocalDay(a.scheduledAt, refNow)
    )
    .slice(0, 3);

  return {
    confirmedActive,
    awaitingReceptionist,
    todaysConsultations,
    waitingOrInConsult,
    upcomingAppointments,
    completedToday,
  };
}

/**
 * Match backend criteria for prescription documents pending doctor verification.
 */
export function filterPendingPrescriptions(docs) {
  if (!Array.isArray(docs)) return [];
  return docs.filter((d) => d && d.extraction_status === "review_required");
}

/**
 * Match backend criteria for completed lab orders with an unreviewed result.
 */
export function filterPendingLabResults(labs) {
  if (!Array.isArray(labs)) return [];
  return labs.filter(
    (l) => l && l.status === "completed" && Boolean(l.result) && !l.result.reviewed_at
  );
}

/**
 * Execute an independent queue fetch with race-condition protection and
 * stale-data clearing on failure.
 *
 * @param {object} params
 * @param {() => Promise<any[]>} params.fetcher
 * @param {(items: any[]) => any[]} params.filterFn
 * @param {{ current: number }} params.seqRef
 * @param {(loading: boolean) => void} params.setLoading
 * @param {(error: string | null) => void} params.setError
 * @param {(items: any[]) => void} params.setItems
 * @param {string} params.fallbackError
 */
export async function executeIndependentQueueFetch({
  fetcher,
  filterFn,
  seqRef,
  setLoading,
  setError,
  setItems,
  fallbackError,
}) {
  const requestId = ++seqRef.current;
  setLoading(true);
  setError(null);

  try {
    const raw = await fetcher();
    if (seqRef.current !== requestId) return { status: "stale" };
    const filtered = filterFn(Array.isArray(raw) ? raw : []);
    setItems(filtered);
    setError(null);
    return { status: "fulfilled", items: filtered };
  } catch (err) {
    if (seqRef.current !== requestId) return { status: "stale" };
    // Clear previous items so stale data is never shown as fresh after a failed refresh
    setItems([]);
    const message = err?.message || fallbackError;
    setError(message);
    return { status: "rejected", error: message };
  } finally {
    if (seqRef.current === requestId) {
      setLoading(false);
    }
  }
}

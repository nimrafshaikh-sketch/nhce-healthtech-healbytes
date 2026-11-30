import test from "node:test";
import assert from "node:assert/strict";

import {
  categorizeDoctorAppointments,
  filterPendingPrescriptions,
  filterPendingLabResults,
  executeIndependentQueueFetch,
} from "../../pages/doctor/dashboardHelpers.js";

const REF_NOW = new Date(2026, 10, 30, 9, 0, 0); // 2026-11-30 09:00 local

test("REQUESTED appointments are excluded from confirmed today and upcoming schedules", () => {
  const appointments = [
    { id: 1, status: "REQUESTED", scheduledAt: "2026-11-30T11:00:00" },
    { id: 2, status: "requested", scheduledAt: "2026-12-11T06:00:00" },
    { id: 3, status: "CONFIRMED", scheduledAt: "2026-11-30T10:30:00" },
    { id: 4, status: "SCHEDULED", scheduledAt: "2026-12-05T14:00:00" },
  ];

  const result = categorizeDoctorAppointments(appointments, REF_NOW);

  assert.deepEqual(
    result.todaysConsultations.map((a) => a.id),
    [3]
  );
  assert.deepEqual(
    result.upcomingAppointments.map((a) => a.id),
    [4]
  );
  assert.deepEqual(
    result.awaitingReceptionist.map((a) => a.id),
    [1, 2]
  );
  assert.equal(result.waitingOrInConsult.length, 0);
});

test("Confirmed active statuses remain visible and inactive statuses are excluded", () => {
  const appointments = [
    { id: 10, status: "CHECKED_IN", scheduledAt: "2026-11-30T09:15:00" },
    { id: 11, status: "WAITING", scheduledAt: "2026-11-30T09:30:00" },
    { id: 12, status: "WITH_DOCTOR", scheduledAt: "2026-11-30T09:45:00" },
    { id: 13, status: "CONFIRMED", scheduledAt: "2026-12-02T10:00:00" },
    { id: 14, status: "COMPLETED", scheduledAt: "2026-11-30T08:00:00" },
    { id: 15, status: "CANCELLED", scheduledAt: "2026-11-30T12:00:00" },
    { id: 16, status: "REJECTED", scheduledAt: "2026-12-03T10:00:00" },
    { id: 17, status: "NO_SHOW", scheduledAt: "2026-12-04T10:00:00" },
  ];

  const result = categorizeDoctorAppointments(appointments, REF_NOW);

  assert.deepEqual(
    result.todaysConsultations.map((a) => a.id),
    [10, 11, 12]
  );
  assert.deepEqual(
    result.waitingOrInConsult.map((a) => a.id),
    [10, 11, 12]
  );
  assert.deepEqual(
    result.upcomingAppointments.map((a) => a.id),
    [13]
  );
  assert.deepEqual(
    result.completedToday.map((a) => a.id),
    [14]
  );
});

test("Prescription API failure does not hide successful lab data", async () => {
  const docsState = { items: [], loading: false, error: null, seq: { current: 0 } };
  const labsState = { items: [], loading: false, error: null, seq: { current: 0 } };

  await Promise.allSettled([
    executeIndependentQueueFetch({
      fetcher: async () => {
        throw new Error("Failed to fetch prescriptions");
      },
      filterFn: filterPendingPrescriptions,
      seqRef: docsState.seq,
      setLoading: (v) => { docsState.loading = v; },
      setError: (v) => { docsState.error = v; },
      setItems: (v) => { docsState.items = v; },
      fallbackError: "Fallback docs error",
    }),
    executeIndependentQueueFetch({
      fetcher: async () => [
        { id: 101, status: "completed", result: { id: 1, reviewed_at: null } },
        { id: 102, status: "completed", result: { id: 2, reviewed_at: "2026-11-30T08:00:00Z" } },
      ],
      filterFn: filterPendingLabResults,
      seqRef: labsState.seq,
      setLoading: (v) => { labsState.loading = v; },
      setError: (v) => { labsState.error = v; },
      setItems: (v) => { labsState.items = v; },
      fallbackError: "Fallback labs error",
    }),
  ]);

  assert.equal(docsState.error, "Failed to fetch prescriptions");
  assert.deepEqual(docsState.items, []);
  assert.equal(labsState.error, null);
  assert.deepEqual(labsState.items.map((l) => l.id), [101]);
});

test("Lab API failure does not hide successful prescription data and independent retry recovers", async () => {
  const docsState = { items: [], loading: false, error: null, seq: { current: 0 } };
  const labsState = { items: [{ id: 999 }], loading: false, error: null, seq: { current: 0 } };

  let labShouldFail = true;
  const runLabs = () =>
    executeIndependentQueueFetch({
      fetcher: async () => {
        if (labShouldFail) throw new Error("Failed to fetch labs");
        return [{ id: 201, status: "completed", result: { id: 5, reviewed_at: null } }];
      },
      filterFn: filterPendingLabResults,
      seqRef: labsState.seq,
      setLoading: (v) => { labsState.loading = v; },
      setError: (v) => { labsState.error = v; },
      setItems: (v) => { labsState.items = v; },
      fallbackError: "Fallback labs error",
    });

  await Promise.allSettled([
    executeIndependentQueueFetch({
      fetcher: async () => [
        { id: 1, extraction_status: "review_required" },
        { id: 2, extraction_status: "processed" },
      ],
      filterFn: filterPendingPrescriptions,
      seqRef: docsState.seq,
      setLoading: (v) => { docsState.loading = v; },
      setError: (v) => { docsState.error = v; },
      setItems: (v) => { docsState.items = v; },
      fallbackError: "Fallback docs error",
    }),
    runLabs(),
  ]);

  assert.equal(docsState.error, null);
  assert.deepEqual(docsState.items.map((d) => d.id), [1]);
  assert.equal(labsState.error, "Failed to fetch labs");
  // Stale items must be cleared on failed fetch
  assert.deepEqual(labsState.items, []);

  // Independent retry succeeds without touching docsState
  labShouldFail = false;
  await runLabs();
  assert.equal(labsState.error, null);
  assert.deepEqual(labsState.items.map((l) => l.id), [201]);
  assert.deepEqual(docsState.items.map((d) => d.id), [1]);
});

test("Empty queues yield empty arrays with no errors and stale responses are ignored", async () => {
  const state = { items: [], loading: false, error: null, seq: { current: 0 } };

  const slowPromise = executeIndependentQueueFetch({
    fetcher: () =>
      new Promise((resolve) =>
        setTimeout(() => resolve([{ id: 50, extraction_status: "review_required" }]), 40)
      ),
    filterFn: filterPendingPrescriptions,
    seqRef: state.seq,
    setLoading: (v) => { state.loading = v; },
    setError: (v) => { state.error = v; },
    setItems: (v) => { state.items = v; },
    fallbackError: "Fallback",
  });

  const fastResult = await executeIndependentQueueFetch({
    fetcher: async () => [],
    filterFn: filterPendingPrescriptions,
    seqRef: state.seq,
    setLoading: (v) => { state.loading = v; },
    setError: (v) => { state.error = v; },
    setItems: (v) => { state.items = v; },
    fallbackError: "Fallback",
  });

  const slowResult = await slowPromise;

  assert.equal(fastResult.status, "fulfilled");
  assert.equal(slowResult.status, "stale");
  assert.deepEqual(state.items, []);
  assert.equal(state.error, null);
  assert.equal(state.loading, false);
});

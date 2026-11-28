import { apiFetch, USE_MOCK, mockDelay } from "./client.js";

export async function getPatientMedicalRecords(patientId) {
  if (USE_MOCK) {
    await mockDelay(250);
    return { medical_history: [], cancer_diagnoses: [], genetic_tests: [] };
  }
  return apiFetch(`/medical-history/patient/${patientId}/records/`);
}

export async function getMedicalHistory(patientId) {
  if (USE_MOCK) {
    await mockDelay(200);
    return [];
  }
  const qs = patientId ? `?patient=${patientId}` : "";
  const data = await apiFetch(`/medical-history/${qs}`);
  return Array.isArray(data) ? data : data.results || [];
}

export async function getCancerDiagnoses(patientId) {
  if (USE_MOCK) {
    await mockDelay(200);
    return [];
  }
  const qs = patientId ? `?patient=${patientId}` : "";
  const data = await apiFetch(`/medical-history/cancer/${qs}`);
  return Array.isArray(data) ? data : data.results || [];
}

export async function getGeneticTests(patientId) {
  if (USE_MOCK) {
    await mockDelay(200);
    return [];
  }
  const qs = patientId ? `?patient=${patientId}` : "";
  const data = await apiFetch(`/medical-history/genetic/${qs}`);
  return Array.isArray(data) ? data : data.results || [];
}

export async function getMedicationLogs(params = {}) {
  if (USE_MOCK) {
    await mockDelay(200);
    return [];
  }
  const qs = new URLSearchParams(params).toString();
  const data = await apiFetch(`/medications/logs/${qs ? `?${qs}` : ""}`);
  return Array.isArray(data) ? data : data.results || [];
}

export async function logMedicationDose(data) {
  if (USE_MOCK) {
    await mockDelay(200);
    return { id: Date.now(), ...data };
  }
  return apiFetch("/medications/logs/", {
    method: "POST",
    body: data,
  });
}


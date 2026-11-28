import { apiFetch, USE_MOCK, mockDelay } from "./client";

export async function searchPatients({ patientId, phone, name, dob, q }) {
  if (USE_MOCK) {
    await mockDelay(300);
    return [];
  }
  const params = new URLSearchParams();
  if (patientId) params.set("patient_id", String(patientId).trim());
  if (phone) params.set("phone_number", phone.trim());
  if (name && dob) {
    params.set("name", name.trim());
    params.set("date_of_birth", dob.trim());
  } else if (name) {
    params.set("full_name", name.trim());
  }
  return apiFetch(`/patients/search/?${params.toString()}`);
}

export async function createReceptionistPatient(data) {
  if (USE_MOCK) {
    await mockDelay(400);
    return { id: 99, ...data };
  }
  return apiFetch("/patients/", {
    method: "POST",
    body: {
      doctor: Number(data.doctor),
      full_name: data.full_name,
      date_of_birth: data.date_of_birth,
      gender: (data.gender || "other").toLowerCase(),
      phone_number: data.phone_number,
      address: data.address || "",
      caretaker_name: data.caretaker_name || "",
      caretaker_relationship: data.caretaker_relationship || "",
      caretaker_phone_number: data.caretaker_phone_number || "",
      caretaker_email: data.caretaker_email || "",
    },
  });
}

export async function getDoctorsList() {
  if (USE_MOCK) {
    await mockDelay(200);
    return [{ id: 1, first_name: "Sarah", last_name: "Chen", email: "doctor@healbytes.local", specialization: "Internal Medicine" }];
  }
  return apiFetch("/auth/doctors/");
}

export async function getReceptionistOverview() {
  if (USE_MOCK) {
    await mockDelay(200);
    return { todays_appointments: 0, patients_checked_in: 0, waiting_patients: 0, new_registrations_today: 0 };
  }
  return apiFetch("/appointments/receptionist-overview/");
}

export async function getAppointments(patientIdOrFilters = null) {
  if (USE_MOCK) {
    await mockDelay(300);
    return [];
  }
  if (!patientIdOrFilters) return apiFetch("/appointments/");
  if (typeof patientIdOrFilters === "object") {
    const params = new URLSearchParams();
    if (patientIdOrFilters.patient) params.set("patient", patientIdOrFilters.patient);
    if (patientIdOrFilters.doctor) params.set("doctor", patientIdOrFilters.doctor);
    if (patientIdOrFilters.status) params.set("status", patientIdOrFilters.status);
    if (patientIdOrFilters.date) params.set("date", patientIdOrFilters.date);
    if (patientIdOrFilters.today) params.set("today", "true");
    const qs = params.toString();
    return apiFetch(qs ? `/appointments/?${qs}` : "/appointments/");
  }
  return apiFetch(`/appointments/?patient=${patientIdOrFilters}`);
}

export async function bookAppointment({ patientId, doctorId, scheduledAt, reason, notes = "", durationMinutes = 30 }) {
  if (USE_MOCK) {
    await mockDelay(400);
    return { id: 101, patient: patientId, doctor: doctorId, scheduled_at: scheduledAt, reason, notes };
  }
  return apiFetch("/appointments/", {
    method: "POST",
    body: {
      patient: Number(patientId),
      doctor: Number(doctorId),
      scheduled_at: scheduledAt,
      duration_minutes: Number(durationMinutes),
      reason,
      notes,
    },
  });
}

export async function updateAppointment(appointmentId, payload) {
  if (USE_MOCK) {
    await mockDelay(300);
    return { id: appointmentId, ...payload };
  }
  return apiFetch(`/appointments/${appointmentId}/`, {
    method: "PATCH",
    body: payload,
  });
}

export async function checkInAppointment(appointmentId) {
  if (USE_MOCK) {
    await mockDelay(300);
    return { id: appointmentId, status: "waiting", queue_number: 1 };
  }
  return apiFetch(`/appointments/${appointmentId}/check-in/`, {
    method: "POST",
  });
}

export async function generatePatientInvitation(patientId) {
  if (USE_MOCK) {
    await mockDelay(400);
    return { code: "HB-7K29X", expires_at: null };
  }
  return apiFetch("/invitations/generate/", {
    method: "POST",
    body: { patient_id: Number(patientId) },
  });
}

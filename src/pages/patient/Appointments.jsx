import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  XCircle,
  Plus,
  Clock,
  RefreshCw,
} from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import Input from "../../components/ui/Input";
import Button from "../../components/ui/Button";
import {
  getMyAppointments,
  confirmAppointment,
  cancelAppointment,
  getAvailableDoctors,
  requestAppointment,
  requestReschedule,
} from "../../api/appointment.api";

const STATUS_TONE = {
  REQUESTED: "bg-sky-50 text-sky-700",
  SCHEDULED: "bg-amber-50 text-amber-700",
  CONFIRMED: "bg-risk-low-bg text-risk-low",
  CHECKED_IN: "bg-brand-50 text-brand-700",
  WAITING: "bg-indigo-50 text-indigo-700",
  WITH_DOCTOR: "bg-purple-50 text-purple-700",
  COMPLETED: "bg-ink-900/5 text-ink-500",
  CANCELLED: "bg-risk-high-bg text-risk-high",
  REJECTED: "bg-risk-high-bg text-risk-high",
  NO_SHOW: "bg-risk-high-bg text-risk-high",
};

export default function Appointments() {
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actioningId, setActioningId] = useState(null);

  // Request Appointment Modal
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestForm, setRequestForm] = useState({
    doctorId: "",
    scheduledAt: "",
    durationMinutes: 30,
    reason: "",
  });
  const [requestSaving, setRequestSaving] = useState(false);

  // Reschedule Modal
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [rescheduleSaving, setRescheduleSaving] = useState(false);

  function load() {
    setLoading(true);
    setError(null);
    getMyAppointments()
      .then((data) => setAppointments(data.sort((a, b) => (b.scheduledAt || 0) - (a.scheduledAt || 0))))
      .catch((err) => setError(err.message || "Could not load your appointments."))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    getAvailableDoctors()
      .then((list) => {
        setDoctors(list);
        if (list.length > 0) {
          setRequestForm((f) => ({ ...f, doctorId: String(list[0].id) }));
        }
      })
      .catch(() => {});
  }, []);

  async function handleConfirm(id) {
    setActioningId(id);
    try {
      await confirmAppointment(id);
      load();
    } catch (err) {
      setError(err.message || "Could not confirm this appointment.");
    } finally {
      setActioningId(null);
    }
  }

  async function handleCancel(id) {
    setActioningId(id);
    try {
      await cancelAppointment(id);
      load();
    } catch (err) {
      setError(err.message || "Could not cancel this appointment.");
    } finally {
      setActioningId(null);
    }
  }

  async function handleRequestSubmit(e) {
    e.preventDefault();
    setRequestSaving(true);
    setError(null);
    try {
      await requestAppointment(requestForm);
      setRequestOpen(false);
      setRequestForm((f) => ({ ...f, scheduledAt: "", reason: "" }));
      load();
    } catch (err) {
      setError(err.message || "Could not submit appointment request.");
    } finally {
      setRequestSaving(false);
    }
  }

  async function handleRescheduleSubmit(e) {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleAt) return;
    setRescheduleSaving(true);
    setError(null);
    try {
      await requestReschedule(rescheduleTarget.id, rescheduleAt);
      setRescheduleTarget(null);
      setRescheduleAt("");
      load();
    } catch (err) {
      setError(err.message || "Could not request reschedule.");
    } finally {
      setRescheduleSaving(false);
    }
  }

  return (
    <div className="flex-1 px-5 pb-8 pt-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back" className="rounded-full p-1.5 text-ink-500 hover:bg-canvas-soft">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-lg font-semibold text-ink-900">Appointments</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="rounded-full p-2 text-ink-500 hover:bg-white"
            aria-label="Refresh appointments"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
          <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setRequestOpen(true)}>
            Book Visit
          </Button>
        </div>
      </div>
      <p className="mb-5 text-sm text-ink-500">
        Request visits, view reception check-in status, and track your queue number.
      </p>

      {error && (
        <div className="mb-4 rounded-xl border border-risk-high/30 bg-risk-high-bg px-4 py-3 text-sm text-risk-high">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-500">Loading…</div>
      ) : appointments.length === 0 ? (
        <EmptyState
          title="No appointments yet"
          description="Request an appointment with your doctor and reception will confirm your slot."
          action={
            <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setRequestOpen(true)}>
              Request Appointment
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {appointments.map((appt) => {
            const isCheckedIn = ["CHECKED_IN", "WAITING", "WITH_DOCTOR"].includes(appt.status);
            return (
              <div key={appt.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas-soft text-ink-500">
                      <CalendarDays size={16} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink-900">{appt.doctorName || "Your doctor"}</p>
                      {appt.reason && <p className="text-xs text-ink-500">{appt.reason}</p>}
                      <p className="mt-1 text-xs text-ink-500">
                        {appt.scheduledAt
                          ? appt.scheduledAt.toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })
                          : appt.timeLabel || "Time TBD"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${STATUS_TONE[appt.status] || "bg-ink-900/5 text-ink-500"}`}>
                      {appt.status.replace(/_/g, " ")}
                    </span>
                    {appt.queueNumber != null && (
                      <span className="rounded-full bg-brand-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Queue #{appt.queueNumber}
                      </span>
                    )}
                  </div>
                </div>

                {/* Arrival & Check-In Coordination */}
                {isCheckedIn && (
                  <div className="rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-900 flex items-center gap-2">
                    <CheckCircle2 size={14} className="shrink-0 text-brand-700" />
                    <span>
                      Arrival confirmed by reception
                      {appt.queueNumber != null ? ` · Queue #${appt.queueNumber}` : ""}
                      {appt.status === "WITH_DOCTOR" ? " · Consultation in progress" : " · Please wait for your turn"}
                    </span>
                  </div>
                )}

                {["SCHEDULED", "CONFIRMED"].includes(appt.status) && (
                  <div className="rounded-xl bg-canvas-soft px-3 py-2 text-[11px] text-ink-600 flex items-center gap-2">
                    <Clock size={13} className="shrink-0 text-ink-400" />
                    <span>Please arrive 10 minutes early and check in at the Reception Desk to receive your queue number.</span>
                  </div>
                )}

                {/* Patient Actions */}
                {["REQUESTED", "SCHEDULED", "CONFIRMED"].includes(appt.status) && (
                  <div className="flex flex-wrap gap-2 border-t border-ink-300/10 pt-3">
                    {appt.status === "SCHEDULED" && (
                      <button
                        onClick={() => handleConfirm(appt.id)}
                        disabled={actioningId === appt.id}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 py-2 px-3 text-xs font-semibold text-white transition hover:bg-brand-800 disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} /> Confirm
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleTarget(appt);
                        setRescheduleAt(
                          appt.scheduledAt ? new Date(appt.scheduledAt.getTime() - appt.scheduledAt.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""
                        );
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-ink-300/25 py-2 px-3 text-xs font-semibold text-ink-700 transition hover:bg-canvas-soft"
                    >
                      Reschedule
                    </button>
                    <button
                      onClick={() => handleCancel(appt.id)}
                      disabled={actioningId === appt.id}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 py-2 px-3 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      <XCircle size={14} /> Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Request Appointment Modal */}
      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Request Appointment">
        <form onSubmit={handleRequestSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-700">Select Doctor</label>
            <select
              value={requestForm.doctorId}
              onChange={(e) => setRequestForm({ ...requestForm, doctorId: e.target.value })}
              required
              className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm text-ink-900 focus:border-brand-500 focus:outline-none"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  Dr. {d.first_name} {d.last_name} {d.specialization ? `(${d.specialization})` : ""}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Preferred Date & Time"
            type="datetime-local"
            value={requestForm.scheduledAt}
            onChange={(e) => setRequestForm({ ...requestForm, scheduledAt: e.target.value })}
            required
          />
          <Input
            label="Reason for Visit"
            placeholder="e.g. Follow-up review, lab discussion"
            value={requestForm.reason}
            onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRequestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={requestSaving}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>

      {/* Request Reschedule Modal */}
      <Modal
        open={!!rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        title="Request Reschedule"
      >
        <form onSubmit={handleRescheduleSubmit} className="space-y-4">
          <Input
            label="Preferred New Date & Time"
            type="datetime-local"
            value={rescheduleAt}
            onChange={(e) => setRescheduleAt(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={rescheduleSaving}>
              Send Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

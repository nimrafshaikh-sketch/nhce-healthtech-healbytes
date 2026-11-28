import React, { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send, Sparkles, ShieldAlert } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { apiFetch, USE_MOCK } from "../../api/client";

const SUGGESTED_QUESTIONS = [
  "How do I upload a prescription?",
  "What do my active medications do?",
  "How do I complete my daily check-in?",
];

export default function FloatingChatbot() {
  const { user } = useAuth();
  const { currentPatient } = useData();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Hi! I'm your HealBytes care assistant. I can help you navigate the app, explain your prescriptions or medical terms, and answer questions about appointments. Note: I cannot diagnose or prescribe.",
    },
  ]);
  const endRef = useRef(null);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  async function sendMessage(text) {
    const query = (text || input).trim();
    if (!query || sending) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: query }]);
    setSending(true);

    try {
      if (USE_MOCK) {
        await new Promise((r) => setTimeout(r, 400));
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: "You can upload prescriptions or medical reports from the 'Upload Medical Reports & Prescriptions' card on your Home screen. Once uploaded, your doctor will review and verify any extracted medications.",
          },
        ]);
        return;
      }

      const patientId = currentPatient?.id ?? user?.patient_id;
      const res = await apiFetch("/analytics/patient-assistant/", {
        method: "POST",
        body: { message: query, patient_id: patientId },
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: res.reply || res.response || res.answer || "I'm here to help with your HealBytes care portal." },
      ]);
    } catch {
      // Helpful local fallback if assistant endpoint is offline
      const lower = query.toLowerCase();
      let fallback = "I can help you navigate HealBytes, upload reports, track medications, or prepare for appointments. For medical advice, please contact your doctor.";
      if (lower.includes("upload") || lower.includes("prescription") || lower.includes("report")) {
        fallback = "To upload a prescription or report, tap 'Upload Medical Reports & Prescriptions' on your Home screen (or visit /patient/documents). Your doctor will review and approve extracted medicines before they appear in your active schedule.";
      } else if (lower.includes("check-in") || lower.includes("checkin")) {
        fallback = "Tap the 'Check-in' tab at the bottom to complete your daily symptom check-in step by step.";
      } else if (lower.includes("medicine") || lower.includes("medication") || lower.includes("dose")) {
        fallback = "Go to the 'Medicines' tab at the bottom to view doctor-verified prescriptions and mark doses as taken.";
      }
      setMessages((prev) => [...prev, { role: "assistant", text: fallback }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {/* Floating Chat Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open HealBytes Care Assistant"
          className="fixed bottom-20 right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg transition hover:bg-brand-800 hover:scale-105"
        >
          <MessageCircle size={22} />
        </button>
      )}

      {/* Compact Chat Overlay */}
      {open && (
        <div className="fixed bottom-20 right-4 z-50 flex h-[430px] w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-brand-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles size={16} />
              <div>
                <p className="text-sm font-semibold leading-tight">HealBytes Assistant</p>
                <p className="text-[10px] text-brand-100">Care navigation &amp; Rx guidance</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-brand-100 hover:bg-brand-600 hover:text-white"
              aria-label="Close chat"
            >
              <X size={16} />
            </button>
          </div>

          {/* Disclaimer */}
          <div className="flex items-center gap-1.5 border-b border-amber-100 bg-amber-50 px-3 py-1.5 text-[10px] text-amber-800">
            <ShieldAlert size={12} className="shrink-0" />
            <span>Informational only — does not diagnose or prescribe.</span>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 leading-relaxed ${
                    m.role === "user"
                      ? "bg-brand-700 text-white rounded-br-sm"
                      : "bg-canvas-soft text-ink-800 border border-ink-100 rounded-bl-sm"
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-canvas-soft px-3 py-2 text-ink-400">Thinking…</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick Suggestions */}
          {messages.length <= 2 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-ink-100 px-3 py-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="whitespace-nowrap rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10px] font-medium text-brand-800 hover:bg-brand-100"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-ink-200 p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question..."
              className="flex-1 rounded-xl border border-ink-200 px-3 py-1.5 text-xs text-ink-900 focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white disabled:opacity-40 hover:bg-brand-800"
              aria-label="Send message"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}


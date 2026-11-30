import React, { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send, Sparkles, ShieldAlert, RotateCcw } from "lucide-react";
import { apiFetch, USE_MOCK } from "../../api/client";

const SUGGESTED_QUESTIONS = [
  "What is my next appointment?",
  "What medicines should I take today?",
  "Have my reports been reviewed?",
  "Show my recent medical documents.",
  "What does my latest lab report say?",
  "Have I completed today's check-in?",
];

const INITIAL_ASSISTANT_MESSAGE = {
  role: "assistant",
  text: "Hi! I'm your HealBytes Care Assistant. I can answer questions using your HealBytes appointments, uploaded documents, prescriptions, lab results, check-ins, and alerts, or help you navigate the portal. Note: I cannot diagnose or prescribe.",
};

export default function FloatingChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [lastFailedQuery, setLastFailedQuery] = useState(null);
  const [messages, setMessages] = useState([INITIAL_ASSISTANT_MESSAGE]);
  const endRef = useRef(null);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, open]);

  async function sendMessage(text, { isRetry = false } = {}) {
    const query = (text ?? input).trim();
    if (!query || sending) return;
    if (query.length > 2000) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          isError: true,
          text: "Your message is too long (maximum 2,000 characters). Please shorten it and try again.",
        },
      ]);
      return;
    }

    if (!isRetry) {
      setInput("");
    }
    setLastFailedQuery(null);

    const historyForRequest = messages
      .slice(1) // skip static welcome message
      .filter((m) => !m.isError && m.text)
      .slice(-10)
      .map((m) => ({
        role: m.role === "user" ? "user" : "agent",
        text: m.text,
      }));

    if (!isRetry) {
      setMessages((prev) => [...prev, { role: "user", text: query }]);
    }
    setSending(true);

    try {
      if (USE_MOCK) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            isError: true,
            text: "Care Assistant is unavailable in offline mock mode. Connect to the HealBytes backend to ask questions about your records.",
          },
        ]);
        return;
      }

      const res = await apiFetch("/analytics/patient-assistant/", {
        method: "POST",
        body: {
          message: query,
          conversation_history: historyForRequest,
        },
      });

      const replyText = (res?.reply || "").trim();
      if (!replyText) {
        throw new Error("The Care Assistant returned an empty response.");
      }

      setMessages((prev) => [...prev, { role: "assistant", text: replyText }]);
    } catch (err) {
      setLastFailedQuery(query);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          isError: true,
          text:
            err?.message ||
            "The Care Assistant is temporarily unavailable. Please try again shortly.",
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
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

      {open && (
        <div
          role="dialog"
          aria-label="HealBytes Care Assistant"
          className="fixed bottom-20 right-4 z-50 flex h-[460px] max-h-[calc(100vh-7rem)] w-[350px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-2xl sm:w-[380px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-brand-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles size={16} />
              <div>
                <p className="text-sm font-semibold leading-tight">HealBytes Care Assistant</p>
                <p className="text-[10px] text-brand-100">Powered by your HealBytes records</p>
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

          {/* Safety Disclaimer */}
          <div className="flex items-center gap-1.5 border-b border-amber-100 bg-amber-50 px-3 py-1.5 text-[10px] text-amber-800">
            <ShieldAlert size={12} className="shrink-0" />
            <span>Informational only — does not diagnose, prescribe, or replace your doctor.</span>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] break-words whitespace-pre-wrap rounded-2xl px-3 py-2 leading-relaxed ${
                    m.role === "user"
                      ? "rounded-br-sm bg-brand-700 text-white"
                      : m.isError
                      ? "rounded-bl-sm border border-red-200 bg-red-50 text-red-800"
                      : "rounded-bl-sm border border-ink-100 bg-canvas-soft text-ink-800"
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}

            {lastFailedQuery && !sending && (
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => sendMessage(lastFailedQuery, { isRetry: true })}
                  className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                >
                  <RotateCcw size={11} /> Retry last question
                </button>
              </div>
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-ink-100 bg-canvas-soft px-3 py-2 text-ink-500">
                  Checking your records…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Suggested Starter Questions */}
          {messages.length <= 2 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-ink-100 px-3 py-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(q)}
                  className="whitespace-nowrap rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10px] font-medium text-brand-800 hover:bg-brand-100 disabled:opacity-50"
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
              placeholder="Ask about your appointments, meds, reports…"
              maxLength={2000}
              disabled={sending}
              className="flex-1 rounded-xl border border-ink-200 px-3 py-1.5 text-xs text-ink-900 focus:border-brand-500 focus:outline-none disabled:bg-canvas-soft"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-40"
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

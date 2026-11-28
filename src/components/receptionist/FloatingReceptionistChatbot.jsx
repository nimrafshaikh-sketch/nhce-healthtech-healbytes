import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import ReceptionistAgentChat from "./ReceptionistAgentChat";

export default function FloatingReceptionistChatbot() {
  const [open, setOpen] = useState(false);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Front-Desk AI Assistant"
          title="Front-Desk AI Assistant"
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-tr from-indigo-600 to-sky-600 text-white shadow-xl transition hover:scale-105 hover:shadow-2xl"
        >
          <Sparkles size={24} />
        </button>
      )}

      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-[430px] max-w-[calc(100vw-2rem)] shadow-2xl rounded-2xl">
          <ReceptionistAgentChat onClose={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}


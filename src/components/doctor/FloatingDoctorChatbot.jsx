import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { Sparkles, X } from "lucide-react";
import { useData } from "../../context/DataContext";
import DoctorAgentChat from "./DoctorAgentChat";

export default function FloatingDoctorChatbot() {
  const { id } = useParams();
  const { patients = [], getPatientById } = useData();
  const [open, setOpen] = useState(false);

  const activePatient = id && id !== "undefined" ? getPatientById(id) : null;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open AI Clinical Copilot"
          title="AI Clinical Copilot"
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-tr from-brand-700 via-indigo-600 to-purple-600 text-white shadow-xl transition hover:scale-105 hover:shadow-2xl"
        >
          <Sparkles size={24} />
        </button>
      )}

      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-[430px] max-w-[calc(100vw-2rem)] shadow-2xl rounded-2xl">
          <DoctorAgentChat
            patientId={activePatient?.id || (id && id !== "undefined" ? id : undefined)}
            patientName={activePatient?.name}
            patients={patients}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </>
  );
}


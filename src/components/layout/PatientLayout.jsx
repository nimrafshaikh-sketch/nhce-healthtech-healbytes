import React from "react";
import { Outlet } from "react-router-dom";
import PatientBottomNav from "./PatientBottomNav";
import FloatingChatbot from "../patient/FloatingChatbot";

export default function PatientLayout() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col bg-canvas pb-24">
      <Outlet />
      <FloatingChatbot />
      <PatientBottomNav />
    </div>
  );
}

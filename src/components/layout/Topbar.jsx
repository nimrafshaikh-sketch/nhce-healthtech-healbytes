import React, { useState, useEffect, useRef } from "react";
import { Search, X, ArrowRight } from "lucide-react";
import Avatar from "../ui/Avatar";
import RiskBadge from "../healthcare/RiskBadge";
import NotificationBell from "./NotificationBell";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { searchMyPatients } from "../../api/patients.api";
import { USE_MOCK } from "../../api/client";
import { useNavigate } from "react-router-dom";

export default function Topbar({ title, subtitle, searchValue, onSearchChange }) {
  const { user } = useAuth();
  const { patients = [] } = useData();
  const navigate = useNavigate();
  const [localQuery, setLocalQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [remoteMatches, setRemoteMatches] = useState(null);
  const containerRef = useRef(null);

  const isControlled = typeof onSearchChange === "function";
  const value = isControlled ? (searchValue ?? "") : localQuery;

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live debounced search-engine query when not controlled by Patients.jsx
  useEffect(() => {
    if (isControlled || USE_MOCK) {
      setRemoteMatches(null);
      return;
    }
    const q = localQuery.trim();
    if (!q) {
      setRemoteMatches(null);
      return;
    }
    const timer = setTimeout(() => {
      searchMyPatients(q)
        .then((res) => setRemoteMatches(Array.isArray(res) ? res : []))
        .catch(() => setRemoteMatches(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [localQuery, isControlled]);

  const trimmed = value.trim().toLowerCase();
  const localMatches = trimmed
    ? patients.filter(
        (p) =>
          (p.name || "").toLowerCase().includes(trimmed) ||
          (p.phone || "").toLowerCase().includes(trimmed) ||
          (p.condition || "").toLowerCase().includes(trimmed)
      )
    : [];
  const suggestions = !isControlled && trimmed ? (remoteMatches ?? localMatches).slice(0, 6) : [];

  function handleChange(e) {
    const val = e.target.value;
    if (isControlled) {
      onSearchChange(val);
    } else {
      setLocalQuery(val);
      setDropdownOpen(true);
    }
  }

  function handleKeyDown(e) {
    if (!isControlled && e.key === "Enter") {
      setDropdownOpen(false);
      if (suggestions.length === 1) {
        navigate(`/doctor/patients/${suggestions[0].id}`);
      } else {
        const q = localQuery.trim();
        navigate(q ? `/doctor/patients?q=${encodeURIComponent(q)}` : "/doctor/patients");
      }
    }
  }

  function handleClear() {
    if (isControlled) {
      onSearchChange("");
    } else {
      setLocalQuery("");
      setRemoteMatches(null);
      setDropdownOpen(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-ink-300/15 bg-canvas/90 px-6 py-4 backdrop-blur">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold text-ink-900">{title}</h1>
        {subtitle && <p className="truncate text-sm text-ink-500">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <div ref={containerRef} className="relative hidden md:flex items-center">
          <Search size={15} className="pointer-events-none absolute left-3 text-ink-400" />
          <input
            type="text"
            value={value}
            onChange={handleChange}
            onFocus={() => !isControlled && localQuery.trim() && setDropdownOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder="Search patients…"
            className="w-56 lg:w-72 rounded-xl border border-ink-300/25 bg-white py-2 pl-9 pr-8 text-sm text-ink-800 placeholder:text-ink-400 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
          {value && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="absolute right-2.5 text-ink-400 hover:text-ink-700"
            >
              <X size={14} />
            </button>
          )}

          {/* Live Search-Engine Dropdown */}
          {dropdownOpen && !isControlled && trimmed && (
            <div className="absolute left-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xl">
              {suggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-ink-500">No patients matching &quot;{value}&quot;</div>
              ) : (
                <div className="divide-y divide-ink-100">
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        setLocalQuery("");
                        navigate(`/doctor/patients/${p.id}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-canvas-soft"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink-900">{p.name}</p>
                        <p className="truncate text-xs text-ink-400">
                          {[p.phone, p.condition].filter(Boolean).join(" · ") || "Patient"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <RiskBadge level={p.riskLevel} size="sm" />
                        <ArrowRight size={13} className="text-ink-300" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  navigate(`/doctor/patients?q=${encodeURIComponent(value.trim())}`);
                }}
                className="flex w-full items-center justify-between border-t border-ink-100 bg-canvas-soft px-4 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
              >
                <span>See all results for &quot;{value.trim()}&quot;</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
        <NotificationBell />
        <Avatar name={user?.name} initials={user?.avatarInitials} />
      </div>
    </header>
  );
}

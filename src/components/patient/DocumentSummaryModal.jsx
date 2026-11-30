import React, { useEffect, useState, useCallback } from "react";
import {
  FileText,
  ExternalLink,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  Pill,
  FlaskConical,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import Skeleton from "../ui/Skeleton";
import ErrorState from "../ui/ErrorState";
import { getDocumentDetail, getDocumentViewUrl, generateDocumentAISummary } from "../../api/documents.api";

export const DOCUMENT_TYPE_LABELS = {
  PRESCRIPTION: "Prescription",
  LAB_REPORT: "Lab Report",
  CANCER_REPORT: "Cancer Report",
  GENETIC_REPORT: "Genetic Report",
  SCAN_REPORT: "Scan & Imaging",
  IMAGING_REPORT: "Imaging Report",
  CONSULTATION: "Consultation Note",
  DISCHARGE_SUMMARY: "Discharge Summary",
  OTHER: "Medical Document",
};

export function formatDocumentType(type) {
  if (!type) return "Medical Document";
  return DOCUMENT_TYPE_LABELS[type] || type.replace(/_/g, " ");
}

export const EXTRACTION_STATUS_META = {
  review_required: { label: "Pending Doctor Verification", tone: "warning", icon: Clock },
  verified: { label: "Doctor Verified", tone: "success", icon: CheckCircle2 },
  rejected: { label: "Rejected by Doctor", tone: "error", icon: XCircle },
  completed: { label: "OCR Extracted", tone: "brand", icon: Sparkles },
  draft: { label: "Draft Extraction", tone: "neutral", icon: Clock },
  not_applicable: { label: "Stored", tone: "neutral", icon: FileText },
};

export function getDocumentStatusMeta(doc) {
  if (!doc) return EXTRACTION_STATUS_META.not_applicable;
  if (doc.processing_status === "failed") {
    return { label: "OCR Incomplete (File Saved)", tone: "error", icon: AlertTriangle };
  }
  if (doc.processing_status === "processing" || doc.processing_status === "pending") {
    return { label: "Processing Document", tone: "info", icon: Clock };
  }
  return EXTRACTION_STATUS_META[doc.extraction_status] || EXTRACTION_STATUS_META.not_applicable;
}

function formatFrequency(freq) {
  if (!freq) return "";
  return String(freq).replace(/_/g, " ");
}

export default function DocumentSummaryModal({ open, onClose, documentId, initialDocument = null }) {
  const [doc, setDoc] = useState(initialDocument);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [aiSummary, setAiSummary] = useState(initialDocument?.extracted_data?.ai_summary || null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [showRawText, setShowRawText] = useState(false);

  const fetchAISummary = useCallback(async (docId, { refresh = false } = {}) => {
    if (!docId) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await generateDocumentAISummary(docId, { refresh });
      if (res?.ai_summary) {
        setAiSummary(res.ai_summary);
      }
    } catch (err) {
      setAiError(err?.message || "Could not generate AI summary right now.");
    } finally {
      setAiLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await getDocumentDetail(documentId);
      const resolved = detail || initialDocument;
      setDoc(resolved);
      const existingAi = resolved?.extracted_data?.ai_summary;
      if (existingAi) {
        setAiSummary(existingAi);
      } else {
        fetchAISummary(documentId);
      }
    } catch (err) {
      setError(err?.message || "Failed to load document summary.");
    } finally {
      setLoading(false);
    }
  }, [documentId, initialDocument, fetchAISummary]);

  useEffect(() => {
    if (open && documentId) {
      setDoc(initialDocument);
      setAiSummary(initialDocument?.extracted_data?.ai_summary || null);
      setAiError(null);
      setShowRawText(false);
      loadDetail();
    }
  }, [open, documentId, initialDocument, loadDetail]);

  const activeDoc = doc || initialDocument;
  const statusMeta = getDocumentStatusMeta(activeDoc);
  const StatusIcon = statusMeta.icon;

  const extractedData = activeDoc?.extracted_data || {};
  const findings = Array.isArray(extractedData.clinical_findings) ? extractedData.clinical_findings : [];

  const labFindings = findings.filter((f) => f?.entity_type === "LAB_RESULT");
  const rxFindings = findings.filter((f) => f?.entity_type === "CANDIDATE_PRESCRIPTION");
  const otherFindings = findings.filter(
    (f) => f?.entity_type !== "LAB_RESULT" && f?.entity_type !== "CANDIDATE_PRESCRIPTION"
  );
  const abnormalFindings = findings.filter((f) => {
    const s = String(f?.status || "").toUpperCase();
    return s === "ELEVATED" || s === "HIGH" || s === "LOW" || s === "ABNORMAL" || s === "CRITICAL";
  });

  const isDoctorVerified = activeDoc?.extraction_status === "verified";
  const isRejected = activeDoc?.extraction_status === "rejected";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={activeDoc?.title ? `Summary: ${activeDoc.title}` : "Document Summary"}
      footer={
        <>
          {activeDoc?.id && (
            <a
              href={getDocumentViewUrl(activeDoc.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-ink-300/30 bg-white px-4 py-2 text-sm font-medium text-ink-800 transition hover:bg-canvas-soft"
            >
              View Original <ExternalLink size={14} />
            </a>
          )}
          <Button variant="primary" size="md" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {loading && !activeDoc ? (
        <div className="space-y-3 py-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error && !activeDoc ? (
        <ErrorState message={error} onRetry={loadDetail} />
      ) : activeDoc ? (
        <div className="space-y-4 text-sm">
          {error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Showing cached summary; latest details could not be refreshed ({error}).
            </div>
          )}

          {/* Document Metadata & Verification Status */}
          <div className="rounded-2xl border border-ink-300/15 bg-canvas-soft p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                {formatDocumentType(activeDoc.document_type)}
              </span>
              <Badge tone={statusMeta.tone} size="sm" className="gap-1">
                <StatusIcon size={12} />
                {statusMeta.label}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-ink-600 pt-1">
              <div>
                <span className="text-ink-400">Uploaded:</span>{" "}
                <span className="font-medium text-ink-800">
                  {activeDoc.created_at ? new Date(activeDoc.created_at).toLocaleDateString() : "—"}
                </span>
              </div>
              <div>
                <span className="text-ink-400">Report Date:</span>{" "}
                <span className="font-medium text-ink-800">
                  {activeDoc.report_date
                    ? new Date(activeDoc.report_date).toLocaleDateString()
                    : extractedData.extracted_date || "Not specified"}
                </span>
              </div>
              {activeDoc.uploaded_by_name && (
                <div>
                  <span className="text-ink-400">Uploaded by:</span>{" "}
                  <span className="font-medium text-ink-800">{activeDoc.uploaded_by_name}</span>
                </div>
              )}
              {(activeDoc.verified_by_name || activeDoc.verified_at) && (
                <div>
                  <span className="text-ink-400">Reviewed by:</span>{" "}
                  <span className="font-medium text-ink-800">
                    {activeDoc.verified_by_name ? `Dr. ${activeDoc.verified_by_name}` : "Doctor"}
                    {activeDoc.verified_at ? ` (${new Date(activeDoc.verified_at).toLocaleDateString()})` : ""}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Provenance Notice: AI-extracted vs Doctor-confirmed */}
          <div
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              isDoctorVerified
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : isRejected
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-brand-200 bg-brand-50/70 text-brand-900"
            }`}
          >
            <ShieldCheck size={15} className="mt-0.5 shrink-0" />
            <p>
              {isDoctorVerified
                ? "Doctor-confirmed record. Extracted prescription details have been reviewed by your doctor."
                : isRejected
                ? "This document's extracted prescription was rejected during doctor review. Please consult your doctor or view the original file."
                : "Automated AI & OCR summary — review original document for clinical confirmation."}
            </p>
          </div>

          {/* AI Clinical Summary */}
          <div className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-900">
                <Sparkles size={14} className="text-brand-700" />
                AI Clinical Summary
              </h3>
              {activeDoc?.id && !aiLoading && (
                <button
                  type="button"
                  onClick={() => fetchAISummary(activeDoc.id, { refresh: true })}
                  className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-50"
                >
                  <RefreshCw size={11} /> Refresh
                </button>
              )}
            </div>

            {aiLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : aiError ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span>{aiError}</span>
                <button
                  type="button"
                  onClick={() => fetchAISummary(activeDoc.id)}
                  className="shrink-0 font-semibold underline"
                >
                  Retry
                </button>
              </div>
            ) : aiSummary ? (
              <div className="space-y-3 text-xs text-ink-800">
                <p className="leading-relaxed text-ink-900">{aiSummary.overview}</p>

                {Array.isArray(aiSummary.main_topics) && aiSummary.main_topics.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Main Topics</p>
                    <div className="flex flex-wrap gap-1.5">
                      {aiSummary.main_topics.map((topic, idx) => (
                        <span
                          key={idx}
                          className="rounded-full border border-brand-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-brand-900"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {Array.isArray(aiSummary.key_findings) && aiSummary.key_findings.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Key Clinical Findings</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {aiSummary.key_findings.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(aiSummary.medications_and_treatments) && aiSummary.medications_and_treatments.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Medications &amp; Treatments</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {aiSummary.medications_and_treatments.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(aiSummary.follow_up_notes) && aiSummary.follow_up_notes.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Follow-up Notes</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {aiSummary.follow_up_notes.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiSummary.limitations && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                    <strong>Note:</strong> {aiSummary.limitations}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-ink-500">AI summary not generated yet.</p>
            )}
          </div>

          {/* Abnormal Findings Alert */}
          {abnormalFindings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                <AlertTriangle size={14} />
                Out-of-Range / Abnormal Values Detected (AI-Extracted)
              </div>
              <ul className="space-y-1 text-xs text-amber-900">
                {abnormalFindings.map((f, idx) => (
                  <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{f.display_name || f.test_name || f.biomarker_name || "Finding"}</span>
                    <span>
                      {f.value || "Flagged"}{" "}
                      {f.reference_range ? `(Ref: ${f.reference_range})` : ""} ·{" "}
                      <span className="font-bold">{f.status}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Lab Values & Reference Ranges */}
          {labFindings.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                <FlaskConical size={14} className="text-brand-700" />
                Lab Values &amp; Reference Ranges ({labFindings.length})
              </h3>
              <div className="overflow-hidden rounded-2xl border border-ink-300/15 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-canvas-soft text-ink-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Test</th>
                      <th className="px-3 py-2 font-semibold">Value</th>
                      <th className="px-3 py-2 font-semibold">Reference</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-300/10">
                    {labFindings.map((f, idx) => {
                      const st = String(f.status || "RECORDED").toUpperCase();
                      const tone = st === "NORMAL" ? "success" : st === "ELEVATED" || st === "HIGH" || st === "LOW" ? "warning" : "neutral";
                      return (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium text-ink-900">{f.display_name || f.test_name}</td>
                          <td className="px-3 py-2 font-semibold text-ink-900">{f.value || "—"}</td>
                          <td className="px-3 py-2 text-ink-500">{f.reference_range || "—"}</td>
                          <td className="px-3 py-2">
                            <Badge tone={tone} size="sm">
                              {st}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Extracted Prescription / Medication Findings */}
          {rxFindings.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
                <Pill size={14} className="text-brand-700" />
                Extracted Medications ({rxFindings.length})
              </h3>
              <div className="space-y-2">
                {rxFindings.map((f, idx) => (
                  <div key={idx} className="rounded-xl border border-ink-300/15 bg-white p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink-900">
                        {f.drug_name || "Medication"} {f.dosage ? `· ${f.dosage}` : ""}
                      </span>
                      <Badge tone={isDoctorVerified || f.is_verified ? "success" : "warning"} size="sm">
                        {isDoctorVerified || f.is_verified ? "Doctor Confirmed" : "Pending Review"}
                      </Badge>
                    </div>
                    <p className="text-ink-600">
                      {[formatFrequency(f.frequency), f.duration].filter(Boolean).join(" · ") || "See prescription details"}
                    </p>
                    {f.instructions && <p className="text-ink-500">{f.instructions}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Other Clinical Observations */}
          {otherFindings.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Clinical Observations ({otherFindings.length})
              </h3>
              <ul className="space-y-1.5 rounded-2xl border border-ink-300/15 bg-white p-3.5 text-xs">
                {otherFindings.map((f, idx) => (
                  <li key={idx} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-300/10 pb-1.5 last:border-0 last:pb-0">
                    <span className="font-semibold text-ink-800">
                      {f.biomarker_name || f.test_name || f.drug_name || f.name || f.entity_type || "Observation"}
                    </span>
                    <span className="text-ink-600">
                      {[f.value, f.unit, f.status, f.raw_text, f.text].filter(Boolean).join(" · ") || "Detected"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Empty Extraction Notice */}
          {findings.length === 0 && !activeDoc.extracted_text && (
            <div className="rounded-2xl border border-dashed border-ink-300/30 bg-canvas-soft p-4 text-center text-xs text-ink-500">
              {activeDoc.processing_status === "failed"
                ? "OCR extraction could not read text from this document. Your original file is safely stored and can be opened using View Original."
                : "No structured clinical findings were extracted from this document. Open the original file to view its full contents."}
            </div>
          )}

          {/* Extracted Text Section */}
          {activeDoc.extracted_text && (
            <div className="rounded-2xl border border-ink-300/15 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-ink-700 hover:bg-canvas-soft"
              >
                <span>Extracted Document Text</span>
                {showRawText ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {showRawText && (
                <div className="max-h-56 overflow-y-auto border-t border-ink-300/15 bg-canvas-soft px-4 py-3 text-xs leading-relaxed text-ink-700 whitespace-pre-wrap">
                  {activeDoc.extracted_text}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

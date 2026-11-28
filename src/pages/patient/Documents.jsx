import React, { useState, useEffect, useCallback } from "react";
import {
  UploadCloud,
  FileText,
  ExternalLink,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Filter,
} from "lucide-react";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import EmptyState from "../../components/ui/EmptyState";
import DocumentUploadModal from "../../components/healthcare/DocumentUploadModal";
import { getDocuments, getDocumentViewUrl } from "../../api/documents.api";

const TYPE_OPTIONS = [
  { value: "ALL", label: "All Documents" },
  { value: "PRESCRIPTION", label: "Prescriptions" },
  { value: "LAB_REPORT", label: "Lab Reports" },
  { value: "CANCER_REPORT", label: "Cancer Reports" },
  { value: "GENETIC_REPORT", label: "Genetic Reports" },
  { value: "SCAN_REPORT", label: "Scans & Imaging" },
  { value: "OTHER", label: "Other" },
];

const EXTRACTION_BADGE = {
  review_required: { label: "Pending Doctor Verification", tone: "amber", icon: Clock },
  verified: { label: "Doctor Verified", tone: "green", icon: CheckCircle2 },
  rejected: { label: "Rejected by Doctor", tone: "red", icon: XCircle },
  completed: { label: "OCR Extracted", tone: "brand", icon: CheckCircle2 },
  draft: { label: "Draft Extraction", tone: "gray", icon: Clock },
  not_applicable: { label: "Stored", tone: "gray", icon: FileText },
};

export default function PatientDocuments() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("ALL");
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadDocuments = useCallback(() => {
    setLoading(true);
    getDocuments()
      .then((data) => setDocuments(Array.isArray(data) ? data : []))
      .catch((err) => console.error("Failed to load patient documents:", err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const filteredDocs =
    filterType === "ALL"
      ? documents
      : documents.filter((d) => d.document_type === filterType || (filterType === "SCAN_REPORT" && d.document_type === "IMAGING_REPORT"));

  return (
    <div className="flex-1 px-5 pb-8 pt-8 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink-900">Medical Documents</h1>
          <p className="mt-1 text-sm text-ink-500">
            Upload prescriptions, lab reports, cancer & genetic reports, and scans.
          </p>
        </div>
        <Button size="sm" leftIcon={<UploadCloud size={15} />} onClick={() => setUploadOpen(true)}>
          Upload
        </Button>
      </div>

      {/* Quick Upload Banner */}
      <button
        type="button"
        onClick={() => setUploadOpen(true)}
        className="w-full rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/60 p-4 text-left transition hover:border-brand-500 hover:bg-brand-50"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white">
            <UploadCloud size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-900">Upload New Prescription or Report</p>
            <p className="text-xs text-brand-700">
              Supports PDF, JPG, PNG · OCR extracts medicines automatically for your doctor to verify
            </p>
          </div>
        </div>
      </button>

      {/* Filter Pills */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        <Filter size={13} className="shrink-0 text-ink-400 mr-1" />
        {TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setFilterType(opt.value)}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${
              filterType === opt.value
                ? "bg-brand-700 text-white"
                : "bg-white border border-ink-200 text-ink-600 hover:bg-canvas-soft"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Documents List */}
      {loading ? (
        <div className="py-10 text-center text-sm text-ink-400">Loading your documents…</div>
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          title="No documents uploaded yet"
          description="Upload your prescriptions, lab reports, scans, cancer or genetic reports so your care team can review them."
          action={
            <Button size="sm" leftIcon={<UploadCloud size={15} />} onClick={() => setUploadOpen(true)}>
              Upload Document
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => {
            const statusInfo = EXTRACTION_BADGE[doc.extraction_status] || EXTRACTION_BADGE.not_applicable;
            const StatusIcon = statusInfo.icon;
            const findings = doc.extracted_data?.clinical_findings || [];

            return (
              <div key={doc.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <FileText size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-900">{doc.title}</p>
                      <p className="text-xs text-ink-500">
                        {doc.document_type_display || doc.document_type?.replace(/_/g, " ")}
                        {doc.report_date ? ` · Report: ${new Date(doc.report_date).toLocaleDateString()}` : ""}
                      </p>
                      <p className="text-[11px] text-ink-400">
                        Uploaded {new Date(doc.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <a
                    href={getDocumentViewUrl(doc.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink-200 px-2.5 py-1 text-xs font-medium text-ink-700 hover:bg-canvas-soft"
                  >
                    View <ExternalLink size={12} />
                  </a>
                </div>

                {/* Status Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      statusInfo.tone === "amber"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : statusInfo.tone === "green"
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : statusInfo.tone === "red"
                        ? "bg-red-50 text-red-700 border border-red-200"
                        : statusInfo.tone === "brand"
                        ? "bg-brand-50 text-brand-800 border border-brand-200"
                        : "bg-ink-100 text-ink-700"
                    }`}
                  >
                    <StatusIcon size={12} />
                    {statusInfo.label}
                  </span>

                  {doc.processing_status === "failed" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                      <AlertTriangle size={11} /> OCR failed — original file saved
                    </span>
                  )}
                </div>

                {/* OCR Extracted Preview */}
                {findings.length > 0 && (
                  <div className="rounded-xl bg-canvas-soft p-3 text-xs text-ink-700 space-y-1">
                    <p className="font-semibold text-ink-800">OCR Extracted Information</p>
                    <ul className="space-y-1">
                      {findings.slice(0, 4).map((f, idx) => (
                        <li key={idx} className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-brand-800">
                            {f.drug_name || f.test_name || f.entity_type || "Finding"}:
                          </span>
                          <span>
                            {[f.dosage, f.frequency, f.value, f.instructions].filter(Boolean).join(" · ") || f.raw_text || "Detected"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {doc.extraction_status === "review_required" && (
                      <p className="pt-1 text-[11px] text-amber-700">
                        Awaiting your doctor&apos;s review before adding to your active medication schedule.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => loadDocuments()}
      />
    </div>
  );
}


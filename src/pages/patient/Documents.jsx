import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  UploadCloud,
  FileText,
  ExternalLink,
  AlertTriangle,
  Filter,
  Search,
  Sparkles,
} from "lucide-react";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import EmptyState from "../../components/ui/EmptyState";
import ErrorState from "../../components/ui/ErrorState";
import Skeleton from "../../components/ui/Skeleton";
import DocumentUploadModal from "../../components/healthcare/DocumentUploadModal";
import DocumentSummaryModal, {
  formatDocumentType,
  getDocumentStatusMeta,
} from "../../components/patient/DocumentSummaryModal";
import { getDocuments, getDocumentViewUrl } from "../../api/documents.api";

const TYPE_OPTIONS = [
  { value: "ALL", label: "All Documents" },
  { value: "PRESCRIPTION", label: "Prescriptions" },
  { value: "LAB_REPORT", label: "Lab Reports" },
  { value: "CANCER_REPORT", label: "Cancer Reports" },
  { value: "GENETIC_REPORT", label: "Genetic Reports" },
  { value: "SCAN_REPORT", label: "Scans & Imaging" },
  { value: "CONSULTATION", label: "Consultations" },
  { value: "DISCHARGE_SUMMARY", label: "Discharge" },
  { value: "OTHER", label: "Other" },
];

export default function PatientDocuments() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filterType, setFilterType] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [summaryDoc, setSummaryDoc] = useState(null);

  const loadDocuments = useCallback(() => {
    setLoading(true);
    setError(null);
    getDocuments()
      .then((data) => setDocuments(Array.isArray(data) ? data : []))
      .catch((err) => {
        console.error("Failed to load patient documents:", err);
        setError(err?.message || "Could not load your medical documents.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((d) => {
      const typeMatches =
        filterType === "ALL" ||
        d.document_type === filterType ||
        (filterType === "SCAN_REPORT" && d.document_type === "IMAGING_REPORT");
      if (!typeMatches) return false;
      if (!q) return true;
      const title = String(d.title || "").toLowerCase();
      const typeLabel = formatDocumentType(d.document_type).toLowerCase();
      const rawType = String(d.document_type || "").toLowerCase();
      return title.includes(q) || typeLabel.includes(q) || rawType.includes(q);
    });
  }, [documents, filterType, searchQuery]);

  return (
    <div className="flex-1 px-5 pb-8 pt-8 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink-900">Medical Documents</h1>
          <p className="mt-1 text-sm text-ink-500">
            Upload prescriptions, lab reports, cancer &amp; genetic reports, and scans.
          </p>
        </div>
        <Button size="sm" leftIcon={<UploadCloud size={15} />} onClick={() => setUploadOpen(true)}>
          Upload
        </Button>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by document title or type…"
          aria-label="Search medical documents"
          className="w-full rounded-xl border border-ink-200 bg-white py-2.5 pl-9 pr-3.5 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none"
        />
      </div>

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
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={loadDocuments} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents uploaded yet"
          description="Upload your prescriptions, lab reports, scans, cancer or genetic reports so your care team can review them."
          action={
            <Button size="sm" leftIcon={<UploadCloud size={15} />} onClick={() => setUploadOpen(true)}>
              Upload Document
            </Button>
          }
        />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching documents"
          description="Try clearing your search or selecting a different document type filter."
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSearchQuery("");
                setFilterType("ALL");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => {
            const statusMeta = getDocumentStatusMeta(doc);
            const StatusIcon = statusMeta.icon;
            const findings = doc.extracted_data?.clinical_findings || [];

            return (
              <div key={doc.id} className="rounded-2xl border border-ink-300/15 bg-white p-4 shadow-card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <FileText size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-900">{doc.title}</p>
                      <p className="text-xs text-ink-500">
                        {formatDocumentType(doc.document_type)}
                        {doc.report_date ? ` · Report: ${new Date(doc.report_date).toLocaleDateString()}` : ""}
                      </p>
                      <p className="text-[11px] text-ink-400">
                        Uploaded {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : "—"}
                        {doc.verified_by_name ? ` · Reviewed by Dr. ${doc.verified_by_name}` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge tone={statusMeta.tone} size="sm" className="shrink-0 gap-1">
                    <StatusIcon size={11} />
                    {statusMeta.label}
                  </Badge>
                </div>

                {doc.processing_status === "failed" && (
                  <div className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700">
                    <AlertTriangle size={12} /> OCR extraction failed — original file is safely stored
                  </div>
                )}

                {findings.length > 0 && (
                  <div className="rounded-xl bg-canvas-soft px-3 py-2 text-xs text-ink-700">
                    <span className="font-semibold text-ink-800">
                      {findings.length} extracted {findings.length === 1 ? "finding" : "findings"}
                    </span>
                    {doc.extraction_status === "review_required" && (
                      <span className="text-amber-700"> · Awaiting doctor review</span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSummaryDoc(doc)}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                  >
                    <Sparkles size={13} /> View Summary
                  </button>
                  <a
                    href={getDocumentViewUrl(doc.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium text-ink-700 hover:bg-canvas-soft"
                  >
                    View Document <ExternalLink size={12} />
                  </a>
                </div>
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

      <DocumentSummaryModal
        open={Boolean(summaryDoc)}
        onClose={() => setSummaryDoc(null)}
        documentId={summaryDoc?.id}
        initialDocument={summaryDoc}
      />
    </div>
  );
}

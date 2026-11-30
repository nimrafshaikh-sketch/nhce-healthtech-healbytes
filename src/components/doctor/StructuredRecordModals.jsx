import React, { useState, useEffect } from "react";
import Modal from "../ui/Modal";
import Input from "../ui/Input";
import Select from "../ui/Select";
import Textarea from "../ui/Textarea";
import Button from "../ui/Button";
import {
  createMedicalHistory,
  createCancerDiagnosis,
  createGeneticTest,
} from "../../api/medicalHistory.api";

function parseCommaList(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseKeyValueMarkers(raw) {
  const obj = {};
  for (const part of String(raw || "").split(",")) {
    const idx = part.indexOf(":");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k && v) obj[k] = v;
    }
  }
  return obj;
}

export function MedicalHistoryFormModal({ open, onClose, patientId, onSaved }) {
  const [form, setForm] = useState({
    diagnosis: "",
    treatment: "",
    symptoms: "",
    allergies: "",
    previous_relevant_records: "",
    surgery_history: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setForm({
        diagnosis: "",
        treatment: "",
        symptoms: "",
        allergies: "",
        previous_relevant_records: "",
        surgery_history: "",
        notes: "",
      });
    }
  }, [open]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!form.diagnosis.trim()) {
      setError("Diagnosis is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await createMedicalHistory({
        patient: Number(patientId),
        diagnosis: form.diagnosis.trim(),
        treatment: form.treatment.trim(),
        notes: form.notes.trim(),
        symptoms: parseCommaList(form.symptoms),
        allergies: parseCommaList(form.allergies),
        previous_relevant_records: parseCommaList(form.previous_relevant_records),
        surgery_history: parseCommaList(form.surgery_history).map((name) => ({ name })),
      });
      await onSaved?.(created);
      onClose();
    } catch (err) {
      setError(err?.message || "Could not save medical history record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Add Medical History">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-3 py-2 text-xs text-risk-high">
            {error}
          </div>
        )}

        <Input
          label="Diagnosis *"
          required
          value={form.diagnosis}
          onChange={(e) => setForm((f) => ({ ...f, diagnosis: e.target.value }))}
          placeholder="Primary diagnosis or clinical condition"
        />

        <Textarea
          label="Treatment"
          rows={2}
          value={form.treatment}
          onChange={(e) => setForm((f) => ({ ...f, treatment: e.target.value }))}
          placeholder="Current or past treatment plan"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Symptoms (comma-separated)"
            value={form.symptoms}
            onChange={(e) => setForm((f) => ({ ...f, symptoms: e.target.value }))}
            placeholder="e.g. Fatigue, Cough"
          />
          <Input
            label="Allergies (comma-separated)"
            value={form.allergies}
            onChange={(e) => setForm((f) => ({ ...f, allergies: e.target.value }))}
            placeholder="e.g. Penicillin, Sulfa"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Previous Relevant Records (comma-separated)"
            value={form.previous_relevant_records}
            onChange={(e) => setForm((f) => ({ ...f, previous_relevant_records: e.target.value }))}
            placeholder="e.g. Prior ECG, Discharge note"
          />
          <Input
            label="Surgery History (comma-separated)"
            value={form.surgery_history}
            onChange={(e) => setForm((f) => ({ ...f, surgery_history: e.target.value }))}
            placeholder="e.g. Appendectomy"
          />
        </div>

        <Textarea
          label="Clinical Notes"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          placeholder="Additional observations"
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={saving}>
            Save Medical History
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CancerDiagnosisFormModal({ open, onClose, patientId, onSaved }) {
  const [form, setForm] = useState({
    cancer_type: "",
    primary_location: "",
    diagnosis_date: "",
    stage: "",
    grade: "",
    histopathology: "",
    biopsy_findings: "",
    biopsy_date: "",
    tumour_size: "",
    tumour_markers: "",
    has_metastasis: "",
    metastasis_sites: "",
    treatment_intent: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setForm({
        cancer_type: "",
        primary_location: "",
        diagnosis_date: "",
        stage: "",
        grade: "",
        histopathology: "",
        biopsy_findings: "",
        biopsy_date: "",
        tumour_size: "",
        tumour_markers: "",
        has_metastasis: "",
        metastasis_sites: "",
        treatment_intent: "",
        notes: "",
      });
    }
  }, [open]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!form.cancer_type.trim()) {
      setError("Cancer type is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        patient: Number(patientId),
        cancer_type: form.cancer_type.trim(),
        primary_location: form.primary_location.trim(),
        diagnosis_date: form.diagnosis_date || null,
        stage: form.stage.trim(),
        grade: form.grade.trim(),
        histopathology: form.histopathology.trim(),
        biopsy_findings: form.biopsy_findings.trim(),
        biopsy_date: form.biopsy_date || null,
        tumour_size: form.tumour_size.trim(),
        tumour_markers: parseKeyValueMarkers(form.tumour_markers),
        has_metastasis:
          form.has_metastasis === "true" ? true : form.has_metastasis === "false" ? false : null,
        metastasis_sites: parseCommaList(form.metastasis_sites),
        treatment_intent: form.treatment_intent,
        notes: form.notes.trim(),
      };
      const created = await createCancerDiagnosis(payload);
      await onSaved?.(created);
      onClose();
    } catch (err) {
      setError(err?.message || "Could not save cancer diagnosis record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Add Cancer Diagnosis">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-3 py-2 text-xs text-risk-high">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Cancer Type *"
            required
            value={form.cancer_type}
            onChange={(e) => setForm((f) => ({ ...f, cancer_type: e.target.value }))}
            placeholder="e.g. Breast Carcinoma"
          />
          <Input
            label="Primary Location"
            value={form.primary_location}
            onChange={(e) => setForm((f) => ({ ...f, primary_location: e.target.value }))}
            placeholder="Anatomical primary site"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Diagnosis Date"
            type="date"
            value={form.diagnosis_date}
            onChange={(e) => setForm((f) => ({ ...f, diagnosis_date: e.target.value }))}
          />
          <Input
            label="Stage"
            value={form.stage}
            onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value }))}
            placeholder="e.g. Stage IIA"
          />
          <Input
            label="Grade"
            value={form.grade}
            onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value }))}
            placeholder="e.g. Grade 2"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Tumour Size"
            value={form.tumour_size}
            onChange={(e) => setForm((f) => ({ ...f, tumour_size: e.target.value }))}
            placeholder="e.g. 2.3 cm"
          />
          <Input
            label="Tumour Markers (Key: Value, ...)"
            value={form.tumour_markers}
            onChange={(e) => setForm((f) => ({ ...f, tumour_markers: e.target.value }))}
            placeholder="e.g. ER: Positive, HER2: Negative"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Textarea
            label="Histopathology"
            rows={2}
            value={form.histopathology}
            onChange={(e) => setForm((f) => ({ ...f, histopathology: e.target.value }))}
          />
          <Textarea
            label="Biopsy Findings"
            rows={2}
            value={form.biopsy_findings}
            onChange={(e) => setForm((f) => ({ ...f, biopsy_findings: e.target.value }))}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Biopsy Date"
            type="date"
            value={form.biopsy_date}
            onChange={(e) => setForm((f) => ({ ...f, biopsy_date: e.target.value }))}
          />
          <Select
            label="Metastasis"
            value={form.has_metastasis}
            onChange={(e) => setForm((f) => ({ ...f, has_metastasis: e.target.value }))}
          >
            <option value="">Unknown</option>
            <option value="false">No</option>
            <option value="true">Yes</option>
          </Select>
          <Select
            label="Treatment Intent"
            value={form.treatment_intent}
            onChange={(e) => setForm((f) => ({ ...f, treatment_intent: e.target.value }))}
          >
            <option value="">Not specified</option>
            <option value="Curative">Curative</option>
            <option value="Adjuvant">Adjuvant</option>
            <option value="Neoadjuvant">Neoadjuvant</option>
            <option value="Palliative">Palliative</option>
            <option value="Surveillance">Surveillance</option>
          </Select>
        </div>

        <Input
          label="Metastasis Sites (comma-separated)"
          value={form.metastasis_sites}
          onChange={(e) => setForm((f) => ({ ...f, metastasis_sites: e.target.value }))}
          placeholder="Optional list of sites"
        />

        <Textarea
          label="Notes"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={saving}>
            Save Cancer Diagnosis
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function GeneticTestFormModal({ open, onClose, patientId, patientDocuments = [], onSaved }) {
  const [form, setForm] = useState({
    test_name: "",
    gene_name: "",
    genetic_variant: "",
    germline_somatic: "unknown",
    variant_classification: "",
    test_result: "",
    testing_date: "",
    source_document: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setForm({
        test_name: "",
        gene_name: "",
        genetic_variant: "",
        germline_somatic: "unknown",
        variant_classification: "",
        test_result: "",
        testing_date: "",
        source_document: "",
        notes: "",
      });
    }
  }, [open]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!form.test_name.trim()) {
      setError("Test name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        patient: Number(patientId),
        test_name: form.test_name.trim(),
        gene_name: form.gene_name.trim(),
        genetic_variant: form.genetic_variant.trim(),
        germline_somatic: form.germline_somatic || "unknown",
        variant_classification: form.variant_classification || "",
        test_result: form.test_result.trim(),
        testing_date: form.testing_date || null,
        source_document: form.source_document ? Number(form.source_document) : null,
        notes: form.notes.trim(),
      };
      const created = await createGeneticTest(payload);
      await onSaved?.(created);
      onClose();
    } catch (err) {
      setError(err?.message || "Could not save genetic test record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Add Genetic Test">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl border border-risk-high/30 bg-risk-high-bg px-3 py-2 text-xs text-risk-high">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Test Name *"
            required
            value={form.test_name}
            onChange={(e) => setForm((f) => ({ ...f, test_name: e.target.value }))}
            placeholder="e.g. BRCA1/2 Panel"
          />
          <Input
            label="Gene Name"
            value={form.gene_name}
            onChange={(e) => setForm((f) => ({ ...f, gene_name: e.target.value }))}
            placeholder="e.g. BRCA1, EGFR"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Genetic Variant"
            value={form.genetic_variant}
            onChange={(e) => setForm((f) => ({ ...f, genetic_variant: e.target.value }))}
            placeholder="e.g. c.5266dupC"
          />
          <Select
            label="Origin Type"
            value={form.germline_somatic}
            onChange={(e) => setForm((f) => ({ ...f, germline_somatic: e.target.value }))}
          >
            <option value="unknown">Unknown</option>
            <option value="germline">Germline</option>
            <option value="somatic">Somatic</option>
          </Select>
          <Select
            label="Variant Classification"
            value={form.variant_classification}
            onChange={(e) => setForm((f) => ({ ...f, variant_classification: e.target.value }))}
          >
            <option value="">Not specified</option>
            <option value="pathogenic">Pathogenic</option>
            <option value="likely_pathogenic">Likely Pathogenic</option>
            <option value="uncertain">Uncertain Significance</option>
            <option value="likely_benign">Likely Benign</option>
            <option value="benign">Benign</option>
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Testing Date"
            type="date"
            value={form.testing_date}
            onChange={(e) => setForm((f) => ({ ...f, testing_date: e.target.value }))}
          />
          <Select
            label="Source Document (optional)"
            value={form.source_document}
            onChange={(e) => setForm((f) => ({ ...f, source_document: e.target.value }))}
          >
            <option value="">None linked</option>
            {patientDocuments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({String(d.document_type || "").replace(/_/g, " ")})
              </option>
            ))}
          </Select>
        </div>

        <Textarea
          label="Test Result / Interpretation"
          rows={2}
          value={form.test_result}
          onChange={(e) => setForm((f) => ({ ...f, test_result: e.target.value }))}
          placeholder="Summary of clinical findings"
        />

        <Textarea
          label="Notes"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={saving}>
            Save Genetic Test
          </Button>
        </div>
      </form>
    </Modal>
  );
}

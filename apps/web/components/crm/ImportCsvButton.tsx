"use client";
import { useCallback, useRef, useState, type DragEvent } from "react";
import { Alert, Button, Icon, Modal, Table, TBody, Td, Th, THead, Tr, useToast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { errText } from "@/lib/errors";
import { plural } from "@/lib/format";
import { faFileCsv, faSpinner, faUpload } from "@fortawesome/free-solid-svg-icons";

export type ImportEntity = "leads" | "contacts" | "companies";

interface Issue { row: number; column?: string; message: string }
interface Report {
  total: number;
  valid: number;
  errors: Issue[];
  warnings: Issue[];
  columns: string[];
  preview: { row: number; values: Record<string, string> }[];
  imported?: number;
}

const MAX_BYTES = 1_000_000;
const SHOWN_ERRORS = 50;

/** Headers match what the export writes; one example row each. */
const TEMPLATES: Record<ImportEntity, { headers: string[]; example: string[] }> = {
  leads: {
    headers: ["Name", "Email", "Phone", "Company", "Source", "Status", "Priority", "Owner", "Notes"],
    example: ["Jane Doe", "jane@example.com", "+1 555 0100", "Acme Corp", "Website", "New", "Medium", "", "Met at the spring trade show"],
  },
  contacts: {
    headers: ["First name", "Last name", "Email", "Phone", "Job title", "Company"],
    example: ["Jane", "Doe", "jane@example.com", "+1 555 0100", "CTO", "Acme Corp"],
  },
  companies: {
    headers: ["Name", "Website", "Industry"],
    example: ["Acme Corp", "https://acme.example.com", "Software"],
  },
};

const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function downloadTemplate(entity: ImportEntity) {
  const t = TEMPLATES[entity];
  const text = "﻿" + [t.headers, t.example].map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n";
  const href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = href;
  a.download = `revcrm-${entity}-template.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

interface Props {
  entity: ImportEntity;
  /** Singular noun for messages: "lead". */
  noun: string;
  /** Called after a successful import (reload the list). */
  onImported: () => void;
}

/** "Import CSV" button + dialog: pick a file, see a dry-run report, then import it all or nothing. */
export function ImportCsvButton({ entity, noun, onImported }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [csv, setCsv] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const run = useRef(0); // ignores answers of a superseded check
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    run.current++;
    setFileName(""); setCsv(""); setReport(null); setChecking(false); setImporting(false); setError(""); setDragging(false);
  }, []);
  const close = () => { if (!importing) { setOpen(false); reset(); } };

  async function pick(file: File | undefined) {
    if (!file) return;
    const id = ++run.current;
    setError(""); setReport(null); setCsv(""); setFileName(file.name);
    if (file.size > MAX_BYTES) {
      setError("The file is larger than 1 MB. Split it into smaller files.");
      return;
    }
    setChecking(true);
    try {
      const text = await file.text();
      if (id !== run.current) return;
      setCsv(text);
      const r = await api<Report>(`/${entity}/import`, { method: "POST", body: { csv: text, dryRun: true } });
      if (id === run.current) setReport(r);
    } catch (e) {
      if (id === run.current) setError(errText(e));
    } finally {
      if (id === run.current) setChecking(false);
    }
  }

  async function commit() {
    if (!report) return;
    setImporting(true);
    setError("");
    try {
      const r = await api<Report>(`/${entity}/import`, { method: "POST", body: { csv, dryRun: false } });
      const n = r.imported ?? report.total;
      toast(`Imported ${plural(n, noun, entity)}`);
      onImported();
      setOpen(false);
      reset();
    } catch (e) {
      // The file changed under us (e.g. a company created meanwhile): show the fresh report
      if (e instanceof ApiError && e.report) setReport(e.report as Report);
      setError(errText(e));
      setImporting(false);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void pick(e.dataTransfer.files[0]);
  };

  const problemRows = report ? report.total - report.valid : 0;
  const canImport = !!report && report.errors.length === 0 && report.total > 0 && !checking && !importing;

  return (
    <>
      <Button variant="secondary" icon={faUpload} onClick={() => setOpen(true)}>Import CSV</Button>
      <Modal open={open} title={`Import ${entity}`} widthClass="max-w-5xl" onClose={close}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-slate-600">
            Choose a CSV file with a header row, up to 1,000 rows. Use the same columns as the export.{" "}
            <button type="button" onClick={() => downloadTemplate(entity)} className="press rounded font-medium text-indigo-600 hover:text-indigo-700">Download template</button>
          </p>

          <label
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center text-sm focus-within:ring-2 focus-within:ring-indigo-200 ${dragging ? "border-indigo-400 bg-indigo-50" : "border-slate-300 bg-slate-50 hover:bg-slate-100"}`}
          >
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" disabled={importing} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            {fileName ? (
              <>
                <span className="font-medium text-slate-900">{fileName}</span>
                <span className="text-xs text-slate-500">Drop or click to choose another file</span>
              </>
            ) : (
              <>
                <span className="text-slate-700">Drop a .csv file here, or click to choose one</span>
                <span className="text-xs text-slate-500">UTF-8, comma separated</span>
              </>
            )}
          </label>

          {checking && (
            <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
              <Icon icon={faSpinner} spin />
              Checking file...
            </p>
          )}
          {error && <Alert>{error}</Alert>}

          {report && !checking && (
            <>
              <p role="status" className="text-sm font-medium text-slate-900 tabular-nums">
                {report.errors.length === 0
                  ? `${plural(report.total, "row")} ready to import`
                  : report.errors.every((e) => e.row === 1)
                    ? "This file cannot be imported"
                    : `${plural(report.valid, "row")} ready, ${plural(problemRows, "row")} ${problemRows === 1 ? "has" : "have"} problems`}
              </p>

              {report.errors.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                    <Table className="rounded-none border-0">
                      <THead><tr><Th className="w-16">Row</Th><Th className="w-36">Column</Th><Th>Problem</Th></tr></THead>
                      <TBody>
                        {report.errors.slice(0, SHOWN_ERRORS).map((e, i) => (
                          <Tr key={i}>
                            <Td className="tabular-nums">{e.row}</Td>
                            <Td>{e.column ?? ""}</Td>
                            <Td className="text-rose-700">{e.message}</Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                  {report.errors.length > SHOWN_ERRORS && (
                    <p className="text-xs text-slate-500 tabular-nums">and {report.errors.length - SHOWN_ERRORS} more {report.errors.length - SHOWN_ERRORS === 1 ? "problem" : "problems"}</p>
                  )}
                  <p className="text-xs text-slate-500">Nothing is imported until every row is fixed. Correct the file and choose it again.</p>
                </div>
              )}

              {report.warnings.length > 0 && (
                <details className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                  <summary className="cursor-pointer select-none font-medium">{plural(report.warnings.length, "warning")}</summary>
                  <ul className="mt-1.5 list-disc pl-5 text-xs text-slate-600">
                    {report.warnings.map((w, i) => <li key={i}>{w.message}</li>)}
                  </ul>
                </details>
              )}

              {report.preview.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs text-slate-500">Preview of the first {plural(report.preview.length, "row")}</p>
                  <Table>
                    <THead><tr><Th className="w-12">Row</Th>{report.columns.map((c) => <Th key={c}>{c}</Th>)}</tr></THead>
                    <TBody>
                      {report.preview.map((p) => (
                        <Tr key={p.row}>
                          <Td className="tabular-nums">{p.row}</Td>
                          {report.columns.map((c) => <Td key={c} className="max-w-[150px] truncate" title={p.values[c]}>{p.values[c]}</Td>)}
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </div>
              )}
            </>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={importing}>Cancel</Button>
            <Button icon={importing ? faSpinner : faFileCsv} spin={importing} disabled={!canImport} onClick={commit}>
              {importing ? "Importing..." : report && report.total > 0 && report.errors.length === 0 ? `Import ${plural(report.total, "row")}` : "Import"}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

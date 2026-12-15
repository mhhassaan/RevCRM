"use client";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { apiDownload } from "@/lib/api";
import { errText } from "@/lib/errors";
import { faFileCsv, faSpinner } from "@fortawesome/free-solid-svg-icons";

interface Props {
  /** API path of the export endpoint, e.g. "/leads/export" */
  path: string;
  /** The list's current filters (same params as the list request, without paging). */
  query: Record<string, string | number | boolean | undefined>;
}

/**
 * Downloads the CSV for the filters currently shown. Uses fetch + blob (not a plain link) so a
 * 401 / 400 / 429 is shown as a message instead of saving an error JSON as "export.csv".
 */
export function ExportCsvButton({ path, query }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: string; note?: string } | null>(null);

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      const { blob, filename, truncated } = await apiDownload(path, query);
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      if (truncated) setMessage({ note: "Only the first 5,000 rows were exported. Narrow the filters to get the rest." });
    } catch (e) {
      setMessage({ error: `Export failed: ${errText(e)}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" icon={busy ? faSpinner : faFileCsv} spin={busy} disabled={busy} onClick={download}>
        {busy ? "Exporting…" : "Export CSV"}
      </Button>
      <div className="max-w-sm empty:hidden" aria-live="polite">
        {message?.error && <Alert>{message.error}</Alert>}
        {message?.note && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{message.note}</p>}
      </div>
    </div>
  );
}

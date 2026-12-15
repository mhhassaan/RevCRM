"use client";
import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { apiDownload } from "@/lib/api";
import { errText } from "@/lib/errors";
import { faDownload, faSpinner } from "@fortawesome/free-solid-svg-icons";

interface Props {
  /** API path of the export endpoint, e.g. "/leads/export" */
  path: string;
  /** The list's current filters (same params as the list request, without paging). */
  query: Record<string, string | number | boolean | undefined>;
  /** "link" renders a quiet text button (list footers). */
  look?: "button" | "link";
}

/**
 * Downloads the CSV for the filters currently shown. Uses fetch + blob (not a plain link) so a
 * 401 / 400 / 429 is shown as a message instead of saving an error JSON as "export.csv".
 */
export function ExportCsvButton({ path, query, look = "button" }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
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
      if (truncated) toast("Only the first 5,000 rows were exported. Narrow the filters to get the rest.", { duration: 8000 });
      else toast(`Exported ${filename}`);
    } catch (e) {
      toast(`Export failed: ${errText(e)}`, { duration: 8000 });
    } finally {
      setBusy(false);
    }
  }

  if (look === "link") {
    return (
      <button type="button" disabled={busy} onClick={download} className="press rounded text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50">
        {busy ? "Exporting..." : "Export CSV"}
      </button>
    );
  }
  return (
    <Button variant="secondary" size="sm" icon={busy ? faSpinner : faDownload} spin={busy} disabled={busy} onClick={download}>
      {busy ? "Exporting..." : "Export CSV"}
    </Button>
  );
}

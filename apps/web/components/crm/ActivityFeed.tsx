"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Kbd, Segmented, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { ACTIVITY_LABEL, formatRelative, STATUS_LABEL, toOptions } from "@/lib/format";
import type { ActivityItem, ActivityType, LeadStatusChange } from "@/lib/types";

interface Props {
  activities: ActivityItem[];
  /** Exactly one of these - the record the notes belong to. */
  parent: { leadId: string } | { dealId: string };
  onAdded: () => void;
  /** Lead pages: status changes, shown as quiet system rows between the notes, newest first by time. */
  statusChanges?: LeadStatusChange[];
  /** Render without the surrounding Card (used inside tabs). */
  bare?: boolean;
  /** Archived records take no new notes: hide the composer. */
  readOnly?: boolean;
}

const TYPES = toOptions(ACTIVITY_LABEL).map((o) => ({ value: o.value as ActivityType, label: o.label }));

/** Composer (Note / Call / Email / Meeting, Ctrl+Enter to add) on top of the newest-first list of activities. */
export function ActivityFeed({ activities, parent, onAdded, statusChanges = [], bare, readOnly }: Props) {
  const toast = useToast();
  const [type, setType] = useState<ActivityType>("NOTE");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!body.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await api("/activities", { method: "POST", body: { type, body: body.trim(), ...parent } });
      setBody("");
      toast(`${ACTIVITY_LABEL[type]} added`);
      setType("NOTE");
      onAdded();
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  // Notes and status changes interleaved by time, newest first (both lists arrive newest first already)
  type Row = { kind: "note"; at: number; a: ActivityItem } | { kind: "status"; at: number; s: LeadStatusChange };
  const rows: Row[] = [
    ...activities.map((a): Row => ({ kind: "note", at: Date.parse(a.createdAt), a })),
    ...statusChanges.map((s): Row => ({ kind: "status", at: Date.parse(s.changedAt), s })),
  ].sort((x, y) => y.at - x.at);

  const content = (
    <>
      {readOnly ? <div className="h-3" /> : <form onSubmit={submit} className="my-3.5 overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-100">
        <textarea
          aria-label="Activity text"
          placeholder="Add a note or log a call"
          rows={2}
          maxLength={5000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void submit(); } }}
          className="block min-h-14 w-full resize-none bg-white px-[11px] py-[9px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-app px-2 py-1.5">
          <Segmented aria-label="Type" options={TYPES} value={type} onChange={setType} />
          <span className="ml-auto flex items-center gap-1 text-xs text-slate-500"><Kbd>Ctrl</Kbd><Kbd>Enter</Kbd></span>
          <Button type="submit" size="sm" disabled={saving || !body.trim()}>{saving ? "Adding..." : "Add"}</Button>
        </div>
      </form>}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {rows.length === 0 ? <p className="py-6 text-center text-slate-500">No activity yet.</p> : (
        <ul>
          {rows.map((r) => r.kind === "note" ? (
            <li key={r.a.id} className="grid grid-cols-[62px_1fr_auto] gap-2.5 border-b border-slate-100 py-2.5 last:border-b-0">
              <span className="pt-px text-xs text-slate-500">{ACTIVITY_LABEL[r.a.type]}</span>
              <p className="max-w-[65ch] whitespace-pre-wrap text-slate-800">{r.a.body}</p>
              <span className="whitespace-nowrap text-xs text-slate-400">{r.a.author.name.split(" ")[0]}, {formatRelative(r.a.createdAt)}</span>
            </li>
          ) : (
            <li key={r.s.id} className="grid grid-cols-[62px_1fr_auto] gap-2.5 border-b border-slate-100 py-1.5 text-xs text-slate-500 last:border-b-0">
              <span aria-hidden />
              <p>{statusText(r.s)}</p>
              <span className="whitespace-nowrap text-slate-400">{formatRelative(r.s.changedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  if (bare) return content;
  return <Card title={`Activity (${activities.length})`}>{content}</Card>;
}


/** "Sara changed status from Contacted to Qualified" / "Sara created the lead as New" (first name; no name if the user is gone). */
function statusText(s: LeadStatusChange) {
  const who = s.changedBy?.name.split(" ")[0];
  const to = STATUS_LABEL[s.toStatus];
  if (!s.fromStatus) return who ? `${who} created the lead as ${to}` : `Lead created as ${to}`;
  const from = STATUS_LABEL[s.fromStatus];
  return who ? `${who} changed status from ${from} to ${to}` : `Status changed from ${from} to ${to}`;
}

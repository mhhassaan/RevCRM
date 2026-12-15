"use client";
import { useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { ACTIVITY_LABEL, formatDateTime, toOptions } from "@/lib/format";
import type { ActivityItem, ActivityType } from "@/lib/types";
import { faClockRotateLeft, faNoteSticky } from "@fortawesome/free-solid-svg-icons";

interface Props {
  activities: ActivityItem[];
  /** Exactly one of these - the record the notes belong to. */
  parent: { leadId: string } | { dealId: string };
  onAdded: () => void;
}

/** "Add note" form on top of the newest-first list of activities. */
export function ActivityFeed({ activities, parent, onAdded }: Props) {
  const [type, setType] = useState<ActivityType>("NOTE");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/activities", { method: "POST", body: { type, body, ...parent } });
      setBody("");
      setType("NOTE");
      onAdded();
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title={`Activity (${activities.length})`} icon={faClockRotateLeft}>
      <form onSubmit={submit} className="mb-4 space-y-2 border-b border-slate-100 pb-4">
        <Textarea aria-label="Add a note" placeholder="Add a note..." required maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
        {error && <Alert>{error}</Alert>}
        <div className="flex items-center justify-between gap-2">
          <div className="w-36"><Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value as ActivityType)} options={toOptions(ACTIVITY_LABEL)} /></div>
          <Button type="submit" size="sm" disabled={saving || !body.trim()} icon={faNoteSticky}>{saving ? "Saving..." : "Add note"}</Button>
        </div>
      </form>
      {activities.length === 0 ? <p className="text-sm text-slate-500">No activity recorded yet.</p> : (
        <ul className="space-y-3">
          {activities.map((a) => (
            <li key={a.id} className="text-sm">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Badge>{ACTIVITY_LABEL[a.type]}</Badge> {a.author.name} - {formatDateTime(a.createdAt)}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-slate-800">{a.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

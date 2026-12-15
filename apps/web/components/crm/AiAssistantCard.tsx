"use client";
import { useState } from "react";
import { Alert, Button, Card, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { faCopy, faFloppyDisk, faRotate, faSpinner, faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";

interface Summary { summary: string; followUps: string[]; generatedAt: string; model: string }
interface Draft { subject: string; body: string; generatedAt: string; model: string }

const PURPOSES = [
  { value: "INTRO", label: "Introduction" },
  { value: "FOLLOW_UP", label: "Follow-up" },
  { value: "PROPOSAL", label: "Proposal" },
  { value: "CHECK_IN", label: "Check-in" },
];
const TONES = [
  { value: "PROFESSIONAL", label: "Professional" },
  { value: "FRIENDLY", label: "Friendly" },
  { value: "CONCISE", label: "Concise" },
];

/**
 * AI Assistant for one lead: summary + email draft. Everything goes through the backend
 * (/api/ai/...); the browser never sees the AI key. Results are only shown here: nothing is
 * saved or sent unless the user explicitly clicks "Save as activity" / copies the text.
 */
export function AiAssistantCard({ leadId, archived, onActivitySaved }: { leadId: string; archived: boolean; onActivitySaved: () => void }) {
  // --- summary ---
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // --- email draft ---
  const [purpose, setPurpose] = useState("FOLLOW_UP");
  const [tone, setTone] = useState("PROFESSIONAL");
  const [instructions, setInstructions] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subject, setSubject] = useState(""); // editable copies of the generated text
  const [body, setBody] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function generateSummary() {
    setSummaryBusy(true);
    setSummaryError(null);
    try {
      setSummary(await api<Summary>(`/ai/leads/${leadId}/summary`, { method: "POST" }));
    } catch (e) {
      setSummaryError(errText(e));
    } finally {
      setSummaryBusy(false);
    }
  }

  async function generateDraft() {
    setDraftBusy(true);
    setDraftError(null);
    setNotice(null);
    try {
      const d = await api<Draft>(`/ai/leads/${leadId}/email-draft`, {
        method: "POST",
        body: { purpose, tone, ...(instructions.trim() && { instructions: instructions.trim() }) },
      });
      setDraft(d);
      setSubject(d.subject);
      setBody(d.body);
    } catch (e) {
      setDraftError(errText(e));
    } finally {
      setDraftBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setNotice("Copied to clipboard.");
    } catch {
      setNotice("Could not copy automatically - select the text and copy it manually.");
    }
  }

  /** Only runs on an explicit click: records the (edited) draft as an EMAIL activity. Nothing is sent. */
  async function saveAsActivity() {
    setSaving(true);
    setDraftError(null);
    setNotice(null);
    try {
      await api("/activities", { method: "POST", body: { type: "EMAIL", body: `Subject: ${subject}\n\n${body}`, leadId } });
      setNotice("Saved to the activity log (the email was not sent).");
      onActivitySaved();
    } catch (e) {
      setDraftError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="AI Assistant" icon={faWandMagicSparkles}>
      <p className="mb-4 text-xs text-slate-500">
        Sends to the AI provider: name, company, status, notes, recent activity and deals - not email or phone.
      </p>

      <section className="space-y-3" aria-label="Lead summary">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Lead summary</h3>
          <Button size="sm" variant={summary ? "secondary" : "primary"} icon={summaryBusy ? faSpinner : summary ? faRotate : faWandMagicSparkles} spin={summaryBusy} onClick={generateSummary} disabled={summaryBusy}>
            {summaryBusy ? "Generating..." : summary ? "Regenerate" : "Generate summary"}
          </Button>
        </div>
        {summaryError && <Alert>{summaryError}</Alert>}
        {summary && (
          <div className="space-y-2 text-sm text-slate-800">
            <p className="whitespace-pre-wrap">{summary.summary}</p>
            {summary.followUps.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">Follow-up ideas</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {summary.followUps.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs text-slate-500">Generated {formatDateTime(summary.generatedAt)} · AI-generated, verify before use</p>
          </div>
        )}
      </section>

      <hr className="my-4 border-slate-100" />

      <section className="space-y-3" aria-label="Email draft">
        <h3 className="text-sm font-semibold text-slate-900">Email draft</h3>
        <div className="grid grid-cols-2 gap-2">
          <Select label="Purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} options={PURPOSES} />
          <Select label="Tone" value={tone} onChange={(e) => setTone(e.target.value)} options={TONES} />
        </div>
        <Textarea label="Instructions (optional)" rows={2} maxLength={500} placeholder="e.g. mention the demo next week" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        <Button size="sm" variant={draft ? "secondary" : "primary"} icon={draftBusy ? faSpinner : draft ? faRotate : faWandMagicSparkles} spin={draftBusy} onClick={generateDraft} disabled={draftBusy}>
          {draftBusy ? "Generating..." : draft ? "Regenerate" : "Generate draft"}
        </Button>
        {draftError && <Alert>{draftError}</Alert>}
        {draft && (
          <div className="space-y-2">
            <Input label="Subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Textarea label="Body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={copy} icon={faCopy}>Copy to clipboard</Button>
              {!archived && (
                <Button size="sm" variant="secondary" onClick={saveAsActivity} disabled={saving || !subject.trim() || !body.trim()} icon={faFloppyDisk}>
                  {saving ? "Saving..." : "Save as activity"}
                </Button>
              )}
            </div>
            {notice && <p role="status" className="text-xs text-green-700">{notice}</p>}
            <p className="text-xs text-slate-500">
              Drafts are never sent automatically. Generated {formatDateTime(draft.generatedAt)} · AI-generated, verify before use
            </p>
          </div>
        )}
      </section>
    </Card>
  );
}

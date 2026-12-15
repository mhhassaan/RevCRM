"use client";
import { useState } from "react";
import { Alert, Button, ConfirmDialog, Icon, Input, Select, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { aiErrText } from "@/lib/errors";
import { faRotate, faSpinner } from "@fortawesome/free-solid-svg-icons";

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

const box = "rounded-lg border border-slate-200 bg-white px-[11px] py-2.5";
const boxTitle = "mb-1.5 flex items-center justify-between gap-1.5 text-xs font-semibold text-slate-900";
const caption = "mt-2 text-[11.5px] text-slate-500";

/** Inline error with a retry button (503 not configured, 504 timeout, 502 provider error). */
function AiError({ message, onRetry, busy }: { message: string; onRetry: () => void; busy: boolean }) {
  return (
    <div className="space-y-2">
      <Alert>{message}</Alert>
      <Button size="sm" variant="secondary" onClick={onRetry} disabled={busy}>Try again</Button>
    </div>
  );
}

const Working = ({ text }: { text: string }) => (
  <p role="status" className="flex items-center gap-2 text-slate-500">
    <Icon icon={faSpinner} spin className="text-slate-400" />
    {text}
  </p>
);

/**
 * AI assistant for one lead: summary + email draft. Everything goes through the backend
 * (/api/ai/...); the browser never sees the AI key. Results are only shown here: nothing is
 * saved or sent unless the user explicitly clicks "Save as activity" / copies the text.
 */
export function AiAssistantCard({ leadId, archived, onActivitySaved }: { leadId: string; archived: boolean; onActivitySaved: () => void }) {
  const toast = useToast();
  // --- summary ---
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // --- email draft ---
  const [emailOpen, setEmailOpen] = useState(false);
  const [purpose, setPurpose] = useState("FOLLOW_UP");
  const [tone, setTone] = useState("PROFESSIONAL");
  const [instructions, setInstructions] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subject, setSubject] = useState(""); // editable copies of the generated text
  const [body, setBody] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);

  async function generateSummary() {
    setSummaryBusy(true);
    setSummaryError(null);
    try {
      setSummary(await api<Summary>(`/ai/leads/${leadId}/summary`, { method: "POST" }));
    } catch (e) {
      setSummaryError(aiErrText(e));
    } finally {
      setSummaryBusy(false);
    }
  }

  async function generateDraft() {
    setEmailOpen(true);
    setDraftBusy(true);
    setDraftError(null);
    try {
      const d = await api<Draft>(`/ai/leads/${leadId}/email-draft`, {
        method: "POST",
        body: { purpose, tone, ...(instructions.trim() && { instructions: instructions.trim() }) },
      });
      setDraft(d);
      setSubject(d.subject);
      setBody(d.body);
    } catch (e) {
      setDraftError(aiErrText(e));
    } finally {
      setDraftBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      toast("Copied to clipboard");
    } catch {
      toast("Could not copy. Select the text and copy it manually.");
    }
  }

  /** Only runs after the user confirms: records the (edited) draft as an EMAIL activity. Nothing is sent. */
  async function saveAsActivity() {
    setSaving(true);
    try {
      await api("/activities", { method: "POST", body: { type: "EMAIL", body: `Subject: ${subject}\n\n${body}`, leadId } });
      setConfirmSave(false);
      toast("Saved to activity");
      onActivitySaved();
    } catch (e) {
      setConfirmSave(false);
      setDraftError(aiErrText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h3 className="mb-0.5 text-sm font-semibold text-slate-900">AI assistant</h3>
      <p className="mb-2.5 text-xs text-slate-500">Drafts and summaries from this lead&apos;s saved details. You stay in control.</p>
      <div className="flex gap-1.5">
        <Button variant="secondary" className="flex-1" onClick={generateSummary} disabled={summaryBusy}>Generate summary</Button>
        <Button variant="secondary" className="flex-1" onClick={() => setEmailOpen(true)}>Draft email</Button>
      </div>

      <div className="mt-3 flex flex-col gap-2.5" aria-live="polite">
        {(summaryBusy || summaryError || summary) && (
          <section className={box} aria-label="Summary">
            <h4 className={boxTitle}>
              Summary
              {summary && !summaryBusy && (
                <Button size="sm" variant="secondary" icon={faRotate} onClick={generateSummary}>Regenerate</Button>
              )}
            </h4>
            {summaryBusy ? <Working text="Generating summary" />
              : summaryError ? <AiError message={summaryError} onRetry={generateSummary} busy={summaryBusy} />
              : summary && (
                <>
                  <p className="whitespace-pre-wrap text-[12.5px] leading-normal text-slate-700">{summary.summary}</p>
                  {summary.followUps.length > 0 && (
                    <>
                      <h4 className="mb-1 mt-3 text-xs font-semibold text-slate-900">Follow-up considerations</h4>
                      <ul className="list-disc space-y-1 pl-4 text-[12.5px] leading-normal text-slate-700">
                        {summary.followUps.map((f, i) => <li key={i}>{f}</li>)}
                      </ul>
                    </>
                  )}
                  <p className={caption}>Based on saved lead details and notes</p>
                </>
              )}
          </section>
        )}

        {(emailOpen || draft || draftBusy || draftError) && (
          <section className={box} aria-label="Draft email">
            <h4 className={boxTitle}>Draft email</h4>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Select label="Purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} options={PURPOSES} />
              <Select label="Tone" value={tone} onChange={(e) => setTone(e.target.value)} options={TONES} />
            </div>
            <Textarea label="Instructions (optional)" rows={2} maxLength={500} placeholder="e.g. mention the demo next week" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            <Button size="sm" variant="secondary" className="mt-2" icon={draftBusy ? faSpinner : undefined} spin={draftBusy} onClick={generateDraft} disabled={draftBusy}>
              {draftBusy ? "Drafting..." : draft ? "Redraft" : "Create draft"}
            </Button>
            {draftBusy ? <div className="mt-2.5"><Working text="Drafting email" /></div>
              : draftError ? <div className="mt-2.5"><AiError message={draftError} onRetry={generateDraft} busy={draftBusy} /></div>
              : draft && (
                <div className="mt-2.5 space-y-2">
                  <Input label="Subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
                  <Textarea label="Body" rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" onClick={copy}>Copy</Button>
                    {!archived && (
                      <Button size="sm" variant="secondary" onClick={() => setConfirmSave(true)} disabled={!subject.trim() || !body.trim()}>Save as activity</Button>
                    )}
                  </div>
                  <p className={caption}>Nothing is sent automatically.</p>
                </div>
              )}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirmSave}
        title="Save as activity"
        message="Record this draft in the lead's activity log as an email. It is not sent to anyone."
        confirmLabel="Save"
        danger={false}
        busy={saving}
        onConfirm={saveAsActivity}
        onCancel={() => setConfirmSave(false)}
      />
    </div>
  );
}

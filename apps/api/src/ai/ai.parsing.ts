import { AiInvalidResponseException } from './ai.errors';

/** Parse the model's reply as a JSON object. Tolerates ```json fences. Anything else => invalid response. */
export function parseJsonObject(raw: string): Record<string, unknown> {
  let text = (raw ?? '').trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new AiInvalidResponseException();
}

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};

/** { summary: non-empty string, followUps: string[] } -> trimmed, capped (max 5 follow-ups). */
export function validateSummary(raw: string): { summary: string; followUps: string[] } {
  const obj = parseJsonObject(raw);
  const summary = clean(obj.summary, 2000);
  if (!summary || !Array.isArray(obj.followUps) || obj.followUps.some((f) => typeof f !== 'string')) {
    throw new AiInvalidResponseException();
  }
  const followUps = (obj.followUps as string[]).map((f) => clean(f, 300)).filter((f): f is string => !!f).slice(0, 5);
  return { summary, followUps };
}

/** { subject: non-empty string (<=150), body: non-empty string } */
export function validateEmailDraft(raw: string): { subject: string; body: string } {
  const obj = parseJsonObject(raw);
  const subject = clean(obj.subject, 150);
  const body = clean(obj.body, 5000);
  if (!subject || !body) throw new AiInvalidResponseException();
  return { subject, body };
}

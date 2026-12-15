import { ApiError } from "./api";

/** One readable line for any thrown error (validation errors are joined). */
export const errText = (e: unknown) => (e instanceof ApiError ? e.messages.join(" • ") : "Something went wrong");

/** Readable message for a failed AI request (503 not configured, 504 timeout, 502 provider problem). */
export function aiErrText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 503) return "The AI assistant is not set up on this server yet. Ask an administrator to configure it.";
    if (e.status === 504) return "The AI service did not respond in time. Try again in a moment.";
    if (e.status === 502) return "The AI service returned an error. Try again in a moment.";
    if (e.status === 429) return "Too many AI requests. Wait a minute and try again.";
  }
  return errText(e);
}

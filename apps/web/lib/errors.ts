import { ApiError } from "./api";

/** One readable line for any thrown error (validation errors are joined). */
export const errText = (e: unknown) => (e instanceof ApiError ? e.messages.join(" • ") : "Something went wrong");

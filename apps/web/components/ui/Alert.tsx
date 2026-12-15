import type { ReactNode } from "react";
import { faCircleExclamation, faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";

/** Inline message for API / validation errors (default) or neutral info. */
export function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" }) {
  const error = tone === "error";
  return (
    <p
      role={error ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}
    >
      <Icon icon={error ? faCircleExclamation : faCircleInfo} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

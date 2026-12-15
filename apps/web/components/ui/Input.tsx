import { useId, type InputHTMLAttributes, type ReactNode } from "react";

export const fieldClass =
  "block w-full rounded-md border border-slate-200 bg-white px-[9px] text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid=true]:border-amber-500";

/** Label above, optional hint / error below. Shared by Input, Select and Textarea. */
export function Field({ label, hint, error, id, children }: { label?: string; hint?: string; error?: string | null; id: string; children: ReactNode }) {
  if (!label && !hint && !error) return <>{children}</>;
  return (
    <div className="flex min-w-0 flex-col gap-[3px]">
      {label && <label htmlFor={id} className="text-xs text-slate-500">{label}</label>}
      {children}
      {error ? <span id={`${id}-msg`} className="text-xs text-warn">{error}</span> : hint ? <span id={`${id}-msg`} className="text-[11.5px] text-slate-400">{hint}</span> : null}
    </div>
  );
}

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string | null;
}

export function Input({ label, hint, error, id, className = "", ...rest }: Props) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${fid}-msg` : undefined}
        {...rest}
        className={`${/(^|\s)h-/.test(className) ? "" : "h-[30px]"} ${fieldClass} ${className}`}
      />
    </Field>
  );
}

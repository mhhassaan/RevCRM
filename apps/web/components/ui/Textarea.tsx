import { useId, type TextareaHTMLAttributes } from "react";
import { Field, fieldClass } from "./Input";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string | null;
}

export function Textarea({ label, hint, error, id, className = "", rows = 3, ...rest }: Props) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <textarea
        id={fid}
        rows={rows}
        aria-invalid={error ? true : undefined}
        {...rest}
        className={`py-1.5 leading-[1.45] ${fieldClass} ${className}`}
      />
    </Field>
  );
}

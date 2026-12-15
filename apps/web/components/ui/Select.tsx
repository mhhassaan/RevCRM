import { useId, type SelectHTMLAttributes } from "react";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { Field, fieldClass } from "./Input";
import { Icon } from "./Icon";

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string | null;
  options: { value: string; label: string }[];
}

export function Select({ label, hint, error, options, id, className = "", ...rest }: Props) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <span className="relative block">
        <select
          id={fid}
          aria-invalid={error ? true : undefined}
          {...rest}
          className={`${/(^|\s)h-/.test(className) ? "" : "h-[30px]"} appearance-none pr-7 ${fieldClass} ${className}`}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon icon={faChevronDown} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400" />
      </span>
    </Field>
  );
}

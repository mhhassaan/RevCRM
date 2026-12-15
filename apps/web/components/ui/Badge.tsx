import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "./Icon";

type Tone = "gray" | "green" | "red" | "blue" | "yellow" | "purple";

/** Status colour is only a small dot; the pill itself stays neutral. */
const dots: Record<Tone, string> = {
  gray: "bg-slate-400",
  green: "bg-emerald-500",
  red: "bg-rose-500",
  blue: "bg-blue-500",
  yellow: "bg-amber-500",
  purple: "bg-violet-500",
};

interface Props {
  /** Picks the dot colour. "gray" shows no dot. */
  tone?: Tone;
  icon?: IconDefinition;
  /** Force a dot of this tone, or a custom CSS colour (`#10b981`). */
  dot?: Tone | string | boolean;
  /** Use warning text colour (overdue etc.). */
  warn?: boolean;
  children: ReactNode;
}

export function Badge({ tone = "gray", icon, dot, warn, children }: Props) {
  const dotClass = typeof dot === "string" && dot in dots ? dots[dot as Tone] : tone !== "gray" || dot === true ? dots[tone] : "";
  const customColor = typeof dot === "string" && !(dot in dots) ? dot : undefined;
  return (
    <span className={`inline-flex h-[18px] items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-100 px-1.5 text-[11.5px] ${warn ? "text-warn" : "text-slate-700"}`}>
      {icon && <Icon icon={icon} className="text-[0.85em]" />}
      {(dotClass || customColor) && <span className={`size-1.5 shrink-0 rounded-full ${dotClass}`} style={customColor ? { background: customColor } : undefined} aria-hidden />}
      {children}
    </span>
  );
}

/** A coloured status dot on its own (stage / status lists). */
export function Dot({ color, className = "" }: { color: string; className?: string }) {
  return <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} style={{ background: color }} aria-hidden />;
}

import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "./Icon";

type Tone = "gray" | "green" | "red" | "blue" | "yellow" | "purple";

const tones: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-700",
  green: "bg-green-100 text-green-800",
  red: "bg-red-100 text-red-800",
  blue: "bg-blue-100 text-blue-800",
  yellow: "bg-amber-100 text-amber-800",
  purple: "bg-purple-100 text-purple-800",
};

export function Badge({ tone = "gray", icon, children }: { tone?: Tone; icon?: IconDefinition; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {icon && <Icon icon={icon} className="text-[0.85em]" />}
      {children}
    </span>
  );
}

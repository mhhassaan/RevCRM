import type { ButtonHTMLAttributes } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "./Icon";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary: "border border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700 hover:border-indigo-700",
  secondary: "border border-slate-200 bg-white text-slate-900 hover:bg-slate-100",
  danger: "border border-rose-200 bg-white text-rose-800 hover:bg-rose-50",
  ghost: "border border-transparent bg-transparent text-slate-700 hover:bg-slate-100",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
  /** Optional leading icon (decorative; keep the text label). */
  icon?: IconDefinition;
  /** Spin the icon (loading state). */
  spin?: boolean;
}

/** Class string for anything that should look like a Button (e.g. a Next <Link>). */
export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" = "md", extra = "") {
  const dims = size === "sm" ? "h-[26px] px-[9px] text-xs" : "h-[30px] px-3 text-sm";
  return `press inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium disabled:cursor-default disabled:opacity-50 ${dims} ${styles[variant]} ${extra}`;
}

export function Button({ variant = "primary", size = "md", className = "", type = "button", icon, spin, children, ...rest }: ButtonProps) {
  return (
    <button type={type} {...rest} className={buttonClass(variant, size, className)}>
      {icon && <Icon icon={icon} spin={spin} />}
      {children}
    </button>
  );
}

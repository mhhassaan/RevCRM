import type { ReactNode } from "react";
import { faCircleExclamation } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";

/** Red box for API / validation errors. Pass a string or several messages. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      <Icon icon={faCircleExclamation} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

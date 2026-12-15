import type { ReactNode } from "react";

/** Red box for API / validation errors. Pass a string or several messages. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  );
}

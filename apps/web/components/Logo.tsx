import { faArrowTrendUp } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "@/components/ui/Icon";

/** RevCRM brand: a revenue-trend icon in an indigo rounded square + the "RevCRM" wordmark. */
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={`inline-flex items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm ${
          big ? "h-11 w-11 text-xl" : "h-8 w-8 text-base"
        }`}
      >
        <Icon icon={faArrowTrendUp} />
      </span>
      <span className={`tracking-tight text-slate-900 ${big ? "text-3xl" : "text-xl"}`}>
        <span className="font-bold text-indigo-600">Rev</span>
        <span className="font-semibold">CRM</span>
      </span>
    </span>
  );
}

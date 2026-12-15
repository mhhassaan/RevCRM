import { faArrowTrendUp } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "@/components/ui/Icon";

/** RevCRM brand: a trend icon in an indigo rounded square, optionally with the wordmark. */
export function Logo({ wordmark = true, className = "" }: { wordmark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-[15px] text-white">
        <Icon icon={faArrowTrendUp} />
      </span>
      {wordmark && <span className="text-[15px] font-semibold tracking-[-0.02em] text-slate-900">RevCRM</span>}
    </span>
  );
}

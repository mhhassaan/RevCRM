import { faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";

interface Props {
  page: number;
  totalPages: number;
  total: number;
  /** Rows per page, for the "1-15 of 30" label. Without it the label is just the total. */
  pageSize?: number;
  onChange: (page: number) => void;
}

const arrowBtn =
  "press grid size-6 place-items-center rounded-[5px] border border-slate-200 bg-white text-[11px] hover:bg-slate-100 disabled:opacity-50";

export function Pagination({ page, totalPages, total, pageSize, onChange }: Props) {
  const label =
    total === 0 ? "0 results"
    : pageSize ? `${(page - 1) * pageSize + 1}-${Math.min(total, page * pageSize)} of ${total}`
    : `${total} result${total === 1 ? "" : "s"}`;
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-xs text-slate-500">
      <span>{label}</span>
      <span className="inline-flex items-center gap-2">
        <button type="button" aria-label="Previous page" className={arrowBtn} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <Icon icon={faChevronLeft} />
        </button>
        <button type="button" aria-label="Next page" className={arrowBtn} disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          <Icon icon={faChevronRight} />
        </button>
      </span>
    </div>
  );
}

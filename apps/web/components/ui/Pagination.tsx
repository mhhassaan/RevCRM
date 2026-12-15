import { faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { Button } from "./Button";
import { Icon } from "./Icon";

interface Props {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, totalPages, total, onChange }: Props) {
  return (
    <div className="flex items-center justify-between py-3 text-sm text-slate-600">
      <span>
        {total} result{total === 1 ? "" : "s"} - page {page} of {Math.max(totalPages, 1)}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <Icon icon={faChevronLeft} className="text-[0.8em]" />
          Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Next
          <Icon icon={faChevronRight} className="text-[0.8em]" />
        </Button>
      </div>
    </div>
  );
}

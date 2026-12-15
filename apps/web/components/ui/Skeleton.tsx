/** Pulsing placeholder block. Size it with className (`h-3 w-24`). Decorative. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse-soft rounded bg-slate-200 motion-reduce:animate-none ${className}`} />;
}

/** A column of list-row skeletons (36px rows, like a dense list). */
export function SkeletonRows({ rows = 6, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-9 items-center gap-2.5 border-b border-slate-100 px-3">
          <Skeleton className="h-2.5" />
          <Skeleton className="ml-auto h-2.5 w-1/4" />
        </div>
      ))}
    </div>
  );
}

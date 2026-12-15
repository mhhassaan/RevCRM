/** Right pane when no lead is selected (the list lives in layout.tsx). */
export default function LeadsIndexPage() {
  return (
    <div className="grid h-full place-items-center px-6 text-center">
      <div>
        <p className="font-semibold text-slate-900">Select a lead</p>
        <p className="mt-0.5 text-slate-500">Pick a lead from the list to see its details, tasks and deals.</p>
      </div>
    </div>
  );
}

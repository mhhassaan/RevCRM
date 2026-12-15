import { Card } from "@/components/ui";

/** Placeholder body for sections that arrive in later phases. */
export function ComingSoon({ title, phase }: { title: string; phase: number }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <Card>
        <p className="text-sm text-slate-600">Coming in Phase {phase}.</p>
      </Card>
    </div>
  );
}

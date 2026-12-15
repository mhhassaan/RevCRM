"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { Button, Input } from "@/components/ui";
import { Logo } from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api("/auth/login", { method: "POST", body: { email, password } });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.messages.join(" ") : "Could not reach the server");
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-app p-4">
      <div className="w-[360px] max-w-full rounded-xl border border-slate-200 bg-white px-7 pb-[22px] pt-7 shadow-[0_8px_28px_rgba(15,23,42,0.06)]">
        <Logo className="mb-[18px]" />
        <h1 className="mb-1 text-xl font-semibold">Sign in</h1>
        <p className="mb-4 text-slate-500">Use your work email to continue.</p>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Input label="Email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="h-[34px]" />
          <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-[34px]" />
          <div role="alert" className="min-h-[18px] text-[12.5px] text-rose-800">{error}</div>
          <Button type="submit" disabled={loading} className="h-[34px] w-full">
            {loading ? "Signing in..." : "Sign in"}
          </Button>
        </form>
        <div className="mt-3.5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
          Demo accounts
          <br />
          <code className="font-mono text-[11.5px] text-slate-700">sara@crm.local</code> / <code className="font-mono text-[11.5px] text-slate-700">Sales123!</code> (sales rep)
          <br />
          <code className="font-mono text-[11.5px] text-slate-700">admin@crm.local</code> / <code className="font-mono text-[11.5px] text-slate-700">Admin123!</code> (admin)
        </div>
      </div>
    </main>
  );
}

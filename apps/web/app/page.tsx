import { redirect } from "next/navigation";

// proxy.ts also handles this, but keep a fallback for safety
export default function Home() {
  redirect("/dashboard");
}

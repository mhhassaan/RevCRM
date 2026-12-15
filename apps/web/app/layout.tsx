import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
// Font Awesome ships its own CSS. Import it here and turn off the runtime injection so the
// SVG icons are correctly sized on first paint (no flash of huge icons before hydration).
import { config } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";

config.autoAddCss = false;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "RevCRM", template: "%s · RevCRM" },
  description: "RevCRM — AI-powered CRM & sales management: leads, deals, tasks and an AI assistant in one place.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}

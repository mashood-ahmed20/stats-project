import type { Metadata } from "next";
import Link from "next/link";
import "remixicon/fonts/remixicon.css";
import "./globals.css";
import SiteNav from "@/components/SiteNav";
import { API_BASE } from "@/lib/api";

export const metadata: Metadata = {
  title: "E-Commerce Customer Behaviour Intelligence",
  description:
    "Local analytics platform over four e-commerce datasets: behaviour funnel, product recommendations, cart abandonment, retention/churn and purchase-intention modelling.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <div className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <Link href="/" className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <i className="ri-store-3-line text-lg" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold leading-4 text-slate-900">Customer Behaviour Intelligence</span>
                <span className="block text-[11px] leading-4 text-slate-500">E-commerce analytics · local build</span>
              </span>
            </Link>
            <SiteNav />
          </div>
        </div>
        <main>{children}</main>
        <footer className="mt-12 border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8">
            <p>FastAPI + Next.js · statistical evidence only, no external services · data stays on this machine.</p>
            <p>
              API <span className="font-mono text-slate-600">{API_BASE}</span>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}

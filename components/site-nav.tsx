"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare } from "lucide-react";

const PROVIDERS = [
  { href: "/pvadeals", label: "PvaDeals", repo: "https://github.com/J1BON/PvaDeals" },
  { href: "/durain", label: "Durain SMS", repo: "https://github.com/J1BON/Durain-SMS" },
] as const;

export function SiteNav() {
  const pathname = usePathname();
  const onLogin = pathname === "/login";

  if (onLogin) return null;

  return (
    <nav className="sticky top-0 z-40 border-b border-base-300/80 bg-base-100/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-2.5">
        <Link
          href="/pvadeals"
          className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-base-content"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-base-300 bg-base-200/60">
            <MessageSquare className="h-4 w-4 text-primary" strokeWidth={1.75} />
          </span>
          <span className="truncate">OTP - J1BON</span>
        </Link>
        <div className="flex items-center gap-1 rounded-xl border border-base-300/80 bg-base-200/40 p-0.5">
          {PROVIDERS.map(({ href, label, repo }) => {
            const active =
              pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                title={repo}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? "bg-primary text-primary-content shadow-sm"
                    : "text-base-content/70 hover:bg-base-100 hover:text-base-content"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

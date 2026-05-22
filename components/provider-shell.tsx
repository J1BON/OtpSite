import type { ReactNode } from "react";

/** Shared page chrome below the top nav. */
export function ProviderShell({
  children,
  provider,
}: {
  children: ReactNode;
  provider: "pvadeals" | "durain";
}) {
  return (
    <div
      className="mx-auto flex min-h-[calc(100dvh-3.25rem)] max-w-md flex-col px-4 py-6 sm:py-8"
      data-provider={provider}
      data-app="otp-j1bon"
    >
      {children}
    </div>
  );
}

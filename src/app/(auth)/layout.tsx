import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-4 py-8 sm:px-8">
      <div className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-8">
        <p className="mb-4 text-sm font-bold text-brand-700">SIMRT</p>
        {children}
      </div>
    </main>
  );
}

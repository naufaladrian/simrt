"use client";

import { useLinkStatus } from "next/link";

export function LinkPendingHint({ label = "Memuat…" }: { label?: string }) {
  const { pending } = useLinkStatus();

  return (
    <>
      <span
        aria-hidden="true"
        className={`ml-2 inline-block size-2 shrink-0 rounded-full bg-current motion-safe:animate-pulse ${pending ? "opacity-70" : "opacity-0"}`}
      />
      <span role="status" className="sr-only">
        {pending ? label : ""}
      </span>
    </>
  );
}

"use client";

import { useLinkStatus } from "next/link";

import { LoadingOverlay } from "./loading-overlay";

export function LinkPendingHint({ label = "Memuat…" }: { label?: string }) {
  const { pending } = useLinkStatus();

  return pending ? <LoadingOverlay label={label} /> : null;
}

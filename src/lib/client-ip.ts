import { isIP } from "node:net";
import { getClientIpHeader, getTrustedProxyCount } from "@/lib/env";

export type HeaderSource = {
  get(name: string): string | null;
};

const MAX_IP_LENGTH = 45;

function normalizeIp(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const candidate = value.trim();

  if (candidate.length === 0 || candidate.length > MAX_IP_LENGTH) {
    return null;
  }

  return isIP(candidate) ? candidate : null;
}

/**
 * Mengambil IP klien hanya dari sumber yang tepercaya. Entri x-forwarded-for
 * di sebelah kiri dapat dipalsukan klien dan tidak pernah dipakai.
 */
export function getClientIp(headers: HeaderSource): string | null {
  const configuredHeader = getClientIpHeader();

  if (configuredHeader) {
    return normalizeIp(headers.get(configuredHeader.toLowerCase()));
  }

  const forwardedFor = headers.get("x-forwarded-for");

  if (!forwardedFor) {
    return null;
  }

  const trustedProxyCount = getTrustedProxyCount();

  if (trustedProxyCount < 1) {
    return null;
  }

  const entries = forwardedFor.split(",");
  const index = entries.length - trustedProxyCount;

  return normalizeIp(entries[index]);
}

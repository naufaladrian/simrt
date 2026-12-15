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

  // Zona IPv6 (mis. fe80::1%eth0) bergantung pada antarmuka pengirim dan tidak
  // boleh dipakai sebagai identitas klien.
  if (candidate.includes("%")) {
    return null;
  }

  return isIP(candidate) ? candidate : null;
}

function stripLeadingZeros(group: string): string {
  return group.replace(/^0+/, "") || "0";
}

function expandIpv6Groups(value: string): string[] {
  let text = value;

  // Ubah akhiran IPv4 bertitik menjadi dua kelompok heksadesimal.
  if (text.includes(".")) {
    const separator = text.lastIndexOf(":");
    const ipv4 = text.slice(separator + 1);

    if (separator !== -1 && isIP(ipv4) === 4) {
      const octets = ipv4.split(".").map(Number);
      const high = (octets[0] << 8) | octets[1];
      const low = (octets[2] << 8) | octets[3];
      text = `${text.slice(0, separator + 1)}${high.toString(16)}:${low.toString(16)}`;
    }
  }

  if (!text.includes("::")) {
    return text.split(":");
  }

  const [left = "", right = ""] = text.split("::");
  const leftGroups = left ? left.split(":") : [];
  const rightGroups = right ? right.split(":") : [];
  const missing = Math.max(0, 8 - leftGroups.length - rightGroups.length);

  return [...leftGroups, ...Array.from({ length: missing }, () => "0"), ...rightGroups];
}

function ipv4FromMappedGroups(groups: string[]): string | null {
  if (groups.length !== 8) {
    return null;
  }

  const normalized = groups.map(stripLeadingZeros);
  const isMapped =
    normalized.slice(0, 5).every((group) => group === "0") &&
    normalized[5].toLowerCase() === "ffff";

  if (!isMapped) {
    return null;
  }

  const high = Number.parseInt(normalized[6], 16);
  const low = Number.parseInt(normalized[7], 16);

  if (!Number.isFinite(high) || !Number.isFinite(low)) {
    return null;
  }

  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/**
 * Menormalkan IP untuk bucket rate limit. IPv6 dibatasi ke prefiks /64 karena
 * satu klien biasanya memegang seluruh /64 dan dapat berganti alamat penuh.
 */
export function normalizeIpForRateLimit(ip: string): string {
  const value = ip.trim().toLowerCase();

  if (isIP(value) === 4) {
    return value;
  }

  const groups = expandIpv6Groups(value);
  const mappedIpv4 = ipv4FromMappedGroups(groups);

  if (mappedIpv4) {
    return mappedIpv4;
  }

  return `v6:${groups.slice(0, 4).map(stripLeadingZeros).join(":")}`;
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

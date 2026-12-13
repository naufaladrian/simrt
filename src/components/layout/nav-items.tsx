import type { ComponentType, SVGProps } from "react";

import {
  CalendarIcon,
  HierarchyIcon,
  HomeIcon,
  ImagesIcon,
  SettingsIcon,
  UsersIcon,
  WalletIcon,
} from "./icons";

export type NavItem = {
  href: string;
  label: string;
  description: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/beranda",
    label: "Beranda",
    description: "Ringkasan RT/RW",
    icon: HomeIcon,
  },
  {
    href: "/warga",
    label: "Warga",
    description: "Data warga dan keluarga",
    icon: UsersIcon,
  },
  {
    href: "/keuangan",
    label: "Keuangan",
    description: "Kas, iuran, dan laporan",
    icon: WalletIcon,
  },
  {
    href: "/kegiatan",
    label: "Kegiatan",
    description: "Jadwal dan agenda warga",
    icon: CalendarIcon,
  },
  {
    href: "/dokumentasi",
    label: "Dokumentasi",
    description: "Foto dan dokumen kegiatan",
    icon: ImagesIcon,
  },
  {
    href: "/struktur",
    label: "Struktur",
    description: "Pengurus dan periode",
    icon: HierarchyIcon,
  },
  {
    href: "/pengaturan",
    label: "Pengaturan",
    description: "Profil RT dan akses",
    icon: SettingsIcon,
  },
];

export const PRIMARY_MOBILE_ITEMS: NavItem[] = NAV_ITEMS.filter((item) =>
  ["/beranda", "/warga", "/keuangan", "/kegiatan"].includes(item.href),
);

export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getNavItem(pathname: string): NavItem {
  return (
    NAV_ITEMS.find((item) => isNavItemActive(pathname, item.href)) ??
    NAV_ITEMS[0]
  );
}

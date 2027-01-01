import type { ReactNode } from "react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { AppHeader } from "@/components/layout/app-header";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { Sidebar } from "@/components/layout/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { UrlModalFeedbackProvider } from "@/components/ui/url-modal-feedback";
import {
  can,
  getSessionPermissions,
  type PermissionModule,
} from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { getSessionGroupName, getSessionRoleName } from "@/modules/auth/queries";

export const instant = false;

const navPermissionModules: Record<string, PermissionModule> = {
  "/warga": "warga",
  "/keuangan": "keuangan",
  "/kegiatan": "kegiatan",
  "/dokumentasi": "dokumentasi",
  "/struktur": "struktur",
  "/pengaturan": "pengaturan",
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const [groupName, roleName, permissions] = await Promise.all([
    getSessionGroupName(session),
    getSessionRoleName(session),
    getSessionPermissions(session),
  ]);
  const visibleHrefs = NAV_ITEMS.filter((item) => {
    const permissionModule = navPermissionModules[item.href];

    if (!permissionModule) {
      return true;
    }

    return permissions ? can(permissions, permissionModule, "lihat") : false;
  }).map((item) => item.href);

  return (
    <ToastProvider>
      <UrlModalFeedbackProvider>
      <div className="app-shell min-h-dvh">
        <a href="#konten-utama" className="skip-link">
          Lewati ke konten utama
        </a>

        <Sidebar visibleHrefs={visibleHrefs} />

        <div className="lg:pl-64 print:pl-0">
          <AppHeader groupName={groupName} userName={session.user.name} roleName={roleName} />
          <main
            id="konten-utama"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-7 lg:px-8 lg:pb-10 print:pb-0"
          >
            {children}
          </main>
        </div>

        <BottomNav visibleHrefs={visibleHrefs} userName={session.user.name} roleName={roleName} />
      </div>
      </UrlModalFeedbackProvider>
    </ToastProvider>
  );
}

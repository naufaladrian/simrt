import type { ReactNode } from "react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { AppHeader } from "@/components/layout/app-header";
import { Sidebar } from "@/components/layout/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { requireSession } from "@/lib/session";
import { getSessionGroupName } from "@/modules/auth/queries";

export const instant = false;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const groupName = await getSessionGroupName(session);

  return (
    <ToastProvider>
      <div className="min-h-dvh">
        <a href="#konten-utama" className="skip-link">
          Lewati ke konten utama
        </a>

        <Sidebar />

        <div className="lg:pl-64 print:pl-0">
          <AppHeader groupName={groupName} />
          <main
            id="konten-utama"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl scroll-mt-16 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pb-10 print:pb-0"
          >
            {children}
          </main>
        </div>

        <BottomNav />
      </div>
    </ToastProvider>
  );
}

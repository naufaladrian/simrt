import { BottomNav } from "@/components/layout/bottom-nav";
import { AppHeader } from "@/components/layout/app-header";
import { Sidebar } from "@/components/layout/sidebar";
import { ToastProvider } from "@/components/ui/toast";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="min-h-dvh">
        <a href="#konten-utama" className="skip-link">
          Lewati ke konten utama
        </a>

        <Sidebar />

        <div className="lg:pl-64">
          <AppHeader />
          <main
            id="konten-utama"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl scroll-mt-16 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pb-10"
          >
            {children}
          </main>
        </div>

        <BottomNav />
      </div>
    </ToastProvider>
  );
}

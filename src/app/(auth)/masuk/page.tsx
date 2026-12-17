import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { LoginForm } from "@/modules/auth/components/login-form";
import { isRegistrationOpen } from "@/modules/auth/queries";

export const metadata: Metadata = { title: "Masuk" };
export const instant = false;

type LoginPageProps = {
  searchParams: Promise<{ terdaftar?: string | string[] }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (await getSession()) {
    redirect("/beranda");
  }

  const [{ terdaftar }, registrationOpen] = await Promise.all([
    searchParams,
    isRegistrationOpen(),
  ]);

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold text-neutral-900">Masuk</h1>
      <p className="mb-5 text-sm text-neutral-600">
        Masuk dengan akun pengurus RT Anda.
      </p>
      {terdaftar === "1" && (
        <p role="status" className="mb-4 rounded-md bg-success-bg p-3 text-sm text-success">
          RT berhasil didaftarkan. Silakan masuk dengan akun yang baru dibuat.
        </p>
      )}
      <LoginForm />
      {registrationOpen && (
        <p className="mt-2 text-sm text-neutral-600">
          Belum mendaftarkan RT?{" "}
          <Link href="/daftar" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
            Daftarkan RT
          </Link>
        </p>
      )}
    </>
  );
}

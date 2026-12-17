import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isRegistrationOpen } from "@/modules/auth/queries";
import { RegistrationForm } from "@/modules/auth/components/registration-form";

export const metadata: Metadata = { title: "Daftar RT" };
export const instant = false;

export default async function RegistrationPage() {
  await connection();

  if (!(await isRegistrationOpen())) {
    redirect("/");
  }

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold text-neutral-900">Daftar RT</h1>
      <p className="mb-5 text-sm text-neutral-600">
        Daftarkan RT dan buat akun Super Admin pertama.
      </p>
      <RegistrationForm />
      <p className="mt-2 text-sm text-neutral-600">
        Sudah punya akun?{" "}
        <Link href="/masuk" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
          Masuk
        </Link>
      </p>
    </>
  );
}

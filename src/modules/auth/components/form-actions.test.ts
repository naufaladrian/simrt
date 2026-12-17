import { beforeEach, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { loginAction, logoutAction, registerOrganizationAction } from "../actions";
import { submitLogin, submitLogout, submitRegistration } from "./form-actions";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => { throw new Error("redirect"); }),
  RedirectType: { replace: "replace" },
}));
vi.mock("../actions", () => ({
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
  registerOrganizationAction: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

function formData(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

const registrationFields = {
  orgName: "RT Uji",
  rt: "001",
  rw: "002",
  kelurahan: "Kelurahan Uji",
  kecamatan: "",
  kota: "",
  groupType: "ibu",
  "admin.name": "Admin Uji",
  "admin.username": "admin-uji",
};

it("menampilkan pesan login dari server dan hanya mengembalikan username", async () => {
  const error = "Username atau password salah";
  vi.mocked(loginAction).mockResolvedValue({ ok: false, error });

  const username = "admin-uji";
  const password = "input-uji";
  await expect(submitLogin(null, formData({ username, password })))
    .resolves.toEqual({ error, username });
  expect(loginAction).toHaveBeenCalledWith({ username, password });
  expect(redirect).not.toHaveBeenCalled();
});

it("meneruskan kelompok dan mengembalikan input nonrahasia saat pendaftaran gagal", async () => {
  const error = "Data pendaftaran tidak valid.";
  const fieldErrors = { "admin.password": ["Kata sandi minimal 8 karakter."] };
  const password = "uji";
  vi.mocked(registerOrganizationAction).mockResolvedValue({
    ok: false, error, fieldErrors, code: "VALIDATION",
  });

  const data = formData({ ...registrationFields, "admin.password": password });
  await expect(submitRegistration(null, data)).resolves.toEqual({
    error, fieldErrors, values: registrationFields,
  });
  expect(registerOrganizationAction).toHaveBeenCalledWith({
    orgName: "RT Uji",
    rt: "001",
    rw: "002",
    kelurahan: "Kelurahan Uji",
    kecamatan: "",
    kota: "",
    groupType: "ibu",
    admin: { name: "Admin Uji", username: "admin-uji", password },
  });
  expect(redirect).not.toHaveBeenCalled();
});

it("meneruskan penutupan pendaftaran agar formulir menawarkan tautan masuk", async () => {
  const error = "RT sudah terdaftar. Silakan masuk dengan akun pengurus.";
  vi.mocked(registerOrganizationAction).mockResolvedValue({
    ok: false,
    error,
    code: "REGISTRATION_CLOSED",
  });

  const data = formData({ ...registrationFields, "admin.password": "input-uji" });
  await expect(submitRegistration(null, data)).resolves.toEqual({
    error,
    values: registrationFields,
    registrationClosed: true,
  });
  expect(redirect).not.toHaveBeenCalled();
});

it.each([
  [true, "/beranda"],
  [false, "/masuk?terdaftar=1"],
])("mengarahkan pendaftaran dengan status sesi %s ke %s", async (sessionStarted, destination) => {
  vi.mocked(registerOrganizationAction).mockResolvedValue({
    ok: true,
    data: { slug: "rt-uji", sessionStarted },
  });

  const data = formData({ ...registrationFields, "admin.password": "input-uji" });
  await expect(submitRegistration(null, data)).rejects.toThrow("redirect");
  expect(redirect).toHaveBeenCalledWith(destination, "replace");
});

it("mengarahkan ke halaman masuk setelah keluar berhasil", async () => {
  vi.mocked(logoutAction).mockResolvedValue({ ok: true });

  await expect(submitLogout()).rejects.toThrow("redirect");
  expect(redirect).toHaveBeenCalledWith("/masuk", "replace");
});

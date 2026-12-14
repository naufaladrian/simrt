import { afterEach, describe, expect, it } from "vitest";
import { parseClientIpEnv } from "@/lib/env";
import { getClientIp } from "./client-ip";

const originalEnv = {
  CLIENT_IP_HEADER: process.env.CLIENT_IP_HEADER,
  TRUSTED_PROXY_COUNT: process.env.TRUSTED_PROXY_COUNT,
};

function setEnv(values: {
  CLIENT_IP_HEADER?: string | undefined;
  TRUSTED_PROXY_COUNT?: string | undefined;
}): void {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

function forwardedFor(value: string): Headers {
  return new Headers({ "x-forwarded-for": value });
}

afterEach(() => {
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe("getClientIp", () => {
  it("mengabaikan entri kiri yang bisa dipalsukan klien", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "1", CLIENT_IP_HEADER: undefined });

    expect(
      getClientIp(forwardedFor("1.2.3.4, 203.0.113.7")),
    ).toBe("203.0.113.7");
  });

  it("mengambil entri ke-N dari kanan sesuai TRUSTED_PROXY_COUNT", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "2", CLIENT_IP_HEADER: undefined });

    expect(
      getClientIp(forwardedFor("1.1.1.1, 198.51.100.2, 203.0.113.7")),
    ).toBe("198.51.100.2");
  });

  it("memakai default satu proxy bila TRUSTED_PROXY_COUNT kosong", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "", CLIENT_IP_HEADER: undefined });

    expect(
      getClientIp(forwardedFor("1.2.3.4, 203.0.113.7")),
    ).toBe("203.0.113.7");
  });

  it("mengembalikan null untuk IP yang tidak valid", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "1", CLIENT_IP_HEADER: undefined });

    expect(getClientIp(forwardedFor("bukan-ip"))).toBeNull();
    expect(getClientIp(forwardedFor("1.2.3.4, 999.999.999.999"))).toBeNull();
    expect(getClientIp(forwardedFor("a".repeat(46)))).toBeNull();
  });

  it("mengembalikan null bila tidak ada header yang bisa dipercaya", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "1", CLIENT_IP_HEADER: undefined });

    expect(getClientIp(new Headers())).toBeNull();
  });

  it("tidak memakai x-forwarded-for bila TRUSTED_PROXY_COUNT nol", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "0", CLIENT_IP_HEADER: undefined });

    expect(getClientIp(forwardedFor("203.0.113.7"))).toBeNull();
  });

  it("memprioritaskan CLIENT_IP_HEADER dari hosting", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "1", CLIENT_IP_HEADER: "x-real-ip" });

    const headerList = forwardedFor("1.2.3.4, 203.0.113.7");
    headerList.set("x-real-ip", "198.51.100.9");

    expect(getClientIp(headerList)).toBe("198.51.100.9");
  });

  it("mengembalikan null bila CLIENT_IP_HEADER tidak ada", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "1", CLIENT_IP_HEADER: "x-real-ip" });

    expect(
      getClientIp(forwardedFor("203.0.113.7")),
    ).toBeNull();
  });

  it("menolak TRUSTED_PROXY_COUNT yang tidak valid", () => {
    setEnv({ TRUSTED_PROXY_COUNT: "-1", CLIENT_IP_HEADER: undefined });

    expect(() => getClientIp(forwardedFor("203.0.113.7"))).toThrow(
      /TRUSTED_PROXY_COUNT/,
    );
  });
});

describe("parseClientIpEnv", () => {
  it("menerima nilai kosong sebagai tidak diisi", () => {
    expect(parseClientIpEnv({})).toEqual({
      CLIENT_IP_HEADER: undefined,
      TRUSTED_PROXY_COUNT: undefined,
    });
    expect(
      parseClientIpEnv({ CLIENT_IP_HEADER: "  ", TRUSTED_PROXY_COUNT: "" }),
    ).toEqual({
      CLIENT_IP_HEADER: undefined,
      TRUSTED_PROXY_COUNT: undefined,
    });
  });

  it("menerima header dan jumlah proxy yang valid", () => {
    expect(
      parseClientIpEnv({
        CLIENT_IP_HEADER: "x-real-ip",
        TRUSTED_PROXY_COUNT: "2",
      }),
    ).toEqual({
      CLIENT_IP_HEADER: "x-real-ip",
      TRUSTED_PROXY_COUNT: 2,
    });
  });

  it.each(["abc", "-1", "1.5", "9007199254740992"])(
    "menolak TRUSTED_PROXY_COUNT %s",
    (value) => {
      expect(() =>
        parseClientIpEnv({ TRUSTED_PROXY_COUNT: value }),
      ).toThrow(/TRUSTED_PROXY_COUNT/);
    },
  );
});

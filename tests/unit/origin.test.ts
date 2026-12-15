import { describe, expect, it } from "vitest";
import { isSameDatabase } from "@/lib/server/db-identity";
import { hostnameOf, isAllowedHost, wantsSecureCookies } from "@/lib/server/origin";

describe("host allowlist (DNS rebinding)", () => {
  it("reads the host name from a Host header", () => {
    expect(hostnameOf("127.0.0.1:4310")).toBe("127.0.0.1");
    expect(hostnameOf("LocalHost:4310")).toBe("localhost");
    expect(hostnameOf("[::1]:4310")).toBe("[::1]");
    expect(hostnameOf("example.test")).toBe("example.test");
  });

  it("accepts loopback names and refuses any other name", () => {
    const env = {};
    expect(isAllowedHost("127.0.0.1:4310", env)).toBe(true);
    expect(isAllowedHost("localhost:4311", env)).toBe(true);
    expect(isAllowedHost("[::1]:4310", env)).toBe(true);
    expect(isAllowedHost("attacker.example:4310", env)).toBe(false);
    expect(isAllowedHost("127.0.0.1.attacker.example", env)).toBe(false);
    expect(isAllowedHost("", env)).toBe(false);
    expect(isAllowedHost(null, env)).toBe(false);
  });

  it("adds APP_HOST and the PUBLIC_ORIGIN host when configured", () => {
    const env = { APP_HOST: "192.168.1.20", PUBLIC_ORIGIN: "https://vantage.example.org" };
    expect(isAllowedHost("192.168.1.20:4310", env)).toBe(true);
    expect(isAllowedHost("vantage.example.org", env)).toBe(true);
    expect(isAllowedHost("other.example.org", env)).toBe(false);
    // Binding to all interfaces never means "any Host name".
    expect(isAllowedHost("attacker.example", { APP_HOST: "0.0.0.0" })).toBe(false);
  });

  it("uses Secure cookies over https or when the public origin is https", () => {
    expect(wantsSecureCookies("http:", {})).toBe(false);
    expect(wantsSecureCookies("https:", {})).toBe(true);
    expect(wantsSecureCookies("http:", { PUBLIC_ORIGIN: "https://vantage.example.org" })).toBe(
      true,
    );
  });
});

describe("database identity", () => {
  it("treats loopback spellings and default ports as the same database", () => {
    expect(
      isSameDatabase("postgres://u:p@localhost/vantage", "postgres://u:p@127.0.0.1:5432/vantage"),
    ).toBe(true);
    expect(
      isSameDatabase(
        "postgres://u:p@[::1]:54329/vantage",
        "postgres://x:y@localhost:54329/vantage",
      ),
    ).toBe(true);
  });

  it("tells different databases apart", () => {
    expect(
      isSameDatabase(
        "postgres://u:p@localhost:54329/vantage",
        "postgres://u:p@localhost:54329/vantage_demo",
      ),
    ).toBe(false);
    expect(
      isSameDatabase(
        "postgres://u:p@localhost:54329/vantage",
        "postgres://u:p@localhost:5432/vantage",
      ),
    ).toBe(false);
  });

  it("fails closed on a URL it cannot read", () => {
    expect(isSameDatabase("not a url", "postgres://u:p@localhost/vantage")).toBe(true);
  });
});

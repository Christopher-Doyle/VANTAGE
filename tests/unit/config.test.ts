import { describe, expect, it } from "vitest";
import { parseConfig } from "@/lib/server/config";

describe("parseConfig", () => {
  it("defaults to a loopback-only development configuration", () => {
    const config = parseConfig({});
    expect(config.APP_HOST).toBe("127.0.0.1");
    expect(config.APP_PORT).toBe(4310);
    expect(config.DEMO_MODE).toBe(false);
    expect(config.exposedBeyondLoopback).toBe(false);
  });

  it("flags a non-loopback bind address as exposed", () => {
    expect(parseConfig({ APP_HOST: "0.0.0.0" }).exposedBeyondLoopback).toBe(true);
  });

  it("requires a separate demo database when demo mode is on (VA-N02)", () => {
    expect(() => parseConfig({ DEMO_MODE: "true" })).toThrow(/DEMO_DATABASE_URL/);
  });

  it("refuses a demo database that is the owner database under another spelling", () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: "postgres://u:p@localhost:54329/vantage",
        DEMO_DATABASE_URL: "postgres://u:p@127.0.0.1:54329/vantage",
      }),
    ).toThrow(/DEMO_DATABASE_URL/);
    expect(() =>
      parseConfig({
        DATABASE_URL: "postgres://u:p@localhost:54329/vantage",
        DEMO_DATABASE_URL: "postgres://u:p@localhost:54329/vantage_demo",
      }),
    ).not.toThrow();
  });

  it("reports invalid fields without echoing their values", () => {
    const secret = "postgres://user:hunter2@host/db";
    let message = "";
    try {
      parseConfig({ APP_PORT: "not-a-port", DATABASE_URL: secret, LOG_LEVEL: "loud" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("APP_PORT");
    expect(message).toContain("LOG_LEVEL");
    expect(message).not.toContain("hunter2");
  });
});

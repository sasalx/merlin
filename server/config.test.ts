import { isAbsolute } from "node:path";
import { describe, expect, it } from "vitest";

import { readConfig } from "./config.ts";

describe("Deployment configuration", () => {
  it("defaults to loopback and resolves the data directory", () => {
    const config = readConfig({});

    expect(config.host).toBe("127.0.0.1");
    expect(config.publicOrigin).toBe("http://localhost:3000");
    expect(isAbsolute(config.dataDir)).toBe(true);
  });

  it("supports a canonical LAN origin and configurable data directory", () => {
    const config = readConfig({
      PUBLIC_ORIGIN: "http://192.168.1.20:8080/",
      PORT: "3000",
      HOST: "0.0.0.0",
      DATA_DIR: "/tmp/homepage-data",
    });

    expect(config.publicOrigin).toBe("http://192.168.1.20:8080");
    expect(config.dataDir).toBe("/tmp/homepage-data");
  });

  it.each([
    "*",
    "null",
    "not a url",
    "file:///tmp",
    "ftp://host",
    "https://user:pass@host",
    "http://host/path",
    "http://host/?query=1",
    "http://host/#hash",
  ])("rejects unsafe PUBLIC_ORIGIN %s", (value) => {
    expect(() => readConfig({ PUBLIC_ORIGIN: value })).toThrow(/PUBLIC_ORIGIN/);
  });

  it.each(["", "0", "-1", "65536", "3.5", "3000junk", " 3000"])(
    "rejects invalid PORT %s",
    (value) => {
      expect(() => readConfig({ PORT: value })).toThrow(/PORT/);
    },
  );

  it("rejects empty host/data configuration", () => {
    expect(() => readConfig({ DATA_DIR: " " })).toThrow(/DATA_DIR/);
    expect(() => readConfig({ HOST: "" })).toThrow(/HOST/);
  });
});

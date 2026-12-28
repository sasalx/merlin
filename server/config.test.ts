import { isAbsolute } from "node:path";
import { describe, expect, it } from "vitest";

import { readConfig } from "./config.ts";

describe("Deployment configuration", () => {
  it("defaults to loopback and resolves the data directory", () => {
    const config = readConfig({});

    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(9889);
    expect(isAbsolute(config.dataDir)).toBe(true);
  });

  it("supports a configurable listener and data directory", () => {
    const config = readConfig({
      PORT: "8080",
      HOST: "0.0.0.0",
      DATA_DIR: "/tmp/homepage-data",
    });

    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(8080);
    expect(config.dataDir).toBe("/tmp/homepage-data");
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

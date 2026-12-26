import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPublicResource, isPublicAddress } from "./publicHttp.ts";

const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));

vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));
vi.mock("node:http", () => ({ request: mocks.request }));
vi.mock("node:https", () => ({ request: mocks.request }));

const options = () => ({
  signal: new AbortController().signal,
  maximumBytes: 100,
  maximumRedirects: 3,
  accept: "application/xml",
});

function enqueueResponse(body: string, statusCode = 200, headers = {}) {
  mocks.request.mockImplementationOnce((_url, _options, receiveResponse) => {
    const response = Object.assign(new EventEmitter(), {
      statusCode,
      headers,
      destroy: vi.fn(),
    });
    const request = Object.assign(new EventEmitter(), { end: vi.fn() });

    response.destroy.mockImplementation((error?: Error) => {
      if (error) {
        response.emit("error", error);
      }
    });

    request.end.mockImplementation(() => {
      receiveResponse(response);
      queueMicrotask(() => {
        response.emit("data", Buffer.from(body));
        response.emit("end");
      });
    });
    return request;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
});

describe("Public HTTP connection policy", () => {
  it.each([
    "0.1.2.3",
    "10.1.2.3",
    "100.100.100.100",
    "127.0.0.1",
    "169.254.169.254",
    "172.31.1.1",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.19.1.1",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "255.255.255.255",
    "168.63.129.16",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
    "fc00::1",
    "fe80::1",
    "ff02::1",
    "2001:db8::1",
    "2001::1",
    "2002::1",
    "3fff::1",
  ])("blocks private/special address %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it("validates every redirect and pins each approved DNS answer at connection time", async () => {
    enqueueResponse("", 302, { location: "https://second.example/feed" });
    enqueueResponse("<feed/>");
    mocks.lookup.mockResolvedValueOnce([{ address: "1.1.1.1", family: 4 }]);
    mocks.lookup.mockResolvedValueOnce([
      { address: "2606:4700:4700::1111", family: 6 },
    ]);

    const response = await fetchPublicResource(
      new URL("https://first.example/feed"),
      options(),
    );

    expect(response.body.toString()).toBe("<feed/>");
    expect(response.url.href).toBe("https://second.example/feed");
    for (const [index, address, family] of [
      [0, "1.1.1.1", 4],
      [1, "2606:4700:4700::1111", 6],
    ] as const) {
      const callback = vi.fn();
      const requestOptions = mocks.request.mock.calls[index]![1];

      requestOptions.lookup("ignored-rebinding.example", {}, callback);
      expect(callback).toHaveBeenCalledWith(null, address, family);
      expect(requestOptions.headers.cookie).toBeUndefined();
      expect(requestOptions.headers.authorization).toBeUndefined();
    }
    expect(mocks.lookup).toHaveBeenCalledTimes(2);
  });

  it("rejects redirect targets resolving privately or with mixed DNS answers", async () => {
    for (const answers of [
      [{ address: "127.0.0.1", family: 4 }],
      [
        { address: "8.8.8.8", family: 4 },
        { address: "192.168.1.1", family: 4 },
      ],
    ]) {
      mocks.lookup
        .mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }])
        .mockResolvedValueOnce(answers);
      enqueueResponse("", 302, { location: "https://private.example/" });
      await expect(
        fetchPublicResource(new URL("https://first.example/"), options()),
      ).rejects.toThrow("public addresses");
    }
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });

  it("bounds redirects, rejects loops and HTTPS downgrades", async () => {
    enqueueResponse("", 302, { location: "/" });
    await expect(
      fetchPublicResource(new URL("https://first.example/"), options()),
    ).rejects.toThrow("loop");
    enqueueResponse("", 302, { location: "http://second.example/" });
    await expect(
      fetchPublicResource(new URL("https://first.example/"), options()),
    ).rejects.toThrow("downgrade");
    for (let index = 0; index < 4; index++) {
      enqueueResponse("", 302, { location: `/redirect-${index}` });
    }
    await expect(
      fetchPublicResource(new URL("https://first.example/"), options()),
    ).rejects.toThrow("Too many");
  });

  it("bounds bodies and headers and rejects compression or unsuccessful responses", async () => {
    for (const [body, status, headers] of [
      ["x".repeat(101), 200, {}],
      ["", 200, { "content-length": "101" }],
      ["", 200, { "content-encoding": "gzip" }],
      ["", 503, {}],
    ] as const) {
      enqueueResponse(body, status, headers);
      await expect(
        fetchPublicResource(new URL("https://first.example/"), options()),
      ).rejects.toThrow();
    }
    expect(mocks.request.mock.calls[0]![1].maxHeaderSize).toBe(8192);
  });

  it("cancels DNS and propagates cancellation to the actual HTTP request", async () => {
    const cancellation = new AbortController();

    mocks.lookup.mockReturnValueOnce(new Promise(() => {}));

    const pending = fetchPublicResource(new URL("https://first.example/"), {
      ...options(),
      signal: cancellation.signal,
    });

    cancellation.abort();
    await expect(pending).rejects.toThrow();
    expect(mocks.request).not.toHaveBeenCalled();
    enqueueResponse("done");
    await fetchPublicResource(new URL("https://first.example/"), options());
    expect(mocks.request.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
  });
});

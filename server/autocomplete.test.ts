import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchAutocompleteSuggestions,
  isPublicAutocompleteAddress,
  parseAutocompleteSuggestions,
} from "./autocomplete.ts";

const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));

vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));
vi.mock("node:http", () => ({ request: mocks.request }));
vi.mock("node:https", () => ({ request: mocks.request }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
});

function mockProvider(body: string, statusCode = 200, headers = {}) {
  const response = Object.assign(new EventEmitter(), {
    statusCode,
    headers,
    destroy: vi.fn(),
  });
  const request = Object.assign(new EventEmitter(), { end: vi.fn() });

  mocks.request.mockImplementation((_url, _options, receiveResponse) => {
    request.end.mockImplementation(() => {
      receiveResponse(response);
      queueMicrotask(() => {
        response.emit("data", Buffer.from(body));
        response.emit("end");
      });
    });
    return request;
  });

  response.destroy.mockImplementation((error?: Error) => {
    if (error) {
      response.emit("error", error);
    }
  });
  return { response, request };
}

describe("Autocomplete providers", () => {
  it("reads OpenSearch, phrase records and plain arrays as bounded unique text", () => {
    expect(
      parseAutocompleteSuggestions(["cats", ["cats", "cats food", "cats"]]),
    ).toEqual(["cats", "cats food"]);

    expect(
      parseAutocompleteSuggestions([{ phrase: "cats" }, { phrase: "dogs" }]),
    ).toEqual(["cats", "dogs"]);

    expect(
      parseAutocompleteSuggestions([
        "first",
        "first",
        " second ",
        42,
        "x".repeat(257),
        "line\nbreak",
      ]),
    ).toEqual(["first", "second"]);

    expect(
      parseAutocompleteSuggestions(
        Array.from({ length: 20 }, (_entry, index) => `result ${index}`),
      ),
    ).toHaveLength(5);
    expect(() => parseAutocompleteSuggestions({ html: "bad" })).toThrow();
  });

  it("rejects private, mapped, local, multicast and special addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.1",
      "169.254.169.254",
      "192.168.1.1",
      "100.64.0.1",
      "0.0.0.0",
      "198.18.0.1",
      "224.0.0.1",
      "::1",
      "fc00::1",
      "fe80::1",
      "::ffff:8.8.8.8",
      "2002:0808:0808::",
      "2001:db8::1",
      "3fff::1",
      "invalid",
    ]) {
      expect(isPublicAutocompleteAddress(address)).toBe(false);
    }
    expect(isPublicAutocompleteAddress("8.8.8.8")).toBe(true);
    expect(isPublicAutocompleteAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("pins a validated DNS answer for the actual connection and sends no cookies", async () => {
    mockProvider(JSON.stringify(["cats", ["cats food"]]));

    expect(
      await fetchAutocompleteSuggestions(
        new URL("https://provider.example/?q=cats"),
        new AbortController().signal,
      ),
    ).toEqual(["cats food"]);

    const options = mocks.request.mock.calls[0]![1];
    const receiveAddress = vi.fn();

    options.lookup("provider.example", {}, receiveAddress);
    expect(receiveAddress).toHaveBeenCalledWith(null, "8.8.8.8", 4);
    expect(mocks.lookup).toHaveBeenCalledOnce();
    expect(options.headers).toEqual({
      accept: "application/json",
      "accept-encoding": "identity",
      "accept-language": "en-GB,en;q=0.9",
    });
  });

  it("rejects mixed DNS results, redirects, large responses and unexpected encodings", async () => {
    mocks.lookup.mockResolvedValueOnce([
      { address: "8.8.8.8", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ]);

    await expect(
      fetchAutocompleteSuggestions(
        new URL("https://provider.example/"),
        new AbortController().signal,
      ),
    ).rejects.toThrow("public");
    expect(mocks.request).not.toHaveBeenCalled();
    for (const [body, status, headers] of [
      ["", 302, {}],
      ["x".repeat(33000), 200, {}],
      ["[]", 200, { "content-encoding": "gzip" }],
    ] as const) {
      mockProvider(body, status, headers);
      await expect(
        fetchAutocompleteSuggestions(
          new URL("https://provider.example/"),
          new AbortController().signal,
        ),
      ).rejects.toThrow();
    }
    expect(mocks.request).toHaveBeenCalledTimes(3);
  });

  it("rejects credentials/nonstandard ports and can cancel a pending DNS lookup", async () => {
    for (const url of [
      "https://user:pass@example.com/",
      "http://example.com:9999/",
      "file:///tmp/test",
    ]) {
      await expect(
        fetchAutocompleteSuggestions(
          new URL(url),
          new AbortController().signal,
        ),
      ).rejects.toThrow();
    }
    mocks.lookup.mockReturnValue(new Promise(() => {}));

    const controller = new AbortController();
    const pending = fetchAutocompleteSuggestions(
      new URL("https://provider.example/"),
      controller.signal,
    );

    controller.abort();
    await expect(pending).rejects.toThrow();
  });
});

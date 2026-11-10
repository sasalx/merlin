import { lookup } from "node:dns/promises";
import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import { BlockList, isIP } from "node:net";

const blockedAddresses = new BlockList();

for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  blockedAddresses.addSubnet(address, prefix, "ipv4");
}
blockedAddresses.addAddress("168.63.129.16", "ipv4");
blockedAddresses.addSubnet("2001::", 23, "ipv6");
blockedAddresses.addSubnet("2001:db8::", 32, "ipv6");
blockedAddresses.addSubnet("2002::", 16, "ipv6");
blockedAddresses.addSubnet("3fff::", 20, "ipv6");

const globalIpv6Addresses = new BlockList();

globalIpv6Addresses.addSubnet("2000::", 3, "ipv6");

export function isPublicAutocompleteAddress(address: string): boolean {
  const family = isIP(address);

  return family === 4
    ? !blockedAddresses.check(address, "ipv4")
    : family === 6 &&
        globalIpv6Addresses.check(address, "ipv6") &&
        !blockedAddresses.check(address, "ipv6");
}

export function parseAutocompleteSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("Invalid autocomplete response.");
  }

  const candidates: unknown[] =
    typeof value[0] === "string" && Array.isArray(value[1])
      ? value[1]
      : value.map((entry: unknown) =>
          entry && typeof entry === "object" && "phrase" in entry
            ? entry.phrase
            : entry,
        );
  const suggestions: string[] = [];

  for (const candidate of candidates.slice(0, 100)) {
    if (
      typeof candidate === "string" &&
      candidate.trim() &&
      candidate.length <= 256 &&
      !Array.from(candidate).some(
        (character) => character.charCodeAt(0) < 32,
      ) &&
      !suggestions.includes(candidate.trim())
    ) {
      suggestions.push(candidate.trim());
      if (suggestions.length === 5) {
        break;
      }
    }
  }
  return suggestions;
}

export async function fetchAutocompleteSuggestions(
  destination: URL,
  signal: AbortSignal,
): Promise<string[]> {
  if (
    !["http:", "https:"].includes(destination.protocol) ||
    destination.username ||
    destination.password ||
    destination.port ||
    destination.href.length > 4096
  ) {
    throw new Error("Invalid autocomplete provider.");
  }

  const hostname = destination.hostname.replace(/^\[|\]$/g, "");
  const addresses = await new Promise<Awaited<ReturnType<typeof lookup>>[]>(
    (resolve, reject) => {
      const abortLookup = () => reject(signal.reason);

      signal.throwIfAborted();
      signal.addEventListener("abort", abortLookup, { once: true });
      lookup(hostname, { all: true, verbatim: true })
        .then(resolve, reject)
        .finally(() => signal.removeEventListener("abort", abortLookup));
    },
  );

  signal.throwIfAborted();
  if (
    !addresses.length ||
    addresses.some((entry) => !isPublicAutocompleteAddress(entry.address))
  ) {
    throw new Error("Autocomplete provider must use public addresses.");
  }

  const pinnedAddress = addresses[0]!;
  const requestProvider =
    destination.protocol === "https:" ? requestHttps : requestHttp;

  return new Promise((resolve, reject) => {
    const request = requestProvider(
      destination,
      {
        method: "GET",
        signal,
        family: pinnedAddress.family,
        lookup: (_hostname, _options, callback) =>
          callback(null, pinnedAddress.address, pinnedAddress.family),
        headers: {
          accept: "application/json",
          "accept-encoding": "identity",
          "accept-language": "en-GB,en;q=0.9",
        },
        maxHeaderSize: 8192,
      },
      (response) => {
        if (
          response.statusCode !== 200 ||
          (response.headers["content-encoding"] &&
            response.headers["content-encoding"] !== "identity")
        ) {
          response.destroy();
          reject(new Error("Autocomplete provider failed."));
          return;
        }

        const chunks: Buffer[] = [];
        let bytes = 0;

        response.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 32 * 1024) {
            response.destroy(new Error("Autocomplete response too large."));
          } else {
            chunks.push(chunk);
          }
        });
        response.on("error", reject);
        response.on("end", () => {
          try {
            resolve(
              parseAutocompleteSuggestions(
                JSON.parse(Buffer.concat(chunks).toString("utf8")),
              ),
            );
          } catch {
            reject(new Error("Invalid autocomplete response."));
          }
        });
      },
    );

    request.on("error", reject);
    request.end();
  });
}

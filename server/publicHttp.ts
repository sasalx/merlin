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

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);

  return family === 4
    ? !blockedAddresses.check(address, "ipv4")
    : family === 6 &&
        globalIpv6Addresses.check(address, "ipv6") &&
        !blockedAddresses.check(address, "ipv6");
}

interface PublicRequestOptions {
  signal: AbortSignal;
  maximumBytes: number;
  maximumRedirects: number;
  accept: string;
}

async function requestPublicResource(
  destination: URL,
  options: PublicRequestOptions,
) {
  if (
    !["http:", "https:"].includes(destination.protocol) ||
    destination.username ||
    destination.password ||
    destination.port ||
    destination.href.length > 4096
  ) {
    throw new Error("Invalid public resource URL.");
  }

  const hostname = destination.hostname.replace(/^\[|\]$/g, "");
  const addresses = await new Promise<Awaited<ReturnType<typeof lookup>>[]>(
    (resolve, reject) => {
      const abortLookup = () => reject(options.signal.reason);

      options.signal.throwIfAborted();
      options.signal.addEventListener("abort", abortLookup, { once: true });
      lookup(hostname, { all: true, verbatim: true })
        .then(resolve, reject)
        .finally(() =>
          options.signal.removeEventListener("abort", abortLookup),
        );
    },
  );

  options.signal.throwIfAborted();
  if (
    !addresses.length ||
    addresses.some((entry) => !isPublicAddress(entry.address))
  ) {
    throw new Error("Resource must use public addresses.");
  }

  const pinnedAddress = addresses[0]!;
  const requestProvider =
    destination.protocol === "https:" ? requestHttps : requestHttp;

  return new Promise<{ body: Buffer; location: string | null }>(
    (resolve, reject) => {
      const request = requestProvider(
        destination,
        {
          method: "GET",
          signal: options.signal,
          family: pinnedAddress.family,
          lookup: (_hostname, _options, callback) =>
            callback(null, pinnedAddress.address, pinnedAddress.family),
          headers: {
            accept: options.accept,
            "accept-encoding": "identity",
            "accept-language": "en-GB,en;q=0.9",
          },
          maxHeaderSize: 8192,
        },
        (response) => {
          if (
            [301, 302, 303, 307, 308].includes(response.statusCode ?? 0) &&
            response.headers.location
          ) {
            response.destroy();
            resolve({
              body: Buffer.alloc(0),
              location: response.headers.location,
            });
            return;
          }
          if (
            response.statusCode !== 200 ||
            (response.headers["content-encoding"] &&
              response.headers["content-encoding"] !== "identity") ||
            Number(response.headers["content-length"] ?? 0) >
              options.maximumBytes
          ) {
            response.destroy();
            reject(new Error("Public resource request failed."));
            return;
          }

          const chunks: Buffer[] = [];
          let bytes = 0;

          response.on("data", (chunk: Buffer) => {
            bytes += chunk.length;
            if (bytes > options.maximumBytes) {
              response.destroy(
                new Error("Public resource response too large."),
              );
            } else {
              chunks.push(chunk);
            }
          });
          response.on("error", reject);
          response.on("aborted", () =>
            reject(new Error("Public resource response interrupted.")),
          );
          response.on("end", () =>
            resolve({ body: Buffer.concat(chunks), location: null }),
          );
        },
      );

      request.on("error", reject);
      request.end();
    },
  );
}

export async function fetchPublicResource(
  destination: URL,
  options: PublicRequestOptions,
) {
  let current = destination;
  const visited = new Set<string>();

  for (let redirect = 0; redirect <= options.maximumRedirects; redirect++) {
    options.signal.throwIfAborted();
    if (visited.has(current.href)) {
      throw new Error("Public resource redirect loop.");
    }
    visited.add(current.href);

    const response = await requestPublicResource(current, options);

    if (!response.location) {
      return { body: response.body, url: current };
    }

    const next = new URL(response.location, current);

    if (current.protocol === "https:" && next.protocol !== "https:") {
      throw new Error("Public resource redirect would downgrade HTTPS.");
    }
    current = next;
  }
  throw new Error("Too many public resource redirects.");
}

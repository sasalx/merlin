import { BlockList, isIPv4 } from "node:net";

const localAddresses = new BlockList();

localAddresses.addSubnet("10.0.0.0", 8);
localAddresses.addSubnet("127.0.0.0", 8);
localAddresses.addSubnet("172.16.0.0", 12);
localAddresses.addSubnet("192.168.0.0", 16);
localAddresses.addSubnet("fc00::", 7, "ipv6");

export function localRequestOrigin(
  host: string | undefined,
): string | undefined {
  if (!host) {
    return undefined;
  }

  const url = URL.parse(`http://${host}`);

  if (!url || url.host !== host) {
    return undefined;
  }

  // Accept local IP literals without resolving caller-supplied DNS names.
  const hostname = url.hostname;

  if (
    hostname === "localhost" ||
    hostname === "[::1]" ||
    (isIPv4(hostname) && localAddresses.check(hostname)) ||
    (hostname.startsWith("[") &&
      localAddresses.check(hostname.slice(1, -1), "ipv6"))
  ) {
    return url.origin;
  }
}

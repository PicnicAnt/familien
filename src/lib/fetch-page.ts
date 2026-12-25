import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** No page the app reads is this big; the rest is not read. */
const MAX_BYTES = 8_000_000;
const MAX_REDIRECTS = 5;

/** Addresses that are not on the public internet: this machine, private networks, cloud metadata. */
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** Also an IPv4 address written as IPv6 (::ffff:127.0.0.1) counts: BlockList checks those itself. */
const isPublic = (address: string) => !blocked.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Not a web page");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (addresses.length === 0 || !addresses.every(isPublic)) throw new Error("Not a public address");
}

/**
 * Fetches a web page whose address came from a person or from another page. Only the public
 * internet, also after every redirect: never this machine, a private network or the host's own
 * metadata. Throws when the address isn't allowed, or takes longer than `timeout` ms.
 * `url` is where it ended.
 */
export async function fetchPage(
  address: string,
  { timeout, headers }: { timeout: number; headers: Record<string, string> },
): Promise<{ response: Response; url: string; redirected: boolean }> {
  const signal = AbortSignal.timeout(timeout);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const response = await fetch(url, { redirect: "manual", signal, headers });
    const location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    if (!location) return { response, url: url.href, redirected: hop > 0 };
    void response.body?.cancel();
    url = new URL(location, url);
  }
  throw new Error("Too many redirects");
}

/** The page's text, at most MAX_BYTES of it (as UTF-8, like Response.text). */
export async function readText(response: Response): Promise<string> {
  if (!response.body) return "";
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let text = "";
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  void reader.cancel();
  return text;
}

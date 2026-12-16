import "server-only";

/** Reading data that pages carry for search engines (schema.org JSON-LD, microdata, meta tags). */

/** Every JSON-LD block, plus the object around each `"@type":"<type>"` in the page's own data (Arla, many shops). */
export function jsonBlocks(html: string, type: string): unknown[] {
  const blocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const match of html.matchAll(new RegExp(`"@type"\\s*:\\s*"${type}"`, "g"))) {
    const object = enclosingObject(html, match.index);
    if (object) blocks.push(object);
  }
  return blocks.flatMap((block) => {
    try {
      return [JSON.parse(block.trim()) as unknown];
    } catch {
      return [];
    }
  });
}

/** The first object of a schema.org type in parsed JSON-LD (in arrays and @graph too). */
export function findNode(data: unknown, type: string): Record<string, unknown> | null {
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findNode(item, type);
      if (found) return found;
    }
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const node = data as Record<string, unknown>;
  if (asArray(node["@type"]).map(String).includes(type)) return node;
  return findNode(node["@graph"] ?? null, type);
}

/** The {…} that contains position `at`, by counting braces (good enough for JSON in a page). */
export function enclosingObject(html: string, at: number): string | null {
  let depth = 0;
  let start = -1;
  for (let i = at; i >= 0 && at - i < 200_000; i--) {
    const char = html[i];
    if (char === "}") depth++;
    else if (char === "{") {
      if (depth === 0) {
        start = i;
        break;
      }
      depth--;
    }
  }
  if (start < 0) return null;
  depth = 0;
  for (let i = start; i < html.length && i - start < 400_000; i++) {
    const char = html[i];
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  return null;
}

export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);

/** Plain text: tags removed, entities decoded, spaces tidied. */
export function text(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

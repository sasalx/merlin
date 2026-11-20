import { createHash } from "node:crypto";
import { decodeHTMLStrict } from "entities";
import { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";

import type { FeedItem } from "../shared/feeds.ts";

type XmlNode = Record<string, unknown>;

function readNode(value: unknown): XmlNode {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as XmlNode)
    : {};
}

function readText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  const node = readNode(value);

  return typeof node["#text"] === "string" ? node["#text"] : "";
}

function convertOrderedNodes(value: unknown): XmlNode {
  const result: XmlNode = {};
  const text: string[] = [];

  for (const entry of readList(value)) {
    const node = readNode(entry);

    if (typeof node["#text"] === "string") {
      text.push(node["#text"]);
    }
    for (const [name, children] of Object.entries(node)) {
      if (name === "#text" || name === ":@") {
        continue;
      }

      const child = {
        ...convertOrderedNodes(children),
        ...readNode(node[":@"]),
      };
      const existing = result[name];

      text.push(readText(child));
      if (existing === undefined) {
        result[name] = child;
      } else if (Array.isArray(existing)) {
        existing.push(child);
      } else {
        result[name] = [existing, child];
      }
    }
  }
  result["#text"] = text.join(" ");
  return result;
}

function readPlainText(value: unknown, limit: number): string {
  const text = readText(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");

  // Decode display text after stripping markup so escaped tags stay literal.
  return decodeHTMLStrict(text)
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, limit);
}

function readArticleUrl(value: string, base: URL): string | null {
  try {
    const url = new URL(value, base);

    return value &&
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.href.length <= 120
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function readList(value: unknown): unknown[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

function readFeedCount(value: string): number | undefined {
  const count = Number(value);

  return /^\d+$/.test(value) && Number.isSafeInteger(count) ? count : undefined;
}

function readArticleMetadata(entry: XmlNode, base: URL, isHnRss: boolean) {
  // HNRSS places its counts in a labeled footer inside the item description.
  const footer = isHnRss
    ? /<p>Points:\s*(\d+)\s*<\/p>\s*<p># Comments:\s*(\d+)\s*<\/p>\s*$/i.exec(
        readText(entry.description),
      )
    : null;
  const replies = readList(entry.link)
    .map(readNode)
    .find((link) => link["@_rel"] === "replies");
  const points =
    readFeedCount(readText(entry.points)) ?? readFeedCount(footer?.[1] ?? "");
  const commentCount =
    readFeedCount(
      readText(entry.commentCount ?? entry.total ?? replies?.["@_count"]),
    ) ?? readFeedCount(footer?.[2] ?? "");
  const discussionUrl = readArticleUrl(
    readText(entry.comments) || readText(replies?.["@_href"]),
    base,
  );

  return {
    ...(points === undefined ? {} : { points }),
    ...(commentCount === undefined ? {} : { commentCount }),
    ...(discussionUrl ? { discussionUrl } : {}),
  };
}

export function parseFeed(
  body: Buffer,
  sourceUrl: URL,
): { title: string; items: FeedItem[] } {
  if (body.length > 1024 * 1024) {
    throw new Error("Feed exceeds the 1 MiB limit.");
  }

  const xml = new TextDecoder("utf-8", { fatal: true }).decode(body);

  if (
    /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml) ||
    /<\?xml[^>]*encoding\s*=\s*["'](?!utf-8["']|utf8["'])/i.test(xml) ||
    SyntaxValidator.validate(xml) !== true
  ) {
    throw new Error(
      "Feed must be valid UTF-8 XML without DTDs or entity declarations.",
    );
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    maxNestedTags: 32,
    preserveOrder: true,
    processEntities: {
      maxTotalExpansions: 10000,
      maxExpandedLength: 1024 * 1024,
    },
    ignoreDeclaration: true,
    ignorePiTags: true,
    jPath: false,
  });
  const document: unknown = parser.parse(xml);
  const root = convertOrderedNodes(document);
  const atom = "feed" in root;
  const feed = readNode(
    atom ? root.feed : root.rss ? readNode(root.rss).channel : root.RDF,
  );

  if ((!atom && !root.rss && !root.RDF) || !Object.keys(feed).length) {
    throw new Error("Unsupported feed format.");
  }

  const entries = readList(atom ? feed.entry : feed.item);
  const isHnRss = /^hnrss(?:\s|$)/i.test(readText(feed.generator));
  const feedBase = readArticleUrl(
    readText(feed["@_base"]) || sourceUrl.href,
    sourceUrl,
  );
  const items: FeedItem[] = [];
  const seenUrls = new Set<string>();

  for (const value of entries.slice(0, 1000)) {
    const entry = readNode(value);
    const entryBase = feedBase
      ? readArticleUrl(readText(entry["@_base"]) || feedBase, new URL(feedBase))
      : null;
    const alternate = readList(entry.link)
      .map(readNode)
      .find((link) => !link["@_rel"] || link["@_rel"] === "alternate");
    const url = entryBase
      ? readArticleUrl(
          atom ? readText(alternate?.["@_href"]) : readText(entry.link),
          new URL(entryBase),
        )
      : null;

    if (!entryBase || !url || seenUrls.has(url)) {
      continue;
    }
    seenUrls.add(url);

    const date = readText(
      entry.pubDate ?? entry.published ?? entry.updated ?? entry.date,
    );
    const timestamp = date ? Date.parse(date) : NaN;

    items.push({
      ...readArticleMetadata(entry, new URL(entryBase), isHnRss),
      id: createHash("sha256").update(url).digest("hex"),
      title: readPlainText(entry.title, 256) || url,
      url,
      publishedAt: Number.isFinite(timestamp)
        ? new Date(timestamp).toISOString()
        : null,
      excerpt: readPlainText(
        entry.description ?? entry.summary ?? entry.encoded ?? entry.content,
        1000,
      ),
    });
    if (items.length === 100) {
      break;
    }
  }
  return {
    title: readPlainText(feed.title ?? readNode(feed.channel).title, 256),
    items,
  };
}

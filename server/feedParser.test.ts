import { describe, expect, it } from "vitest";

import { parseFeed } from "./feedParser.ts";

const source = new URL("https://news.example/feed.xml");

function parseXml(xml: string) {
  return parseFeed(Buffer.from(xml), source);
}

describe("Feed normalization", () => {
  it("decodes display entities in feed names, titles and excerpts without touching URLs", () => {
    const feed = parseXml(`<rss><channel><title>News &amp;mdash; Updates</title>
      <item><title>I&amp;#x27;ll never buy Framework hardware again</title>
      <link>/story?term=%26amp%3B&amp;page=1</link>
      <description><![CDATA[<p>Caf&eacute;&nbsp;&ldquo;news&rdquo; &#x1F680; &NotEqualTilde; &lt;b&gt;</p><script>ignored()</script>]]></description>
      </item><item><title><![CDATA[&#x110000; &#xD800; &unknown; &copy]]></title><link>/other</link></item>
    </channel></rss>`);

    expect(feed.title).toBe("News — Updates");
    expect(feed.items[0]).toMatchObject({
      title: "I'll never buy Framework hardware again",
      url: "https://news.example/story?term=%26amp%3B&page=1",
      excerpt: "Café “news” 🚀 ≂̸ <b>",
    });
    expect(feed.items[1]?.title).toBe("� � &unknown; &copy");
  });

  it("reads HNRSS counts from its description footer and keeps absent counts absent", () => {
    const { items } = parseXml(`<rss><channel><generator>hnrss test</generator>
      <item><link>https://kottke.org/article</link><comments>https://news.ycombinator.com/item?id=123</comments>
      <description><![CDATA[<p>Points: 370</p><p># Comments: 202</p>]]></description></item>
      <item><link>/second</link><comments>javascript:alert(1)</comments></item>
      <item><link>/third</link><points>1</points><commentCount>0</commentCount></item>
    </channel></rss>`);

    expect(items[0]).toMatchObject({
      points: 370,
      commentCount: 202,
      discussionUrl: "https://news.ycombinator.com/item?id=123",
    });
    expect(items[1]).not.toHaveProperty("commentCount");
    expect(items[1]).not.toHaveProperty("discussionUrl");
    expect(items[2]).toMatchObject({ points: 1, commentCount: 0 });
  });

  it("reads RSS dates, CDATA and escaped HTML as bounded plain text", () => {
    const feed =
      parseXml(`<rss version="2.0"><channel><title>News &amp; updates</title>
      <item><title>First &amp; second</title><link>/story</link>
      <pubDate>Wed, 11 Nov 2026 12:00:00 GMT</pubDate>
      <description><![CDATA[<p>Hello <b>world</b></p><script>bad()</script>]]></description></item>
      <item><title>Duplicate</title><link>/story</link></item>
      <item><link>javascript:alert(1)</link></item>
      <item><link>https://news.example/undated</link><pubDate>bad</pubDate></item>
    </channel></rss>`);

    expect(feed.title).toBe("News & updates");
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0]).toMatchObject({
      title: "First & second",
      url: "https://news.example/story",
      publishedAt: "2026-11-11T12:00:00.000Z",
      excerpt: "Hello world",
    });
    expect(feed.items[1]?.publishedAt).toBeNull();
    expect(feed.items[0]?.id).toMatch(/^[a-f0-9]{64}$/);
  });

  it("reads namespaced Atom, alternate links, XHTML text and ISO dates", () => {
    const feed = parseXml(`<a:feed xmlns:a="http://www.w3.org/2005/Atom">
      <a:title>Atom</a:title><a:entry><a:title type="xhtml"><div>Read <b>this</b></div></a:title>
      <a:link rel="self" href="/entry.xml"/><a:link rel="alternate" href="/article"/>
      <a:updated>2026-11-11T13:00:00+01:00</a:updated><a:summary>Some text</a:summary>
      </a:entry></a:feed>`);

    expect(feed.items[0]).toMatchObject({
      title: "Read this",
      url: "https://news.example/article",
      publishedAt: "2026-11-11T12:00:00.000Z",
      excerpt: "Some text",
    });
  });

  it("supports RDF RSS and empty feeds with stable article IDs", () => {
    expect(
      parseXml(
        `<rdf:RDF xmlns:rdf="urn:rdf" xmlns:dc="urn:dc"><channel><title>RDF</title></channel><item><title>Post</title><link>/post</link><dc:date>2026-11-11</dc:date></item></rdf:RDF>`,
      ).items[0]?.publishedAt,
    ).toBe("2026-11-11T00:00:00.000Z");

    expect(
      parseXml("<rss><channel><title>Empty</title></channel></rss>").items,
    ).toEqual([]);
    expect(parseXml("<feed><title>Empty</title></feed>").items).toEqual([]);
  });

  it("resolves Atom base URLs and rejects unsafe bases", () => {
    expect(
      parseXml(
        '<feed xml:base="https://articles.example/section/"><title>News</title><entry xml:base="nested/"><title>Post</title><link href="story"/></entry></feed>',
      ).items[0]?.url,
    ).toBe("https://articles.example/section/nested/story");

    expect(
      parseXml(
        '<feed xml:base="javascript:bad"><title>News</title><entry><link href="/story"/></entry></feed>',
      ).items,
    ).toEqual([]);
  });

  it.each([
    "<rss><channel></rss>",
    "<html><title>Not a feed</title></html>",
    '<!DOCTYPE rss [<!ENTITY bomb "expanded">]><rss><channel><title>&bomb;</title></channel></rss>',
    '<!DOCTYPE rss SYSTEM "file:///etc/passwd"><rss/>',
    '<?xml version="1.0" encoding="ISO-8859-1"?><rss/>',
    `<feed>${"<nested>".repeat(40)}text${"</nested>".repeat(40)}</feed>`,
  ])("rejects malformed, non-feed or hostile XML: %s", (xml) => {
    expect(() => parseXml(xml)).toThrow();
  });

  it("bounds bytes, items, text and URLs, and rejects invalid UTF-8", () => {
    expect(() => parseFeed(Buffer.alloc(1024 * 1024 + 1), source)).toThrow(
      "1 MiB",
    );
    expect(() => parseFeed(Buffer.from([0xff]), source)).toThrow();

    const entries = Array.from(
      { length: 110 },
      (_, index) =>
        `<item><title>${"Title".repeat(60)}</title><link>/post-${index}</link><description>${"Text".repeat(300)}</description></item>`,
    ).join("");
    const feed = parseXml(
      `<rss><channel><title>News</title>${entries}<item><link>https://news.example/${"x".repeat(120)}</link></item></channel></rss>`,
    );

    expect(feed.items).toHaveLength(100);
    expect(feed.items[0]?.title).toHaveLength(256);
    expect(feed.items[0]?.excerpt).toHaveLength(1000);
  });
});

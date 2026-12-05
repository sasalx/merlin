import type { FeedItem } from "~shared/feeds";

export type RssArticle = FeedItem & { sourceLabel: string };

interface ArticleSource {
  label: string;
  items: FeedItem[];
  itemLimit?: number | undefined;
}

function getArticleTime(item: FeedItem): number {
  const time = item.publishedAt === null ? NaN : Date.parse(item.publishedAt);

  return Number.isFinite(time) ? time : -Infinity;
}

function compareArticleDates(first: FeedItem, second: FeedItem): number {
  return getArticleTime(second) - getArticleTime(first) || 0;
}

export function mergeRssArticles(
  sources: ArticleSource[],
  itemLimit: number,
): RssArticle[] {
  const candidates = sources.flatMap((source) =>
    [...source.items]
      .sort(compareArticleDates)
      .slice(0, source.itemLimit ?? source.items.length)
      .map((item): RssArticle => ({ ...item, sourceLabel: source.label })),
  );

  const seenUrls = new Set<string>();
  const items: RssArticle[] = [];

  for (const item of candidates.sort(compareArticleDates)) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      items.push(item);
      if (items.length === itemLimit) {
        break;
      }
    }
  }
  return items;
}

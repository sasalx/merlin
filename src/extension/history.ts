import {
  type HistoryMatch,
  historyTextLimit,
  parseHistoryUrl,
} from "../../shared/history.ts";
import { searchWordsRegex } from "../../shared/regex.ts";

interface HistoryCandidate {
  url?: string | undefined;
  title?: string | undefined;
  visitCount?: number | undefined;
  lastVisitTime?: number | undefined;
}

export const historyCandidateLimit = 200;

export function rankHistoryMatches(
  query: string,
  candidates: HistoryCandidate[],
  limit: 1 | 5,
  now = Date.now(),
): HistoryMatch[] {
  const text = query.normalize("NFKC").toLowerCase().trim();
  const words = text.split(searchWordsRegex);
  const matches = new Map<string, { match: HistoryMatch; score: number }>();

  for (const candidate of candidates.slice(0, historyCandidateLimit)) {
    const url = parseHistoryUrl(candidate.url);

    if (!url) {
      continue;
    }

    const title = (candidate.title || url.hostname).slice(0, historyTextLimit);
    const searchable = `${title} ${url.href}`.normalize("NFKC").toLowerCase();

    if (!words.every((word) => searchable.includes(word))) {
      continue;
    }

    const ageDays =
      Math.max(0, now - (candidate.lastVisitTime ?? 0)) / 86400000;
    const score =
      (url.hostname.toLowerCase().startsWith(text) ? 80 : 0) +
      (title.toLowerCase().startsWith(text) ? 40 : 0) +
      Math.min(30, Math.log2(1 + Math.max(0, candidate.visitCount ?? 0)) * 5) +
      20 / (1 + ageDays);
    const previous = matches.get(url.href);

    if (!previous || score > previous.score) {
      matches.set(url.href, { match: { title, url: url.href }, score });
    }
  }
  return [...matches.values()]
    .sort(
      (first, second) =>
        second.score - first.score ||
        first.match.url.localeCompare(second.match.url),
    )
    .slice(0, limit)
    .map((entry) => entry.match);
}

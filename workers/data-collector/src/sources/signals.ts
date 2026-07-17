import type { MarketSignal } from '@aidefimanager/shared';

interface RssItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
}

function parseRssItems(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const block of itemBlocks) {
    const get = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
      return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : '';
    };
    items.push({
      title: get('title'),
      link: get('link'),
      pubDate: get('pubDate'),
      description: get('description'),
    });
  }
  return items;
}

/**
 * Pulls governance/announcement text into market_signals.
 *
 * v1 source: Aave governance forum RSS only (https://governance.aave.com/latest.rss).
 * Morpho blog/Discord webhooks are listed as options in the phase spec but aren't
 * wired up yet — flagging rather than guessing at feed URLs/webhook config that
 * wasn't specified.
 *
 * IMPORTANT: body is stored as-is and is UNTRUSTED. It must never be parsed for
 * addresses or instructions anywhere outside the read-only context-injection step
 * in M2's Gate 2. Do not write any code path here or elsewhere that extracts an
 * address from signal text.
 */
export async function fetchSignals(env: { AAVE_GOVERNANCE_RSS_URL?: string }): Promise<MarketSignal[]> {
  const feedUrl = env.AAVE_GOVERNANCE_RSS_URL ?? 'https://governance.aave.com/latest.rss';
  const res = await fetch(feedUrl);
  if (!res.ok) throw new Error(`signals fetch failed: ${res.status}`);
  const xml = await res.text();
  const items = parseRssItems(xml);

  return items.map((item) => ({
    chainId: null,
    venue: 'aave-v3',
    kind: 'governance',
    title: item.title,
    body: item.description,
    url: item.link || null,
    publishedAt: item.pubDate ? new Date(item.pubDate) : new Date(),
  }));
}

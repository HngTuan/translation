// GET /api/series?id=<anilistId | mal:ID>&latest=1
import { json, bad, cached } from '../../lib/util.js';
import { detailAniList, detailJikan } from '../../lib/anilist.js';
import { resolveLatest } from '../../lib/latest.js';

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const id = (u.searchParams.get('id') || '').trim();
  const withLatest = u.searchParams.get('latest') !== '0';
  if (!/^(\d{1,9}|mal:\d{1,9})$/.test(id)) return bad('id không hợp lệ');
  try {
    const { data: detail } = await cached(ctx, `series/v2/${id}`, 3600, () =>
      id.startsWith('mal:') ? detailJikan(id.slice(4)) : detailAniList(id));
    let latest = null;
    if (withLatest) {
      const titles = [detail.title.romaji, detail.title.english, detail.title.native, ...(detail.synonyms || [])].filter(Boolean);
      try {
        ({ data: latest } = await cached(ctx, `latest/v2/${id}`, 1800, () =>
          resolveLatest({ id: detail.id, idMal: detail.idMal, titles, year: detail.year, chapters: detail.chapters })));
      } catch (e) { latest = { error: e.message }; }
      if (latest && latest.links) {
        const seen = new Set(detail.links.map(l => l.url));
        latest.links.forEach(l => { if (!seen.has(l.url)) detail.links.push(l); });
      }
    }
    return json({ ...detail, latest }, { headers: { 'cache-control': 'public, max-age=600' } });
  } catch (e) {
    return bad('Không lấy được chi tiết: ' + e.message, 502);
  }
}

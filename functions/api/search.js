// GET /api/search?q=&page=&genre=&country=&sort=&status=
import { json, bad, cached } from '../../lib/util.js';
import { searchAniList, searchJikan } from '../../lib/anilist.js';

const SORTS = new Set(['SEARCH_MATCH', 'TRENDING_DESC', 'POPULARITY_DESC', 'SCORE_DESC', 'UPDATED_AT_DESC', 'START_DATE_DESC']);
const STATUS = new Set(['RELEASING', 'FINISHED', 'HIATUS', 'NOT_YET_RELEASED', 'CANCELLED']);

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 100);
  const page = Math.max(1, Math.min(50, parseInt(u.searchParams.get('page') || '1', 10) || 1));
  const genre = (u.searchParams.get('genre') || '').slice(0, 30) || null;
  const country = /^(JP|KR|CN|TW)$/.test(u.searchParams.get('country') || '') ? u.searchParams.get('country') : null;
  let sort = u.searchParams.get('sort');
  if (!SORTS.has(sort) || (sort === 'SEARCH_MATCH' && !q)) sort = null;
  const status = STATUS.has(u.searchParams.get('status')) ? u.searchParams.get('status') : null;

  const key = `search/v2/${encodeURIComponent([q, page, genre, country, sort, status].join('|'))}`;
  try {
    const { data, hit } = await cached(ctx, key, q ? 900 : 1800, async () => {
      try { return await searchAniList({ q, page, genre, country, sort, status }); }
      catch (e) {
        if (genre || country || status) throw e;
        const r = await searchJikan({ q, page });
        r.note = 'AniList lỗi, dùng Jikan: ' + e.message;
        return r;
      }
    });
    return json(data, { headers: { 'cache-control': 'public, max-age=300', 'x-vb-cache': hit ? 'HIT' : 'MISS' } });
  } catch (e) {
    return bad('Không tìm được: ' + e.message, 502);
  }
}

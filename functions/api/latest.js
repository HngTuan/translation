// POST /api/latest  { items:[{id, idMal?, titles:[], year?, chapters?, muId?, mdId?}], fresh?:bool }
// Returns { results:[{id, latest, updatedAt, ...}] }. Each item is edge-cached for 30 minutes.
import { json, bad, cached, pool } from '../../lib/util.js';
import { resolveLatest } from '../../lib/latest.js';

const MAX_ITEMS = 40;

export async function onRequestPost(ctx) {
  let body;
  try { body = await ctx.request.json(); } catch (_) { return bad('JSON không hợp lệ'); }
  const items = Array.isArray(body?.items) ? body.items.slice(0, MAX_ITEMS) : [];
  if (!items.length) return json({ results: [] });
  const fresh = !!body.fresh;
  const ttl = Math.max(600, Math.min(21600, parseInt(ctx.env.LATEST_TTL || '1800', 10)));

  const results = await pool(items, 6, async (raw) => {
    const item = {
      id: String(raw.id || '').slice(0, 20),
      idMal: raw.idMal ? Number(raw.idMal) : null,
      titles: (Array.isArray(raw.titles) ? raw.titles : []).map(s => String(s).slice(0, 120)).filter(Boolean).slice(0, 6),
      year: raw.year ? Number(raw.year) : null,
      chapters: raw.chapters ? Number(raw.chapters) : null,
      muId: raw.muId ? String(raw.muId).replace(/\D/g, '') || null : null,
      mdId: /^[0-9a-f-]{36}$/.test(raw.mdId || '') ? raw.mdId : null,
    };
    if (!item.id || !item.titles.length) return { id: item.id, error: 'thiếu id/titles' };
    const key = `latest/v2/${item.id}`;
    if (fresh) {
      const data = await resolveLatest(item);
      try { ctx.waitUntil(caches.default.put(new Request('https://vb-cache.internal/' + key), new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } }))); } catch (_) {}
      return data;
    }
    const { data, hit } = await cached(ctx, key, ttl, () => resolveLatest(item));
    return { ...data, cached: hit };
  });
  return json({ results, at: new Date().toISOString() });
}

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const id = u.searchParams.get('id');
  const t = u.searchParams.getAll('t');
  if (!id || !t.length) return bad('cần ?id=&t=');
  const fake = new Request(ctx.request.url, { method: 'POST', body: JSON.stringify({ items: [{ id, titles: t }] }) });
  return onRequestPost({ ...ctx, request: fake });
}

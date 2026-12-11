// Shared helpers for Pages Functions (bundled by wrangler, not routed).
export const UA = 'VisionBox-CF/2.0 (+https://pages.cloudflare.com)';

export function json(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('content-type', 'application/json; charset=utf-8');
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function bad(msg, status = 400) {
  return json({ error: msg }, { status });
}

/** fetch with timeout + JSON parse. Throws on HTTP error. */
export async function getJSON(url, opts = {}, ms = 9000) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'user-agent': UA, accept: 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} ${url.split('?')[0]} ${t.slice(0, 120)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/**
 * Edge cache wrapper (Cache API). `key` is a synthetic URL string.
 * Returns { data, hit }.
 */
export async function cached(ctx, key, ttlSec, producer) {
  const cache = caches.default;
  const req = new Request('https://vb-cache.internal/' + key);
  try {
    const hit = await cache.match(req);
    if (hit) return { data: await hit.json(), hit: true };
  } catch (_) { /* cache unavailable in some dev modes */ }
  const data = await producer();
  try {
    const res = new Response(JSON.stringify(data), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttlSec}` },
    });
    const p = cache.put(req, res);
    if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  } catch (_) {}
  return { data, hit: false };
}

/** Run async fn over items with a concurrency limit. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); } catch (e) { out[idx] = { error: String(e.message || e) }; }
    }
  });
  await Promise.all(workers);
  return out;
}

export const norm = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFKC')
  .replace(/[\u3000\s]+/g, ' ')
  .replace(/[!-/:-@[-`{-~、。・「」『』【】（）！？：；〜～♪★☆…]/g, '')
  .replace(/\s+/g, '')
  .trim();

export function stripHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Latest-chapter resolver: MangaUpdates (primary) + MangaDex (secondary) + AniList count.
// Only chapter numbers / dates / official links are returned – never chapter content.
import { getJSON, norm } from './util.js';

const MU = 'https://api.mangaupdates.com/v1';
const MD = 'https://api.mangadex.org';

const toNum = (v) => {
  if (v == null) return null;
  const all = String(v).match(/\d+(?:\.\d+)?/g);
  if (!all) return null;
  return Math.max(...all.map(Number));
};

function titleScore(cands, targets) {
  // 1 = exact normalised match, 0.8 = containment, else 0
  let best = 0;
  for (const c of cands) {
    const a = norm(c); if (!a) continue;
    for (const t of targets) {
      const b = norm(t); if (!b) continue;
      if (a === b) return 1;
      if (a.length > 4 && b.length > 4 && (a.includes(b) || b.includes(a))) best = Math.max(best, 0.8 * Math.min(a.length, b.length) / Math.max(a.length, b.length) + 0.2);
    }
  }
  return best;
}

/* ------------------------------ MangaDex ------------------------------ */
async function mdFind(item) {
  if (item.mdId) {
    const d = await getJSON(`${MD}/manga/${item.mdId}`, {}, 8000);
    return d.data;
  }
  const titles = item.titles.filter(Boolean);
  for (const t of titles.slice(0, 2)) {
    const d = await getJSON(`${MD}/manga?limit=10&title=${encodeURIComponent(t)}&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`, {}, 8000);
    const list = d.data || [];
    const alId = /^\d+$/.test(String(item.id)) ? String(item.id) : null;
    const malId = item.idMal ? String(item.idMal) : null;
    let hit = list.find(m => (alId && m.attributes.links?.al === alId) || (malId && m.attributes.links?.mal === malId));
    if (hit) return hit;
    let best = null, bestS = 0;
    for (const m of list) {
      const a = m.attributes;
      const names = [...Object.values(a.title || {}), ...(a.altTitles || []).flatMap(o => Object.values(o))];
      const s = titleScore(names, titles) + (item.year && a.year === item.year ? 0.1 : 0);
      if (s > bestS) { bestS = s; best = m; }
    }
    if (best && bestS >= 0.95) return best;
  }
  return null;
}

async function mdLatest(mdId) {
  const q = `${MD}/chapter?manga=${mdId}&limit=1&order[chapter]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&includeFutureUpdates=0`;
  const d = await getJSON(q, {}, 8000);
  const c = d.data?.[0]?.attributes;
  if (!c) return null;
  return { chapter: toNum(c.chapter), date: c.readableAt || c.publishAt || null };
}

function mdOfficialLinks(links) {
  if (!links) return [];
  const out = [];
  const add = (site, url) => url && out.push({ site, url, official: true });
  if (links.raw) add('Bản gốc (raw chính hãng)', links.raw);
  if (links.engtl) add('Bản tiếng Anh chính hãng', links.engtl);
  if (links.bw) add('BookWalker', links.bw.startsWith('http') ? links.bw : 'https://bookwalker.jp/' + links.bw);
  if (links.ebj) add('ebookjapan', links.ebj);
  if (links.amz) add('Amazon', links.amz);
  if (links.cdj) add('CDJapan', links.cdj);
  return out;
}

/* ---------------------------- MangaUpdates ---------------------------- */
const muIdFromSlug = (s) => {
  if (!s) return null;
  if (/^\d{9,}$/.test(s)) return s;            // already a new-style numeric id
  if (/^[0-9a-z]+$/i.test(s) && /[a-z]/i.test(s)) return String(parseInt(s, 36));
  return null;                                   // legacy numeric ids not supported by v1 API
};

async function muSearch(item) {
  const titles = item.titles.filter(Boolean);
  for (const t of titles.slice(0, 3)) {
    const d = await getJSON(`${MU}/series/search`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ search: t, perpage: 8 }) }, 8000);
    let best = null, bestS = 0;
    for (const r of d.results || []) {
      const rec = r.record;
      if (/novel/i.test(rec.type || '')) continue;
      const s = titleScore([rec.title, r.hit_title], titles) + (item.year && String(rec.year) === String(item.year) ? 0.1 : 0);
      if (s > bestS) { bestS = s; best = rec; }
    }
    if (best && bestS >= 0.95) return String(best.series_id);
  }
  return null;
}

async function muInfo(muId) {
  const [s, rel] = await Promise.all([
    getJSON(`${MU}/series/${muId}`, {}, 8000),
    getJSON(`${MU}/releases/search`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ search: String(muId), search_type: 'series', perpage: 3, orderby: 'date', asc: 'desc' }) }, 8000).catch(() => null),
  ]);
  const r = rel?.results?.[0]?.record;
  return {
    latest: toNum(s.latest_chapter),
    completed: !!s.completed,
    statusText: s.status || '',
    url: s.url,
    release: r ? { chapter: toNum(r.chapter), date: r.release_date || null, groups: (r.groups || []).map(g => g.name).slice(0, 3) } : null,
  };
}

/* ------------------------------- public ------------------------------- */
export async function resolveLatest(item) {
  const out = { id: item.id, latest: null, updatedAt: null, sources: {}, links: [], muId: item.muId || null, mdId: item.mdId || null };
  let md = null;
  try { md = await mdFind(item); } catch (e) { out.sources.mdError = e.message; }
  if (md) {
    out.mdId = md.id;
    const links = md.attributes.links || {};
    out.links = mdOfficialLinks(links);
    if (!out.muId) out.muId = muIdFromSlug(links.mu);
  }
  const [muRes, mdRes] = await Promise.allSettled([
    (async () => { if (!out.muId) out.muId = await muSearch(item); return out.muId ? muInfo(out.muId) : null; })(),
    md ? mdLatest(md.id) : Promise.resolve(null),
  ]);
  const mu = muRes.status === 'fulfilled' ? muRes.value : null;
  const mdl = mdRes.status === 'fulfilled' ? mdRes.value : null;
  if (muRes.status === 'rejected') out.sources.muError = String(muRes.reason?.message || muRes.reason);

  const cands = [];
  if (mu) {
    out.sources.mu = { latest: mu.latest, release: mu.release, url: mu.url, status: mu.statusText };
    out.completed = mu.completed;
    if (mu.latest) cands.push(mu.latest);
    if (mu.release?.chapter) cands.push(mu.release.chapter);
    if (mu.release?.date) out.updatedAt = mu.release.date;
  }
  if (mdl) {
    out.sources.md = mdl;
    if (mdl.chapter) cands.push(mdl.chapter);
    if (mdl.date && (!out.updatedAt || new Date(mdl.date) > new Date(out.updatedAt))) out.updatedAt = mdl.date;
  }
  if (item.chapters) cands.push(Number(item.chapters));
  out.latest = cands.length ? Math.max(...cands) : null;
  out.checkedAt = new Date().toISOString();
  return out;
}

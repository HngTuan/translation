// AniList (primary) + Jikan (fallback) metadata access. Metadata only – no content.
import { getJSON, stripHtml } from './util.js';

const AL = 'https://graphql.anilist.co';

/** Hosts considered official / licensed publishing platforms (whitelist). */
export const OFFICIAL_HOSTS = [
  // JP
  'shonenjumpplus.com', 'jumptoon.com', 'zebrack-comic.shueisha.co.jp', 'tonarinoyj.jp', 'sunday-webry.com', 'urasunday.com',
  'comic-days.com', 'pocket.shonenmagazine.com', 'kuragebunch.com', 'comic-action.com', 'comic-gardo.com', 'comic-zenon.com',
  'comic-fuz.com', 'championcross.jp', 'mangacross.jp', 'comic-walker.com', 'kadocomi.jp', 'comic.pixiv.net', 'magcomi.com',
  'manga-park.com', 'yanmaga.jp', 'younganimal.com', 'comic-trail.com', 'to-corona-ex.com', 'ganganonline.com', 'manga-one.com',
  'comic-earthstar.com', 'bookwalker.jp', 'cmoa.jp', 'ebookjapan.yahoo.co.jp', 'booklive.jp', 'mechacomic.jp', 'piccoma.com',
  'manga.line.me', 'comico.jp', 'amazon.co.jp', 's-manga.net',
  // Global / EN
  'mangaplus.shueisha.co.jp', 'viz.com', 'kmanga.kodansha.com', 'kodansha.us', 'global.manga-up.com', 'global.bookwalker.jp',
  'webtoons.com', 'tapas.io', 'tappytoon.com', 'lezhin.com', 'manta.net', 'azuki.co', 'inkr.com', 'comikey.com', 'yenpress.com',
  'sevenseasentertainment.com', 'j-novel.club', 'mangamo.com', 'pocketcomics.com', 'zebrack-comic.com',
  // KR
  'comic.naver.com', 'series.naver.com', 'page.kakao.com', 'webtoon.kakao.com', 'ridibooks.com', 'ridi.com', 'bomtoon.com',
  // CN
  'ac.qq.com', 'manga.bilibili.com', 'kuaikanmanhua.com', 'bilibilicomics.com',
];

export function isOfficial(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    return OFFICIAL_HOSTS.some(d => h === d || h.endsWith('.' + d));
  } catch (_) { return false; }
}

const LIST_FIELDS = `id idMal title{romaji english native} synonyms coverImage{large medium color} bannerImage
  format status chapters volumes genres averageScore popularity countryOfOrigin startDate{year} isAdult`;

function normItem(m) {
  return {
    id: m.id, idMal: m.idMal || null, src: 'al',
    title: m.title || {}, synonyms: (m.synonyms || []).slice(0, 8),
    cover: m.coverImage?.large || m.coverImage?.medium || '', color: m.coverImage?.color || null,
    banner: m.bannerImage || null, format: m.format, status: m.status,
    chapters: m.chapters || null, volumes: m.volumes || null, genres: m.genres || [],
    score: m.averageScore || null, popularity: m.popularity || 0,
    country: m.countryOfOrigin || null, year: m.startDate?.year || null,
  };
}

async function alQuery(query, variables) {
  const d = await getJSON(AL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) }, 9000);
  if (d.errors && !d.data) throw new Error('AniList: ' + d.errors.map(e => e.message).join('; '));
  return d.data;
}

export async function searchAniList({ q, page = 1, perPage = 24, genre, country, sort, status }) {
  const vars = { page, perPage, search: q || undefined, genre: genre || undefined, country: country || undefined, status: status || undefined };
  const sortVal = sort || (q ? 'SEARCH_MATCH' : 'TRENDING_DESC');
  const query = `query($page:Int,$perPage:Int,$search:String,$genre:String,$country:CountryCode,$status:MediaStatus){
    Page(page:$page,perPage:$perPage){ pageInfo{hasNextPage total currentPage}
      media(type:MANGA,isAdult:false,search:$search,genre:$genre,countryOfOrigin:$country,status:$status,sort:[${sortVal}]){ ${LIST_FIELDS} } } }`;
  const d = await alQuery(query, vars);
  return { items: d.Page.media.map(normItem), hasNext: d.Page.pageInfo.hasNextPage, page, source: 'anilist' };
}

export async function searchJikan({ q, page = 1 }) {
  const u = `https://api.jikan.moe/v4/manga?sfw=true&limit=24&page=${page}` + (q ? `&q=${encodeURIComponent(q)}&order_by=popularity` : '&order_by=popularity');
  const d = await getJSON(u, {}, 9000);
  const items = (d.data || []).map(m => ({
    id: 'mal:' + m.mal_id, idMal: m.mal_id, src: 'mal',
    title: { romaji: m.title, english: m.title_english, native: m.title_japanese },
    synonyms: (m.title_synonyms || []).slice(0, 8),
    cover: m.images?.webp?.image_url || m.images?.jpg?.image_url || '', color: null, banner: null,
    format: (m.type || '').toUpperCase(), status: m.publishing ? 'RELEASING' : 'FINISHED',
    chapters: m.chapters || null, volumes: m.volumes || null,
    genres: (m.genres || []).map(g => g.name), score: m.score ? Math.round(m.score * 10) : null,
    popularity: m.members || 0, country: null, year: m.published?.prop?.from?.year || null,
  }));
  return { items, hasNext: !!d.pagination?.has_next_page, page, source: 'jikan' };
}

function cleanDesc(s, n) {
  let t = stripHtml(s).replace(/~!([\s\S]*?)!~/g, '[spoiler]').replace(/__([^_]+)__/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');
  if (n && t.length > n) t = t.slice(0, n).replace(/\s+\S*$/, '') + '…';
  return t;
}

export async function detailAniList(id) {
  const query = `query($id:Int){ Media(id:$id,type:MANGA){ ${LIST_FIELDS} description(asHtml:false) siteUrl
    tags{name rank isMediaSpoiler}
    externalLinks{url site type language}
    staff(perPage:6,sort:[RELEVANCE]){edges{role node{name{full native}}}}
    characters(perPage:40,sort:[ROLE,RELEVANCE,ID]){edges{role node{id name{full native alternative} gender age description(asHtml:false) image{medium}}}}
    relations{edges{relationType node{id type format status title{romaji english} coverImage{medium}}}}
  } }`;
  const d = await alQuery(query, { id: Number(id) });
  const m = d.Media;
  const base = normItem(m);
  return {
    ...base,
    description: cleanDesc(m.description, 2400),
    siteUrl: m.siteUrl,
    tags: (m.tags || []).filter(t => !t.isMediaSpoiler && t.rank >= 55).slice(0, 14).map(t => t.name),
    links: (m.externalLinks || []).map(l => ({ url: l.url, site: l.site, type: l.type, lang: l.language, official: isOfficial(l.url) }))
      .filter(l => l.official || l.type === 'STREAMING'),
    staff: (m.staff?.edges || []).map(e => ({ role: e.role, name: e.node.name.full, native: e.node.name.native })),
    characters: (m.characters?.edges || []).map(e => ({
      id: e.node.id, role: e.role, name: e.node.name.full, native: e.node.name.native,
      alt: (e.node.name.alternative || []).filter(Boolean).slice(0, 3), gender: e.node.gender || null,
      age: e.node.age || null, image: e.node.image?.medium || null, description: cleanDesc(e.node.description, 320),
    })),
    relations: (m.relations?.edges || []).filter(e => e.node.type === 'MANGA').slice(0, 10).map(e => ({
      id: e.node.id, rel: e.relationType, title: e.node.title.english || e.node.title.romaji, cover: e.node.coverImage?.medium, format: e.node.format, status: e.node.status,
    })),
  };
}

export async function detailJikan(malId) {
  const [full, chars] = await Promise.all([
    getJSON(`https://api.jikan.moe/v4/manga/${malId}/full`, {}, 9000),
    getJSON(`https://api.jikan.moe/v4/manga/${malId}/characters`, {}, 9000).catch(() => ({ data: [] })),
  ]);
  const m = full.data;
  return {
    id: 'mal:' + m.mal_id, idMal: m.mal_id, src: 'mal',
    title: { romaji: m.title, english: m.title_english, native: m.title_japanese }, synonyms: m.title_synonyms || [],
    cover: m.images?.webp?.large_image_url || m.images?.jpg?.image_url || '', banner: null, color: null,
    format: (m.type || '').toUpperCase(), status: m.publishing ? 'RELEASING' : 'FINISHED', chapters: m.chapters, volumes: m.volumes,
    genres: [...(m.genres || []), ...(m.themes || []), ...(m.demographics || [])].map(g => g.name),
    score: m.score ? Math.round(m.score * 10) : null, year: m.published?.prop?.from?.year || null,
    description: cleanDesc(m.synopsis, 2400), siteUrl: m.url, tags: [],
    links: (m.external || []).map(l => ({ url: l.url, site: l.name, type: 'INFO', official: isOfficial(l.url) })).filter(l => l.official),
    staff: (m.authors || []).map(a => ({ role: 'Author', name: a.name })),
    characters: (chars.data || []).slice(0, 40).map(c => ({ id: c.character.mal_id, role: (c.role || '').toUpperCase(), name: c.character.name, image: c.character.images?.webp?.image_url })),
    relations: [],
  };
}

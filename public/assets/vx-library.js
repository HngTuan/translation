/* =============================================================================
 * vx-library.js — Logic cho Tủ truyện, Khám phá chính chủ, Theo dõi chương mới,
 *                 Đồng bộ thiết bị, Đọc CBZ/ZIP cục bộ & Dịch Tab trực tiếp.
 * ========================================================================== */
(function () {
  'use strict';
  const VX = window.VX;
  const VBS = window.VBS;
  if (!VX || !document.getElementById('l-follow-grid')) return;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const COUNTRY_LABEL = { JP: 'Manga · Nhật', KR: 'Manhwa · Hàn', CN: 'Manhua · Trung', TW: 'Manhua · Đài' };
  const STATUS_LABEL = { RELEASING: 'Đang ra', FINISHED: 'Hoàn thành', HIATUS: 'Tạm ngưng', NOT_YET_RELEASED: 'Sắp ra', CANCELLED: 'Ngừng' };

  function officialSearchLinks(title) {
    const q = encodeURIComponent(String(title || '').trim().slice(0, 80));
    if (!q) return [];
    return [
      { site: 'MANGA Plus', url: `https://mangaplus.shueisha.co.jp/search_result?keyword=${q}` },
      { site: 'Shonen Jump+', url: `https://shonenjumpplus.com/search?q=${q}` },
      { site: 'KadoComi', url: `https://comic-walker.com/search?keyword=${q}` },
      { site: 'Pixiv Comic', url: `https://comic.pixiv.net/search?q=${q}` },
      { site: 'BookWalker', url: `https://bookwalker.jp/search/?word=${q}` },
      { site: 'WEBTOON', url: `https://www.webtoons.com/en/search?keyword=${q}` }
    ];
  }

  function relTime(ts) {
    if (!ts) return 'chưa kiểm tra';
    const d = typeof ts === 'number' ? ts : Date.parse(ts);
    if (!d || isNaN(d)) return '';
    const s = Math.max(0, Math.floor((Date.now() - d) / 1000));
    if (s < 60) return 'vừa xong';
    if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
    if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
    return `${Math.floor(s / 86400)} ngày trước`;
  }

  /* ========================== CHUYỂN TAB ========================== */
  let activePane = 'follow';
  function switchPane(name) {
    activePane = name;
    document.querySelectorAll('#l-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.pane === name));
    document.querySelectorAll('.vxl-pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === name));
    if (name === 'discover' && !discoverState.loaded) runDiscover(true);
  }
  $('l-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pane]');
    if (b) switchPane(b.dataset.pane);
  });

  /* ========================== TAB 1: TỦ TRUYỆN ========================== */
  let activeShelf = 'all';

  function renderFollow() {
    const all = VX.lib.items().filter((it) => it.follow !== false);
    const newItems = all.filter(VX.lib.isNew);
    const nb = $('l-new-badge');
    if (nb) { nb.dataset.n = String(newItems.length); nb.textContent = newItems.length ? String(newItems.length) : ''; }

    const lc = $('l-lastcheck');
    if (lc) {
      lc.textContent = VX.lib.checking
        ? '⟳ Đang kiểm tra chương mới nhất…'
        : (VX.lib.data.lastCheck ? `Cập nhật tự động: ${relTime(VX.lib.data.lastCheck)}` : 'Tự động kiểm tra chương mới mỗi 30 phút');
    }

    $('l-stats').innerHTML =
      `<div class="vxl-stat"><div><b>${all.length}</b><span>Bộ đang theo dõi</span></div></div>` +
      `<div class="vxl-stat highlight"><div><b>${newItems.length}</b><span>Bộ có chương mới</span></div></div>` +
      `<div class="vxl-stat"><div><b>${all.filter((x) => (x.shelf || 'reading') === 'reading').length}</b><span>Đang đọc</span></div></div>` +
      `<div class="vxl-stat"><div><b>${all.reduce((n, x) => n + (Number(x.progress) || 0), 0)}</b><span>Tổng chương đã đọc</span></div></div>`;

    const q = ($('l-filter-q').value || '').trim().toLowerCase();
    const sort = $('l-follow-sort').value;
    let list = all.filter((it) => {
      if (activeShelf === 'new' && !VX.lib.isNew(it)) return false;
      if (activeShelf !== 'all' && activeShelf !== 'new' && (it.shelf || 'reading') !== activeShelf) return false;
      if (q) {
        const hay = VX.lib.titlesOf(it).concat([it.note || '']).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sort === 'new') {
        const d = Number(VX.lib.isNew(b)) - Number(VX.lib.isNew(a));
        if (d) return d;
        return (b.newAt || b.updatedAt || 0) - (a.newAt || a.updatedAt || 0);
      }
      if (sort === 'title') return VX.lib.displayTitle(a).localeCompare(VX.lib.displayTitle(b), 'vi');
      if (sort === 'unread') {
        const ua = (a.latest || 0) - (a.progress || 0);
        const ub = (b.latest || 0) - (b.progress || 0);
        return ub - ua;
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    const grid = $('l-follow-grid');
    if (!list.length) {
      grid.innerHTML = `<div class="vx-card vx-empty" style="grid-column:1/-1">` +
        `<p><b>${all.length ? 'Không có bộ truyện nào khớp bộ lọc' : 'Tủ truyện theo dõi của bạn đang trống'}</b></p>` +
        `<p style="font-size:13px;margin:6px 0 14px">Bấm sang mục <b>Khám phá &amp; Tìm truyện</b> để thêm bộ truyện yêu thích — hệ thống sẽ tự động cập nhật chương mới nhất cho bạn.</p>` +
        `<button type="button" class="vx-btn primary" id="l-go-discover">🔎 Khám phá &amp; Thêm truyện ngay</button></div>`;
      const btn = $('l-go-discover');
      if (btn) btn.onclick = () => switchPane('discover');
      return;
    }

    grid.innerHTML = list.map((it) => {
      const hasNew = VX.lib.isNew(it);
      const title = VX.lib.displayTitle(it);
      const latestTxt = it.latest != null ? `Ch. ${it.latest}` : (it.chaptersTotal ? `Ch. ${it.chaptersTotal}` : 'Đang dò…');
      const prog = Number(it.progress) || 0;
      const diff = it.latest != null && it.latest > prog ? `+${+(it.latest - prog).toFixed(1)} mới` : '';
      return `<article class="vxl-card${hasNew ? ' has-new' : ''}" data-id="${esc(it.id)}">
        <div class="vxl-cover" data-act="detail">
          ${it.cover ? `<img src="${esc(it.cover)}" alt="${esc(title)}" loading="lazy" referrerpolicy="no-referrer">` : ''}
          <div class="vxl-tags-top">
            <span class="vxl-pill">${esc(COUNTRY_LABEL[it.country] || it.format || 'MANGA')}</span>
            ${hasNew ? `<span class="vxl-pill new">MỚI · Ch.${esc(it.latest)}</span>` : (it.status === 'FINISHED' || it.completed ? '<span class="vxl-pill ok">Full</span>' : '')}
          </div>
        </div>
        <div class="vxl-body">
          <div class="vxl-title" data-act="detail" title="${esc(title)}">${esc(title)}</div>
          <div class="vxl-chapbar">
            <span>Đọc: <b>Ch. ${prog}</b></span>
            <span class="${hasNew ? 'vxl-latest-new' : ''}">Mới nhất: <b>${esc(latestTxt)}</b>${diff ? ` (${esc(diff)})` : ''}</span>
          </div>
          <div class="vxl-sub">
            <span>${it.checkedAt ? 'Dò ' + relTime(it.checkedAt) : 'Chưa dò'}</span>
            ${hasNew ? `<button type="button" class="vx-btn sm ghost" data-act="seen" style="padding:2px 7px;font-size:11px">✓ Đã xem</button>` : ''}
          </div>
          <div class="vxl-actions">
            <button type="button" class="vx-btn sm" data-act="inc" title="Tăng tiến độ đọc thêm 1 chương">+1 chap</button>
            <button type="button" class="vx-btn sm" data-act="studio" title="Đưa sang Studio tạo ngữ cảnh dịch">✨ Studio</button>
            <button type="button" class="vx-btn sm" data-act="detail">Chi tiết</button>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  document.querySelectorAll('[data-shelf]').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('[data-shelf]').forEach((x) => x.classList.toggle('on', x === b));
      activeShelf = b.dataset.shelf;
      renderFollow();
    });
  });
  $('l-filter-q').addEventListener('input', renderFollow);
  $('l-follow-sort').addEventListener('change', renderFollow);

  $('l-follow-grid').addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-act]');
    const card = e.target.closest('.vxl-card');
    if (!actEl || !card) return;
    const id = card.dataset.id;
    const it = VX.lib.get(id);
    if (!it) return;
    const act = actEl.dataset.act;
    if (act === 'detail') openDetail(id, it);
    else if (act === 'inc') {
      const next = (Number(it.progress) || 0) + 1;
      const patch = { progress: next };
      if (it.latest != null && next >= it.latest) patch.seenLatest = it.latest;
      VX.lib.patch(id, patch);
      VX.toast(`${VX.lib.displayTitle(it)} → Đã đọc chương ${next}`);
    } else if (act === 'seen') {
      VX.lib.patch(id, { seenLatest: it.latest });
    } else if (act === 'studio') {
      sendSeriesToStudio(it);
    }
  });

  $('l-check-now').onclick = async () => {
    if (!VX.lib.items().filter((x) => x.follow !== false).length) {
      VX.toast('Chưa có truyện nào trong danh sách theo dõi.');
      return;
    }
    $('l-check-now').disabled = true;
    $('l-check-now').textContent = '⟳ Đang kiểm tra…';
    try {
      const fresh = await VX.lib.check({ force: true });
      if (!fresh.length) VX.toast('Đã kiểm tra xong — tất cả đều là chương mới nhất.');
    } finally {
      $('l-check-now').disabled = false;
      $('l-check-now').textContent = '↻ Kiểm tra chương mới';
      renderFollow();
    }
  };

  VX.lib.onChange(renderFollow);

  /* ========================== TAB 2: KHÁM PHÁ ========================== */
  const discoverState = { page: 1, hasNext: false, loading: false, loaded: false, items: new Map() };

  async function runDiscover(reset) {
    if (discoverState.loading) return;
    if (reset) { discoverState.page = 1; discoverState.items.clear(); }
    discoverState.loading = true;
    const grid = $('l-discover-grid');
    if (reset) {
      grid.innerHTML = Array.from({ length: 8 }, () =>
        '<div class="vxl-card"><div class="vxl-cover vx-skel"></div><div class="vxl-body"><div class="vx-skel" style="height:18px"></div><div class="vx-skel" style="height:14px;width:65%"></div></div></div>'
      ).join('');
    }
    const q = $('l-q').value.trim();
    const params = new URLSearchParams({
      page: String(discoverState.page),
      q,
      country: $('l-country').value,
      genre: $('l-genre').value,
      status: $('l-status').value,
      sort: q && $('l-sort').value === 'TRENDING_DESC' ? 'SEARCH_MATCH' : $('l-sort').value
    });
    try {
      const res = await fetch('/api/search?' + params.toString());
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || ('HTTP ' + res.status));
      discoverState.loaded = true;
      discoverState.hasNext = !!d.hasNext;
      (d.items || []).forEach((m) => discoverState.items.set(String(m.id), m));
      renderDiscover();
    } catch (e) {
      grid.innerHTML = `<div class="vx-card vx-empty" style="grid-column:1/-1"><p><b>Không tải được danh mục: ${esc(e.message)}</b></p></div>`;
    } finally {
      discoverState.loading = false;
    }
  }

  function renderDiscover() {
    const grid = $('l-discover-grid');
    const arr = Array.from(discoverState.items.values());
    if (!arr.length) {
      grid.innerHTML = '<div class="vx-card vx-empty" style="grid-column:1/-1"><p>Không tìm thấy bộ truyện nào phù hợp.</p></div>';
      $('l-more').hidden = true;
      return;
    }
    grid.innerHTML = arr.map((m) => {
      const saved = VX.lib.get(m.id);
      const followed = saved && saved.follow !== false;
      const title = m.title.english || m.title.romaji || m.title.native || 'Không tên';
      const latest = (saved && saved.latest) || m.chapters;
      return `<article class="vxl-card" data-id="${esc(m.id)}">
        <div class="vxl-cover" data-act="detail">
          ${m.cover ? `<img src="${esc(m.cover)}" alt="${esc(title)}" loading="lazy" referrerpolicy="no-referrer">` : ''}
          <div class="vxl-tags-top">
            <span class="vxl-pill">${esc(COUNTRY_LABEL[m.country] || m.format || 'MANGA')}</span>
            ${m.score ? `<span class="vxl-pill">★ ${(m.score / 10).toFixed(1)}</span>` : ''}
          </div>
        </div>
        <div class="vxl-body">
          <div class="vxl-title" data-act="detail" title="${esc(title)}">${esc(title)}</div>
          <div class="vxl-sub">
            <span>${esc(STATUS_LABEL[m.status] || m.status || '')}${m.year ? ' · ' + m.year : ''}</span>
            <span>${latest ? 'Ch. ' + latest : ''}</span>
          </div>
          <div class="vxl-actions">
            <button type="button" class="vx-btn sm ${followed ? '' : 'primary'}" data-act="follow">${followed ? '✓ Đang theo dõi' : '+ Theo dõi'}</button>
            <button type="button" class="vx-btn sm" data-act="detail">Chi tiết</button>
          </div>
        </div>
      </article>`;
    }).join('');
    $('l-more').hidden = !discoverState.hasNext;
  }

  $('l-search-form').addEventListener('submit', (e) => { e.preventDefault(); runDiscover(true); });
  ['l-country', 'l-genre', 'l-status', 'l-sort'].forEach((id) => $(id).addEventListener('change', () => runDiscover(true)));
  $('l-more').onclick = () => { discoverState.page++; runDiscover(false); };

  $('l-discover-grid').addEventListener('click', async (e) => {
    const actEl = e.target.closest('[data-act]');
    const card = e.target.closest('.vxl-card');
    if (!actEl || !card) return;
    const id = card.dataset.id;
    const meta = discoverState.items.get(String(id));
    if (!meta) return;
    if (actEl.dataset.act === 'detail') { openDetail(id, meta); return; }
    if (actEl.dataset.act === 'follow') {
      const cur = VX.lib.get(id);
      if (cur && cur.follow !== false) {
        VX.lib.remove(id);
        VX.toast('Đã bỏ theo dõi.');
        renderDiscover();
      } else {
        const saved = VX.lib.upsert(meta, { follow: true, shelf: 'reading' });
        VX.toast(`Đã thêm "${VX.lib.displayTitle(saved)}" — đang dò chương mới nhất…`);
        renderDiscover();
        await VX.lib.check({ force: true, ids: [String(id)] });
        const after = VX.lib.get(id);
        if (after && after.latest != null) {
          VX.lib.patch(id, { seenLatest: after.latest });
          VX.toast(`${VX.lib.displayTitle(after)}: chương mới nhất hiện tại là Ch. ${after.latest}`);
        }
        renderDiscover();
      }
    }
  });

  /* ========================== CHI TIẾT TRUYỆN ========================== */
  async function openDetail(id, fallbackMeta) {
    const modal = $('l-detail-modal'), box = $('l-detail-box');
    modal.classList.add('on');
    box.innerHTML = '<div style="padding:36px;text-align:center" class="vx-muted">⟳ Đang tải thông tin &amp; dò chương mới nhất…</div>';
    let detail = null;
    try {
      const res = await fetch('/api/series?id=' + encodeURIComponent(id));
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || ('HTTP ' + res.status));
      detail = d;
      // Nếu bộ này đang được theo dõi, cập nhật luôn chương mới nhất vừa lấy được
      const saved = VX.lib.get(id);
      if (saved && detail.latest && detail.latest.latest != null) {
        VX.lib.applyResults([Object.assign({ id: String(id) }, detail.latest)], {});
        VX.lib.save();
      }
    } catch (e) {
      detail = Object.assign({ description: 'Không tải được chi tiết đầy đủ: ' + e.message, links: [], characters: [], staff: [] }, fallbackMeta || {});
    }
    drawDetail(detail);
  }

  function drawDetail(d) {
    const box = $('l-detail-box');
    const saved = VX.lib.get(d.id);
    const followed = !!(saved && saved.follow !== false);
    const title = (d.title && (d.title.english || d.title.romaji || d.title.native)) || 'Chi tiết truyện';
    const subTitles = [d.title && d.title.romaji, d.title && d.title.native].filter((x) => x && x !== title).join(' · ');
    const latestNum = (d.latest && d.latest.latest) || (saved && saved.latest) || d.chapters || null;
    const muStatus = d.latest && d.latest.sources && d.latest.sources.mu && d.latest.sources.mu.status;
    const links = (d.links && d.links.length ? d.links : []).concat(officialSearchLinks(d.title && (d.title.romaji || d.title.native || title)).slice(0, 4));
    const seenUrl = new Set();
    const uniqLinks = links.filter((l) => { if (!l || !l.url || seenUrl.has(l.url)) return false; seenUrl.add(l.url); return true; });

    box.innerHTML = `
      <div class="vxl-detail-banner" style="${d.banner || d.cover ? `background-image:url('${esc(d.banner || d.cover)}')` : ''}">
        <button type="button" class="vxl-detail-close" id="d-close" aria-label="Đóng">✕</button>
        <div class="vxl-detail-cover">${d.cover ? `<img src="${esc(d.cover)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
        <div class="vxl-detail-head">
          <h2>${esc(title)}</h2>
          ${subTitles ? `<div class="vx-muted" style="font-size:12.5px;margin-bottom:8px">${esc(subTitles)}</div>` : ''}
          <div class="vx-row">
            <span class="vx-chip red">Chương mới nhất: ${latestNum != null ? 'Ch. ' + esc(latestNum) : 'Đang cập nhật'}</span>
            ${d.status ? `<span class="vx-chip">${esc(STATUS_LABEL[d.status] || d.status)}</span>` : ''}
            ${d.score ? `<span class="vx-chip ok">★ ${(d.score / 10).toFixed(1)}</span>` : ''}
            ${(d.genres || []).slice(0, 4).map((g) => `<span class="vx-chip">${esc(g)}</span>`).join('')}
          </div>
        </div>
      </div>
      <div class="vxl-detail-body">
        <div class="vx-row">
          <button type="button" class="vx-btn ${followed ? '' : 'primary'}" id="d-follow">${followed ? '✓ Đang theo dõi (Bấm để bỏ)' : '+ Thêm vào danh sách theo dõi'}</button>
          <button type="button" class="vx-btn primary" id="d-studio">✨ Nạp thông tin &amp; nhân vật sang Studio ngữ cảnh</button>
          ${d.siteUrl ? `<a class="vx-btn" href="${esc(d.siteUrl)}" target="_blank" rel="noopener">AniList ↗</a>` : ''}
          ${d.latest && d.latest.sources && d.latest.sources.mu && d.latest.sources.mu.url ? `<a class="vx-btn" href="${esc(d.latest.sources.mu.url)}" target="_blank" rel="noopener">MangaUpdates ↗</a>` : ''}
        </div>

        ${muStatus ? `<div class="vx-muted" style="font-size:12.5px">Tình trạng xuất bản (MangaUpdates): <b>${esc(muStatus)}</b></div>` : ''}

        <div class="vx-card" style="padding:14px 16px">
          <div class="vx-row">
            <div style="flex:1 1 140px">
              <label class="vx-label" for="d-progress">Chương đang đọc</label>
              <div class="vx-row">
                <input type="number" class="vx-input" id="d-progress" min="0" step="0.5" value="${saved ? Number(saved.progress) || 0 : 0}" style="max-width:120px">
                <button type="button" class="vx-btn sm" id="d-inc">+1 chap</button>
                ${latestNum != null ? `<button type="button" class="vx-btn sm" id="d-catchup">Đặt = mới nhất (${esc(latestNum)})</button>` : ''}
              </div>
            </div>
            <div style="flex:1 1 150px">
              <label class="vx-label" for="d-shelf">Kệ phân loại</label>
              <select class="vx-select" id="d-shelf">
                <option value="reading"${!saved || saved.shelf === 'reading' ? ' selected' : ''}>Đang đọc</option>
                <option value="plan"${saved && saved.shelf === 'plan' ? ' selected' : ''}>Dự định đọc</option>
                <option value="done"${saved && saved.shelf === 'done' ? ' selected' : ''}>Hoàn thành</option>
              </select>
            </div>
            <div style="flex:2 1 240px">
              <label class="vx-label" for="d-note">Ghi chú cá nhân / xưng hô</label>
              <input type="text" class="vx-input" id="d-note" placeholder="VD: nhóm dịch, cặp xưng hô, link raw…" value="${esc(saved ? saved.note || '' : '')}">
            </div>
            <div style="align-self:flex-end">
              <button type="button" class="vx-btn primary" id="d-save-meta">💾 Lưu tiến độ</button>
            </div>
          </div>
        </div>

        ${d.description ? `<div><label class="vx-label">Tóm tắt nội dung</label><div style="font-size:13.5px;line-height:1.65;white-space:pre-line;color:var(--text)">${esc(d.description)}</div></div>` : ''}

        <div>
          <label class="vx-label">Nền tảng phát hành &amp; tra cứu chính hãng</label>
          <div class="vxl-links">
            ${uniqLinks.map((l) => `<a class="vx-btn sm" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.site || 'Mở liên kết')} ↗</a>`).join('')}
          </div>
        </div>

        ${d.characters && d.characters.length ? `
        <div>
          <label class="vx-label">Danh sách nhân vật (${d.characters.length} — có thể nạp thẳng vào Studio ngữ cảnh)</label>
          <div class="vxl-chars">
            ${d.characters.map((c) => `<div class="vxl-char">
              ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
              <div><b title="${esc(c.name)}">${esc(c.name)}</b><small>${esc([c.native, c.gender, c.age ? c.age + 't' : '', c.role].filter(Boolean).join(' · '))}</small></div>
            </div>`).join('')}
          </div>
        </div>` : ''}
      </div>`;

    $('d-close').onclick = () => $('l-detail-modal').classList.remove('on');
    $('d-follow').onclick = () => {
      const cur = VX.lib.get(d.id);
      if (cur && cur.follow !== false) {
        VX.lib.remove(d.id);
        VX.toast('Đã bỏ theo dõi.');
      } else {
        VX.lib.upsert(d, {
          follow: true, shelf: $('d-shelf').value,
          progress: parseFloat($('d-progress').value) || 0,
          note: $('d-note').value.trim(),
          latest: latestNum, seenLatest: latestNum,
          muId: d.latest && d.latest.muId, mdId: d.latest && d.latest.mdId
        });
        VX.toast('Đã thêm vào Tủ truyện theo dõi!');
      }
      drawDetail(d);
      if (discoverState.loaded) renderDiscover();
    };
    const saveProgress = () => {
      const prog = Math.max(0, parseFloat($('d-progress').value) || 0);
      const patch = {
        follow: true,
        progress: prog,
        shelf: $('d-shelf').value,
        note: $('d-note').value.trim(),
        latest: latestNum != null ? latestNum : (saved && saved.latest)
      };
      if (patch.latest != null && prog >= patch.latest) patch.seenLatest = patch.latest;
      VX.lib.upsert(d, patch);
      VX.toast('Đã lưu tiến độ vào Tủ truyện.');
      drawDetail(d);
    };
    $('d-save-meta').onclick = saveProgress;
    $('d-inc').onclick = () => { $('d-progress').value = (parseFloat($('d-progress').value) || 0) + 1; saveProgress(); };
    if ($('d-catchup')) $('d-catchup').onclick = () => { $('d-progress').value = latestNum; saveProgress(); };
    $('d-studio').onclick = () => sendSeriesToStudio(d);
  }

  $('l-detail-modal').addEventListener('click', (e) => { if (e.target.id === 'l-detail-modal') $('l-detail-modal').classList.remove('on'); });

  function sendSeriesToStudio(series) {
    try {
      sessionStorage.setItem('vx_studio_seed', JSON.stringify(series));
    } catch (_) {}
    location.href = 'studio.html?seed=' + encodeURIComponent(series.id);
  }

  /* ========================== ĐỒNG BỘ & TỰ ĐỘNG CẬP NHẬT ========================== */
  function buildBackupPayload() {
    return {
      app: 'visionbox-cf',
      at: new Date().toISOString(),
      library: VX.lib.data,
      studioCurrent: localStorage.getItem('vbs_context_current_v1') || '',
      studioLib: JSON.parse(localStorage.getItem('vbs_context_lib_v1') || '[]')
    };
  }
  function restoreBackupPayload(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('Dữ liệu sao lưu không hợp lệ');
    if (obj.library && obj.library.items) VX.lib.replaceAll(obj.library);
    if (typeof obj.studioCurrent === 'string' && obj.studioCurrent) localStorage.setItem('vbs_context_current_v1', obj.studioCurrent);
    if (Array.isArray(obj.studioLib) && obj.studioLib.length) localStorage.setItem('vbs_context_lib_v1', JSON.stringify(obj.studioLib));
    renderFollow();
  }

  async function encodeOfflineSync(jsonStr) {
    if (window.CompressionStream) {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(new TextEncoder().encode(jsonStr));
      writer.close();
      const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      let bin = '';
      buf.forEach((b) => { bin += String.fromCharCode(b); });
      return 'VX1:' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return 'VX0:' + btoa(unescape(encodeURIComponent(jsonStr)));
  }
  async function decodeOfflineSync(code) {
    if (code.startsWith('VX1:')) {
      const b64 = code.slice(4).replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const ds = new DecompressionStream('deflate-raw');
      const w = ds.writable.getWriter();
      w.write(bytes); w.close();
      return await new Response(ds.readable).text();
    }
    if (code.startsWith('VX0:')) return decodeURIComponent(escape(atob(code.slice(4))));
    throw new Error('Định dạng mã không nhận diện được');
  }

  $('l-open-sync').onclick = () => $('l-sync-modal').classList.add('on');
  $('l-sync-close').onclick = () => $('l-sync-modal').classList.remove('on');
  $('l-sync-modal').addEventListener('click', (e) => { if (e.target.id === 'l-sync-modal') $('l-sync-modal').classList.remove('on'); });

  $('l-export-json').onclick = () => {
    const blob = new Blob([JSON.stringify(buildBackupPayload(), null, 2)], { type: 'application/json;charset=utf-8' });
    VBS.file.download(blob, `visionbox-backup-${new Date().toISOString().slice(0, 10)}.json`);
  };
  $('l-import-json').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      restoreBackupPayload(JSON.parse(await f.text()));
      VX.toast('Đã khôi phục bản sao lưu thành công!');
      $('l-sync-modal').classList.remove('on');
    } catch (err) { alert('Lỗi nhập file: ' + err.message); }
    e.target.value = '';
  };
  $('l-gen-code').onclick = async () => {
    const raw = JSON.stringify(buildBackupPayload());
    try {
      const res = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw });
      if (res.ok) {
        const d = await res.json();
        $('l-sync-code').value = d.code;
        VX.toast(`Đã tạo mã Cloudflare KV (hiệu lực ${d.expiresInDays} ngày)`);
        return;
      }
    } catch (_) {}
    $('l-sync-code').value = await encodeOfflineSync(raw);
    VX.toast('Đã tạo mã đồng bộ nén ngoại tuyến.');
  };
  $('l-copy-code').onclick = () => VBS.file.copy($('l-sync-code').value.trim());
  $('l-apply-code').onclick = async () => {
    const code = $('l-sync-code').value.trim();
    if (!code) return;
    try {
      let raw;
      if (/^[A-Z0-9]{8}$/i.test(code)) {
        const res = await fetch('/api/sync?code=' + encodeURIComponent(code.toUpperCase()));
        const txt = await res.text();
        if (!res.ok) throw new Error(JSON.parse(txt).error || ('HTTP ' + res.status));
        raw = txt;
      } else {
        raw = await decodeOfflineSync(code);
      }
      restoreBackupPayload(JSON.parse(raw));
      VX.toast('Đã đồng bộ dữ liệu thành công!');
      $('l-sync-modal').classList.remove('on');
    } catch (err) { alert('Không khôi phục được: ' + err.message); }
  };

  $('l-open-auto').onclick = () => {
    const s = VX.lib.data.settings || {};
    $('l-interval').value = s.interval || 30;
    $('l-notify').checked = !!s.notify;
    $('l-auto-modal').classList.add('on');
  };
  $('l-auto-close').onclick = () => $('l-auto-modal').classList.remove('on');
  $('l-auto-modal').addEventListener('click', (e) => { if (e.target.id === 'l-auto-modal') $('l-auto-modal').classList.remove('on'); });
  $('l-auto-save').onclick = async () => {
    const interval = Math.max(10, Math.min(720, parseInt($('l-interval').value, 10) || 30));
    let notify = $('l-notify').checked;
    if (notify && 'Notification' in window && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { notify = false; VX.toast('Trình duyệt chưa cấp quyền thông báo.'); }
    }
    VX.lib.data.settings = { interval, notify };
    VX.lib.save();
    $('l-auto-modal').classList.remove('on');
    VX.toast(`Đã lưu: tự động kiểm tra mỗi ${interval} phút.`);
  };

  /* ========================== TAB 3: ĐỌC & DỊCH TỪ MÁY ========================== */
  const R = { chapters: [], chIdx: 0, pageIdx: 0, urls: [] };
  const IMG_RE = /\.(jpe?g|png|webp|bmp|gif|avif)$/i;

  function revokeReaderUrls() { R.urls.forEach((u) => URL.revokeObjectURL(u)); R.urls = []; }

  async function loadReaderFiles(files) {
    const arr = Array.from(files || []);
    if (!arr.length) return;
    const chs = [];
    for (const f of arr) {
      if (/\.(zip|cbz)$/i.test(f.name)) {
        const zc = await VBS.zipToChapters(f);
        zc.forEach((c) => chs.push({ name: c.name === '(gốc)' ? f.name.replace(/\.(zip|cbz)$/i, '') : `${f.name.replace(/\.(zip|cbz)$/i, '')} / ${c.name}`, pages: c.pages }));
      }
    }
    const imgs = arr.filter((f) => /^image\//.test(f.type) || IMG_RE.test(f.name));
    if (imgs.length) {
      const byDir = new Map();
      imgs.forEach((f) => {
        const rel = f.webkitRelativePath || f.name;
        const parts = rel.split('/').filter(Boolean);
        const dir = parts.length > 1 ? parts.slice(0, -1).join(' / ') : 'Ảnh mở từ máy';
        if (!byDir.has(dir)) byDir.set(dir, []);
        byDir.get(dir).push({ name: parts[parts.length - 1], blob: f });
      });
      for (const [name, pages] of byDir) {
        pages.sort((a, b) => VBS.coll.compare(a.name, b.name));
        chs.push({ name, pages });
      }
    }
    if (!chs.length) { VX.toast('Không tìm thấy ảnh hay chương truyện hợp lệ.'); return; }
    chs.sort((a, b) => VBS.coll.compare(a.name, b.name));
    R.chapters = chs; R.chIdx = 0; R.pageIdx = 0;
    const sel = $('r-chap');
    sel.innerHTML = chs.map((c, i) => `<option value="${i}">${esc(c.name)} (${c.pages.length} trang)</option>`).join('');
    renderReader();
  }

  function renderReader() {
    revokeReaderUrls();
    const box = $('r-pages'), empty = $('r-empty'), pager = $('r-pager');
    if (!R.chapters.length) { empty.hidden = false; box.innerHTML = ''; pager.hidden = true; return; }
    empty.hidden = true;
    const ch = R.chapters[R.chIdx];
    const mode = $('r-mode').value;
    const fit = $('r-fit').value;
    box.className = `vxl-reader-pages ${fit}` + (mode === 'two' ? ' two-page' : '');

    let slice = ch.pages.map((p, idx) => ({ p, idx }));
    if (mode === 'single') {
      R.pageIdx = Math.max(0, Math.min(ch.pages.length - 1, R.pageIdx));
      slice = [slice[R.pageIdx]];
      pager.hidden = false;
      $('r-pageinfo').textContent = `Trang ${R.pageIdx + 1} / ${ch.pages.length}`;
    } else if (mode === 'two') {
      R.pageIdx = Math.max(0, Math.min(ch.pages.length - 1, R.pageIdx));
      slice = slice.slice(R.pageIdx, R.pageIdx + 2);
      pager.hidden = false;
      $('r-pageinfo').textContent = `Trang ${R.pageIdx + 1}–${Math.min(ch.pages.length, R.pageIdx + 2)} / ${ch.pages.length}`;
    } else {
      pager.hidden = true;
    }

    box.innerHTML = slice.map(({ p, idx }) => {
      const u = URL.createObjectURL(p.blob);
      R.urls.push(u);
      return `<div class="vxl-page-wrap" data-pidx="${idx}">
        <img src="${u}" alt="${esc(p.name)}" loading="lazy">
        ${p.trans ? `<div class="vxl-page-trans">${esc(p.trans)}</div>` : ''}
      </div>`;
    }).join('');
  }

  $('r-files').onchange = (e) => { loadReaderFiles(e.target.files); e.target.value = ''; };
  $('r-folder').onchange = (e) => { loadReaderFiles(e.target.files); e.target.value = ''; };
  $('r-chap').onchange = (e) => { R.chIdx = parseInt(e.target.value, 10) || 0; R.pageIdx = 0; renderReader(); };
  $('r-mode').onchange = renderReader;
  $('r-fit').onchange = renderReader;
  $('r-prev').onclick = () => { const step = $('r-mode').value === 'two' ? 2 : 1; R.pageIdx = Math.max(0, R.pageIdx - step); renderReader(); };
  $('r-next').onclick = () => {
    const ch = R.chapters[R.chIdx]; if (!ch) return;
    const step = $('r-mode').value === 'two' ? 2 : 1;
    if (R.pageIdx + step < ch.pages.length) { R.pageIdx += step; renderReader(); }
  };
  document.addEventListener('keydown', (e) => {
    if (activePane !== 'reader' || $('r-mode').value === 'vertical' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName)) return;
    if (e.key === 'ArrowLeft') $('r-prev').click();
    if (e.key === 'ArrowRight') $('r-next').click();
  });

  async function quickTranslateBlob(blob, srcLang) {
    if (!VBS.keys.load().length) { VBS.keyModal(); throw new Error('Hãy thêm Gemini API key để dịch ảnh.'); }
    const b64 = (await VBS.img.parts(blob, 1360, false))[0];
    const ctx = VBS.ctx.get();
    const prompt = [
      `Bạn là biên tập viên dịch truyện tranh chuyên nghiệp (${srcLang || 'Nhật/Hàn/Trung'} → Tiếng Việt).`,
      'Đọc toàn bộ bóng thoại trong trang truyện theo đúng thứ tự đọc và dịch tự nhiên sang tiếng Việt.',
      'Mỗi bóng thoại xuất 1 dòng: BẢN DỊCH TIẾNG VIỆT (ngắn gọn, đúng xưng hô theo hình ảnh). Nếu trang không có chữ, ghi "(Trang không có thoại)".',
      ctx ? `\n--- HỒ SƠ NGỮ CẢNH HIỆN HÀNH ---\n${ctx.slice(0, 18000)}` : ''
    ].filter(Boolean).join('\n');
    const model = (window.VBModels && VBModels.ids()[0]) || 'gemini-2.5-flash';
    const r = await VBS.gemini.call(model, [
      { text: prompt },
      { inline_data: { mime_type: 'image/jpeg', data: b64 } }
    ], { maxTokens: 2048, fast: true });
    return r.text;
  }

  $('r-trans-page').onclick = async () => {
    const ch = R.chapters[R.chIdx];
    if (!ch) { VX.toast('Chưa mở chương nào.'); return; }
    const mode = $('r-mode').value;
    const targets = mode === 'vertical' ? ch.pages.slice(0, 6) : ch.pages.slice(R.pageIdx, R.pageIdx + (mode === 'two' ? 2 : 1));
    $('r-trans-page').disabled = true;
    $('r-trans-page').textContent = '⟳ Đang dịch…';
    try {
      for (const p of targets) {
        if (!p.trans) p.trans = await quickTranslateBlob(p.blob);
      }
      renderReader();
      VX.toast(`Đã dịch ${targets.length} trang.`);
    } catch (e) { VX.toast(e.message, 3500); }
    finally {
      $('r-trans-page').disabled = false;
      $('r-trans-page').textContent = '⚡ Dịch nhanh trang đang xem';
    }
  };

  // Chuyển chương đang mở sang trang Dịch manga chính (index.html) qua IndexedDB
  $('r-send-home').onclick = async () => {
    const ch = R.chapters[R.chIdx];
    if (!ch || !ch.pages.length) { VX.toast('Chưa mở chương nào để chuyển.'); return; }
    try {
      const db = await new Promise((res, rej) => {
        const req = indexedDB.open('vx_handoff_db', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('files');
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      await new Promise((res, rej) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put({ chapter: ch.name, pages: ch.pages.map((p) => ({ name: p.name, blob: p.blob })) }, 'pending');
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      location.href = 'index.html?handoff=1';
    } catch (e) { alert('Không chuyển được tệp: ' + e.message); }
  };

  /* ========================== TAB 4: DỊCH TAB TRỰC TIẾP ========================== */
  let liveStream = null, liveTimer = null, lastSig = '';
  const video = $('lv-video');

  function frameSignature(cv) {
    const s = document.createElement('canvas'); s.width = 16; s.height = 16;
    const g = s.getContext('2d'); g.drawImage(cv, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let out = '';
    for (let i = 0; i < d.length; i += 16) out += (d[i] >> 4).toString(16);
    return out;
  }

  async function captureAndTranslate(autoOnlyChanged) {
    if (!liveStream || !video.videoWidth) return;
    const w = Math.min(1360, video.videoWidth);
    const h = Math.round(video.videoHeight * (w / video.videoWidth));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(video, 0, 0, w, h);
    const sig = frameSignature(cv);
    if (autoOnlyChanged && sig === lastSig) return;
    lastSig = sig;
    $('lv-status').textContent = '⟳ Đang dịch khung hình…';
    try {
      const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.84));
      const txt = await quickTranslateBlob(blob, $('lv-src').value);
      $('lv-out').value = txt;
      $('lv-status').textContent = '✓ Đã dịch lúc ' + new Date().toLocaleTimeString('vi-VN');
    } catch (e) {
      $('lv-status').textContent = 'Lỗi: ' + e.message;
    }
  }

  $('lv-start').onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      alert('Trình duyệt này không hỗ trợ chia sẻ màn hình Tab (getDisplayMedia).');
      return;
    }
    try {
      liveStream = await navigator.mediaDevices.getDisplayMedia({ video: { cursor: 'never' }, audio: false });
      video.srcObject = liveStream;
      $('lv-shot').disabled = false;
      $('lv-stop').disabled = false;
      $('lv-status').textContent = 'Đang soi tab — bấm Chụp & Dịch bất cứ lúc nào.';
      liveStream.getVideoTracks()[0].addEventListener('ended', () => $('lv-stop').click());
    } catch (e) {
      $('lv-status').textContent = 'Đã huỷ chọn tab.';
    }
  };
  $('lv-shot').onclick = () => captureAndTranslate(false);
  $('lv-stop').onclick = () => {
    if (liveStream) { liveStream.getTracks().forEach((t) => t.stop()); liveStream = null; }
    clearInterval(liveTimer); liveTimer = null;
    video.srcObject = null;
    $('lv-shot').disabled = true;
    $('lv-stop').disabled = true;
    $('lv-status').textContent = 'Đã dừng chia sẻ tab.';
  };
  $('lv-auto').onchange = () => {
    clearInterval(liveTimer);
    if ($('lv-auto').checked) liveTimer = setInterval(() => captureAndTranslate(true), 6000);
  };
  $('lv-copy').onclick = () => VBS.file.copy($('lv-out').value);

  renderFollow();
})();

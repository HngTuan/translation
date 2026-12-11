/* =============================================================================
 * vx-shell.js — khung dùng chung cho mọi trang (Cloudflare build)
 *  - App bar + điều hướng thống nhất, huy hiệu "chương mới" trên tab Tủ truyện
 *  - Đồng bộ giao diện sáng/tối giữa các trang
 *  - VX.lib: kho Tủ truyện (localStorage) + bộ TỰ ĐỘNG kiểm tra chương mới
 *  - Service worker: cache tăng tốc, tự cập nhật phiên bản, kiểm tra nền
 * Nạp ở cuối <body> (sau các script gốc).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.VX && window.VX.shell) return;
  const VX = (window.VX = window.VX || {});

  const LS_LIB = 'vx_library_v1';
  const LS_THEME = 'vx_theme';
  const LS_LOCK = 'vx_lib_checking';
  const DEFAULT_INTERVAL_MIN = 30;

  const here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  const ICON = {
    translate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>',
    library: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>',
    studio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/><path d="M19 17v4"/><path d="M17 19h4"/></svg>',
    batch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>',
    merge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>'
  };
  const PAGES = [
    { key: 'index', href: 'index.html', label: 'Dịch manga', icon: ICON.translate },
    { key: 'library', href: 'library.html', label: 'Tủ truyện', icon: ICON.library, badge: true },
    { key: 'studio', href: 'studio.html', label: 'Studio ngữ cảnh', icon: ICON.studio },
    { key: 'batch', href: 'batch.html', label: 'Dịch hàng loạt', icon: ICON.batch },
    { key: 'merge', href: 'merge.html', label: 'Gộp bản dịch', icon: ICON.merge }
  ];

  /* ============================== TOAST ============================== */
  function toast(msg, ms) {
    let el = document.getElementById('vx-toast');
    if (!el) { el = document.createElement('div'); el.id = 'vx-toast'; el.className = 'vx-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), ms || 2400);
  }
  VX.toast = toast;

  /* ============================== THEME ============================== */
  const themeSelect = () => document.getElementById('theme-select');
  function isLight() { return document.body.classList.contains('light-theme'); }
  function applyStoredTheme() {
    if (here === 'index') return;              // trang chính tự nạp theme từ cấu hình renderer.js
    const t = localStorage.getItem(LS_THEME);
    document.body.classList.toggle('light-theme', t === 'light');
  }
  function toggleTheme() {
    const next = isLight() ? 'dark' : 'light';
    const sel = themeSelect();
    if (sel) { sel.value = next; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    else document.body.classList.toggle('light-theme', next === 'light');
    try { localStorage.setItem(LS_THEME, next); } catch (_) {}
    syncThemeBtn();
  }
  function syncThemeBtn() {
    const b = document.getElementById('vx-theme-btn');
    if (b) { b.innerHTML = isLight() ? ICON.moon : ICON.sun; b.title = isLight() ? 'Chuyển giao diện tối' : 'Chuyển giao diện sáng'; }
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = isLight() ? '#f6f6f8' : '#14161c';
  }

  /* ============================== APP BAR ============================== */
  function buildBar() {
    if (document.querySelector('.vx-appbar')) return;
    const bar = document.createElement('header');
    bar.className = 'vx-appbar';
    bar.innerHTML =
      `<a class="vx-brand" href="index.html" aria-label="VisionBox – trang dịch manga"><span class="vx-logo">${ICON.logo}</span>` +
      `<span><b>VisionBox</b><small>× Lilyzono · Cloudflare</small></span></a>` +
      `<nav class="vx-nav" aria-label="Chức năng">` +
      PAGES.map(p => `<a class="vx-tab${p.key === here ? ' is-active' : ''}" href="${p.href}"${p.key === here ? ' aria-current="page"' : ''}>${p.icon}<span class="vx-tab-label">${p.label}</span>${p.badge ? '<span class="vx-badge" id="vx-lib-badge" data-n="0"></span>' : ''}</a>`).join('') +
      `</nav><div class="vx-actions">` +
      `<button type="button" class="vx-update-pill" id="vx-update-pill" title="Đã tải phiên bản mới">↻ Bản mới</button>` +
      `<button type="button" class="vx-iconbtn" id="vx-theme-btn"></button></div>`;
    document.body.insertBefore(bar, document.body.firstChild);
    document.getElementById('vx-theme-btn').onclick = toggleTheme;
    document.getElementById('vx-update-pill').onclick = () => location.reload();
    syncThemeBtn();
    // theo dõi renderer.js đổi theme ở trang chính
    new MutationObserver(() => { syncThemeBtn(); try { localStorage.setItem(LS_THEME, isLight() ? 'light' : 'dark'); } catch (_) {} })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  function enhancePage() {
    document.body.classList.add('vx-page', 'vx-' + (here === 'index' ? 'home' : here));
    // Đánh số bước trong Studio / Batch / Merge: "1. Nguồn ảnh" → badge
    document.querySelectorAll('.vbs-card > h2').forEach(h => {
      const m = /^(\d+)\.\s*/.exec(h.firstChild && h.firstChild.nodeType === 3 ? h.firstChild.nodeValue : '');
      if (m) { h.firstChild.nodeValue = h.firstChild.nodeValue.slice(m[0].length); const s = document.createElement('span'); s.className = 'vx-step'; s.textContent = m[1]; h.insertBefore(s, h.firstChild); }
    });
  }

  /* ============================== LIBRARY STORE ============================== */
  function libLoad() {
    try {
      const d = JSON.parse(localStorage.getItem(LS_LIB) || 'null');
      if (d && d.items) return Object.assign({ v: 1, items: {}, history: [], settings: {} }, d);
    } catch (_) {}
    return { v: 1, items: {}, history: [], settings: { interval: DEFAULT_INTERVAL_MIN, notify: false }, lastCheck: 0 };
  }
  let LIB = libLoad();
  const listeners = new Set();
  function libSave(silent) {
    try { localStorage.setItem(LS_LIB, JSON.stringify(LIB)); } catch (e) { toast('Không lưu được Tủ truyện: ' + e.message, 4000); }
    mirrorForSW();
    if (!silent) listeners.forEach(fn => { try { fn(LIB); } catch (_) {} });
    updateBadge();
  }
  window.addEventListener('storage', e => { if (e.key === LS_LIB) { LIB = libLoad(); listeners.forEach(fn => fn(LIB)); updateBadge(); } });

  const titlesOf = it => [it.title && it.title.romaji, it.title && it.title.english, it.title && it.title.native, ...(it.synonyms || [])].filter(Boolean);
  const displayTitle = it => (it.title && (it.title.vi || it.title.english || it.title.romaji || it.title.native)) || 'Không tên';
  const isNew = it => it.follow !== false && it.latest != null && it.latest > (it.seenLatest != null ? it.seenLatest : (it.progress || 0));
  const newCount = () => Object.values(LIB.items).filter(isNew).length;

  function updateBadge() {
    const b = document.getElementById('vx-lib-badge');
    if (!b) return;
    const n = newCount();
    b.dataset.n = String(n); b.textContent = n ? String(n) : '';
    b.title = n ? `${n} bộ có chương mới` : '';
  }

  function upsert(meta, patch) {
    const id = String(meta.id);
    const cur = LIB.items[id] || { addedAt: Date.now(), progress: 0, follow: true, shelf: 'reading', note: '' };
    const pick = {
      id, idMal: meta.idMal || cur.idMal || null, src: meta.src || cur.src || 'al', title: meta.title || cur.title || {},
      synonyms: meta.synonyms || cur.synonyms || [], cover: meta.cover || cur.cover || '', color: meta.color || cur.color || null,
      format: meta.format || cur.format, status: meta.status || cur.status, country: meta.country || cur.country,
      year: meta.year || cur.year, genres: meta.genres || cur.genres || [], chaptersTotal: meta.chapters || cur.chaptersTotal || null
    };
    LIB.items[id] = Object.assign({}, cur, pick, patch || {}, { updatedAt: Date.now() });
    libSave();
    return LIB.items[id];
  }
  function remove(id) { delete LIB.items[String(id)]; libSave(); }
  function patch(id, p) { const it = LIB.items[String(id)]; if (!it) return null; Object.assign(it, p, { updatedAt: Date.now() }); libSave(); return it; }
  function pushHistory(entry) {
    LIB.history = [Object.assign({ at: Date.now() }, entry)].concat((LIB.history || []).filter(h => !(h.key && h.key === entry.key))).slice(0, 60);
    libSave(true);
  }

  /* ------------------------- tự động kiểm tra chương mới ------------------------- */
  let checking = null;
  function applyResults(results, opts) {
    const fresh = [];
    (results || []).forEach(r => {
      const it = r && LIB.items[String(r.id)];
      if (!it || r.error) { if (it) it.checkError = r && r.error; return; }
      const before = it.latest;
      if (r.latest != null) {
        if (before != null && r.latest > before) { it.prevLatest = before; it.newAt = Date.now(); fresh.push(it); }
        it.latest = r.latest;
      }
      if (it.seenLatest == null && it.latest != null && !opts.initial) it.seenLatest = Math.max(it.progress || 0, before != null ? before : 0) || null;
      it.latestAt = r.updatedAt || it.latestAt || null;
      it.muId = r.muId || it.muId; it.mdId = r.mdId || it.mdId;
      it.muUrl = (r.sources && r.sources.mu && r.sources.mu.url) || it.muUrl;
      if (r.links && r.links.length) it.extLinks = r.links;
      if (r.completed != null) it.completed = r.completed;
      it.checkedAt = Date.now(); it.checkError = null;
    });
    return fresh;
  }

  async function checkUpdates(opts) {
    opts = opts || {};
    if (checking) return checking;
    const items = Object.values(LIB.items).filter(it => it.follow !== false && (opts.ids ? opts.ids.includes(it.id) : true));
    if (!items.length) return [];
    // khoá giữa nhiều tab: chỉ 1 tab kiểm tra mỗi lúc
    const lock = +localStorage.getItem(LS_LOCK) || 0;
    if (!opts.force && Date.now() - lock < 60000) return [];
    try { localStorage.setItem(LS_LOCK, String(Date.now())); } catch (_) {}
    listeners.forEach(fn => { try { fn(LIB, { checking: true }); } catch (_) {} });

    checking = (async () => {
      const fresh = [];
      const chunks = [];
      for (let i = 0; i < items.length; i += 40) chunks.push(items.slice(i, i + 40));
      await Promise.all(chunks.map(async ch => {
        try {
          const res = await fetch('/api/latest', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ fresh: !!opts.force, items: ch.map(it => ({ id: it.id, idMal: it.idMal, titles: titlesOf(it), year: it.year, chapters: it.chaptersTotal, muId: it.muId, mdId: it.mdId })) })
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const d = await res.json();
          fresh.push(...applyResults(d.results, { initial: false }));
        } catch (e) { console.warn('[VX] kiểm tra chương mới lỗi:', e); if (opts.force) toast('Không kiểm tra được chương mới: ' + e.message, 3500); }
      }));
      LIB.lastCheck = Date.now();
      libSave();
      if (fresh.length) notifyFresh(fresh);
      return fresh;
    })().finally(() => { checking = null; try { localStorage.removeItem(LS_LOCK); } catch (_) {} listeners.forEach(fn => { try { fn(LIB, { checking: false }); } catch (_) {} }); });
    return checking;
  }

  function notifyFresh(list) {
    const names = list.slice(0, 3).map(it => `${displayTitle(it)} → chương ${it.latest}`).join(' · ');
    toast(`📚 Chương mới: ${names}${list.length > 3 ? ` (+${list.length - 3})` : ''}`, 6000);
    if (LIB.settings && LIB.settings.notify && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      list.slice(0, 5).forEach(it => { try { new Notification('Chương mới: ' + displayTitle(it), { body: `Đã có chương ${it.latest}`, icon: it.cover || 'icon.png', tag: 'vx-' + it.id }); } catch (_) {} });
    }
  }

  function autoCheckDue() {
    const mins = Math.max(10, (LIB.settings && LIB.settings.interval) || DEFAULT_INTERVAL_MIN);
    return Date.now() - (LIB.lastCheck || 0) > mins * 60000;
  }
  function scheduleAuto() {
    const tick = () => { if (document.visibilityState === 'visible' && navigator.onLine !== false && autoCheckDue()) checkUpdates(); };
    setTimeout(tick, 2500);
    setInterval(tick, 5 * 60000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
  }

  /* ------------------------- SW mirror + kết quả nền ------------------------- */
  async function mirrorForSW() {
    if (!('caches' in window)) return;
    try {
      const follows = Object.values(LIB.items).filter(it => it.follow !== false).map(it => ({ id: it.id, idMal: it.idMal, titles: titlesOf(it), year: it.year, chapters: it.chaptersTotal, muId: it.muId, mdId: it.mdId, latest: it.latest, name: displayTitle(it), cover: it.cover }));
      const c = await caches.open('vx-data');
      await c.put('/__vx/follows.json', new Response(JSON.stringify({ follows, notify: !!(LIB.settings && LIB.settings.notify) }), { headers: { 'content-type': 'application/json' } }));
    } catch (_) {}
  }
  async function absorbBackgroundResults() {
    if (!('caches' in window)) return;
    try {
      const c = await caches.open('vx-data');
      const r = await c.match('/__vx/latest.json');
      if (!r) return;
      const d = await r.json();
      await c.delete('/__vx/latest.json');
      if (d && Array.isArray(d.results)) { const fresh = applyResults(d.results, {}); libSave(); if (fresh.length) notifyFresh(fresh); }
    } catch (_) {}
  }

  VX.lib = {
    get data() { return LIB; },
    items: () => Object.values(LIB.items),
    get: id => LIB.items[String(id)] || null,
    upsert, remove, patch, save: libSave, pushHistory,
    check: checkUpdates, isNew, newCount, titlesOf, displayTitle,
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    get checking() { return !!checking; },
    replaceAll(data) { LIB = Object.assign({ v: 1, items: {}, history: [], settings: {} }, data); libSave(); },
    applyResults
  };

  /* ============================== SERVICE WORKER ============================== */
  function busy() {
    return !!((window.VBS && ((VBS.batch && VBS.batch.state && VBS.batch.state.running) || (VBS.context && VBS.context.running))) ||
      document.querySelector('.manga-item.processing, .status-processing'));
  }
  async function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      let hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) { hadController = true; return; }
        const pill = document.getElementById('vx-update-pill');
        if (pill) pill.classList.add('on');
        toast('Đã có phiên bản mới — bấm "↻ Bản mới" hoặc tải lại trang.', 5000);
      });
      navigator.serviceWorker.addEventListener('message', e => {
        if (e.data && e.data.type === 'vx-latest') absorbBackgroundResults();
      });
      // kiểm tra phiên bản mới mỗi 20 phút + khi quay lại tab
      const poll = () => { if (!busy()) reg.update().catch(() => {}); };
      setInterval(poll, 20 * 60000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(); });
      // kiểm tra nền định kỳ (Chrome, khi đã cài PWA)
      if ('periodicSync' in reg) {
        try {
          const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
          if (st.state === 'granted') await reg.periodicSync.register('vx-latest', { minInterval: 60 * 60 * 1000 });
        } catch (_) {}
      }
    } catch (e) { console.warn('[VX] SW lỗi:', e); }
  }

  /* ============================== BOOT ============================== */
  function boot() {
    applyStoredTheme();
    buildBar();
    enhancePage();
    updateBadge();
    absorbBackgroundResults();
    mirrorForSW();
    scheduleAuto();
    registerSW();
  }
  VX.shell = { pages: PAGES, toast, here };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));
  else setTimeout(boot, 0);
})();

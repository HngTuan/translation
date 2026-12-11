/* =============================================================================
 * vb-context.js — Studio Tạo Ngữ Cảnh Truyện Thông Minh v3 (Cloudflare build)
 *  - Nạp Thư mục nhiều cấp / .zip / .cbz / ảnh rời + lọc trang trắng cực nhanh
 *  - Tra cứu tự động thông tin & bảng nhân vật chính chủ (/api/search, /api/series)
 *  - Quét ảnh ĐA LUỒNG song song + tiền mã hoá ảnh song song + checkpoint tiếp tục
 *  - Hiển thị trực quan 8 thẻ chuyên mục + lọc nhanh + đồng bộ thẳng sang Trang chính
 * ========================================================================== */
(function () {
  'use strict';
  const VB = window.VBS;
  if (!VB || !document.getElementById('c-out')) return;
  const $ = VB.$, sleep = VB.sleep;
  const IMG_RE = /\.(jpe?g|png|webp|bmp|gif|avif)$/i;
  const CKPT_KEY = 'vx_ctx_checkpoint_v1';

  const GENRES = {
    'Shounen / Hành động': 'Nhịp nhanh, câu ngắn dứt khoát, giữ khí thế chiến đấu; tên chiêu thức giữ nguyên dạng gốc kèm chú thích lần đầu.',
    'Shoujo / Lãng mạn': 'Lời thoại mềm, nhiều sắc thái cảm xúc; xưng hô biến đổi tinh tế theo tiến triển tình cảm.',
    'Seinen / Tâm lý': 'Văn trầm, câu dài hơn, giữ tính đa nghĩa; không đơn giản hoá ẩn dụ.',
    'Josei / Đời thường': 'Giọng trưởng thành, tự nhiên, ít kịch tính hoá.',
    'Hài hước': 'Ưu tiên nhịp punchline; chơi chữ được phép Việt hoá miễn giữ được tiếng cười.',
    'Kinh dị / Giật gân': 'Câu cụt, nhiều khoảng lặng; giữ sự mơ hồ gây sợ, không giải thích thừa.',
    'Isekai / Fantasy': 'Thuật ngữ thế giới quan phải thống nhất; chức danh, cấp bậc lập bảng riêng.',
    'Tu tiên / Võ lâm': 'Từ Hán–Việt vừa phải, trang trọng; xưng hô theo vai vế tông môn / giang hồ.',
    'Học đường': 'Xưng hô theo khối lớp và vai vế câu lạc bộ (tiền bối / hậu bối, anh/chị – em, cậu – tớ).',
    'Thể thao': 'Giữ thuật ngữ chuyên môn; lời hô trong trận ngắn và mạnh.',
    'Bí ẩn / Trinh thám': 'Suy luận chặt chẽ, giữ nguyên manh mối và cách gọi nghi phạm.',
    'Lịch sử / Cổ trang': 'Dùng từ Hán–Việt hợp cảnh, tránh từ hiện đại; xưng hô theo tôn ti tước vị.',
    'Sci-Fi / Hệ thống': 'Khung thông báo, cấp độ, kỹ năng đồng nhất định dạng.',
    'BL': 'Xưng hô nam–nam theo tiến triển quan hệ; giữ sự tinh tế, tránh khuôn mẫu.',
    'GL': 'Xưng hô nữ–nữ theo tiến triển quan hệ; giữ sự tinh tế, tránh khuôn mẫu.',
    'Chữa lành / Iyashikei': 'Nhịp chậm, câu êm, ưu tiên hình ảnh yên bình; không kịch tính hoá.'
  };

  const ANILIST_TO_GENRE = {
    Action: 'Shounen / Hành động', Romance: 'Shoujo / Lãng mạn', Psychological: 'Seinen / Tâm lý',
    Drama: 'Josei / Đời thường', Comedy: 'Hài hước', Horror: 'Kinh dị / Giật gân', Thriller: 'Kinh dị / Giật gân',
    Fantasy: 'Isekai / Fantasy', Sports: 'Thể thao', Mystery: 'Bí ẩn / Trinh thám', 'Sci-Fi': 'Sci-Fi / Hệ thống',
    'Slice of Life': 'Chữa lành / Iyashikei'
  };

  const SECTIONS = [
    'PHẦN 1 — TỔNG QUAN TÁC PHẨM',
    'PHẦN 2 — THỂ LOẠI & ĐỊNH HƯỚNG VĂN PHONG',
    'PHẦN 3 — DANH SÁCH NHÂN VẬT',
    'PHẦN 4 — BẢNG XƯNG HÔ THEO CẶP',
    'PHẦN 5 — THUẬT NGỮ & TÊN RIÊNG',
    'PHẦN 6 — BỐI CẢNH & THẾ GIỚI QUAN',
    'PHẦN 7 — GIỌNG ĐIỆU RIÊNG TỪNG NHÂN VẬT',
    'PHẦN 8 — LƯU Ý DỊCH THUẬT'
  ];

  const S = {
    pages: [], chapters: [], running: false, abort: null,
    base: '', baseName: '', meta: null, viewMode: 'cards'
  };
  VB.context = S;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function log(msg, cls) {
    const box = $('c-log'); if (!box) return;
    const d = document.createElement('div'); if (cls) d.className = cls;
    d.textContent = `[${new Date().toLocaleTimeString('vi-VN')}] ${msg}`;
    box.appendChild(d); box.scrollTop = box.scrollHeight;
  }
  const setStatus = (t) => { const e = $('c-status'); if (e) e.textContent = t; };
  const setProg = (p) => { const e = $('c-progress'); if (e) e.style.width = Math.max(0, Math.min(100, p)) + '%'; };

  /* ------------------------- Thể loại ------------------------- */
  function renderGenres() {
    const box = $('c-genres'); box.innerHTML = '';
    Object.keys(GENRES).forEach((g) => {
      const l = document.createElement('label'); l.className = 'vbs-chip';
      const i = document.createElement('input'); i.type = 'checkbox'; i.value = g;
      l.append(i, document.createTextNode(g));
      box.appendChild(l);
    });
  }
  const pickedGenres = () => Array.from($('c-genres').querySelectorAll('input:checked')).map((i) => i.value);
  function checkGenresByNames(names) {
    const targets = new Set((names || []).map((n) => ANILIST_TO_GENRE[n] || n));
    $('c-genres').querySelectorAll('input').forEach((inp) => {
      if (targets.has(inp.value)) inp.checked = true;
    });
  }

  /* ------------------------- Nguồn ảnh ------------------------- */
  function rebuildFlatPages() {
    S.pages = [];
    S.chapters.forEach((c) => {
      c.pages.forEach((p, idx) => S.pages.push({
        name: `${c.name}/${p.name}`, chapter: c.name, idxInChap: idx, totalInChap: c.pages.length, blob: p.blob
      }));
    });
  }

  function renderSrc() {
    rebuildFlatPages();
    $('c-clear-src').hidden = !S.pages.length;
    $('c-srcinfo').textContent = S.pages.length
      ? `Đã nạp ${S.pages.length} trang từ ${S.chapters.length} chương/nguồn.`
      : (S.meta ? 'Chưa nạp ảnh — có thể bấm Tạo hồ sơ khung từ dữ liệu chính chủ hoặc nạp thêm ảnh chương.' : 'Chưa nạp ảnh nào.');
    const box = $('c-chaplist'); box.innerHTML = '';
    S.chapters.forEach((c, idx) => {
      const row = document.createElement('div'); row.className = 'vbs-chapter';
      row.innerHTML = `<span class="vbs-chapter-name">${esc(c.name)}</span><span class="vbs-hint">${c.pages.length} trang</span>` +
        `<button type="button" class="vbs-x" data-rm="${idx}" title="Bỏ chương này" style="font-size:13px">✕</button>`;
      box.appendChild(row);
    });
    if (S.pages.length) setStatus('Sẵn sàng phân tích.');
  }

  $('c-chaplist').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b || S.running) return;
    S.chapters.splice(parseInt(b.dataset.rm, 10), 1);
    renderSrc();
  });

  function guessRange() {
    const nums = [];
    S.chapters.forEach((c) => {
      const m = String(c.name).match(/\d{1,4}/g);
      if (m) m.forEach((x) => nums.push(parseInt(x, 10)));
    });
    if (!nums.length) return '';
    const a = Math.min(...nums), b = Math.max(...nums);
    return a === b ? String(a) : `${a}-${b}`;
  }

  async function addZip(file) {
    setStatus(`Đang giải nén ${file.name}…`);
    const chs = await VB.zipToChapters(file);
    if (!chs.length) { setStatus(`${file.name}: không có ảnh.`); return; }
    const stem = file.name.replace(/\.(zip|cbz)$/i, '').replace(/[_-]+/g, ' ').trim();
    chs.forEach((c) => S.chapters.push({ name: c.name === '(gốc)' ? stem : c.name, pages: c.pages }));
    S.chapters.sort((a, b) => VB.coll.compare(a.name, b.name));
    renderSrc();
    if (!$('c-range').value) $('c-range').value = guessRange();
    if (!$('c-series').value) $('c-series').value = stem.replace(/\b(ch(ap(ter)?)?|ep|vol)\.?\s*\d+.*$/i, '').trim() || stem;
    autoMatchBaseFromLib();
  }

  function addLooseOrFolderFiles(fileList) {
    const list = Array.from(fileList || []).filter((f) => /^image\//.test(f.type) || IMG_RE.test(f.name));
    if (!list.length) return;
    const byDir = new Map();
    let rootGuess = '';
    list.forEach((f) => {
      const rel = (f._relPath || f.webkitRelativePath || f.name).replace(/^\/+/, '');
      const parts = rel.split('/').filter(Boolean);
      if (parts.length >= 2 && !rootGuess) rootGuess = parts[0];
      const ch = parts.length <= 1 ? 'Ảnh rời' : (parts.length === 2 ? parts[0] : parts.slice(1, -1).join(' / '));
      if (!byDir.has(ch)) byDir.set(ch, []);
      byDir.get(ch).push({ name: parts[parts.length - 1], blob: f });
    });
    for (const [name, pages] of byDir) {
      pages.sort((a, b) => VB.coll.compare(a.name, b.name));
      S.chapters.push({ name, pages });
    }
    S.chapters.sort((a, b) => VB.coll.compare(a.name, b.name));
    renderSrc();
    if (!$('c-range').value) $('c-range').value = guessRange();
    if (!$('c-series').value && rootGuess) $('c-series').value = rootGuess.replace(/[_-]+/g, ' ').trim();
    autoMatchBaseFromLib();
  }

  // Đọc đệ quy thư mục kéo-thả
  async function readDroppedEntries(dataTransfer) {
    const items = Array.from(dataTransfer.items || []);
    const entries = items.map((it) => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
    if (!entries.length || !entries.some((e) => e.isDirectory)) return null;
    const files = [];
    async function walk(entry, prefix) {
      if (entry.isFile) {
        const f = await new Promise((res, rej) => entry.file(res, rej));
        f._relPath = prefix + f.name;
        files.push(f);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          if (!batch.length) break;
          for (const child of batch) await walk(child, prefix + entry.name + '/');
        }
      }
    }
    for (const e of entries) await walk(e, '');
    return files;
  }

  /* ------------------------- Tra cứu chính chủ ------------------------- */
  function applyMeta(d) {
    S.meta = d;
    const title = (d.title && (d.title.english || d.title.romaji || d.title.native)) || '';
    if (title && !$('c-series').value.trim()) $('c-series').value = title;
    if (d.country === 'KR') $('c-src').value = 'ko';
    else if (d.country === 'CN' || d.country === 'TW') $('c-src').value = 'zh';
    else if (d.country === 'JP') $('c-src').value = 'ja';
    checkGenresByNames(d.genres || []);

    const box = $('c-meta-box');
    box.classList.add('on');
    $('c-meta-cover').src = d.cover || '';
    $('c-meta-cover').hidden = !d.cover;
    const names = [d.title && d.title.romaji, d.title && d.title.english, d.title && d.title.native].filter(Boolean);
    $('c-meta-title').textContent = Array.from(new Set(names)).join(' · ');
    const charLen = (d.characters && d.characters.length) || 0;
    $('c-meta-count').textContent = charLen ? `${charLen} nhân vật chuẩn` : 'Đã nạp thông tin';
    $('c-meta-desc').textContent = d.description || 'Đã gắn thông tin chính chủ để chuẩn hoá tên riêng & giới tính nhân vật.';
    autoMatchBaseFromLib();
    renderSrc();
  }

  async function lookupOfficial(queryOrId) {
    const btn = $('c-lookup'), sug = $('c-suggest');
    btn.disabled = true; btn.textContent = '⟳ Đang dò…';
    sug.innerHTML = '';
    try {
      if (queryOrId && /^(\d+|mal:\d+)$/.test(String(queryOrId))) {
        const r = await fetch('/api/series?id=' + encodeURIComponent(queryOrId) + '&latest=0');
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
        applyMeta(d);
        log(`Đã nạp dữ liệu chính chủ: ${(d.characters || []).length} nhân vật.`, 'ok');
        return;
      }
      const q = String(queryOrId || $('c-series').value || '').trim();
      if (!q) { VB.toast('Hãy nhập tên truyện trước khi tra cứu.'); return; }
      const r = await fetch('/api/search?q=' + encodeURIComponent(q));
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
      const items = (d.items || []).slice(0, 6);
      if (!items.length) { VB.toast('Không tìm thấy bộ truyện nào khớp tên này.'); return; }
      if (items.length === 1) { await lookupOfficial(items[0].id); return; }
      sug.innerHTML = items.map((m) => {
        const t = m.title.english || m.title.romaji || m.title.native;
        return `<button type="button" class="vx-chip" data-mid="${esc(m.id)}">+ ${esc(t)}${m.year ? ' (' + m.year + ')' : ''}</button>`;
      }).join('');
      // Tự nạp kết quả khớp đầu tiên để tiết kiệm thao tác, người dùng có thể bấm chip khác để đổi
      await lookupOfficial(items[0].id);
    } catch (e) {
      log('Tra cứu chính chủ lỗi: ' + e.message, 'warn');
      VB.toast('Không tra cứu được: ' + e.message);
    } finally {
      btn.disabled = false; btn.textContent = '🔎 Tra cứu chính chủ';
    }
  }

  $('c-suggest').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mid]');
    if (b) lookupOfficial(b.dataset.mid);
  });
  $('c-meta-clear').onclick = () => { S.meta = null; $('c-meta-box').classList.remove('on'); $('c-suggest').innerHTML = ''; renderSrc(); };

  function buildMetaGroundTruth() {
    if (!S.meta || !$('c-use-meta').checked) return '';
    const d = S.meta;
    const lines = ['[DỮ LIỆU TÁC PHẨM & NHÂN VẬT CHÍNH CHỦ ĐÃ XÁC THỰC — DÙNG ĐỂ CHUẨN HOÁ CHÍNH TẢ TÊN RIÊNG & GIỚI TÍNH]'];
    const titles = [d.title && d.title.romaji, d.title && d.title.english, d.title && d.title.native].filter(Boolean);
    if (titles.length) lines.push('Tên chính thức: ' + Array.from(new Set(titles)).join(' / '));
    if (d.genres && d.genres.length) lines.push('Thể loại gốc: ' + d.genres.join(', '));
    if (d.tags && d.tags.length) lines.push('Chủ đề / bối cảnh: ' + d.tags.join(', '));
    if (d.description) lines.push('Tóm tắt cốt truyện: ' + d.description.slice(0, 900));
    if (d.characters && d.characters.length) {
      lines.push('Bảng nhân vật chuẩn (Tên gốc | Tên chuẩn Romaji/EN | Giới tính | Tuổi | Vai trò | Ghi chú):');
      d.characters.slice(0, 35).forEach((c) => {
        const desc = (c.description || '').replace(/\s+/g, ' ').slice(0, 140);
        lines.push(`- ${c.native || '?'} | ${c.name}${(c.alt && c.alt.length) ? ' (' + c.alt.join(', ') + ')' : ''} | ${c.gender || '?'} | ${c.age || '?'} | ${c.role || ''} | ${desc}`);
      });
    }
    return lines.join('\n');
  }

  /* ------------------------- Kiểm tra trang trắng & lấy mẫu ------------------------- */
  async function isNearBlankPage(blob) {
    try {
      const bm = await createImageBitmap(blob, { resizeWidth: 28, resizeHeight: 28, resizeQuality: 'low' });
      const cv = document.createElement('canvas'); cv.width = 28; cv.height = 28;
      const g = cv.getContext('2d'); g.drawImage(bm, 0, 0, 28, 28);
      if (bm.close) bm.close();
      const d = g.getImageData(0, 0, 28, 28).data;
      let sum = 0, sum2 = 0; const n = 28 * 28;
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        sum += y; sum2 += y * y;
      }
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      return std < 5.5; // trang gần như đồng màu hoàn toàn (trắng/đen)
    } catch (_) { return false; }
  }

  async function selectCandidatePages(mode) {
    if (mode === 'all') return S.pages.slice();
    let pool = S.pages.slice();
    if (mode === 'spread') {
      // Mỗi chương giữ tối đa ~50% trang phân bố đầu (40%), giữa (30%), cuối (30%) để bắt hết nhân vật mới & cao trào
      const out = [];
      S.chapters.forEach((c) => {
        const n = c.pages.length;
        if (n <= 10) {
          c.pages.forEach((p) => out.push({ name: `${c.name}/${p.name}`, blob: p.blob }));
          return;
        }
        const pickIdx = new Set();
        const head = Math.min(5, Math.ceil(n * 0.22));
        const tail = Math.min(4, Math.ceil(n * 0.16));
        for (let i = 0; i < head; i++) pickIdx.add(i);
        for (let i = n - tail; i < n; i++) pickIdx.add(i);
        const midTarget = Math.max(3, Math.ceil(n * 0.18));
        const span = Math.max(1, (n - head - tail) / midTarget);
        for (let k = 0; k < midTarget; k++) pickIdx.add(Math.min(n - 1, Math.floor(head + k * span)));
        Array.from(pickIdx).sort((a, b) => a - b).forEach((i) => out.push({ name: `${c.name}/${c.pages[i].name}`, blob: c.pages[i].blob }));
      });
      pool = out;
    }
    // Quét song song lọc trang trắng
    const flags = await Promise.all(pool.map((p) => isNearBlankPage(p.blob)));
    const kept = pool.filter((_, idx) => !flags[idx]);
    const skipped = pool.length - kept.length;
    if (skipped > 0) log(`Đã tự bỏ qua ${skipped} trang trắng/đệm cục bộ trong tích tắc.`, 'ok');
    return kept.length ? kept : pool;
  }

  /* ------------------------- Bộ prompt nâng cấp ------------------------- */
  const LANG = { ja: 'tiếng Nhật', ko: 'tiếng Hàn', zh: 'tiếng Trung', en: 'tiếng Anh' };

  function genreBlock() {
    const picked = pickedGenres();
    const extra = $('c-genre-extra').value.trim();
    const lines = [];
    if (picked.length) {
      lines.push('Thể loại người dùng chỉ định: ' + picked.join(', '));
      picked.forEach((g) => lines.push(`  • ${g}: ${GENRES[g]}`));
    }
    if ($('c-genre-auto').checked) lines.push('Bạn được phép bổ sung thể loại khác nếu hình ảnh cho thấy rõ, kèm lý do ngắn.');
    if (extra) lines.push('Quy tắc văn phong & xưng hô ưu tiên: ' + extra);
    return lines.join('\n');
  }

  function extractPrompt(o) {
    const p = [];
    p.push(`Bạn là biên tập viên trưởng chuẩn bị hồ sơ dịch thuật truyện tranh. Bạn ĐANG NHÌN THẤY ${o.count} trang truyện ${LANG[o.src] || o.src} (lô ${o.batch}/${o.total}: ${o.firstPage} → ${o.lastPage}).`);
    p.push(`Nhiệm vụ: TRÍCH XUẤT CHÍNH XÁC dữ kiện nhân vật, quan hệ xưng hô 2 chiều, kính ngữ và thuật ngữ phục vụ dịch sang ${o.dst === 'en' ? 'tiếng Anh' : 'tiếng Việt'}. KHÔNG dịch toàn bộ thoại.`);
    p.push('');
    p.push('QUY TẮC QUAN SÁT HÌNH ẢNH + THOẠI:');
    p.push('1. Kết hợp cả HÌNH ẢNH (ngoại hình, tuổi, giới tính, đồng phục/phù hiệu, tư thế cúi đầu, khoảng cách thân mật, biểu cảm) VÀ CHỮ GỐC (đại từ 俺/僕/私/あたし/お前/貴様, kính ngữ -san/-kun/-chan/-senpai/-sama, -nim/-hyung/-oppa/-sunbae, sư huynh/tiền bối…) để chốt cặp xưng hô tiếng Việt tự nhiên nhất.');
    p.push('2. Bảng [XƯNG HÔ] PHẢI ghi CẢ HAI CHIỀU (A → B và B → A) nếu hai nhân vật đối thoại với nhau, kèm trạng thái quan hệ (xa lạ / bạn học / cấp trên-cấp dưới / thân thiết / thù địch).');
    if (o.metaTruth) { p.push(''); p.push(o.metaTruth); }
    if (o.genres) { p.push(''); p.push('ĐỊNH HƯỚNG THỂ LOẠI'); p.push(o.genres); }
    if (o.notes) { p.push(''); p.push('YÊU CẦU RIÊNG'); p.push(o.notes); }
    p.push('');
    p.push('Xuất đúng các khối sau (không có dữ liệu ghi "(chưa có)"):');
    p.push('[NHÂN VẬT] Tên gốc | Tên chuẩn dùng trong bản dịch | giới tính | tuổi/vẻ ngoài | vai trò/chức vụ | đặc điểm nhận dạng trên hình (tóc, mắt, trang phục)');
    p.push('[XƯNG HÔ] A → B | A tự xưng | A gọi B | mức quan hệ & căn cứ (kính ngữ gốc + hành vi trên hình)');
    p.push('[THUẬT NGỮ] Chữ gốc | loại (địa danh/tổ chức/chiêu thức/vật phẩm) | nghĩa | cách dịch đề xuất');
    p.push('[BỐI CẢNH] Gạch đầu dòng ngắn về thời đại, địa điểm, hệ thống cấp bậc, quy tắc thế giới.');
    p.push('[GIỌNG ĐIỆU] Nhân vật | khẩu khí riêng (lễ phép, cộc lốc, mỉa mai, nói lắp, khẩu hiệu cửa miệng…)');
    p.push('[SỰ KIỆN] 3–5 gạch đầu dòng tóm tắt diễn biến cốt lõi và thay đổi quan hệ (nếu có) trong lô này.');
    p.push('[BẪY DỊCH & THỂ LOẠI] Chơi chữ, hàm ý dễ dịch sai, quy ước SFX/kính ngữ, và thể loại nhận diện thêm.');
    return p.join('\n');
  }

  function mergePrompt(o) {
    const p = [];
    p.push('Bạn là Tổng biên tập quản lý Hồ sơ Ngữ cảnh (Bible) cho dự án dịch truyện tranh.');
    p.push('NGUYÊN TẮC BẤT DI BẤT DỊCH:');
    p.push('1. CHỈ ĐƯỢC CỘNG DỒN & LÀM GIÀU: Tuyệt đối KHÔNG xoá, KHÔNG lược bỏ nhân vật, cặp xưng hô hay thuật ngữ đã có trong HỒ SƠ CŨ.');
    p.push('2. Nếu quan hệ nhân vật tiến triển ở chương mới (ví dụ từ xa lạ chuyển sang thân thiết đổi xưng hô), giữ xưng hô cũ và ghi rõ mốc chuyển đổi `[CẬP NHẬT ' + o.rangeLabel + ']`.');
    p.push('3. Nếu có BẢNG NHÂN VẬT CHÍNH CHỦ, ưu tiên tuyệt đối chính tả tên chuẩn Romaji/Việt và giới tính đã xác thực.');
    p.push('4. Mọi thông tin mới thêm gắn nhãn `[MỚI ' + o.rangeLabel + ']` ở cuối dòng nếu đang cộng dồn vào hồ sơ cũ.');
    p.push('');
    p.push('Xuất TOÀN BỘ hồ sơ hoàn chỉnh theo ĐÚNG 8 tiêu đề dưới đây (giữ nguyên từng chữ tiêu đề):');
    SECTIONS.forEach((s) => p.push(s));
    p.push('');
    p.push('Chuẩn định dạng từng phần:');
    p.push('• PHẦN 1: Tên gốc, tên dịch, tác giả/quốc gia (nếu biết), tóm tắt cốt truyện tích luỹ qua các chương đã quét.');
    p.push('• PHẦN 2: Thể loại chính/phụ, nhịp câu, mức Hán–Việt/khẩu ngữ, quy tắc xử lý kính ngữ & SFX.');
    p.push('• PHẦN 3: Mỗi dòng 1 nhân vật: `Tên gốc | Tên bản dịch | giới tính | tuổi | vai trò | đặc điểm nhận dạng trên trang vẽ`.');
    p.push('• PHẦN 4: Bảng xưng hô 2 chiều đầy đủ mọi cặp đã giao tiếp: `A → B | tự xưng: … | gọi B: … | bối cảnh/căn cứ` (và dòng `B → A` tương ứng). Ghi rõ xưng hô khi độc thoại nội tâm của từng nhân vật chính.');
    p.push('• PHẦN 5: `Chữ gốc | Phân loại | Cách dịch thống nhất | Ghi chú`.');
    p.push('• PHẦN 6: Bối cảnh thế giới, phe phái, địa danh, hệ thống sức mạnh/cấp bậc.');
    p.push('• PHẦN 7: Giọng điệu đặc trưng từng nhân vật để người dịch đọc lên phân biệt được ngay ai đang nói.');
    p.push('• PHẦN 8: Lưu ý dịch thuật, bẫy từ đa nghĩa, quy ước viết hoa, các điểm cần nhất quán.');
    p.push('Viết bằng ' + (o.dst === 'en' ? 'tiếng Anh' : 'tiếng Việt') + ', văn bản thuần rõ ràng, KHÔNG bọc trong ```.');
    p.push('');
    if (o.metaTruth) { p.push(o.metaTruth); p.push(''); }
    if (o.base) { p.push('===== HỒ SƠ CŨ (PHẢI BẢO TOÀN 100% DỮ KIỆN) ====='); p.push(o.base); p.push('===== HẾT HỒ SƠ CŨ ====='); p.push(''); }
    if (o.fresh) { p.push('===== DỮ LIỆU MỚI TRÍCH TỪ CÁC LÔ ẢNH ====='); p.push(o.fresh); p.push('===== HẾT DỮ LIỆU MỚI ====='); }
    if (o.genres) { p.push(''); p.push('ĐỊNH HƯỚNG THỂ LOẠI'); p.push(o.genres); }
    if (o.notes) { p.push(''); p.push('YÊU CẦU RIÊNG CỦA NGƯỜI DÙNG'); p.push(o.notes); }
    if (o.series) { p.push(''); p.push('Tên tác phẩm: ' + o.series + ' (' + o.rangeLabel + ')'); }
    return p.join('\n');
  }

  /* ------------------------- Hiển thị 8 thẻ & chỉ số chất lượng ------------------------- */
  function parseSections(text) {
    const clean = String(text || '').trim();
    if (!clean) return [];
    const idxs = [];
    SECTIONS.forEach((title, i) => {
      const re = new RegExp(`^\\s*(?:#+\\s*)?PHẦN\\s*${i + 1}\\s*[—–\\-:].*$`, 'im');
      const m = re.exec(clean);
      if (m) idxs.push({ i, title, pos: m.index, headEnd: m.index + m[0].length });
    });
    idxs.sort((a, b) => a.pos - b.pos);
    if (!idxs.length) return [{ title: 'NỘI DUNG HỒ SƠ', body: clean }];
    return idxs.map((it, k) => ({
      title: it.title,
      body: clean.slice(it.headEnd, k + 1 < idxs.length ? idxs[k + 1].pos : clean.length).trim()
    }));
  }

  function renderOutputInspector() {
    const text = $('c-out').value.trim();
    const cardsBox = $('c-cards'), metricsBox = $('c-metrics');
    const q = ($('c-sec-filter').value || '').trim().toLowerCase();
    if (!text) {
      cardsBox.innerHTML = '<div class="vbs-hint" style="padding:10px 2px">Chưa có hồ sơ ngữ cảnh. Hãy nạp ảnh chương truyện (hoặc Tra cứu chính chủ) rồi bấm ▶ Tạo hồ sơ ngữ cảnh 8 phần.</div>';
      metricsBox.innerHTML = '';
      return;
    }
    const secs = parseSections(text);
    const getSec = (prefix) => (secs.find((s) => s.title.startsWith(prefix)) || {}).body || '';
    const charLines = getSec('PHẦN 3').split('\n').filter((l) => l.includes('|')).length;
    const pairLines = getSec('PHẦN 4').split('\n').filter((l) => /→|->/.test(l)).length;
    const termLines = getSec('PHẦN 5').split('\n').filter((l) => l.includes('|')).length;
    const ok8 = secs.length >= 8;

    metricsBox.innerHTML =
      `<span class="vx-chip ${ok8 ? 'ok' : 'warn'}">${secs.length}/8 phần chuẩn</span>` +
      `<span class="vx-chip">👤 ~${charLines} dòng nhân vật</span>` +
      `<span class="vx-chip">💬 ~${pairLines} chiều xưng hô</span>` +
      `<span class="vx-chip">📖 ~${termLines} thuật ngữ</span>` +
      `<span class="vx-chip">${text.length.toLocaleString('vi-VN')} ký tự</span>`;

    cardsBox.innerHTML = secs.map((s) => {
      let body = s.body || '( trống )';
      if (q) {
        const matched = body.split('\n').filter((line) => line.toLowerCase().includes(q));
        if (!matched.length && !s.title.toLowerCase().includes(q)) return '';
        if (matched.length) body = matched.join('\n');
      }
      return `<article class="vxc-sec-card"><h3>${esc(s.title)}</h3><pre>${esc(body)}</pre></article>`;
    }).filter(Boolean).join('') || '<div class="vbs-hint">Không có dòng nào khớp từ khoá lọc.</div>';
  }

  function setViewMode(mode) {
    S.viewMode = mode;
    document.querySelectorAll('#c-view-mode button').forEach((b) => b.classList.toggle('on', b.dataset.view === mode));
    $('c-cards').style.display = mode === 'cards' ? 'grid' : 'none';
    $('c-sec-filter').style.display = mode === 'cards' ? '' : 'none';
    $('c-out').style.display = mode === 'raw' ? '' : 'none';
    if (mode === 'cards') renderOutputInspector();
  }
  $('c-view-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (b) setViewMode(b.dataset.view);
  });
  $('c-sec-filter').addEventListener('input', renderOutputInspector);
  $('c-out').addEventListener('input', () => { if (S.viewMode === 'cards') renderOutputInspector(); });

  /* ------------------------- Đồng bộ sang Trang chính ------------------------- */
  function syncToMainTranslator(text, seriesName, rangeLabel) {
    VB.ctx.set(text);
    try {
      const raw = JSON.parse(localStorage.getItem('visionbox_ext_v1') || '{}');
      raw.context = raw.context || { enabled: true, applyToOcr: false, files: [] };
      raw.context.enabled = true;
      if (seriesName) raw.context.title = seriesName;
      raw.context.files = Array.isArray(raw.context.files) ? raw.context.files : [];
      const tag = 'Hồ sơ Studio hiện hành';
      const label = seriesName ? `${tag} — ${seriesName}${rangeLabel ? ' (' + rangeLabel + ')' : ''}` : tag;
      const idx = raw.context.files.findIndex((f) => f && String(f.name || '').startsWith(tag));
      const entry = { name: label, size: text.length, enabled: true, text };
      if (idx >= 0) raw.context.files[idx] = entry;
      else raw.context.files.unshift(entry);
      localStorage.setItem('visionbox_ext_v1', JSON.stringify(raw));
    } catch (e) { console.warn('[Studio] đồng bộ sang trang chính lỗi:', e); }
  }

  /* ------------------------- Checkpoint ------------------------- */
  function readCkpt() { try { return JSON.parse(sessionStorage.getItem(CKPT_KEY) || 'null'); } catch (_) { return null; } }
  function saveCkpt(obj) { try { sessionStorage.setItem(CKPT_KEY, JSON.stringify(obj)); } catch (_) {} updateResumeBtn(); }
  function clearCkpt() { try { sessionStorage.removeItem(CKPT_KEY); } catch (_) {} updateResumeBtn(); }
  function updateResumeBtn() {
    const ck = readCkpt();
    const btn = $('c-resume');
    if (!btn) return;
    btn.hidden = !(ck && ck.sig && ck.results && Object.keys(ck.results).length && S.pages.length);
  }

  /* ------------------------- Chạy phân tích song song ------------------------- */
  async function run(useResume) {
    if (S.running) return;
    const metaTruth = buildMetaGroundTruth();
    if (!S.pages.length && !metaTruth) {
      alert('Hãy nạp ảnh chương truyện hoặc bấm "🔎 Tra cứu chính chủ" ở mục 2 trước.');
      return;
    }
    if (!VB.keys.load().length) { VB.keyModal(); return; }

    const cfg = {
      model: $('c-model').value,
      src: $('c-src').value,
      dst: $('c-dst').value,
      conc: Math.max(1, Math.min(8, parseInt($('c-conc').value, 10) || 3)),
      size: Math.max(2, Math.min(14, parseInt($('c-batchsize').value, 10) || 8)),
      sample: $('c-sample').value,
      maxB: Math.max(0, parseInt($('c-maxbatch').value, 10) || 0),
      delay: Math.max(0, parseInt($('c-delay').value, 10) || 0),
      width: Math.max(600, parseInt($('c-width').value, 10) || 1200),
      accum: $('c-accum').checked,
      autoApply: $('c-autoapply').checked
    };
    const series = $('c-series').value.trim() || (S.meta && (S.meta.title.english || S.meta.title.romaji)) || 'Tác phẩm';
    const range = $('c-range').value.trim() || guessRange() || 'mới';
    const genres = genreBlock(), notes = $('c-notes').value.trim();

    S.running = true; S.abort = new AbortController();
    $('c-start').disabled = true; $('c-resume').hidden = true; $('c-stop').disabled = false;
    setProg(2);
    const t0 = performance.now();

    try { await VB.models.discover(); } catch (e) { log('Không làm mới được danh sách model: ' + e.message, 'warn'); }

    const resultsByBatch = {};
    let batches = [];

    if (S.pages.length) {
      setStatus('Đang lọc & chọn trang thông minh…');
      const pages = await selectCandidatePages(cfg.sample);
      for (let i = 0; i < pages.length; i += cfg.size) batches.push(pages.slice(i, i + cfg.size));
      if (cfg.maxB && batches.length > cfg.maxB) {
        const step = batches.length / cfg.maxB, picked = [];
        for (let i = 0; i < cfg.maxB; i++) picked.push(batches[Math.floor(i * step)]);
        batches = picked;
        log(`Giới hạn ${cfg.maxB} lô — lấy mẫu rải đều toàn bộ truyện.`, 'warn');
      }

      const sig = `${series}|${pages.length}|${cfg.size}|${cfg.sample}`;
      const ck = useResume ? readCkpt() : null;
      if (ck && ck.sig === sig && ck.results) {
        Object.assign(resultsByBatch, ck.results);
        log(`Khôi phục ${Object.keys(resultsByBatch).length}/${batches.length} lô đã quét trước đó.`, 'ok');
      } else {
        clearCkpt();
      }

      const workerCount = Math.min(cfg.conc, batches.length);
      log(`Bắt đầu quét: ${pages.length} trang → ${batches.length} lô · ${workerCount} luồng song song · model ${cfg.model}`);

      let cursor = 0, finished = Object.keys(resultsByBatch).length, fatalErr = null;

      async function worker(wid) {
        if (wid > 0) await sleep(wid * 160);
        while (!S.abort.signal.aborted && !fatalErr) {
          const idx = cursor++;
          if (idx >= batches.length) break;
          if (resultsByBatch[idx]) continue;
          const b = batches[idx];
          setStatus(`Đang phân tích song song: xong ${finished}/${batches.length} lô (đang xử lý lô #${idx + 1})…`);
          try {
            // Mã hoá song song tất cả trang của lô này
            const encoded = await Promise.all(b.map((p) => VB.img.parts(p.blob, cfg.width, false)));
            const parts = [{
              text: extractPrompt({
                count: b.length, batch: idx + 1, total: batches.length,
                firstPage: b[0].name, lastPage: b[b.length - 1].name,
                src: cfg.src, dst: cfg.dst, genres, notes, metaTruth
              })
            }];
            encoded.forEach((arr) => parts.push({ inline_data: { mime_type: arr.mime || 'image/jpeg', data: arr[0] } }));

            const r = await VB.gemini.call(cfg.model, parts, {
              signal: S.abort.signal, maxTokens: 4096, fast: true,
              onNote: (m) => log(`[Lô ${idx + 1}] ${m}`, 'warn')
            });
            resultsByBatch[idx] = `----- LÔ ${idx + 1} (${b[0].name} → ${b[b.length - 1].name}) -----\n${r.text}`;
            finished++;
            saveCkpt({ sig, results: resultsByBatch });
            setProg(5 + (finished / batches.length) * 80);
            log(`✓ Lô ${idx + 1}/${batches.length} xong (${r.text.length} ký tự · ${r.model})`, 'ok');
          } catch (e) {
            const msg = String(e.message || e);
            if (S.abort.signal.aborted || msg.includes('Đã dừng')) break;
            log(`✘ Lô ${idx + 1} lỗi: ${msg}`, 'bad');
            if (/Không còn API key/.test(msg)) { fatalErr = msg; break; }
          }
          if (cfg.delay && !S.abort.signal.aborted) await sleep(cfg.delay);
        }
      }

      await Promise.all(Array.from({ length: workerCount }, (_, w) => worker(w)));
      if (fatalErr) alert('Dừng sớm do hết API key khả dụng:\n' + fatalErr);
    } else {
      log('Chế độ không ảnh: dựng khung hồ sơ ngữ cảnh 8 phần từ dữ liệu chính chủ đã tra cứu…', 'ok');
      setProg(60);
    }

    const orderedFresh = Object.keys(resultsByBatch)
      .map(Number).sort((a, b) => a - b)
      .map((k) => resultsByBatch[k]);

    if ((orderedFresh.length || (!S.pages.length && metaTruth)) && !S.abort.signal.aborted) {
      setStatus('Đang tổng hợp & kiểm định hồ sơ ngữ cảnh 8 phần…');
      setProg(88);
      log(`Tổng hợp ${orderedFresh.length ? orderedFresh.length + ' lô ảnh' : 'dữ liệu chính chủ'} thành hồ sơ 8 phần…`);
      const base = cfg.accum ? (S.base || '') : '';
      try {
        const r = await VB.gemini.call(cfg.model, [{
          text: mergePrompt({
            base, fresh: orderedFresh.join('\n\n'), genres, notes, series,
            dst: cfg.dst, rangeLabel: 'CHƯƠNG ' + range, metaTruth
          })
        }], { signal: S.abort.signal, maxTokens: 8192, temperature: 0.2, onNote: (m) => log(m, 'warn') });

        let final = r.text.replace(/^```[a-z]*\n?|```$/gm, '').trim();
        if (base && final.length < base.length * 0.85) {
          log('Bản gộp ngắn hơn hồ sơ cũ — kích hoạt bảo hiểm chống mất dữ liệu, nối bổ sung vào cuối hồ sơ cũ.', 'warn');
          final = base + `\n\n===== [BỔ SUNG CHƯƠNG ${range}] =====\n` + final;
        }
        $('c-out').value = final;
        const sec = ((performance.now() - t0) / 1000).toFixed(1);
        $('c-outinfo').textContent = `${final.length.toLocaleString('vi-VN')} ký tự · ${series} (${range}) · hoàn tất trong ${sec}s`;
        renderOutputInspector();
        clearCkpt();

        if (cfg.autoApply) {
          syncToMainTranslator(final, series, range);
          const libName = `${series} ${range}`.trim();
          VB.ctx.libSave(libName, final);
          refreshLib();
          log(`Hoàn tất trong ${sec}s — đã tự động lưu thư viện & kích hoạt cho Trang chính + Dịch hàng loạt.`, 'ok');
        } else {
          log(`Hoàn tất trong ${sec}s.`, 'ok');
        }
      } catch (e) {
        log('Lỗi tổng hợp: ' + e.message, 'bad');
        $('c-out').value = (S.base ? S.base + '\n\n' : '') + '===== DỮ LIỆU THÔ ĐÃ TRÍCH TỪ CÁC LÔ =====\n' + orderedFresh.join('\n\n');
        renderOutputInspector();
      }
    }

    S.running = false; setProg(100);
    $('c-start').disabled = false; $('c-stop').disabled = true;
    updateResumeBtn();
    setStatus(S.abort.signal.aborted ? 'Đã dừng (có thể bấm Tiếp tục từ lô dở).' : 'Hoàn tất — kiểm tra thẻ 8 phần ở mục 5.');
  }

  /* ------------------------- Thư viện ngữ cảnh nền ------------------------- */
  function refreshLib() {
    const sel = $('c-lib'); const cur = sel.value;
    sel.innerHTML = '<option value="">— Thư viện hồ sơ ngữ cảnh đã lưu —</option>';
    VB.ctx.libList().forEach((it, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = `${it.name} (${new Date(it.at).toLocaleDateString('vi-VN')} · ${(it.text || '').length.toLocaleString('vi-VN')} ký tự)`;
      sel.appendChild(o);
    });
    sel.value = cur;
  }
  function setBase(text, name) {
    S.base = text || ''; S.baseName = name || '';
    $('c-baseinfo').textContent = S.base
      ? `Nền: ${S.baseName} · ${S.base.length.toLocaleString('vi-VN')} ký tự`
      : 'Chưa có bản nền.';
  }
  function autoMatchBaseFromLib() {
    if (!$('c-autobase').checked || S.base) return;
    const series = ($('c-series').value || '').trim().toLowerCase();
    const lib = VB.ctx.libList();
    if (!lib.length) return;
    if (series) {
      const hit = lib.find((it) => String(it.name || '').toLowerCase().includes(series));
      if (hit) { setBase(hit.text, hit.name + ' (tự khớp theo tên truyện)'); return; }
    }
  }

  /* ------------------------- Sự kiện ------------------------- */
  function bind() {
    $('c-folder').onchange = (e) => { addLooseOrFolderFiles(e.target.files); e.target.value = ''; };
    $('c-zip').onchange = async (e) => {
      for (const f of Array.from(e.target.files || [])) {
        try { await addZip(f); } catch (x) { setStatus('Lỗi đọc zip/cbz: ' + x.message); }
      }
      e.target.value = '';
    };
    $('c-imgs').onchange = (e) => { addLooseOrFolderFiles(e.target.files); e.target.value = ''; };
    $('c-clear-src').onclick = () => { S.chapters = []; S.pages = []; clearCkpt(); renderSrc(); };

    const d = $('c-drop');
    ['dragenter', 'dragover'].forEach((t) => d.addEventListener(t, (e) => { e.preventDefault(); d.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => d.addEventListener(t, (e) => { e.preventDefault(); d.classList.remove('over'); }));
    d.addEventListener('drop', async (e) => {
      const dirFiles = await readDroppedEntries(e.dataTransfer).catch(() => null);
      const fs = dirFiles || Array.from(e.dataTransfer.files || []);
      for (const f of fs) {
        if (/\.(zip|cbz)$/i.test(f.name)) {
          try { await addZip(f); } catch (x) { setStatus('Lỗi zip/cbz: ' + x.message); }
        }
      }
      addLooseOrFolderFiles(fs.filter((f) => !/\.(zip|cbz)$/i.test(f.name)));
    });

    $('c-lookup').onclick = () => lookupOfficial();
    $('c-series').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupOfficial(); } });
    $('c-series').addEventListener('change', autoMatchBaseFromLib);

    $('c-start').onclick = () => run(false);
    $('c-resume').onclick = () => run(true);
    $('c-stop').onclick = () => { if (S.abort) S.abort.abort(); setStatus('Đang dừng…'); };

    $('c-basefile').onchange = async (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { setBase(await VB.file.read(f), f.name); log('Đã nạp bản nền: ' + f.name, 'ok'); }
      catch (x) { alert('Không đọc được file: ' + x.message); }
      e.target.value = '';
    };
    $('c-libload').onclick = () => {
      const i = $('c-lib').value; if (i === '') { alert('Chưa chọn bản nào.'); return; }
      const it = VB.ctx.libList()[parseInt(i, 10)];
      if (it) { setBase(it.text, it.name); log('Nạp nền từ thư viện: ' + it.name, 'ok'); }
    };
    $('c-baseclear').onclick = () => setBase('', '');

    $('c-apply').onclick = () => {
      const t = $('c-out').value.trim();
      if (!t) { alert('Chưa có nội dung hồ sơ.'); return; }
      syncToMainTranslator(t, $('c-series').value.trim(), $('c-range').value.trim() || guessRange());
      VB.toast('Đã kích hoạt làm ngữ cảnh hiện hành cho cả Trang chính & Dịch hàng loạt!');
    };
    $('c-save').onclick = () => {
      const t = $('c-out').value.trim(); if (!t) { alert('Chưa có nội dung.'); return; }
      const name = `${$('c-series').value.trim() || 'Tác phẩm'} ${$('c-range').value.trim() || guessRange() || ''}`.trim();
      VB.ctx.libSave(name, t); refreshLib(); VB.toast('Đã lưu vào thư viện: ' + name);
    };
    $('c-copy').onclick = () => VB.file.copy($('c-out').value);
    $('c-txt').onclick = () => VB.file.saveAs($('c-out').value, 'txt', `${$('c-series').value || 'ngu-canh'} ${$('c-range').value || ''}`);
    $('c-docx').onclick = () => VB.file.saveAs($('c-out').value, 'docx', `${$('c-series').value || 'ngu-canh'} ${$('c-range').value || ''}`);

    window.addEventListener('beforeunload', (e) => { if (S.running) { e.preventDefault(); e.returnValue = ''; } });
  }

  /* ------------------------- Khởi động & nhận seed từ Tủ truyện ------------------------- */
  renderGenres(); bind(); refreshLib(); renderSrc(); renderOutputInspector();

  try {
    const rawSeed = sessionStorage.getItem('vx_studio_seed');
    if (rawSeed) {
      sessionStorage.removeItem('vx_studio_seed');
      const seed = JSON.parse(rawSeed);
      if (seed && seed.id) {
        if (seed.characters && seed.characters.length) applyMeta(seed);
        else {
          const t = seed.title && (seed.title.english || seed.title.romaji || seed.title.native);
          if (t) $('c-series').value = t;
          lookupOfficial(seed.id);
        }
      }
    }
  } catch (_) {}

  if ($('c-autobase').checked && !S.base) {
    const cur = VB.ctx.get();
    if (cur && !$('c-series').value) {
      $('c-out').value = cur;
      renderOutputInspector();
    }
  }
})();

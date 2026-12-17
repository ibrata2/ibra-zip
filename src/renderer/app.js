'use strict';
// IBRA ZIP — النافذة الرئيسية
const B = { mode: 'disk', dir: null, up: null, info: null, cur: '', rows: [], all: [], sel: new Set(), focus: -1, anchor: -1, sort: { k: 'name', asc: true }, q: '', places: null, index: null, cp: '' };
let view = 'home', upd = { state: 'idle', info: null }, reg = null, storeNode = null;
const ROW = 36;

function sidebar() {
  $('#side').innerHTML = ['home', 'files', 'pack', 'tools', 'settings', 'about'].map((v) => `<button class="nav ${view === v ? 'on' : ''}" data-go="${v}" ${view === v ? 'aria-current="page"' : ''}>${icon(v)}<span>${t(v)}</span>${v === 'settings' && upd.info && upd.info.available ? '<i class="dot"></i>' : ''}</button>`).join('');
  $('#tag').textContent = t('tagline');
}
function go(v) { view = v; $$('.view').forEach((e) => e.classList.toggle('on', e.id === 'v-' + v)); sidebar(); return ({ home, files: renderFiles, pack: packView, tools, settings, about })[v](); }

// ───── الرئيسية ─────
async function home() {
  const el = $('#v-home'); const tile = (id, ic, k, d) => `<button class="tile" data-act="${id}">${icon(ic)}<span><b>${t(k)}</b><small>${t(d)}</small></span></button>`;
  el.innerHTML = `<div class="hero"><img src="../../build/icon.png" alt=""><div class="grow"><h1>${t('heroT')}</h1><p>${t('heroD')}</p><div class="row"><button class="btn primary big" data-act="compressFiles">${icon('add')}${t('pickFiles')}</button><button class="btn big" data-act="compressFolder">${icon('folder')}${t('pickFolder')}</button><button class="btn big" data-act="open">${icon('archive')}${t('openArc')}</button></div></div></div>
  <div class="tiles">${tile('pack', 'pack', 'pack', 'packD')}${tile('split', 'split', 'split', 'splitD')}${tile('join', 'join', 'join', 'joinD')}${tile('sfx', 'exe', 'sfx', 'sfxD')}</div>
  <div id="storeSlot"></div><section class="recents"><div class="shead"><h2>${t('recent')}</h2><button class="btn sm ghost" data-act="clearRec" id="clr" hidden>${t('clear')}</button></div><div id="rec"></div></section>`;
  placeStore();
  const r = await api.recents(); const box = $('#rec'); if (!box) return; $('#clr').hidden = !r.length;
  box.innerHTML = r.length ? r.slice(0, 8).map((f) => `<button class="rrow" data-file="${esc(f.path)}"><img src="../../build/file.png" alt=""><span class="nm"><bdi dir="ltr">${dn(f.name)}</bdi></span><span class="pt ltr">${esc(f.dir)}</span><span class="dim">${f.volumes > 1 ? f.volumes + ' ' + t('parts') : ''}</span><span class="ltr sz">${fmt(f.size)}</span></button>`).join('') : `<p class="dim">${t('noRecent')}</p>`;
}
// مربع إعلانات IBRA STORE: يتركب مرة وحدة ويختفي بهدوء بدون إنترنت
function placeStore() {
  const s = $('#storeSlot'); if (!s) return;
  if (!storeNode) { storeNode = document.createElement('div'); s.append(storeNode); IbraStoreSlider.mount(storeNode, { label: t('storeLabel') }); } else s.append(storeNode);
}

// ───── متصفح الملفات ─────
const TB = [['add', 'add', 'tAdd'], ['extract', 'out', 'tExtract'], ['here', 'here', 'tHere'], ['test', 'test', 'tTest'], ['view', 'eye', 'tView'], ['delete', 'trash', 'tDelete'], ['rename', 'edit', 'tRename'], ['convert', 'swap', 'tConvert'], ['scan', 'bug', 'tScan'], ['info', 'info', 'tInfo']];
async function renderFiles() {
  const el = $('#v-files'); if (!B.places) B.places = await api.places();
  if (!B.dir && B.mode === 'disk') { const d = B.places.places.find((p) => p.id === 'downloads') || B.places.places[0]; B.dir = d ? d.path : S.info.home; }
  el.innerHTML = `<div class="toolbar">${TB.map(([id, ic, k]) => `<button class="tb" data-tb="${id}">${icon(ic)}<span>${t(k)}</span></button>`).join('')}</div>
  <div class="addr"><button class="btn icon" data-tb="up" title="${t('up')}" aria-label="${t('up')}">${icon('up')}</button><select id="place" aria-label="${t('saveIn')}"></select><input type="text" id="path" dir="ltr" spellcheck="false"><button class="btn icon" data-tb="refresh" title="${t('refresh')}" aria-label="${t('refresh')}">${icon('refresh')}</button><input type="search" id="q" placeholder="${t('search')}" aria-label="${t('search')}"></div>
  <div class="flist" id="fl" tabindex="0" role="grid"><div class="frow fhead" id="fh"></div><div id="fs"><div id="fw"></div></div></div><div class="status" id="st"></div>`;
  $('#place').innerHTML = `<option value="" hidden></option>${B.places.places.map((p) => opt(esc(p.path), t(p.id))).join('')}${B.places.drives.map((d) => opt(esc(d.path), `\u200e${esc(d.path)} — ${fmt(d.free)} ${t('free')}`)).join('')}`;
  $('#place').onchange = (e) => openDir(e.target.value);
  $('#path').onkeydown = async (e) => { if (e.key !== 'Enter') return; const v = e.target.value.trim().replace(/^"|"$/g, ''); const s = (await api.stat([v])).value[0]; if (!s) return toast(t('ENOENT')); s.dir ? openDir(v) : isArc(v) ? enterArc(v) : openDir(s.parent); };
  $('#q').value = B.q; $('#q').oninput = (e) => { B.q = e.target.value; compute(); };
  const fl = $('#fl'); fl.onscroll = paintRows; fl.onclick = onRowClick; fl.onkeydown = onKey; fl.oncontextmenu = onCtx;
  new ResizeObserver(paintRows).observe(fl);
  if (B.mode === 'disk') await openDir(B.dir, true); else syncList();
}
async function openDir(dir, keep) {
  const r = await api.ls(dir); if (!r.ok) { await showError(r, dir); if (!B.all.length && dir !== S.info.home) return openDir(S.info.home); return; }
  Object.assign(B, { mode: 'disk', dir: r.value.dir, up: r.value.up, all: r.value.entries, info: null, cur: '', cp: '' }); if (!keep) B.q = ''; B.sel.clear(); B.focus = -1; syncList();
}
// فهرس مجلدات الأرشيف: يبني المجلدات حتى لو ما مخزونة بالملف
function buildIndex(info) {
  const root = new Map(); const dirs = new Map([['', root]]);
  const ensure = (p) => { let m = dirs.get(p); if (m) return m; m = new Map(); dirs.set(p, m); const i = p.lastIndexOf('/'); const par = ensure(i < 0 ? '' : p.slice(0, i)); const n = p.slice(i + 1); if (!par.has(n)) par.set(n, { name: n, full: p, dir: true, size: 0, packed: 0, mtime: '', enc: false }); return m; };
  for (const e of info.entries) {
    const i = e.path.lastIndexOf('/'); const par = ensure(i < 0 ? '' : e.path.slice(0, i)); const name = e.path.slice(i + 1);
    if (e.dir) { ensure(e.path); par.get(name).mtime = e.mtime; } else { par.set(name, { name, full: e.path, dir: false, size: e.size, packed: e.packed, mtime: e.mtime, enc: e.enc, crc: e.crc }); for (let p = e.path, j; (j = p.lastIndexOf('/')) > 0;) { p = p.slice(0, j); const k = p.lastIndexOf('/'); const r = dirs.get(k < 0 ? '' : p.slice(0, k)).get(p.slice(k + 1)); r.size += e.size; r.packed += e.packed || 0; } }
  }
  return dirs;
}
function setArc(info, cur = '') { const ix = buildIndex(info); if (!ix.has(cur)) cur = ''; Object.assign(B, { mode: 'arc', info, index: ix, cur, all: [...ix.get(cur).values()] }); B.sel.clear(); B.focus = -1; }
async function enterArc(file, cp) { const i = await openArchive(file, cp !== undefined ? { codepage: cp } : {}); if (!i) return false; B.cp = cp || ''; B.q = ''; setArc(i); if (view !== 'files') await go('files'); else syncList(); const fl = $('#fl'); if (fl) fl.focus(); return true; }
async function reloadArc() { const i = await openArchive(B.info.file, { codepage: B.cp, silent: true }); if (i) { setArc(i, B.cur); syncList(); } }
function syncList() {
  if (view !== 'files' || !$('#fl')) return; const arc = B.mode === 'arc';
  $('#path').value = arc ? B.info.file + (B.cur ? S.info.sep + B.cur.replace(/\//g, S.info.sep) : '') : B.dir; $('#place').value = arc ? '' : B.dir; if ($('#q').value !== B.q) $('#q').value = B.q;
  $('[data-tb=add] span').textContent = t(arc ? 'tAddIn' : 'tAdd');
  $('#fl').classList.toggle('arc', arc);
  const h = [['name', 'name'], ['size', 'size'], ...(arc ? [['packed', 'packed']] : []), ['type', 'type'], ['mtime', 'date']];
  $('#fh').innerHTML = h.map(([k, l]) => `<button data-sort="${k}">${t(l)}${B.sort.k === k ? (B.sort.asc ? ' ▲' : ' ▼') : ''}</button>`).join(''); compute();
}
function compute() {
  const q = B.q.trim().toLowerCase(); let r = B.all;
  if (q) { if (B.mode === 'arc') { r = []; const pre = B.cur ? B.cur + '/' : ''; for (const m of B.index.values()) for (const x of m.values()) if (x.full.startsWith(pre) && x.name.toLowerCase().includes(q)) r.push({ ...x, shown: x.full.slice(pre.length) }); } else r = r.filter((x) => x.name.toLowerCase().includes(q)); }
  const { k, asc } = B.sort, c = new Intl.Collator(['ar', 'en'], { numeric: true, sensitivity: 'base' });
  const val = k === 'type' ? (a, b) => c.compare(ext(a.name), ext(b.name)) || c.compare(a.name, b.name) : k === 'name' ? (a, b) => c.compare(a.name, b.name) : (a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : c.compare(a.name, b.name));
  B.rows = [...r].sort((a, b) => (b.dir - a.dir) || (asc ? 1 : -1) * val(a, b)); B.focus = -1; const fl = $('#fl'); if (fl) { fl.scrollTop = 0; paintRows(); }
}
const when = (m) => { if (!m) return ''; if (typeof m === 'string') return m.slice(0, 16); const d = new Date(m), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function paintRows() {
  const fl = $('#fl'), w = $('#fw'); if (!fl || !w) return; const arc = B.mode === 'arc'; $('#fs').style.height = B.rows.length * ROW + 'px';
  const a = Math.max(0, Math.floor(fl.scrollTop / ROW) - 8), b = Math.min(B.rows.length, a + Math.ceil(fl.clientHeight / ROW) + 18); w.style.transform = `translateY(${a * ROW}px)`;
  w.innerHTML = B.rows.length ? B.rows.slice(a, b).map((r, i) => `<div class="frow ${B.sel.has(r.full) ? 'sel' : ''} ${a + i === B.focus ? 'foc' : ''}" role="row" aria-selected="${B.sel.has(r.full)}" data-i="${a + i}"><span class="fn">${icon(r.dir ? 'folder' : kindOf(r.name), r.dir ? 'k-folder' : 'k-' + kindOf(r.name))}<span dir="${r.dir ? 'auto' : 'ltr'}">${dn(r.shown || r.name)}</span>${r.enc ? icon('lock', 'lk') : ''}</span><span class="ltr">${r.dir && !arc ? '' : fmt(r.size)}</span>${arc ? `<span class="ltr">${r.packed == null || (!r.packed && r.size) ? '' : fmt(r.packed)}</span>` : ''}<span class="dim">${r.dir ? t('folder') : ext(r.name).toUpperCase()}</span><span class="ltr dim">${when(r.mtime)}</span></div>`).join('') : `<p class="fempty">${t(B.q ? 'noMatch' : 'empty')}</p>`;
  if (!B.rows.length) $('#fs').style.height = '160px'; status();
}
const selected = () => B.rows.filter((r) => B.sel.has(r.full));
function status() {
  const s = selected(), arc = B.mode === 'arc', i = B.info, el = $('#st'); if (!el) return;
  const enc = arc && /zip/i.test(i.type) ? `<label class="enc" title="${esc(t('encHint'))}">${t('encoding')} <select id="cp">${[['', t('auto')], ['1256', 'Arabic (Windows-1256)'], ['720', 'Arabic (DOS-720)'], ['65001', 'UTF-8'], ['1252', 'Western (1252)']].map(([v, l]) => opt(v, l, B.cp)).join('')}</select></label>` : '';
  const html = `<span>${num(B.rows.length)} ${t('items')}</span>${s.length ? `<span class="redt">${num(s.length)} ${t('selected')} · ${ltr(fmt(s.reduce((a, r) => a + r.size, 0)))}</span>` : ''}<span class="grow"></span>${arc ? `${enc}<span class="ltr">${esc(i.type.toUpperCase())}</span><span>${num(i.files)} ${t('filesN')} · ${ltr(fmt(i.total))}</span>${i.volumes > 1 ? `<span>${i.volumes} ${t('parts')}</span>` : ''}${i.encrypted ? icon('lock', 'lk') : ''}${i.writable ? '' : `<span class="dim">${t('readonly')}</span>`}` : ''}`;
  if (el._h !== html) { el._h = html; el.innerHTML = html; const c = $('#cp'); if (c) c.onchange = () => enterArc(i.file, c.value); }
  const one = s.length === 1, arcs = !arc && s.some((r) => r.arc); const en = { add: arc ? i.writable : s.length, extract: arc || arcs, here: arc || arcs, test: arc || arcs, view: one && !s[0].dir, delete: s.length && (!arc || i.writable), rename: one && (!arc || i.writable), convert: arc || arcs, scan: arc || (one && !s[0].dir), info: arc || (one && s[0].arc), up: arc || B.up };
  for (const b of $$('[data-tb]')) if (b.dataset.tb in en) b.disabled = !en[b.dataset.tb];
}
function onRowClick(e) {
  const so = e.target.closest('[data-sort]'); if (so) { const k = so.dataset.sort; B.sort = { k, asc: B.sort.k === k ? !B.sort.asc : true }; return syncList(); }
  const r = e.target.closest('[data-i]'); if (!r) { if (!e.target.closest('.fhead')) { B.sel.clear(); paintRows(); } return; } if (e.detail === 2 && !e.ctrlKey && !e.shiftKey) return activate(B.rows[+r.dataset.i]); // الصفوف تنرسم من جديد، فحدث dblclick ما يوصل
  pick(+r.dataset.i, e);
}
function pick(i, e = {}) {
  const r = B.rows[i]; if (!r) return;
  if (e.shiftKey && B.anchor >= 0) { if (!e.ctrlKey) B.sel.clear(); const [a, b] = [Math.min(B.anchor, i), Math.max(B.anchor, i)]; for (let j = a; j <= b && j < B.rows.length; j++) B.sel.add(B.rows[j].full); } else { if (e.ctrlKey) { B.sel.has(r.full) ? B.sel.delete(r.full) : B.sel.add(r.full); } else { B.sel.clear(); B.sel.add(r.full); } B.anchor = i; }
  B.focus = i; const fl = $('#fl'), y = i * ROW; if (y < fl.scrollTop) fl.scrollTop = y; else if (y + 2 * ROW > fl.scrollTop + fl.clientHeight) fl.scrollTop = y + 2 * ROW - fl.clientHeight; paintRows();
}
function onKey(e) {
  const n = B.rows.length, m = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12, Home: -n, End: n }[e.key];
  if (m) { e.preventDefault(); return pick(Math.max(0, Math.min(n - 1, (B.focus < 0 ? (m > 0 ? -1 : 0) : B.focus) + m)), { shiftKey: e.shiftKey }); }
  if (e.key === 'Enter') { e.preventDefault(); const r = B.rows[B.focus]; if (r) activate(r); } else if (e.key === 'Backspace') goUp(); else if (e.key === 'Delete') act('delete'); else if (e.key === 'F2') act('rename'); else if (e.key === 'F5') act('refresh'); else if (e.ctrlKey && e.code === 'KeyA') { e.preventDefault(); B.rows.forEach((r) => B.sel.add(r.full)); paintRows(); } else if (e.ctrlKey && e.code === 'KeyF') { e.preventDefault(); $('#q').focus(); }
}
function goUp() { if (B.mode === 'arc') { B.q = ''; if (!B.cur) return api.pathInfo(B.info.file).then((p) => openDir(p.dir)); const i = B.cur.lastIndexOf('/'); setArc(B.info, i < 0 ? '' : B.cur.slice(0, i)); return syncList(); } if (B.up) openDir(B.up); }
async function activate(r) {
  if (!r) return; if (B.mode === 'disk') return r.dir ? openDir(r.full) : r.arc ? enterArc(r.full) : api.openPath(r.full);
  if (r.dir) { B.q = ''; setArc(B.info, r.full); return syncList(); } return openInside(r);
}
async function openInside(r) {
  if (!(await ensureUnlocked(B.info))) return; const danger = DANGER.test(r.name);
  if (danger && !(await ask(t('runT'), `<span class="mono">${esc(r.name)}</span><br>${t('runB')}`, t('run')))) return;
  const j = await job('openEntry', { file: B.info.file, entry: r.full, all: danger }, { title: r.name, total: danger ? B.info.total : r.size }); if (!j.ok) showError(j, r.name);
}
const IMG = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', gif: 'gif', webp: 'webp', bmp: 'bmp', ico: 'x-icon', svg: 'svg+xml' };
async function preview(r) {
  if (B.mode === 'disk') return r.arc ? enterArc(r.full) : api.openPath(r.full);
  if (!(await ensureUnlocked(B.info))) return; const e = ext(r.name); const isTxt = /^(txt|md|log|ini|cfg|conf|json|xml|csv|html?|css|js|ts|py|c|cpp|h|java|bat|cmd|ps1|sh|yml|yaml|srt|ass|nfo|reg|sql|php|inf|url|diz)$/.test(e) || (!e && r.size < 1e6);
  if (!IMG[e] && !isTxt) return dialog({ title: esc(r.name), body: `<p>${t('previewNo')}</p>`, buttons: [{ label: t('cancel'), value: null }, { label: t('openExt'), primary: true, value: 1 }] }).then((v) => v && openInside(r));
  const d = await api.preview(B.info.file, r.full); if (!d.ok) return showError(d, r.name); const u8 = new Uint8Array(d.value); let body, url;
  if (IMG[e]) { url = URL.createObjectURL(new Blob([u8], { type: 'image/' + IMG[e] })); body = `<div class="pimg"><img src="${url}" alt=""></div>`; } else { const cut = u8.subarray(0, 400000); let s; if (cut[0] === 0xff && cut[1] === 0xfe) s = new TextDecoder('utf-16le').decode(cut); else { try { s = new TextDecoder('utf-8', { fatal: true }).decode(cut, { stream: true }); } catch { s = new TextDecoder('windows-1256').decode(cut); } } body = `<pre class="ptxt" dir="auto">${esc(s)}</pre>`; }
  await dialog({ title: esc(r.name), cls: 'preview', wide: true, body, buttons: [{ label: t('openExt'), on: () => { openInside(r); return 1; } }, { label: t('close'), primary: true, value: 1 }] }); if (url) URL.revokeObjectURL(url);
}
async function act(a) {
  const s = selected(), arc = B.mode === 'arc', i = B.info; const btn = $(`[data-tb=${a}]`); if (btn && btn.disabled) return;
  const arcs = async () => (arc ? [i] : openMany(s.filter((r) => r.arc).map((r) => r.full)));
  const selArg = arc && s.length ? { paths: s.map((r) => r.full), strip: B.q ? '' : B.cur } : null;
  if (a === 'up') return goUp();
  if (a === 'refresh') return arc ? reloadArc() : openDir(B.dir, true);
  if (a === 'add') { if (!arc) { await compressDialog(s.map((r) => r.full)); return openDir(B.dir, true); } const f = await pickSources(false); return addTo(f); }
  if (a === 'extract') { const x = await arcs(); if (x.length) { await extractDialog(x, selArg); if (!arc) openDir(B.dir, true); } return; }
  if (a === 'here') { const x = await arcs(); if (!x.length) return; const dest = (await api.pathInfo(x[0].file)).dir; await extractAll(x, { dest, mode: 'smart', openAfter: arc && S.info.settings.openAfter }, selArg); if (!arc) openDir(B.dir, true); return; }
  if (a === 'test') { for (const x of await arcs()) await testArchive(x); return; }
  if (a === 'view') return preview(s[0]);
  if (a === 'info') { const x = (await arcs())[0]; return x && infoDialog(x); }
  if (a === 'convert') { await Tools.convert(arc ? [i.file] : s.filter((r) => r.arc).map((r) => r.full)); if (!arc) openDir(B.dir, true); return; }
  if (a === 'scan') return scanFile(arc ? i.file : s[0].full);
  if (a === 'delete' && s.length) {
    if (!arc) { if (await ask(t('tDelete'), t('delDisk', num(s.length)), t('tDelete'), 'danger')) { const r = await api.trash(s.map((x) => x.full)); if (!r.ok) await showError(r); openDir(B.dir, true); } return; }
    if (!(await ask(t('delT'), t('delB', num(s.length)), t('tDelete'), 'danger'))) return; const r = await job('remove', { file: i.file, paths: s.map((x) => x.full) }, { title: i.name, total: i.total }); if (!r.ok) await showError(r, i.name); return reloadArc();
  }
  if (a === 'rename' && s.length === 1) {
    const r = s[0]; const v = await dialog({ title: t('tRename'), body: field(t('newName'), `<input type="text" id="rn" dir="auto" autofocus value="${esc(r.name)}">`), buttons: [{ label: t('cancel'), value: null }, { label: t('ok'), primary: true, on: (c) => { const x = $('#rn', c.el).value.trim(); if (!x || /[\\/:*?"<>|]/.test(x)) return c.err(t('badName')); if (x !== r.name && B.all.some((y) => y !== r && y.name.toLowerCase() === x.toLowerCase() && y.full !== r.full)) return c.err(t('outExists')); return x; } }] });
    if (!v || v === r.name) return; if (!arc) { const x = await api.rename(r.full, v); if (!x.ok) await showError(x, r.name); return openDir(B.dir, true); }
    if (!(await ensureUnlocked(i))) return; const j = await job('rename', { file: i.file, from: r.full, to: r.full.slice(0, r.full.length - r.name.length) + v }, { title: i.name }); if (!j.ok) await showError(j, r.name); return reloadArc();
  }
}
async function addTo(files) { if (!files.length) return; const i = B.info; if (!(await ensureUnlocked(i))) return; const j = await job('add', { file: i.file, sources: files, into: B.cur }, { title: i.name }); if (!j.ok) await showError(j, i.name); return reloadArc(); }

// ───── قائمة الزر اليمين داخل البرنامج ─────
function onCtx(e) {
  e.preventDefault(); const r = e.target.closest('[data-i]'); if (r && !B.sel.has(B.rows[+r.dataset.i].full)) pick(+r.dataset.i); status();
  const m = $('#ctx'); m.innerHTML = TB.filter(([id]) => !$(`[data-tb=${id}]`).disabled).map(([id, ic, k]) => `<button role="menuitem" data-ctx="${id}">${icon(ic)}${id === 'add' && B.mode === 'arc' ? t('tAddIn') : t(k)}</button>`).join(''); if (!m.innerHTML) return;
  m.classList.add('on'); const w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(6, Math.min(innerWidth - w - 6, document.dir === 'rtl' ? e.clientX - w : e.clientX)) + 'px'; m.style.top = Math.max(46, Math.min(innerHeight - h - 6, e.clientY)) + 'px';
}

// ───── الأدوات ─────
function tools() {
  const c = [['pack', 'pack'], ['split', 'split'], ['join', 'join'], ['convert', 'swap'], ['batch', 'batch'], ['sfx', 'exe'], ['setup', 'setup'], ['hash', 'hash'], ['passgen', 'key'], ['scan', 'bug']];
  $('#v-tools').innerHTML = `<h1>${t('tools')}</h1><div class="tiles three">${c.map(([id, ic]) => `<button class="tile" data-act="${id}">${icon(ic)}<span><b>${t(id)}</b><small>${t(id + 'D')}</small></span></button>`).join('')}</div>`;
}

// ───── الإعدادات ─────
const THEMES = [['glass-red', 'th_gr', 'linear-gradient(135deg,#3a0a12,#0c0a0b 60%)', '#e0142c'], ['glass-white-red', 'th_gwr', 'linear-gradient(135deg,#fff,#f9d9de)', '#d61f36'], ['glass-white', 'th_gw', 'linear-gradient(135deg,#fff,#e6eaf5)', '#c4142c'], ['glass-clear', 'th_gc', 'linear-gradient(135deg,#3b6bd6,#c2416b 60%,#e8a33b)', '#fff'], ['dark', 'th_d', '#15161a', '#e0142c'], ['light', 'th_l', '#fff', '#d61f36'], ['system', 'th_s', 'linear-gradient(135deg,#15161a 50%,#fff 50%)', '#d61f36']];
async function settings() {
  const el = $('#v-settings'); reg = await api.regState(); const u = upd.info; let ub = '';
  if (upd.state === 'checking') ub = t('updChecking'); else if (upd.state === 'error') ub = t('updFail'); else if (upd.state === 'downloading') ub = `<div class="bar"><i id="ub"></i></div><button class="btn sm" data-upd="cancel">${t('cancel')}</button>`; else if (upd.state === 'ready') ub = `<button class="btn primary" data-upd="install">${t('updInst')}</button>`; else if (u) ub = u.notListed ? t('updNL') : u.available ? `<b>${t('updAvail', esc(u.version))}</b>${u.notes ? `<p class="dim pre">${esc(u.notes)}</p>` : ''}<button class="btn primary" data-upd="download">${icon('down')}${t('updDl')}</button>` : t('updNone');
  const sw = (id, on, k, n, dis) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><i></i><span><b>${t(k)}</b><small>${t(n)}</small></span></label>`;
  el.innerHTML = `<h1>${t('settings')}</h1><section class="panel"><h2>${t('themeT')}</h2><div class="themes">${THEMES.map(([id, k, bg, b]) => `<button class="theme ${S.theme.name === id || S.info.settings.theme === id ? 'on' : ''}" data-theme-id="${id}"><span style="background:${bg}"><i style="background:${b}"></i></span>${t(k)}</button>`).join('')}</div>${S.theme.supportsGlass ? '' : `<p class="dim">${t('glassNote')}</p>`}</section>
  <section class="panel"><h2>${t('winT')}</h2>${reg.win11 ? sw('rMain', reg.main, 'mainMenu', 'mainNote') : ''}${reg.main ? '' : sw('rMenu', reg.menu, 'ctxMenu', 'ctxNote', !reg.available)}${sw('rDef', reg.def, 'defApp', 'defNote', !reg.available)}<div class="row">${reg.available ? `<button class="btn" data-act="regOpen">${t('openWin')}</button>` : `<p class="dim">${t('devOnly')}</p>`}</div></section>
  <div class="cols2"><section class="panel"><h2>${t('langT')}</h2><div class="seg"><button data-lang="ar" class="${S.lang === 'ar' ? 'on' : ''}">العربية</button><button data-lang="en" class="${S.lang === 'en' ? 'on' : ''}">English</button></div></section>
  <section class="panel"><h2>${t('updT')}</h2><div class="row"><span class="dim">${t('updCur')}</span><b class="ltr">${S.info.version}</b><span class="grow"></span><button class="btn" data-upd="check" ${['checking', 'downloading'].includes(upd.state) ? 'disabled' : ''}>${icon('refresh')}${t('updCheck')}</button></div><div class="updb">${ub}</div></section></div>`;
  if ($('#rMain')) $('#rMain').onchange = (e) => setMain(e.target.checked);
  if ($('#rMenu')) $('#rMenu').onchange = async (e) => { const r = await api.regMenu(e.target.checked); if (!r.ok) { showError({ code: 'failed', detail: r.error }); settings(); } }; $('#rDef').onchange = (e) => setDefault(e.target.checked);
}
async function setMain(on) { const r = await api.regMain(on); if (!r.ok) await showError(r); else if (on) toast(t('mainOk'), 5000); if (view === 'settings') settings(); }
async function setDefault(on) { const r = await api.regDefault(on); if (!r.ok) await showError({ code: 'failed', detail: r.error }); else if (on) api.regOpen(); if (view === 'settings') settings(); }
async function updater(a) {
  const re = () => { sidebar(); if (view === 'settings') settings(); };
  if (a === 'check') { upd.state = 'checking'; re(); const r = await api.updCheck(); upd = { state: r.ok ? 'idle' : 'error', info: r.ok ? r : null }; return re(); }
  if (a === 'download') { if (!upd.info.url) return api.updPage(); upd.state = 'downloading'; re(); const r = await api.updDownload(); if (upd.state !== 'downloading') return; upd.state = r.ok ? 'ready' : 'idle'; re(); if (!r.ok && (await ask(t('updT'), t('updBad'), t('openPage')))) api.updPage(); return; }
  if (a === 'cancel') { upd.state = 'idle'; await api.updCancel(); return re(); }
  if (a === 'install' && (await ask(t('updInst'), t('updAsk'), t('updInst')))) { const r = await api.updInstall(); if (!r.ok) showError({ code: 'failed', detail: r.error }); }
}
api.onUpd((p) => { const b = $('#ub'); if (b && p.total) b.style.width = (p.got / p.total) * 100 + '%'; });

function about() {
  const l = (u, ic, k, v) => `<button class="lnk" data-link="${u}">${icon(ic)}<span><b>${t(k)}</b><small class="ltr">${v}</small></span></button>`;
  $('#v-about').innerHTML = `<div class="aboutc"><img src="../../build/icon.png" alt=""><h1>IBRA ZIP</h1><p class="dim ltr">${S.info.version}</p><p>${t('aboutD')}</p><p class="devn">${t('dev')}</p><div class="lnks">${l('https://ibraprogram.netlify.app/', 'globe', 'site', 'ibraprogram.netlify.app')}${l('https://t.me/ibraprogram', 'send', 'telegram', 't.me/ibraprogram')}${l('https://www.tiktok.com/@ibraprogram', 'note', 'tiktok', 'ibraprogram')}</div><p class="dim small">${t('engine')}</p></div>`;
}

// ───── الأفعال العامة ─────
const ACT = {
  pack: () => go('pack'),
  async compressFiles() { const f = await pickSources(false); if (f.length) await compressDialog(f); home(); }, async compressFolder() { const f = await pickSources(true); if (f.length) await compressDialog(f); home(); },
  async open() { const f = (await api.pick({ filters: [{ name: t('openArc'), extensions: [...S.info.exts, '001', 'exe'] }, { name: '*', extensions: ['*'] }] }))[0]; if (f) enterArc(f); }, async clearRec() { await api.clearRecents(); home(); }, regOpen: () => api.regOpen(), ...Object.fromEntries(Object.keys(Tools).map((k) => [k, () => Tools[k]()])),
};
document.addEventListener('click', (e) => {
  $('#ctx').classList.remove('on'); const q = (s) => e.target.closest(s); let b;
  if ((b = q('[data-go]'))) go(b.dataset.go); else if ((b = q('[data-act]'))) ACT[b.dataset.act](); else if ((b = q('[data-tb]'))) act(b.dataset.tb); else if ((b = q('[data-ctx]'))) act(b.dataset.ctx); else if ((b = q('[data-file]'))) enterArc(b.dataset.file); else if ((b = q('[data-link]'))) api.link(b.dataset.link); else if ((b = q('[data-upd]'))) updater(b.dataset.upd);
  else if ((b = q('[data-theme-id]'))) { S.info.settings.theme = b.dataset.themeId; api.setTheme(b.dataset.themeId).then((r) => { themeUI(r); settings(); if (storeNode) { if (storeNode._issStop) storeNode._issStop(); storeNode = null; } }); } else if ((b = q('[data-lang]'))) { setLang(b.dataset.lang); S.info.settings.lang = S.lang; api.save({ lang: S.lang }); if (storeNode) { if (storeNode._issStop) storeNode._issStop(); storeNode = null; } go('settings'); }
});

// ───── السحب والإفلات ─────
let dragN = 0; const veil = $('#veil');
window.addEventListener('dragenter', (e) => { if (![...e.dataTransfer.types].includes('Files') || stack.length) return; dragN++; $('div', veil).textContent = B.mode === 'arc' && view === 'files' && B.info.writable ? `${t('tAddIn')}: ${B.info.name}` : t('heroD'); veil.classList.add('on'); });
window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; veil.classList.remove('on'); } });
window.addEventListener('drop', (e) => { dragN = 0; veil.classList.remove('on'); if (stack.length) return; dropped([...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean)); });
async function dropped(paths) {
  if (!paths.length) return; if (view === 'files' && B.mode === 'arc' && B.info.writable) return addTo(paths);
  const s = (await api.stat(paths)).value; if (s.length && s.every((x) => x.arc)) { if (s.length === 1) return enterArc(s[0].path); const i = await openMany(paths); if (i.length === 1) return enterArc(i[0].file); if (i.length) return extractDialog(i); return; }
  await compressDialog(paths); if (view === 'home') home();
}
async function onCli(m) { if (m.action === 'add') { await compressDialog(m.paths); if (view === 'home') home(); } else if (m.paths[0]) { const s = (await api.stat(m.paths)).value[0]; if (s && s.dir) { B.dir = s.path; B.mode = 'disk'; go('files'); } else await enterArc(m.paths[0]); } }

(async () => {
  await initCore(); go('home'); api.onCli(onCli); const q = await api.ready(); for (const m of q) await onCli(m);
  if (S.info.settings.firstRun) { api.save({ firstRun: false }); S.info.settings.firstRun = false; const st = await api.regState(); if (st.available && !st.def && !q.length && (await dialog({ title: t('firstT'), body: `<p>${t('firstB')}</p>`, buttons: [{ label: t('later'), value: null }, { label: t('yes'), primary: true, value: true }] }))) setDefault(true); }
  if (!q.length && !S.info.settings.mainAsked) { const st = await api.regState(); if (st.available && st.win11 && !st.main) { api.save({ mainAsked: true }); if (await dialog({ title: t('mainT'), body: `<p>${t('mainB')}</p>`, buttons: [{ label: t('later'), value: null }, { label: t('yes'), primary: true, value: true }] })) await setMain(true); } }
  setTimeout(async () => { const r = await api.updCheck().catch(() => null); if (r && r.ok && upd.state === 'idle') { upd.info = r; sidebar(); } }, 4000);
})();

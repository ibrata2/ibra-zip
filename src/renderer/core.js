'use strict';
// أدوات مشتركة بين النافذة الرئيسية ونافذة المهام السريعة
const S = { lang: 'ar', info: null };
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const t = (k, ...a) => { const v = (T[k] || ERR[k] || [k, k])[S.lang === 'en' ? 1 : 0]; return typeof v === 'function' ? v(...a) : v; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// اسم ملف عربي مع امتداد إنكليزي: علامة اتجاه حتى ما يتلخبط الترتيب (عرض فقط)
const dn = (s) => esc(s).replace(/([\u0600-\u06ff)\]])\./g, '$1\u200e.');
const fmt = (b) => { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(4, Math.floor(Math.log2(b) / 10)); const v = b / 2 ** (10 * i); return (i && v < 100 ? v.toFixed(v < 10 ? 2 : 1) : Math.round(v)) + ' ' + u[i]; };
const ltr = (s) => `<span class="ltr">${s}</span>`;
const num = (n) => Number(n).toLocaleString('en-US');
const dur = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), h = Math.floor(m / 60); return (h ? h + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const ext = (n) => (/\.([^.\\/]+)$/.exec(n) || ['', ''])[1].toLowerCase();
const isArc = (n) => S.info.exts.includes(ext(n)) || /\.(part\d+\.rar|r\d{2,3}|z\d{2}|\d{3})$/i.test(n);

const P = {
  pack: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8M7.5 5.5l9 5',
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10', files: 'M3 6.5h6l2 2.5h10v10.5H3z', tools: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM17 14v7M13.5 17.5h7', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', about: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5.5M12 7.6v.1',
  add: 'M4 6h5l2 2h9v11H4zM12 11v5M9.5 13.5h5', out: 'M4 15v5h16v-5M12 4v11M7.5 10.5 12 15l4.5-4.5', here: 'M12 3v9M8.5 8.5 12 12l3.5-3.5M4 12v8h16v-8', test: 'M12 3l8 3v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6', trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5', edit: 'M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5.5M12 7.6v.1', swap: 'M4 9h14l-4-4M20 15H6l4 4', bug: 'M12 8a4 4 0 0 0-4 4v3a4 4 0 0 0 8 0v-3a4 4 0 0 0-4-4M9 8.5 7.5 6M15 8.5 16.5 6M8 12H4M20 12h-4M8 16l-3 2M16 16l3 2',
  up: 'M12 20V5M6 11l6-6 6 6', refresh: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v4h-4', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 21 21', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', split: 'M12 3v5M12 8 5 14v6M12 8l7 6v6M12 8v12', join: 'M5 4v6l7 6 7-6V4M12 16v5', exe: 'M3 5h18v14H3zM3 9h18M10 12l4 2.5-4 2.5z', setup: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', hash: 'M9 4 7 20M17 4l-2 16M4 9h16M4 15h16', key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8M11 12l9-9M16 7l3 3', batch: 'M4 4h12v4H4zM4 10h12v4H4zM4 16h12v4H4zM20 6v12M18 16l2 2 2-2', down: 'M12 4v12M7 11l5 5 5-5M5 20h14', check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6 6 18', folder: 'M3 6.5h6l2 2.5h10v10.5H3z', file: 'M6 3h8l4 4v14H6zM14 3v4h4', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5v.1', video: 'M4 5h16v14H4zM10 9l5 3-5 3z', audio: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0', archive: 'M4 4h16v16H4zM12 4v2M12 8v2M12 12v2M10.5 15h3v3h-3z', drive: 'M3 13h18v6H3zM5.5 5h13L21 13H3zM17 16v.1', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', send: 'M21 4 3 11l6 2.5L18 7l-7 8v5l3-4 4 3z', note: 'M14 4v11a4 4 0 1 1-4-4M14 4c.5 3 2.5 4.5 5 4.5',
};
const icon = (k, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.file}"/></svg>`;
const KIND = { image: 'jpg jpeg png gif webp bmp svg ico tif tiff psd heic avif', video: 'mp4 mkv avi mov webm wmv flv m4v ts', audio: 'mp3 wav flac m4a ogg aac opus wma', exe: 'exe msi bat cmd com scr ps1 apk msix' };
const kindOf = (n) => { const e = ext(n); for (const k in KIND) if (KIND[k].split(' ').includes(e)) return k; return isArc(n) ? 'archive' : 'file'; };
const DANGER = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|vbe|js|jse|wsf|hta|lnk|reg|pif|cpl|jar|msix|appx)$/i;

// ───── رسائل ونوافذ ─────
let toastT; function toast(m, ms = 3200) { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }
const stack = [];
// نافذة حوار عامة: ترجع قيمة الزر، أو null عند الإلغاء
function dialog({ title, body, buttons, wide, onMount, cls = '' }) {
  return new Promise((resolve) => {
    const back = document.createElement('div'); back.className = 'modal ' + cls; const prev = document.activeElement;
    back.innerHTML = `<form class="box ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><h2>${title}</h2><div class="mbody">${body}</div><p class="ferr" role="alert"></p><div class="mfoot">${(buttons || []).map((b, i) => `<button type="${b.primary ? 'submit' : 'button'}" class="btn ${b.primary ? 'primary' : ''} ${b.cls || ''}" data-b="${i}">${b.label}</button>`).join('')}</div></form>`;
    const ctx = { el: back, err: (m) => { $('.ferr', back).textContent = m || ''; }, close: (v) => { const i = stack.indexOf(ctx); if (i >= 0) stack.splice(i, 1); back.remove(); if (prev && prev.focus) prev.focus(); resolve(v); } };
    const press = async (b) => { ctx.err(''); if (!b) return; const v = b.on ? await b.on(ctx) : b.value; if (v !== undefined) ctx.close(v); };
    back.addEventListener('submit', (e) => { e.preventDefault(); press((buttons || []).find((b) => b.primary)); });
    back.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b && b.type === 'button') press(buttons[+b.dataset.b]); });
    ctx.cancel = () => ctx.close(null); stack.push(ctx); document.body.append(back);
    if (onMount) onMount(back, ctx);
    const f = $('[autofocus]', back) || $('.btn.primary', back); if (f) f.focus();
  });
}
document.addEventListener('keydown', (e) => {
  const top = stack[stack.length - 1]; if (!top) return;
  if (e.key === 'Escape' && top.cancel) { e.preventDefault(); e.stopPropagation(); top.cancel(); }
  if (e.key === 'Tab') { const f = $$('button,input,select,textarea', top.el).filter((x) => !x.disabled && x.offsetParent); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
}, true);
const ask = (title, body, label, cls) => dialog({ title, body: `<p>${body}</p>`, buttons: [{ label: t('cancel'), value: null }, { label: label || t('ok'), primary: true, value: true, cls }] });
function showError(r, name) {
  if (!r || r.code === 'cancelled') return null;
  const msg = ERR[r.code] ? t(r.code) : t('failed'); const det = (r.detail || '').trim();
  const part = r.code === 'missingVolume' && det ? `<p class="mono">${esc(det)}</p>` : '';
  return dialog({ title: `${icon('x', 'bad')} ${t('failed')}`, body: `${name ? `<p class="mono">${esc(name)}</p>` : ''}<p>${msg}</p>${part}${det && !part ? `<details><summary>${t('details')}</summary><pre>${esc(det)}</pre></details>` : ''}`, buttons: [{ label: t('ok'), primary: true, value: true }] });
}

// ───── المهام الطويلة مع نافذة التقدم ─────
const running = new Map(); let seq = 0;
api.onProgress((p) => { const r = running.get(p.id); if (r) r(p); });
// total: حجم البيانات حتى نحسب السرعة والمتبقي
async function job(kind, params, { title, total = 0, quiet, note } = {}) {
  const id = `${Date.now()}-${++seq}`; const t0 = performance.now(); let ui = null, hist = [];
  const build = () => {
    const back = document.createElement('div'); back.className = 'modal job';
    back.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>${t('j_' + kind)}</h2><p class="mono jn">${esc(title || '')}</p>${note ? `<p class="dim">${note}</p>` : ''}<div class="pct ltr">0%</div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="mono dim cur">&nbsp;</p><div class="jstat"><span>${t('elapsed')} <b class="ltr e">0:00</b></span><span>${t('left')} <b class="ltr l">—</b></span><span>${t('speed')} <b class="ltr s">—</b></span></div><div class="mfoot"><button type="button" class="btn">${t('cancel')}</button></div></div>`;
    document.body.append(back); const c = { el: back, cancel: () => { api.cancel(id); $('.btn', back).disabled = true; } }; $('.btn', back).onclick = c.cancel; stack.push(c); $('.btn', back).focus(); return c;
  };
  let pct = 0;
  const paint = () => {
    if (!ui) return; const el = ui.el, s = (performance.now() - t0) / 1000;
    $('.pct', el).textContent = pct + '%'; $('.bar i', el).style.width = pct + '%'; $('.bar', el).setAttribute('aria-valuenow', pct); $('.e', el).textContent = dur(s);
    const a = hist[0], b = hist[hist.length - 1];
    if (a && b && b[0] - a[0] > 800 && b[1] > a[1]) { const rate = (b[1] - a[1]) / ((b[0] - a[0]) / 1000); $('.l', el).textContent = dur((100 - pct) / rate); if (total) $('.s', el).textContent = fmt(total * rate / 100) + '/s'; }
    if (pct >= 100) $('.cur', el).textContent = t('verifying');
  };
  running.set(id, (p) => { pct = p.pct; hist.push([performance.now(), pct]); while (hist.length > 2 && hist[hist.length - 1][0] - hist[0][0] > 12000) hist.shift(); if (ui && p.file) $('.cur', ui.el).textContent = p.file; paint(); });
  const show = quiet ? 0 : setTimeout(() => { ui = build(); paint(); }, 250); const tick = setInterval(paint, 1000);
  const r = await api.job(id, kind, params);
  clearTimeout(show); clearInterval(tick); running.delete(id);
  if (ui) { stack.splice(stack.indexOf(ui), 1); ui.el.remove(); }
  return r;
}

// ───── تدفقات مشتركة ─────
const inputPw = (id, ph = '', auto) => `<div class="inrow"><input type="password" id="${id}" autocomplete="off" spellcheck="false" dir="ltr" placeholder="${ph}" ${auto ? 'autofocus' : ''}><button type="button" class="btn sm" data-eye="${id}">${t('show')}</button></div>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-eye]'); if (b) { const i = document.getElementById(b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; } });
const base = (p) => p.split(/[\\/]/).pop();
const askPassword = (file, tryFn) => dialog({
  title: `${icon('lock', 'red')} ${t('passT')}`, body: `<p>${t('passB')}</p><p class="mono">${esc(base(file))}</p>${inputPw('pwAsk', '', true)}`,
  buttons: [{ label: t('cancel'), value: null }, { label: t('ok'), primary: true, on: async (c) => { const v = $('#pwAsk').value; if (!v) return; const r = await tryFn(v); if (r.ok) return r.value; if (r.code === 'password') { c.err(t('passWrong')); $('#pwAsk').select(); return; } c.err(t(r.code)); } }],
});
// فتح الأرشيف مع طلب كلمة السر إذا الأسماء مخفية
async function openArchive(file, o = {}) {
  let r = await api.open(file, o);
  if (!r.ok && r.code === 'password') { const i = await askPassword(file, (p) => api.open(file, { ...o, password: p })); return i || null; }
  if (!r.ok) { if (!o.noError) await showError(r, base(file)); return null; }
  return r.value;
}
async function ensureUnlocked(info) {
  if (!info.encrypted || info.unlocked) return true;
  const ok = await askPassword(info.file, (p) => api.password(info.file, p)); if (ok) info.unlocked = true; return !!ok;
}
async function doExtract(info, { dest, mode = 'smart', paths, strip, trash, openAfter, over, quietDone }) {
  if (!(await ensureUnlocked(info))) return null;
  const plan = await api.plan(info.file, dest, paths ? 'here' : mode, { paths, strip }); if (!plan.ok) { await showError(plan); return null; }
  let overwrite = over || 'rename';
  if (plan.value.conflicts.length && !over) {
    overwrite = await dialog({ title: t('confT'), body: `<p>${t('confB', num(plan.value.conflicts.length) + (plan.value.conflicts.length >= 200 ? '+' : ''))}</p><div class="mini">${plan.value.conflicts.slice(0, 6).map((x) => `<div class="mono">${esc(x)}</div>`).join('')}</div>`, buttons: [{ label: t('cancel'), value: null }, { label: t('skip'), value: 'skip' }, { label: t('overwrite'), value: 'overwrite' }, { label: t('keepBoth'), primary: true, value: 'rename' }] });
    if (!overwrite) return null;
  }
  const r = await job('extract', { file: info.file, dest: plan.value.dest, overwrite, paths, strip, trash }, { title: info.name, total: info.total });
  if (!r.ok) { if (r.code === 'password') info.unlocked = false; await showError(r, info.name); return null; }
  if (openAfter) api.show(plan.value.dest); if (!quietDone) toast(t('okExtract'));
  return plan.value.dest;
}
async function initCore() {
  S.info = await api.info(); S.lang = S.info.settings.lang; setLang(S.lang); themeUI(S.info.theme); api.onTheme(themeUI);
}
function setLang(l) { S.lang = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; }
function themeUI(r) { const h = document.documentElement; S.theme = r; h.dataset.theme = r.key; h.classList.toggle('glass-on', r.glassOn); h.toggleAttribute('data-light', r.light); }
window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => e.preventDefault());

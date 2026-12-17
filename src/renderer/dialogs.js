'use strict';
// نوافذ الضغط والفك والأدوات
const opt = (v, l, cur, dis) => `<option value="${v}" ${v === cur ? 'selected' : ''} ${dis ? 'disabled' : ''}>${l}</option>`;
const field = (l, c, hint) => `<div class="field"><label>${l}</label>${c}${hint ? `<small>${hint}</small>` : ''}</div>`;
const check = (id, l, on) => `<label class="check"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${l}</span></label>`;
const pathRow = (id, v = '', btn = 'browse') => `<div class="inrow"><input type="text" id="${id}" dir="ltr" spellcheck="false" value="${esc(v)}"><button type="button" class="btn" data-pick="${id}">${t(btn)}</button></div>`;
const MB = 1048576;
const VOLS = [[0, 'noVol'], [10, 'v10'], [25, 'v25'], [100, '100 MB'], [500, '500 MB'], [1024, '1 GB'], [2000, 'v2000'], [4095, 'v4095'], [4480, 'v4480']];
const volSelect = (none) => `<div class="inrow"><select id="vol">${VOLS.filter((v) => none || v[0]).map(([v, l]) => opt(String(v), T[l] ? t(l) : '\u200e' + l, none ? '0' : '100')).join('')}${opt('c', t('custom'))}</select><input type="number" id="volN" min="0.1" step="any" value="50" hidden dir="ltr"><select id="volU" hidden><option value="${MB}">MB</option><option value="1024">KB</option><option value="${MB * 1024}">GB</option></select></div>`;
const volMount = (el, cb) => { const u = () => { const c = $('#vol', el).value === 'c'; $('#volN', el).hidden = $('#volU', el).hidden = !c; if (cb) cb(volBytes(el)); }; for (const i of ['vol', 'volN', 'volU']) $('#' + i, el).addEventListener('input', u); u(); };
const volBytes = (el) => ($('#vol', el).value === 'c' ? Math.floor((+$('#volN', el).value || 0) * +$('#volU', el).value) : +$('#vol', el).value * MB);
const pickInto = (el, id, o, after) => { $(`[data-pick=${id}]`, el).addEventListener('click', async () => { const r = await api.pick(typeof o === 'function' ? o() : o); if (r[0]) { $('#' + id, el).value = r[0]; if (after) after(r[0]); } }); };
const EXTS = { zip: '.zip', '7z': '.7z', rar: '.rar', exe: '.exe', tar: '.tar', 'tar.gz': '.tar.gz', 'tar.xz': '.tar.xz', 'tar.bz2': '.tar.bz2', wim: '.wim' };
const fmtOptions = (cur) => [['zip', 'ZIP'], ['7z', '7z'], ['rar', S.info.hasRar ? 'RAR' : `RAR (${t('needRar')})`, !S.info.hasRar], ['exe', 'EXE'], ['tar', 'TAR'], ['tar.gz', 'TAR.GZ'], ['tar.xz', 'TAR.XZ'], ['tar.bz2', 'TAR.BZ2'], ['wim', 'WIM']].map(([v, l, d]) => opt(v, l, cur, d)).join('');
const lvlOptions = (cur) => ['store', 'fastest', 'fast', 'normal', 'max', 'ultra'].map((v) => opt(v, t(v), cur)).join('');

async function pickSources(folder) { return api.pick({ folder, multi: true }); }

// ───── نافذة الضغط ─────
async function compressDialog(sources, preset = {}) {
  if (!sources || !sources.length) return null;
  const st = S.info.settings; let fm = preset.format || (st.format === 'rar' && !S.info.hasRar ? 'zip' : st.format) || 'zip'; if (!EXTS[fm]) fm = 'zip';
  const sug = await api.suggest(sources, EXTS[fm]); let total = 0;
  const res = await dialog({
    title: `${icon('add', 'red')} ${t(fm === 'exe' ? 'sfx' : 'compress')}`, wide: true,
    body: `<div class="srcs"><b>${t('willPack')}</b> <span id="srcSum">${num(sources.length)} ${t('items')}</span><div class="mono dim clip">${esc(sources.slice(0, 4).map(base).join('، '))}${sources.length > 4 ? ' …' : ''}</div></div>
    <div class="cols">${field(t('archName'), `<div class="inrow"><input type="text" id="nm" dir="auto" autofocus value="${esc(sug.name)}"><span class="suffix ltr" id="sfxl">${EXTS[fm]}</span></div>`)}${field(t('format'), `<select id="fm">${fmtOptions(fm)}</select>`)}</div>
    ${field(t('saveIn'), pathRow('dir', sug.dir))}
    <div class="cols">${field(t('level'), `<select id="lv">${lvlOptions(st.level)}</select>`)}<div id="volBox">${field(t('volumes'), volSelect(true))}</div></div>
    <div id="pwBox"><div class="cols">${field(t('password'), inputPw('pw1', t('passOpt')))}${field(t('password2'), inputPw('pw2'))}</div><div id="encBox">${check('enc', t('encNames'), true)}</div></div>
    <p class="note" id="fnote" hidden></p>
    <details><summary>${t('more')}</summary><div class="stackv">${check('tst', t('optTest'), st.testAfter)}${check('trh', t('optTrash'))}${sources.length > 1 ? check('each', t('optEach')) : ''}<div class="cols">${field(t('exclude'), `<input type="text" id="exc" dir="ltr" placeholder="${esc(t('excludeP'))}">`)}${field(t('threads'), `<select id="thr">${opt('', t('auto'), '')}${[1, 2, 4, 8, 16].map((n) => opt(String(n), n)).join('')}</select>`)}</div></div></details>`,
    onMount(el) {
      const sync = () => {
        fm = $('#fm', el).value; $('#sfxl', el).textContent = EXTS[fm]; $('#pwBox', el).hidden = !['zip', '7z', 'rar', 'exe'].includes(fm); $('#encBox', el).hidden = fm === 'zip'; $('#volBox', el).hidden = fm === 'exe' || fm === 'wim'; $('#lv', el).disabled = fm === 'tar' || fm === 'wim';
        const n = $('#fnote', el); n.hidden = fm !== 'exe' && fm !== 'rar'; n.textContent = fm === 'exe' ? t('exeNote') : t('rarNote');
      };
      $('#fm', el).addEventListener('change', sync); sync(); volMount(el); pickInto(el, 'dir', () => ({ folder: true, dir: $('#dir', el).value }));
      api.measure(sources).then((r) => { if (r.ok) { total = r.value.size; const s = $('#srcSum', el); if (s) s.innerHTML = `${num(r.value.files)} ${t('filesN')} · ${ltr(fmt(total))}`; } });
    },
    buttons: [{ label: t('cancel'), value: null }, { label: t('startPack'), primary: true, on: async (c) => {
      const el = c.el, name = $('#nm', el).value.trim(), dir = $('#dir', el).value.trim(); const hasPw = !$('#pwBox', el).hidden; const password = hasPw ? $('#pw1', el).value : '';
      if (!name || /[\\/:*?"<>|]/.test(name)) return c.err(t('badName')); if (!dir) return c.err(t('ENOENT'));
      if (hasPw && password !== $('#pw2', el).value) return c.err(t('passDiff')); if (password.includes('"')) return c.err(t('quotePassword')); if (password && fm === 'zip' && !/^[\x20-\x7e]+$/.test(password)) return c.err(t('zipPassword'));
      const volume = $('#volBox', el).hidden ? 0 : volBytes(el); if ($('#vol', el).value === 'c' && !$('#volBox', el).hidden && volume < 65536) return c.err(t('badSize'));
      return { name, dir, each: $('#each', el) && $('#each', el).checked, test: $('#tst', el).checked, trash: $('#trh', el).checked, opts: { format: fm, level: $('#lv', el).value, volume, password, encryptNames: $('#enc', el).checked && fm !== 'zip', exclude: $('#exc', el).value.split(/[;,،]/).map((x) => x.trim()).filter(Boolean), threads: +$('#thr', el).value || 0 } };
    } }],
  });
  if (!res) return null;
  if (!preset.format) Object.assign(st, { format: res.opts.format, level: res.opts.level, testAfter: res.test }); api.save({ format: st.format, level: st.level, testAfter: st.testAfter });
  const list = res.each ? sources.map((s) => ({ src: [s], name: base(s) })) : [{ src: sources, name: res.name }]; let last = null, ok = 0;
  for (const [i, it] of list.entries()) {
    const out = await api.join(res.dir, it.name + EXTS[res.opts.format]); const p = { out, sources: it.src, opts: res.opts, test: res.test, trash: res.trash, unique: res.each };
    const o = { title: it.name + EXTS[res.opts.format] + (list.length > 1 ? `  (${i + 1}/${list.length})` : ''), total: list.length > 1 ? 0 : total };
    let r = await job('create', p, o);
    if (!r.ok && r.code === 'outExists') { if (!(await ask(t('existsT'), `${t('existsB')}<br><span class="mono">${esc(base(out))}</span>`, t('overwrite')))) continue; p.opts = { ...p.opts, replace: true }; r = await job('create', p, o); }
    if (!r.ok) { if (r.code === 'cancelled') break; await showError(r, it.name); if (['zipPassword', 'diskFull', 'noRar'].includes(r.code)) break; continue; }
    last = r.value; ok++;
  }
  if (last) await doneDialog(t('okCreate'), last, list.length > 1 ? null : total, list.length > 1 ? t('okMany', ok, list.length) : '');
  return last;
}
// خلاصة بعد الانتهاء
function doneDialog(title, r, total, extra = '') {
  const pct = total > 0 ? Math.max(0, Math.round((1 - r.size / total) * 100)) : 0;
  return dialog({ title: `${icon('check', 'good')} ${title}`, body: `<p class="mono">${esc(base(r.file))}</p><div class="facts"><span><b class="ltr">${fmt(r.size)}</b>${t('size')}</span>${r.volumes > 1 ? `<span><b>${r.volumes}</b>${t('parts')}</span>` : ''}${pct ? `<span><b class="ltr">${pct}%</b>${t('saved')}</span>` : ''}</div>${extra ? `<p>${extra}</p>` : ''}`, buttons: [{ label: t('openFolder'), on: () => { api.show(r.file); return true; } }, { label: t('ok'), primary: true, value: true }] });
}

// ───── نافذة الفك ─────
async function extractDialog(infos, sel) {
  const one = infos.length === 1 ? infos[0] : null, st = S.info.settings; const dir = (await api.pathInfo(infos[0].file)).dir;
  const hasSel = sel && sel.paths.length;
  const r = await dialog({
    title: `${icon('out', 'red')} ${t('extractT')}`,
    body: `<p class="mono clip">${one ? esc(one.name) : num(infos.length) + ' ' + t('filesN')}</p>${field(t('dest'), pathRow('dst', dir))}
    ${hasSel ? field(t('what'), `<select id="wh">${opt('sel', `${t('onlySel')} (${num(sel.paths.length)})`, 'sel')}${opt('all', t('everything'))}</select>`) : ''}
    <div id="mdBox">${field(t('folderMode'), `<select id="md">${opt('smart', t('subSmart'), st.subMode || 'smart')}${opt('sub', t('subAlways'), st.subMode)}${opt('here', t('subNever'), st.subMode)}</select>`)}</div>
    ${check('opn', t('openAfter'), st.openAfter)}${check('tra', t('trashArc'))}`,
    onMount(el) { pickInto(el, 'dst', () => ({ folder: true, dir: $('#dst', el).value })); const w = $('#wh', el); if (w) { const f = () => { $('#mdBox', el).hidden = w.value === 'sel'; $('#tra', el).disabled = w.value === 'sel'; if (w.value === 'sel') $('#tra', el).checked = false; }; w.onchange = f; f(); } },
    buttons: [{ label: t('cancel'), value: null }, { label: t('startX'), primary: true, on: (c) => { const dest = $('#dst', c.el).value.trim(); if (!dest) return c.err(t('ENOENT')); return { dest, mode: $('#md', c.el).value, openAfter: $('#opn', c.el).checked, trash: $('#tra', c.el).checked, sel: $('#wh', c.el) && $('#wh', c.el).value === 'sel' }; } }],
  });
  if (!r) return; st.openAfter = r.openAfter; st.subMode = r.mode; api.save({ openAfter: r.openAfter, subMode: r.mode });
  return extractAll(infos, r, r.sel ? sel : null);
}
async function extractAll(infos, r, sel) {
  let ok = 0, last = null;
  for (const i of infos) { const d = await doExtract(i, { ...r, mode: infos.length > 1 && r.mode === 'here' ? 'here' : r.mode, openAfter: false, quietDone: true, ...(sel || {}) }); if (d) { ok++; last = d; } }
  if (ok) { toast(infos.length > 1 ? t('okMany', ok, infos.length) : t('okExtract')); if (r.openAfter) api.show(infos.length > 1 ? r.dest : last); }
  return last;
}
async function openMany(files) { const out = []; const seen = new Set(); for (const f of files) { const i = await openArchive(f, { silent: files.length > 1 }); if (i && !seen.has(i.file)) { seen.add(i.file); out.push(i); } } return out; }

async function testArchive(info) { if (!(await ensureUnlocked(info))) return; const r = await job('test', { file: info.file }, { title: info.name, total: info.total }); if (!r.ok) return showError(r, info.name); return dialog({ title: `${icon('check', 'good')} ${t('done')}`, body: `<p class="mono">${esc(info.name)}</p><p>${t('okTest')}</p>`, buttons: [{ label: t('ok'), primary: true, value: 1 }] }); }
async function scanFile(file) { const r = await job('scan', { file }, { title: base(file) }); if (!r.ok) return showError(r, base(file)); return dialog({ title: r.value.clean ? `${icon('check', 'good')} ${t('done')}` : `${icon('bug', 'bad')} ${t('scan')}`, body: `<p class="mono">${esc(base(file))}</p><p>${r.value.clean ? t('clean') : t('threat')}</p>${(r.value.threats || []).map((x) => `<p class="mono">${esc(x)}</p>`).join('')}`, buttons: [{ label: t('ok'), primary: true, value: 1 }] }); }
function infoDialog(i) {
  const save = i.total ? Math.max(0, Math.round((1 - i.physical / i.total) * 100)) : 0;
  const rows = [['i_type', ltr(esc(i.type))], ['i_files', num(i.files)], ['i_dirs', num(i.dirs)], ['i_total', ltr(fmt(i.total))], ['i_phys', ltr(fmt(i.physical))], ['i_ratio', ltr(save + '%')], i.method && ['i_method', ltr(esc(i.method))], i.volumes > 1 && ['i_vol', i.volumes], ['i_enc', t(i.encrypted ? 'yes' : 'no')], i.comment && ['i_comment', esc(i.comment)]].filter(Boolean);
  return dialog({ title: `${icon('info', 'red')} ${t('tInfo')}`, body: `<p class="mono">${esc(i.name)}</p><dl class="kv">${rows.map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join('')}</dl>`, buttons: [{ label: t('close'), primary: true, value: 1 }] });
}

// ───── الأدوات ─────
const Tools = {
  async split(file) {
    if (!file) file = (await api.pick({}))[0]; if (!file) return; const s = (await api.stat([file])).value[0]; if (!s || s.dir) return;
    const r = await dialog({ title: `${icon('split', 'red')} ${t('split')}`, body: `<p class="mono clip">${esc(s.name)} · ${ltr(fmt(s.size))}</p>${field(t('partSize'), volSelect(false), `<span id="cnt"></span>`)}${field(t('saveIn'), pathRow('dir', s.parent))}`,
      onMount(el) { volMount(el, (b) => { $('#cnt', el).textContent = b > 0 ? t('willMake', num(Math.ceil(s.size / b))) : ''; }); pickInto(el, 'dir', { folder: true }); },
      buttons: [{ label: t('cancel'), value: null }, { label: t('start'), primary: true, on: (c) => { const size = volBytes(c.el); if (size < 1024) return c.err(t('badSize')); if (size >= s.size) return c.err(t('smallFile')); if (s.size / size > 999) return c.err(t('tooManyParts')); return { size, dir: $('#dir', c.el).value }; } }] });
    if (!r) return; const j = await job('split', { file, ...r }, { title: s.name, total: s.size }); return j.ok ? doneDialog(t('okSplit'), j.value) : showError(j, s.name);
  },
  async join(file) {
    if (!file) file = (await api.pick({ filters: [{ name: '.001', extensions: ['001'] }, { name: '*', extensions: ['*'] }] }))[0]; if (!file) return;
    const pi = await api.pathInfo(file); if (!/\.\d{3}$/.test(pi.name)) return showError({ code: 'notParts' }, pi.name);
    const out = await api.join(pi.dir, pi.name.slice(0, -4)); const p = { file, out }; let j = await job('join', p, { title: base(out) });
    if (!j.ok && j.code === 'outExists') { if (!(await ask(t('existsT'), `${t('existsB')}<br><span class="mono">${esc(base(out))}</span>`, t('overwrite')))) return; j = await job('join', { ...p, replace: true }, { title: base(out) }); }
    return j.ok ? doneDialog(t('okJoin'), j.value) : showError(j, pi.name);
  },
  async sfx() { const s = await pickSources(true); if (s.length) return compressDialog(s, { format: 'exe' }); },
  async convert(files) {
    if (!files) files = await api.pick({ multi: true }); if (!files.length) return; const infos = await openMany(files); if (!infos.length) return;
    const dir = (await api.pathInfo(infos[0].file)).dir;
    const r = await dialog({ title: `${icon('swap', 'red')} ${t('convert')}`, body: `<p class="mono clip">${infos.map((i) => esc(i.name)).join('، ')}</p><div class="cols">${field(t('target'), `<select id="fm">${fmtOptions(/^zip$/i.test(infos[0].type) ? '7z' : 'zip')}</select>`)}${field(t('level'), `<select id="lv">${lvlOptions('normal')}</select>`)}</div><div id="pwBox">${field(t('password'), inputPw('pw1', t('passOpt')))}</div>${field(t('saveIn'), pathRow('dir', dir))}`,
      onMount(el) { pickInto(el, 'dir', { folder: true }); const f = () => { $('#pwBox', el).hidden = !['zip', '7z', 'rar', 'exe'].includes($('#fm', el).value); }; $('#fm', el).onchange = f; f(); },
      buttons: [{ label: t('cancel'), value: null }, { label: t('start'), primary: true, on: (c) => { const format = $('#fm', c.el).value, password = $('#pwBox', c.el).hidden ? '' : $('#pw1', c.el).value; if (password && format === 'zip' && !/^[\x20-\x7e]+$/.test(password)) return c.err(t('zipPassword')); return { dir: $('#dir', c.el).value, opts: { format, level: $('#lv', c.el).value, password } }; } }] });
    if (!r) return; let last, ok = 0;
    for (const i of infos) { if (!(await ensureUnlocked(i))) continue; const pi = await api.pathInfo(i.file); const j = await job('convert', { file: i.file, out: await api.join(r.dir, pi.base + EXTS[r.opts.format]), opts: r.opts, unique: true }, { title: i.name, total: i.total }); if (j.ok) { last = j.value; ok++; } else { await showError(j, i.name); if (j.code === 'cancelled') break; } }
    if (last) return doneDialog(t('okConvert'), last, 0, infos.length > 1 ? t('okMany', ok, infos.length) : '');
  },
  async batch(files) { if (!files) files = await api.pick({ multi: true }); if (!files.length) return; const i = await openMany(files); if (i.length) return extractDialog(i); },
  async setup() {
    const folder = (await api.pick({ folder: true }))[0]; if (!folder) return; const ls = await api.ls(folder); if (!ls.ok) return showError(ls);
    const progs = ls.value.entries.filter((e) => !e.dir && /\.(exe|msi|bat|cmd)$/i.test(e.name)).sort((a, b) => /setup|install/i.test(b.name) - /setup|install/i.test(a.name)); if (!progs.length) return dialog({ title: t('setup'), body: `<p>${t('noExe')}</p>`, buttons: [{ label: t('ok'), primary: true, value: 1 }] });
    const pi = await api.pathInfo(folder); const nm = base(folder);
    const r = await dialog({ title: `${icon('setup', 'red')} ${t('setup')}`, wide: true, body: `<p class="dim">${t('setupHelp')}</p><div class="cols">${field(t('progExe'), `<select id="run" dir="ltr">${progs.map((p) => opt(esc(p.name), esc(p.name))).join('')}</select>`)}${field(t('progArgs'), '<input type="text" id="args" dir="ltr">')}</div><div class="cols">${field(t('progTitle'), `<input type="text" id="ttl" value="${esc(nm)}">`)}${field(t('progAsk'), '<input type="text" id="ask">')}</div>${field(t('progIcon'), pathRow('ico'))}<div class="cols">${field(t('archName'), `<div class="inrow"><input type="text" id="nm" value="${esc(nm)} Setup"><span class="suffix ltr">.exe</span></div>`)}${field(t('level'), `<select id="lv">${lvlOptions('normal')}</select>`)}</div>${field(t('saveIn'), pathRow('dir', pi.dir))}<p class="note">${t('exeNote')}</p>`,
      onMount(el) { pickInto(el, 'ico', { filters: [{ name: 'ICO', extensions: ['ico'] }] }); pickInto(el, 'dir', { folder: true }); },
      buttons: [{ label: t('cancel'), value: null }, { label: t('start'), primary: true, on: async (c) => { const g = (i) => $('#' + i, c.el).value.trim(); if (!g('nm') || /[\\/:*?"<>|]/.test(g('nm'))) return c.err(t('badName')); return { out: await api.join(g('dir'), g('nm') + '.exe'), opts: { run: g('run'), args: g('args'), title: g('ttl'), prompt: g('ask'), icon: g('ico'), level: g('lv') } }; } }] });
    if (!r) return; const p = { out: r.out, folder, opts: r.opts }; let j = await job('setup', p, { title: base(r.out) });
    if (!j.ok && j.code === 'outExists') { if (!(await ask(t('existsT'), t('existsB'), t('overwrite')))) return; p.opts.replace = true; j = await job('setup', p, { title: base(r.out) }); }
    return j.ok ? doneDialog(t('okSetup'), j.value) : showError(j, base(r.out));
  },
  async hash(file) {
    if (!file) file = (await api.pick({}))[0]; if (!file) return; const j = await job('hash', { file }, { title: base(file) }); if (!j.ok) return showError(j, base(file)); const v = j.value;
    return dialog({ title: `${icon('hash', 'red')} ${t('hash')}`, wide: true, body: `<p class="mono clip">${esc(base(file))} · ${ltr(fmt(v.size))}</p>${['crc32', 'md5', 'sha1', 'sha256', 'sha512'].map((k) => `<div class="hrow"><b>${k.toUpperCase()}</b><code>${v[k]}</code><button type="button" class="btn sm" data-copy="${v[k]}">${t('copy')}</button></div>`).join('')}${field(t('compare'), '<input type="text" id="cmp" dir="ltr" spellcheck="false">')}<p id="cmpR" role="status"></p>`,
      onMount(el) { $('#cmp', el).oninput = (e) => { const x = e.target.value.trim().toLowerCase().replace(/^\w+:/, ''); const ok = ['crc32', 'md5', 'sha1', 'sha256', 'sha512'].some((k) => v[k].toLowerCase() === x); const r = $('#cmpR', el); r.textContent = x ? t(ok ? 'match' : 'noMatchH') : ''; r.className = ok ? 'good' : 'bad'; }; },
      buttons: [{ label: t('close'), primary: true, value: 1 }] });
  },
  passgen() {
    const gen = (n, sym) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789' + (sym ? '!@#$%*-_=+?' : ''); const lim = 256 - (256 % a.length); let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(64))) if (b < lim && s.length < n) s += a[b % a.length]; return s; };
    return dialog({ title: `${icon('key', 'red')} ${t('passgen')}`, body: `<code class="bigpw" id="gp"></code><div class="cols">${field(t('length'), '<input type="number" id="gl" min="6" max="64" value="16" dir="ltr">')}<div class="field">${check('gs', t('symbols'), true)}</div></div>`,
      onMount(el, c) { c.make = () => { $('#gp', el).textContent = gen(Math.min(64, Math.max(6, +$('#gl', el).value || 16)), $('#gs', el).checked); }; $('#gl', el).oninput = $('#gs', el).onchange = c.make; c.make(); },
      buttons: [{ label: t('close'), value: null }, { label: t('again'), on: (c) => { c.make(); } }, { label: t('copy'), primary: true, on: (c) => { api.copy($('#gp', c.el).textContent); toast(t('copied')); } }] });
  },
  async scan(file) { if (!file) file = (await api.pick({}))[0]; if (file) return scanFile(file); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) { api.copy(b.dataset.copy); toast(t('copied')); } });

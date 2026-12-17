// IBRA ZIP — محرك الضغط: غلاف حول 7-Zip (وWinRAR إذا منصب، لإنشاء RAR فقط)
// برمجة وتطوير ابراهيم الخزرجي — IBRAPROGRAM
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');

const IS_WIN = process.platform === 'win32';
const COMMON = ['-scsUTF-8', '-sccUTF-8', '-y'];

class EngineError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail || ''; }
}

// ───── مكان المحرك ─────
function engineDir() {
  if (process.env.IBRA_ENGINE_DIR) return process.env.IBRA_ENGINE_DIR;
  const packed = process.resourcesPath && path.join(process.resourcesPath, 'engine');
  if (packed && fs.existsSync(path.join(packed, '7z.exe'))) return packed;
  return path.join(__dirname, '..', 'engine', 'win');
}
const bin = () => process.env.IBRA_7Z || path.join(engineDir(), '7z.exe');

let rarPath;
function findRar() {
  if (rarPath !== undefined) return rarPath;
  rarPath = null;
  if (IS_WIN) {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432]) {
      const p = base && path.join(base, 'WinRAR', 'Rar.exe');
      if (p && fs.existsSync(p)) { rarPath = p; break; }
    }
  }
  return rarPath;
}

// ───── ملفات مؤقتة ─────
function tmpFile(ext) { return path.join(os.tmpdir(), `ibrazip-${crypto.randomBytes(8).toString('hex')}${ext || ''}`); }
async function withList(lines, fn) {
  const f = tmpFile('.lst');
  await fsp.writeFile(f, lines.join('\n') + '\n', 'utf8');
  try { return await fn('@' + f); } finally { fsp.rm(f, { force: true }).catch(() => {}); }
}

// ───── تفسير الأخطاء ─────
function classify(text, code) {
  const t = text || '';
  if (/Missing volume/i.test(t)) return new EngineError('missingVolume', (/Missing volume\s*:\s*(.+)/i.exec(t) || [])[1]);
  if (/Wrong password|password is incorrect|incorrect password|Can(no| no)t open encrypted archive|Enter password/i.test(t)) return new EngineError('password', t);
  if (/not enough space|no space left|disk full|0x80070070/i.test(t)) return new EngineError('diskFull', t);
  if (/Duplicate filename on disk/i.test(t)) return new EngineError('duplicate', t);
  if (/Access is denied|Permission denied|errno=13/i.test(t)) return new EngineError('access', t);
  if (/being used by another process/i.test(t)) return new EngineError('inUse', t);
  if (/Unsupported Method/i.test(t)) return new EngineError('unsupported', t);
  if (/Unexpected end of (archive|data)/i.test(t)) return new EngineError('truncated', t);
  if (/CRC Failed|Data Error|Headers Error|checksum error/i.test(t)) return new EngineError('corrupt', t);
  if (/Can(no| no)t open the file as|is not (supported )?archive|Cannot open the file/i.test(t)) return new EngineError('notArchive', t);
  if (/can't allocate|not enough memory/i.test(t) || code === 8) return new EngineError('memory', t);
  return new EngineError('failed', t);
}

// ───── تشغيل عملية مع تقدم وإلغاء ─────
// ctl: { cancelled, procs:Set }  — cancel(ctl) يوقف كل العمليات
function newCtl() { return { cancelled: false, procs: new Set() }; }
function cancel(ctl) { ctl.cancelled = true; for (const p of ctl.procs) { try { p.kill('SIGKILL'); } catch { } } }

function makeProgress(onProgress) {
  let last = -1;
  return (chunk) => {
    if (!onProgress) return;
    const parts = chunk.split(/[\r\n\b]+/);
    for (const s of parts) {
      const m = /^\s*(\d{1,3})%(?:\s+\d+)?(?:\s+[-+TUDR=.]\s+(.+?))?\s*$/.exec(s);
      if (!m) continue;
      const pct = Math.min(100, Number(m[1]));
      if (pct !== last || m[2]) { last = pct; onProgress({ pct, file: m[2] ? m[2].replace(/\\/g, '/') : undefined }); }
    }
  };
}

function track(ctl, p) { if (ctl) { ctl.procs.add(p); p.on('close', () => ctl.procs.delete(p)); } return p; }

function run(args, { ctl, onProgress, cwd, exe, okCodes = [0], binary = false, maxBytes = 0 } = {}) {
  return new Promise((resolve, reject) => {
    if (ctl && ctl.cancelled) return reject(new EngineError('cancelled'));
    const p = track(ctl, (exe ? (a, o) => spawn(exe, a, o) : start)(args, { windowsHide: true, cwd, stdio: ['ignore', 'pipe', 'pipe'] }));
    const out = []; let outLen = 0; let err = ''; let tooBig = false;
    const prog = makeProgress(onProgress);
    p.stdout.on('data', (d) => {
      if (onProgress) prog(d.toString('utf8'));
      outLen += d.length;
      if (maxBytes && outLen > maxBytes) { tooBig = true; try { p.kill('SIGKILL'); } catch { } return; }
      out.push(d);
    });
    p.stderr.on('data', (d) => { const s = d.toString('utf8'); prog(s); if (err.length < 200000) err += s; });
    p.on('error', (e) => reject(new EngineError('engineMissing', e.message)));
    p.on('close', (code) => {
      if (ctl && ctl.cancelled) return reject(new EngineError('cancelled'));
      if (tooBig) return reject(new EngineError('tooBig'));
      const buf = Buffer.concat(out);
      const stdout = binary ? buf : buf.toString('utf8');
      if (okCodes.includes(code)) return resolve({ code, stdout, stderr: err });
      const e = classify(err + '\n' + (binary ? '' : stdout.slice(-20000)), code);
      e.exit = code; reject(e);
    });
  });
}

// عمليتين مربوطات: الأولى تطلع على stdout والثانية تقرا من stdin (لـ tar.gz وأخواتها)
function pipe(argsA, argsB, { ctl, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (ctl && ctl.cancelled) return reject(new EngineError('cancelled'));
    const a = track(ctl, start(argsA, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    const b = track(ctl, start(argsB, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }));
    let errA = '', errB = '', codeA = null, codeB = null; const out = [];
    const prog = makeProgress(onProgress);
    a.stdout.pipe(b.stdin); b.stdin.on('error', () => {}); a.stdout.on('error', () => {});
    a.stderr.on('data', (d) => { const s = d.toString('utf8'); prog(s); if (errA.length < 200000) errA += s; });
    b.stderr.on('data', (d) => { if (errB.length < 200000) errB += d.toString('utf8'); });
    b.stdout.on('data', (d) => out.push(d));
    a.on('error', (e) => reject(new EngineError('engineMissing', e.message)));
    b.on('error', (e) => reject(new EngineError('engineMissing', e.message)));
    const done = () => {
      if (codeA === null || codeB === null) return;
      if (ctl && ctl.cancelled) return reject(new EngineError('cancelled'));
      const stdout = Buffer.concat(out).toString('utf8');
      if (codeB !== 0) return reject(classify(errB + '\n' + errA + '\n' + stdout.slice(-20000), codeB));
      if (codeA !== 0) return reject(classify(errA, codeA));
      resolve({ stdout, stderr: errA + errB });
    };
    a.on('close', (c) => { codeA = c; done(); });
    b.on('close', (c) => { codeB = c; try { if (codeA === null) a.kill('SIGKILL'); } catch { } done(); });
  });
}

// ───── أنواع الملفات ─────
const ARCHIVE_EXT = ['zip', 'zipx', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'tbz', 'xz', 'txz', 'zst', 'tzst', 'lzma', 'z', 'taz', 'cab', 'iso', 'img', 'udf', 'arj', 'lzh', 'lha', 'ar', 'deb', 'rpm', 'cpio', 'wim', 'swm', 'esd', 'dmg', 'hfs', 'vhd', 'vhdx', 'vmdk', 'vdi', 'qcow2', 'msi', 'msp', 'msix', 'appx', 'jar', 'apk', 'xapk', 'apks', 'ipa', 'epub', 'xpi', 'crx', 'chm', 'squashfs', 'xar', 'pkg', 'nupkg', 'cbz', 'cbr', 'cb7', 'whl'];
const extOf = (p) => (/\.([^.\\/]+)$/.exec(p) || ['', ''])[1].toLowerCase();
const isVolumeName = (p) => /\.(part\d+\.rar|r\d{2,3}|z\d{2}|\d{3})$/i.test(p);
const looksArchive = (p) => ARCHIVE_EXT.includes(extOf(p)) || isVolumeName(p);

// من أي بارت نروح لأول بارت
function firstVolume(p) {
  const dir = path.dirname(p), name = path.basename(p);
  const list = () => { try { return fs.readdirSync(dir); } catch { return []; } };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let m;
  if ((m = /^(.*)\.part(\d+)\.(rar|exe)$/i.exec(name))) {
    const re = new RegExp('^' + esc(m[1]) + '\\.part0*1\\.(rar|exe)$', 'i');
    const f = list().find((x) => re.test(x)); return f ? path.join(dir, f) : p;
  }
  if ((m = /^(.*)\.r\d{2,3}$/i.exec(name))) { const f = list().find((x) => x.toLowerCase() === (m[1] + '.rar').toLowerCase()); return f ? path.join(dir, f) : p; }
  if ((m = /^(.*)\.z\d{2}$/i.exec(name))) { const f = list().find((x) => x.toLowerCase() === (m[1] + '.zip').toLowerCase()); return f ? path.join(dir, f) : p; }
  if ((m = /^(.*)\.(\d{3})$/.exec(name))) { const f = path.join(dir, m[1] + '.001'); return fs.existsSync(f) ? f : p; }
  return p;
}
// كل بارتات الأرشيف (للحذف بعد الفك وحساب الحجم)
function volumesOf(p) {
  const first = firstVolume(p), dir = path.dirname(first), name = path.basename(first);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let re = null, m;
  if ((m = /^(.*)\.part\d+\.(rar|exe)$/i.exec(name))) re = new RegExp('^' + esc(m[1]) + '\\.part\\d+\\.(rar|exe)$', 'i');
  else if ((m = /^(.*)\.(\d{3})$/.exec(name))) re = new RegExp('^' + esc(m[1]) + '\\.\\d{3}$', 'i');
  else if ((m = /^(.*)\.rar$/i.exec(name))) re = new RegExp('^' + esc(m[1]) + '\\.(rar|r\\d{2,3})$', 'i');
  else if ((m = /^(.*)\.zip$/i.exec(name))) re = new RegExp('^' + esc(m[1]) + '\\.(zip|z\\d{2})$', 'i');
  if (!re) return [first];
  try { return fs.readdirSync(dir).filter((x) => re.test(x)).sort().map((x) => path.join(dir, x)); } catch { return [first]; }
}
// اسم المجلد المقترح للفك
function baseName(p) {
  let n = path.basename(p);
  n = n.replace(/\.part\d+\.(rar|exe)$/i, '').replace(/\.\d{3}$/, '');
  n = n.replace(/\.(tar\.(gz|bz2|xz|zst|lzma|z)|[a-z0-9]{1,8})$/i, '');
  return n.replace(/[. ]+$/, '') || 'archive';
}

// ───── قراءة المحتوى ─────
function parseSlt(text) {
  const lines = text.split(/\r?\n/);
  const info = {}; const entries = []; let cur = null; let body = false;
  for (const line of lines) {
    if (!body) {
      if (line === '----------') { body = true; continue; }
      const m = /^([A-Za-z][A-Za-z \-]*) = (.*)$/.exec(line);
      if (m) { if (m[1] === 'Type') (info.types = info.types || []).push(m[2]); else if (!(m[1] in info)) info[m[1]] = m[2]; }
      continue;
    }
    const i = line.indexOf(' = ');
    const key = i > 0 ? line.slice(0, i) : line.endsWith(' =') ? line.slice(0, -2) : null;
    const val = i > 0 ? line.slice(i + 3) : '';
    if (key === 'Path') { if (cur) entries.push(cur); cur = { p: val }; } else if (cur && key) cur[key] = val;
  }
  if (cur) entries.push(cur);
  return {
    info,
    entries: entries.map((e) => {
      const dir = e.Folder === '+' || /^D/.test(e.Attributes || '');
      return {
        path: e.p.replace(/\\/g, '/').replace(/\/+$/, ''), dir,
        size: Number(e.Size) || 0, packed: e['Packed Size'] ? Number(e['Packed Size']) || 0 : null,
        mtime: (e.Modified || '').slice(0, 19), crc: e.CRC || '', enc: e.Encrypted === '+', method: e.Method || '',
      };
    }).filter((e) => e.path),
  };
}

const asciiPw = (s) => /^[\x20-\x7e]+$/.test(s);
// 7-Zip يقسّم سطر الأوامر بطريقته: علامة الاقتباس تنحذف دائماً، فما يصير تكون داخل كلمة السر
const pw = (password) => { if (!password) return []; if (password.includes('"')) throw new EngineError('quotePassword'); return ['-p' + password]; };
// على ويندوز نبني السطر بنفس قواعد 7-Zip (اقتباس بدون هروب)، حتى كلمة سر مثل «a b\\» توصل مضبوطة
const start = (args, opts) => (IS_WIN ? spawn(bin(), args.map((a) => `"${a}"`), { ...opts, windowsVerbatimArguments: true, argv0: `"${bin()}"` }) : spawn(bin(), args, opts));
const cpArg = (cp) => (cp ? ['-mcp=' + cp] : []);
const STREAM_TYPES = /^(gzip|bzip2|xz|zstd|lzma|Z)$/i;

async function list(file, { password, codepage, ctl } = {}) {
  const arc = firstVolume(path.resolve(file));
  const st = await fsp.stat(arc).catch(() => { throw new EngineError('notFound', arc); });
  const r = await run(['l', '-slt', ...COMMON, ...pw(password), ...cpArg(codepage), arc], { ctl, okCodes: [0, 1] });
  let { info, entries } = parseSlt(r.stdout);
  const types = info.types || [];
  let tar = false;
  // الملفات مثل tar.gz: نفتح الـ tar الداخلي مباشرة
  if (types.some((x) => STREAM_TYPES.test(x)) && entries.length <= 1) {
    const inner = entries[0] ? entries[0].path : '';
    if (/\.tar$/i.test(inner) || /\.(tgz|tbz2?|txz|tzst|taz|tar\.\w+)(\.\d{3})?$/i.test(arc)) {
      try {
        const t = await pipe(['x', '-so', ...COMMON, arc], ['l', '-slt', '-si', '-ttar', ...COMMON], { ctl });
        entries = parseSlt(t.stdout).entries; tar = true;
      } catch (e) { if (e.code === 'cancelled') throw e; }
    }
    if (!tar && entries[0] && !entries[0].path) entries[0].path = baseName(arc);
  }
  const vols = volumesOf(arc);
  let physical = 0; for (const v of vols) { try { physical += fs.statSync(v).size; } catch { } }
  const type = types.length ? (types.find((x) => !/^Split$/i.test(x)) || types[0]) : extOf(arc);
  const encrypted = entries.some((e) => e.enc);
  const writable = !tar && vols.length === 1 && types.length === 1 && /^(zip|7z|tar|wim)$/i.test(type);
  return {
    file: arc, name: path.basename(arc), type: tar ? 'tar.' + type.toLowerCase() : type, tar, entries, physical: physical || st.size,
    total: entries.reduce((s, e) => s + e.size, 0), files: entries.filter((e) => !e.dir).length, dirs: entries.filter((e) => e.dir).length,
    method: info.Method || '', solid: info.Solid === '+', comment: info.Comment || '', volumes: vols.length, encrypted, writable,
    warning: r.code === 1 ? (r.stderr || '').trim().slice(0, 500) : '',
  };
}

// ───── أدوات المسارات ─────
async function exists(p) { try { await fsp.lstat(p); return true; } catch { return false; } }
async function uniquePath(p) {
  if (!(await exists(p))) return p;
  const dir = path.dirname(p), base = path.basename(p);
  const m = /^(.*?)((?:\.tar)?\.[^.]+)?$/i.exec(base); const n = m[1] || base, e = m[1] ? (m[2] || '') : '';
  for (let i = 2; ; i++) { const q = path.join(dir, `${n} (${i})${e}`); if (!(await exists(q))) return q; }
}
async function freeSpace(dir) {
  let d = path.resolve(dir);
  for (;;) { try { const s = await fsp.statfs(d); return s.bavail * s.bsize; } catch { const up = path.dirname(d); if (up === d) return Infinity; d = up; } }
}
async function measure(paths, ctl) {
  let size = 0, files = 0;
  const walk = async (p) => {
    if (ctl && ctl.cancelled) return;
    let st; try { st = await fsp.lstat(p); } catch { return; }
    if (st.isDirectory()) { let names = []; try { names = await fsp.readdir(p); } catch { } for (const n of names) await walk(path.join(p, n)); } else { size += st.size; files++; }
  };
  for (const p of paths) await walk(p);
  return { size, files };
}

function rootsOf(entries) {
  const roots = new Map();
  for (const e of entries) { const i = e.path.indexOf('/'); const r = i < 0 ? e.path : e.path.slice(0, i); if (i >= 0 || e.dir) roots.set(r, true); else if (!roots.has(r)) roots.set(r, false); }
  return roots; // اسم → هل هو مجلد
}

// وين راح ينفك فعلياً: smart = مجلد فرعي إلا إذا الأرشيف أصلاً بيه مجلد واحد
async function resolveDest(info, dest, mode) {
  if (mode === 'here') return dest;
  if (mode === 'smart') { const r = rootsOf(info.entries); if (r.size === 1 && [...r.values()][0]) return dest; if (r.size === 1) return dest; }
  return path.join(dest, baseName(info.file));
}

async function conflicts(info, dest, { paths, strip } = {}) {
  const out = []; let n = 0;
  const pre = strip ? strip.replace(/\/+$/, '') + '/' : '';
  const sel = paths && paths.length ? paths : null;
  if (!(await exists(dest))) return out;
  for (const e of info.entries) {
    if (e.dir) continue;
    if (sel && !sel.some((s) => e.path === s || e.path.startsWith(s + '/'))) continue;
    if (++n > 50000) break;
    const rel = pre && e.path.startsWith(pre) ? e.path.slice(pre.length) : e.path;
    if (fs.existsSync(path.join(dest, rel))) { out.push(rel); if (out.length >= 200) break; }
  }
  return out;
}

async function moveMerge(src, dst, mode) {
  const st = await fsp.lstat(src);
  if (st.isDirectory()) {
    const dt = await fsp.lstat(dst).catch(() => null);
    if (!dt) return fsp.rename(src, dst);
    if (!dt.isDirectory()) dst = await uniquePath(dst);
    await fsp.mkdir(dst, { recursive: true });
    for (const n of await fsp.readdir(src)) await moveMerge(path.join(src, n), path.join(dst, n), mode);
    return;
  }
  if (await exists(dst)) {
    if (mode === 'skip') return;
    if (mode === 'rename') dst = await uniquePath(dst); else await fsp.rm(dst, { recursive: true, force: true });
  }
  await fsp.rename(src, dst);
}

// ───── فك الضغط ─────
const OVER = { overwrite: '-aoa', skip: '-aos', rename: '-aou' };
async function extract(info, dest, { password, codepage, overwrite = 'rename', paths, strip, ctl, onProgress } = {}) {
  const sel = paths && paths.length ? paths : null;
  const need = sel ? info.entries.filter((e) => sel.some((s) => e.path === s || e.path.startsWith(s + '/'))).reduce((s, e) => s + e.size, 0) : info.total;
  if (need > (await freeSpace(dest))) throw new EngineError('diskFull');
  await fsp.mkdir(dest, { recursive: true });
  // اختيار من داخل مجلد: نفك بمجلد مؤقت بنفس القرص وبعدها ننقل بدون المسار الطويل
  const useTmp = !!(sel && strip);
  const target = useTmp ? path.join(dest, '.ibrazip-' + crypto.randomBytes(5).toString('hex')) : dest;
  const zone = IS_WIN ? ['-snz'] : [];
  const go = async (listArg) => {
    const tail = listArg ? [listArg, '-spd'] : [];
    const over = OVER[overwrite] || '-aou';
    if (info.tar) await pipe(['x', '-so', '-bsp2', ...COMMON, info.file], ['x', '-si', '-ttar', '-o' + target, over, ...COMMON, ...tail], { ctl, onProgress });
    else return run(['x', '-bsp1', '-bse2', '-bb0', '-o' + target, over, ...zone, ...COMMON, ...pw(password), ...cpArg(codepage), info.file, ...tail], { ctl, onProgress });
  };
  try {
    if (sel) await withList(sel.map((s) => (IS_WIN ? s.replace(/\//g, '\\') : s)), go); else await go(null);
    if (useTmp) {
      const from = path.join(target, ...strip.split('/').filter(Boolean));
      for (const n of await fsp.readdir(from)) await moveMerge(path.join(from, n), path.join(dest, n), overwrite);
    }
  } finally { if (useTmp) await fsp.rm(target, { recursive: true, force: true }).catch(() => {}); }
  return { dest };
}

// محتوى ملف واحد للذاكرة (المعاينة)
async function readEntry(info, entry, { password, codepage, maxBytes = 25 * 1024 * 1024, ctl } = {}) {
  return withList([IS_WIN ? entry.replace(/\//g, '\\') : entry], async (l) => {
    if (info.tar) {
      const dir = tmpFile(''); await fsp.mkdir(dir);
      try { await extract(info, dir, { paths: [entry], overwrite: 'overwrite', ctl }); return await fsp.readFile(path.join(dir, ...entry.split('/'))); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
    }
    const r = await run(['x', '-so', '-spd', ...COMMON, ...pw(password), ...cpArg(codepage), info.file, l], { binary: true, maxBytes, ctl });
    return r.stdout;
  });
}

async function test(info, { password, ctl, onProgress } = {}) {
  if (info.tar) { await run(['t', '-bsp1', '-bse2', ...COMMON, info.file], { ctl, onProgress }); return { ok: true }; }
  await run(['t', '-bsp1', '-bse2', ...COMMON, ...pw(password), info.file], { ctl, onProgress });
  return { ok: true };
}

// ───── الضغط ─────
const FORMATS = {
  zip: { ext: '.zip', t: 'zip', pass: true, vol: true }, '7z': { ext: '.7z', t: '7z', pass: true, names: true, vol: true },
  tar: { ext: '.tar', t: 'tar', vol: true }, 'tar.gz': { ext: '.tar.gz', tar: 'gzip', vol: true },
  'tar.bz2': { ext: '.tar.bz2', tar: 'bzip2', vol: true }, 'tar.xz': { ext: '.tar.xz', tar: 'xz', vol: true },
  wim: { ext: '.wim', t: 'wim' }, rar: { ext: '.rar', rar: true, pass: true, names: true, vol: true }, exe: { ext: '.exe', sfx: true, pass: true, names: true },
};
const LEVELS = { store: 0, fastest: 1, fast: 3, normal: 5, max: 7, ultra: 9 };
const RAR_LEVELS = { store: 0, fastest: 1, fast: 2, normal: 3, max: 4, ultra: 5 };

async function cleanupOutputs(out) {
  const dir = path.dirname(out), b = path.basename(out).toLowerCase(); const noext = b.replace(/\.[^.]+$/, '');
  try {
    for (const n of await fsp.readdir(dir)) {
      const l = n.toLowerCase();
      if (l === b || l === b + '.tmp' || (l.startsWith(b + '.') && /^\.(\d{3}|tmp\d*)$/.test(l.slice(b.length))) || (b.endsWith('.rar') && l.startsWith(noext + '.part') && /\.part\d+\.rar$/.test(l))) await fsp.rm(path.join(dir, n), { force: true });
    }
  } catch { }
}

async function create(out, sources, o = {}) {
  const f = FORMATS[o.format || 'zip']; if (!f) throw new EngineError('badFormat');
  const { ctl, onProgress } = o;
  out = path.resolve(out); sources = sources.map((x) => path.resolve(x)); // مسار كامل دائماً: الأسماء اللي تبدي بـ - أو @ ما تنحسب أوامر
  if (!sources.length) throw new EngineError('noFiles');
  for (const s of sources) if (!(await exists(s))) throw new EngineError('notFound', s);
  if (o.password && o.password.includes('"')) throw new EngineError('quotePassword');
  // صيغة ZIP نفسها ما تقبل كلمة سر بغير الحروف الإنكليزية
  if (o.password && f.t === 'zip' && !asciiPw(o.password)) throw new EngineError('zipPassword');
  const level = LEVELS[o.level] ?? 5;
  const vol = f.vol && o.volume > 0 ? ['-v' + Math.max(65536, Math.floor(o.volume)) + 'b'] : [];
  const mt = o.threads ? ['-mmt=' + o.threads] : [];
  const ex = (o.exclude || []).map((x) => x.replace(/"/g, '')).filter(Boolean).map((x) => '-xr!' + x);
  if (path.resolve(sources[0]) === path.resolve(out)) throw new EngineError('selfAdd');
  if (o.replace) await cleanupOutputs(out);
  else if ((await exists(out)) || (await exists(out + '.001'))) throw new EngineError('outExists', out);
  await fsp.mkdir(path.dirname(out), { recursive: true });
  let done = false;
  try {
    if (f.rar) {
      const rar = findRar(); if (!rar) throw new EngineError('noRar');
      const p = o.password ? [(o.encryptNames ? '-hp' : '-p') + o.password] : [];
      const rx = (o.exclude || []).map((x) => x.replace(/"/g, '')).filter(Boolean).map((x) => '-x*\\' + x);
      await withList(sources, (l) => run(['a', '-ep1', '-r', '-scfl', '-y', '-idc', '-o+', '-m' + (RAR_LEVELS[o.level] ?? 3), ...(vol.length ? ['-v' + Math.floor(o.volume) + 'b'] : []), ...p, ...rx, out, l], { exe: rar, ctl, onProgress }));
    } else if (f.sfx) {
      const tmp = tmpFile('.7z');
      try {
        await withList(sources, (l) => run(['a', '-t7z', '-bsp1', '-bse2', '-mx=' + level, ...mt, ...ex, ...COMMON, ...pw(o.password), ...(o.password && o.encryptNames ? ['-mhe=on'] : []), '-spd', tmp, l], { ctl, onProgress }));
        const stub = await sfxStub('7z.sfx', o.icon);
        await concat([stub], [tmp], out);
      } finally { await fsp.rm(tmp, { force: true }).catch(() => {}); }
    } else if (f.tar) {
      const inner = path.basename(out).replace(/\.(gz|bz2|xz)$/i, '');
      await withList(sources, (l) => pipe(['a', '-ttar', '-so', '-bsp2', ...ex, ...COMMON, '-spd', 'x.tar', l], ['a', '-t' + f.tar, '-si' + inner, '-mx=' + level, ...mt, ...vol, ...COMMON, out], { ctl, onProgress }));
    } else {
      const enc = o.password && f.pass ? [...pw(o.password), ...(f.t === 'zip' ? ['-mem=AES256'] : o.encryptNames ? ['-mhe=on'] : [])] : [];
      const lv = f.t === 'tar' || f.t === 'wim' ? [] : ['-mx=' + level];
      const solid = f.t === '7z' && o.solid === false ? ['-ms=off'] : [];
      const utf = f.t === 'zip' ? ['-mcu=on'] : [];
      await withList(sources, (l) => run(['a', '-t' + f.t, '-bsp1', '-bse2', ...lv, ...utf, ...solid, ...mt, ...vol, ...enc, ...ex, ...COMMON, '-spd', out, l], { ctl, onProgress }));
    }
    done = true;
  } finally { if (!done) await cleanupOutputs(out); }
  let first = out;
  if (!(await exists(out))) {
    if (await exists(out + '.001')) first = out + '.001';
    else { const n = path.basename(out).replace(/\.rar$/i, ''); const p1 = (await fsp.readdir(path.dirname(out))).find((x) => x.toLowerCase().startsWith(n.toLowerCase() + '.part') && /\.part0*1\.rar$/i.test(x)); if (p1) first = path.join(path.dirname(out), p1); }
    // بارت واحد فقط: نشيل .001 حتى يبقى الاسم طبيعي
    if (first === out + '.001' && !(await exists(out + '.002'))) { await fsp.rename(first, out); first = out; }
  }
  const vols = volumesOf(first); let size = 0; for (const v of vols) size += (await fsp.stat(v)).size;
  return { file: first, volumes: vols.length, size };
}

// ───── تعديل أرشيف موجود ─────
async function add(info, sources, { password, into, ctl, onProgress } = {}) {
  sources = sources.map((x) => path.resolve(x));
  if (password && /^zip$/i.test(info.type) && !asciiPw(password)) throw new EngineError('zipPassword');
  const pwArgs = password ? [...pw(password), ...(/^zip$/i.test(info.type) ? ['-mem=AES256'] : [])] : [];
  await withList(sources, (l) => run(['a', '-bsp1', '-bse2', ...COMMON, ...pwArgs, '-spd', info.file, l], { ctl, onProgress }));
  if (into) await rename(info, sources.map((s) => [path.basename(s), into + '/' + path.basename(s)]), { password, ctl });
}
const native = (s) => (IS_WIN ? s.replace(/\//g, '\\') : s);
async function remove(info, paths, { password, ctl, onProgress } = {}) {
  await withList(paths.map(native), (l) => run(['d', '-bsp1', '-bse2', ...COMMON, ...pw(password), '-spd', info.file, l], { ctl, onProgress }));
}
async function rename(info, pairs, { password, ctl } = {}) {
  await withList(pairs.flat().map(native), (l) => run(['rn', ...COMMON, ...pw(password), '-spd', info.file, l], { ctl }));
}

// ───── ملفات EXE (فك ذاتي / تنصيب) ─────
async function sfxStub(name, icoPath) {
  const src = await fsp.readFile(path.join(engineDir(), name));
  if (!icoPath) return src;
  try {
    const R = await import('resedit');
    const exe = R.NtExecutable.from(src, { ignoreCert: true });
    const res = R.NtExecutableResource.from(exe);
    const ico = R.Data.IconFile.from(await fsp.readFile(icoPath));
    const groups = R.Resource.IconGroupEntry.fromEntries(res.entries);
    const g = groups[0];
    R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g ? g.id : 1, g ? g.lang : 1033, ico.icons.map((i) => i.data));
    res.outputResource(exe);
    return Buffer.from(exe.generate());
  } catch (e) { throw new EngineError('badIcon', e.message); }
}
async function concat(buffers, files, out) {
  const w = fs.createWriteStream(out);
  const fail = new Promise((_r, j) => w.on('error', j));
  const write = async () => {
    for (const b of buffers) if (!w.write(b)) await new Promise((r) => w.once('drain', r));
    for (const f of files) for await (const c of fs.createReadStream(f, { highWaterMark: 1 << 20 })) if (!w.write(c)) await new Promise((r) => w.once('drain', r));
    await new Promise((r) => w.end(r));
  };
  await Promise.race([write(), fail]);
}
const cfgEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
// ملف تنصيب واحد: يفك المجلد بمكان مؤقت ويشغل ملف التنصيب اللي بيه
async function makeSetup(out, folder, { title, prompt, run: program, args, icon, level, replace, ctl, onProgress } = {}) {
  out = path.resolve(out); folder = path.resolve(folder);
  if (!program) throw new EngineError('noProgram');
  if (!fs.existsSync(path.join(folder, program))) throw new EngineError('notFound', program);
  if ((await exists(out)) && !replace) throw new EngineError('outExists', out);
  const items = (await fsp.readdir(folder)).map((n) => path.join(folder, n)).filter((p) => path.resolve(p) !== path.resolve(out));
  const tmp = tmpFile('.7z'); let done = false;
  try {
    // -mf=BCJ: قالب 7zSD ما يدعم فلتر ARM64 ولا BCJ2 الجديد بكل النسخ
    await withList(items, (l) => run(['a', '-t7z', '-m0=lzma2', '-mf=BCJ', '-bsp1', '-bse2', '-mx=' + (LEVELS[level] ?? 5), ...COMMON, '-spd', tmp, l], { ctl, onProgress }));
    const exe = program.replace(/\//g, '\\');
    const lines = [';!@Install@!UTF-8!', `Title="${cfgEsc(title || baseName(out))}"`];
    if (prompt) lines.push(`BeginPrompt="${cfgEsc(prompt)}"`);
    const full = (exe.includes(' ') ? `"${exe}"` : exe) + (args ? ' ' + args : '');
    lines.push(`RunProgram="${cfgEsc(full)}"`, ';!@InstallEnd@!', '');
    const stub = await sfxStub('7zSD.sfx', icon);
    await concat([stub, Buffer.from(lines.join('\r\n'), 'utf8')], [tmp], out);
    done = true;
  } finally { await fsp.rm(tmp, { force: true }).catch(() => {}); if (!done) await fsp.rm(out, { force: true }).catch(() => {}); }
  return { file: out, size: (await fsp.stat(out)).size, volumes: 1 };
}

// ───── تجزئة ودمج أي ملف ─────
async function splitFile(file, outDir, size, { ctl, onProgress } = {}) {
  const total = (await fsp.stat(file)).size; size = Math.floor(size);
  if (!(size >= 1024)) throw new EngineError('badSize');
  if (size >= total) throw new EngineError('smallFile');
  const count = Math.ceil(total / size); if (count > 999) throw new EngineError('tooManyParts', String(count));
  if (total > (await freeSpace(outDir))) throw new EngineError('diskFull');
  const name = path.basename(file); const made = [];
  if (await exists(path.join(outDir, name + '.001'))) throw new EngineError('outExists', name + '.001');
  const src = await fsp.open(file, 'r'); const buf = Buffer.alloc(4 << 20); let pos = 0;
  try {
    for (let i = 1; i <= count; i++) {
      const pn = path.join(outDir, `${name}.${String(i).padStart(3, '0')}`);
      const w = await fsp.open(pn, 'w'); made.push(pn);
      try {
        let left = Math.min(size, total - pos);
        while (left > 0) {
          if (ctl && ctl.cancelled) throw new EngineError('cancelled');
          const { bytesRead } = await src.read(buf, 0, Math.min(buf.length, left), pos);
          if (!bytesRead) throw new EngineError('truncated');
          await w.write(buf, 0, bytesRead); pos += bytesRead; left -= bytesRead;
          if (onProgress) onProgress({ pct: Math.floor(pos / total * 100), file: path.basename(pn) });
        }
      } finally { await w.close(); }
    }
  } catch (e) { for (const p of made) await fsp.rm(p, { force: true }); throw e; } finally { await src.close(); }
  return { file: made[0], volumes: made.length, size: total };
}
async function joinFiles(first, out, { ctl, onProgress, replace } = {}) {
  const f1 = firstVolume(first); if (!/\.001$/.test(f1)) throw new EngineError('notParts');
  const base = f1.slice(0, -4); const parts = [];
  for (let i = 1; i <= 999; i++) { const p = `${base}.${String(i).padStart(3, '0')}`; if (!(await exists(p))) break; parts.push(p); }
  // بارت ناقص بالنص؟
  const all = volumesOf(f1); if (all.length !== parts.length) throw new EngineError('missingVolume', path.basename(`${base}.${String(parts.length + 1).padStart(3, '0')}`));
  if ((await exists(out)) && !replace) throw new EngineError('outExists', out);
  let total = 0; for (const p of parts) total += (await fsp.stat(p)).size;
  if (total > (await freeSpace(path.dirname(out)))) throw new EngineError('diskFull');
  const w = await fsp.open(out, 'w'); let pos = 0, ok = false;
  try {
    for (const p of parts) for await (const c of fs.createReadStream(p, { highWaterMark: 4 << 20 })) {
      if (ctl && ctl.cancelled) throw new EngineError('cancelled');
      await w.write(c); pos += c.length; if (onProgress) onProgress({ pct: Math.floor(pos / total * 100), file: path.basename(p) });
    }
    ok = true;
  } finally { await w.close(); if (!ok) await fsp.rm(out, { force: true }); }
  return { file: out, volumes: 1, size: total };
}

async function checksums(file, { ctl, onProgress } = {}) {
  const total = (await fsp.stat(file)).size; let pos = 0, crc = 0;
  const h = ['md5', 'sha1', 'sha256', 'sha512'].map((a) => [a, crypto.createHash(a)]);
  for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
    if (ctl && ctl.cancelled) throw new EngineError('cancelled');
    crc = zlib.crc32(c, crc); for (const [, x] of h) x.update(c); pos += c.length;
    if (onProgress) onProgress({ pct: Math.floor(pos / total * 100) });
  }
  return { size: total, crc32: (crc >>> 0).toString(16).toUpperCase().padStart(8, '0'), ...Object.fromEntries(h.map(([a, x]) => [a, x.digest('hex')])) };
}

// ───── تحويل أرشيف لصيغة ثانية ─────
async function convert(info, out, o = {}) {
  const tmp = path.join(path.dirname(out), '.ibrazip-' + crypto.randomBytes(5).toString('hex'));
  const prog = (a, b) => (p) => o.onProgress && o.onProgress({ pct: Math.round(a + p.pct * (b - a) / 100), file: p.file });
  try {
    await extract(info, tmp, { password: o.srcPassword, codepage: o.codepage, overwrite: 'overwrite', ctl: o.ctl, onProgress: prog(0, 40) });
    const items = (await fsp.readdir(tmp)).map((n) => path.join(tmp, n));
    return await create(out, items, { ...o, onProgress: prog(40, 100) });
  } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
}

module.exports = {
  run, withList, sfxStub, COMMON,
  EngineError, bin, engineDir, findRar, newCtl, cancel, classify, parseSlt, list, extract, readEntry, test, create, add, remove, rename, makeSetup, splitFile, joinFiles, checksums, convert,
  conflicts, resolveDest, rootsOf, uniquePath, measure, freeSpace, firstVolume, volumesOf, baseName, looksArchive, isVolumeName, extOf, tmpFile, FORMATS, LEVELS, ARCHIVE_EXT,
};

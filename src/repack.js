// IBRA ZIP — حزم البرامج: ياخذ برامج منصّبة (ملفات + رجستري + خدمات + اختصارات) ويصنع منها ملف تنصيب واحد
// برمجة وتطوير ابراهيم الخزرجي — IBRAPROGRAM
'use strict';
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const E = require('./engine');

const W = path.win32;
const low = (s) => String(s || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const under = (c, p) => { c = low(c); p = low(p); return !!p && (c === p || c.startsWith(p + '\\')); };
const norm = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');

// ───── مسارات الجهاز ↔ رموز ─────
const envRoots = (env = process.env) => [
  ['LOCALAPPDATA', env.LOCALAPPDATA], ['APPDATA', env.APPDATA], ['PROFILE', env.USERPROFILE], ['PUBLIC', env.PUBLIC], ['PROGRAMDATA', env.ProgramData],
  ['PF86', env['ProgramFiles(x86)']], ['PF', env.ProgramW6432 || env.ProgramFiles], ['WIN', env.SystemRoot || env.WINDIR],
].filter(([, v]) => v);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function tokenizer(dir, roots = envRoots()) {
  const list = [...(dir ? [['DIR', dir]] : []), ...roots].map(([k, v]) => [k, v.replace(/\\+$/, '')]).sort((a, b) => b[1].length - a[1].length || (a[0] === 'DIR' ? -1 : 0));
  const res = list.map(([k, v]) => [k, new RegExp(reEsc(v) + '(?=$|[\\\\"\',;|<>)\\n])', 'gi')]);
  return (s) => { if (typeof s !== 'string' || !s.includes('\\')) return s; for (const [k, r] of res) s = s.replace(r, `<<IBRA:${k}>>`); return s; };
}

// ───── قراءة ملف ‎.reg المصدّر من الويندوز ─────
function parseReg(text) {
  const keys = []; let cur = null; let i = text.indexOf('['); if (i < 0) return keys; const n = text.length;
  const str = () => { let s = ''; i++; while (i < n && text[i] !== '"') { if (text[i] === '\\') i++; s += text[i++]; } i++; return s; };
  while (i < n) {
    const c = text[i];
    if (c === '[') { const e = text.indexOf(']\r\n', i) >= 0 ? text.indexOf(']\r\n', i) : text.indexOf(']', i); cur = { k: text.slice(i + 1, e), v: [] }; if (cur.k[0] !== '-') keys.push(cur); i = e + 1; continue; }
    if ((c === '"' || c === '@') && cur) {
      let name = ''; if (c === '"') name = str(); else i++; if (text[i] !== '=') continue; i++;
      if (text[i] === '"') { cur.v.push({ n: name, t: 'sz', d: str() }); continue; }
      let raw = ''; for (;;) { let e = text.indexOf('\n', i); if (e < 0) e = n; const line = text.slice(i, e).trim(); i = e + 1; if (line.endsWith('\\')) raw += line.slice(0, -1); else { raw += line; break; } }
      const m = /^(dword|hex(?:\(([0-9a-f]+)\))?):(.*)$/is.exec(raw); if (!m) continue;
      if (m[1].toLowerCase() === 'dword') { cur.v.push({ n: name, t: 'dword', d: parseInt(m[3], 16) }); continue; }
      const buf = Buffer.from(m[3].replace(/[^0-9a-f]/gi, ''), 'hex'); const ty = parseInt(m[2] || '3', 16); const u = () => buf.toString('utf16le');
      if (ty === 1 || ty === 2) cur.v.push({ n: name, t: ty === 1 ? 'sz' : 'expand', d: u().replace(/\0+$/, '') });
      else if (ty === 7) cur.v.push({ n: name, t: 'multi', d: u().replace(/\0+$/, '').split('\0') });
      else if (ty === 4 && buf.length === 4) cur.v.push({ n: name, t: 'dword', d: buf.readUInt32LE() });
      else if (ty === 11 && buf.length === 8) cur.v.push({ n: name, t: 'qword', d: String(buf.readBigUInt64LE()) });
      else cur.v.push({ n: name, t: ty === 0 ? 'none' : 'bin', d: buf.toString('hex') });
      continue;
    }
    i++;
  }
  return keys;
}
const shortHive = (k) => k.replace(/^HKEY_LOCAL_MACHINE/i, 'HKLM').replace(/^HKEY_CURRENT_USER/i, 'HKCU');
const tokenKeys = (keys, tok) => keys.map((k) => ({ k: tok(shortHive(k.k)), v: k.v.map((v) => ({ n: tok(v.n), t: v.t, d: Array.isArray(v.d) ? v.d.map(tok) : tok(v.d) })) }));

// ───── أي مفتاح يخص البرنامج؟ من نتيجة بحث عن مسار البرنامج نرجع الوحدة الكاملة ─────
const VENDOR_DENY = new Set(['microsoft', 'classes', 'policies', 'wow6432node', 'clients', 'registeredapplications', 'odbc', 'windows', 'intel', 'setup', 'system', 'google', 'mozilla']);
function unitOf(key, terms) {
  const p = shortHive(key).split('\\'); const hive = p[0]; let i = 1; if (!/^software$/i.test(p[i] || '')) return null; i++;
  if (/^wow6432node$/i.test(p[i] || '')) i++; const take = (n) => (p.length >= n ? { key: p.slice(0, n).join('\\') } : null); const s = (p[i] || '').toLowerCase(); const r = p.slice(i + 1); const at = i + 1;
  if (!s) return null;
  if (s === 'classes') {
    let j = at; if (/^wow6432node$/i.test(p[j] || '')) j++; const a = (p[j] || '').toLowerCase(); if (!a) return null; const kind = { kind: 'class' };
    if (['clsid', 'interface', 'typelib', 'appid', 'applications', 'installer', 'local settings', 'virtualstore', 'activatableclasses', 'extensions', 'mime', 'record'].includes(a)) return ['clsid', 'interface', 'typelib', 'appid', 'applications'].includes(a) && p[j + 1] ? { ...take(j + 2), ...kind } : null;
    if (a.startsWith('.')) return null; let b = j + 1; if (a === 'systemfileassociations') b++; else if (a === 'directory' && /^background$/i.test(p[b] || '')) b++;
    if (['*', 'directory', 'folder', 'drive', 'allfilesystemobjects', 'systemfileassociations', 'desktopbackground', 'unknown'].includes(a)) { if (/^shell$/i.test(p[b] || '') && p[b + 1]) return { ...take(b + 2), ...kind }; if (/^shellex$/i.test(p[b] || '') && p[b + 2]) return { ...take(b + 3), ...kind }; return null; }
    return { ...take(j + 1), ...kind };
  }
  if (s === 'microsoft') { const m = r.map((x) => x.toLowerCase()); if (m[0] === 'windows' && m[1] === 'currentversion') { if (m[2] === 'app paths' && r[3]) return { ...take(at + 4), kind: 'apppath' }; if (m[2] === 'run' && !r[3]) return { key: p.join('\\'), kind: 'run', valueOnly: true }; } return null; }
  if (s === 'clients') return r.length >= 2 ? { ...take(at + 2), kind: 'app' } : null;
  if (VENDOR_DENY.has(s) && !(s === 'google' || s === 'mozilla')) return null;
  const n = norm(p[i]); if (terms.names.has(n)) return { ...take(at), kind: 'app' };
  if (r[0]) return { ...take(at + 1), kind: 'app' };
  return terms.pubs.has(n) ? { ...take(at), kind: 'app' } : null;
}
// نتيجة reg query ‎/s /f: أسطر المفاتيح تبدي بـ HKEY، والقيم بأربع فراغات
function parseHits(out) {
  const hits = []; let key = null;
  for (const l of out.split(/\r?\n/)) { if (/^HKEY_/.test(l)) key = l.trim(); else if (key) { const m = /^ {4}(.*?) {4}(REG_\w+) {4}(.*)$/.exec(l); if (m) hits.push({ key, name: m[1], type: m[2], data: m[3] }); } }
  return hits;
}

// ───── أسماء للمطابقة ─────
const cleanName = (s) => String(s || '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(v(ersion)?\s*)?\d+([._]\d+)+[\w-]*/gi, ' ').replace(/\b(x64|x86|64-bit|32-bit|amd64|win64|win32)\b/gi, ' ').replace(/\s+/g, ' ').replace(/\s+[-–—|:]\s*$/, '').trim();
const cleanPub = (s) => String(s || '').replace(/,?\s*\b(inc|ltd|llc|gmbh|corp|corporation|co|company|limited|software|technologies|s\.?a\.?|b\.?v\.?|ag)\b\.?/gi, ' ').replace(/\s+/g, ' ').trim();
const GENERIC = new Set(['app', 'apps', 'application', 'bin', 'program', 'programs', 'files', 'windows', 'microsoft', 'setup', 'update', 'common', 'client', 'current', 'x64', 'x86', 'win', 'release']);
function termsOf(a) {
  const names = new Set(), pubs = new Set(); const add = (set, s) => { const n = norm(s); if (n.length >= 3 && !GENERIC.has(n)) set.add(n); };
  add(names, a.name); add(names, cleanName(a.name)); add(names, W.basename(a.dir)); if (a.exe) add(names, W.basename(a.exe).replace(/\.exe$/i, ''));
  const pc = cleanPub(a.publisher); if (norm(pc) !== 'microsoft') { add(pubs, pc); add(pubs, a.publisher); if (pc && cleanName(a.name).toLowerCase().startsWith(pc.toLowerCase() + ' ')) add(names, cleanName(a.name).slice(pc.length)); }
  return { names, pubs };
}

// مجلدات ممنوع نحزمها كاملة
function badDir(dir, env = process.env) {
  if (!dir || !/^[a-z]:\\[^\\]/i.test(dir)) return true; const d = low(dir); const win = low(env.SystemRoot || 'C:\\Windows'); if (under(d, win)) return true;
  if (/\\windowsapps(\\|$)/.test(d)) return true;
  const fixed = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData, env.USERPROFILE, env.APPDATA, env.LOCALAPPDATA, env.PUBLIC, env.LOCALAPPDATA && env.LOCALAPPDATA + '\\Programs', env.ProgramW6432 && env.ProgramW6432 + '\\Common Files', env['ProgramFiles(x86)'] && env['ProgramFiles(x86)'] + '\\Common Files', ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive'].map((x) => env.USERPROFILE && env.USERPROFILE + '\\' + x)].filter(Boolean).map(low);
  return fixed.some((f) => f === d || f.startsWith(d + '\\'));
}

// ───── مكتبات Visual C++ اللي يحتاجها البرنامج وما موجودة بمجلده ─────
async function peImports(file) {
  const h = await fsp.open(file, 'r');
  try {
    const rd = async (pos, len) => { const b = Buffer.alloc(len); const { bytesRead } = await h.read(b, 0, len, pos); return b.subarray(0, bytesRead); };
    const dos = await rd(0, 64); if (dos.length < 64 || dos.toString('latin1', 0, 2) !== 'MZ') return null; const pe = dos.readUInt32LE(60); const hd = await rd(pe, 24 + 240); if (hd.length < 200 || hd.toString('latin1', 0, 2) !== 'PE') return null;
    const n = hd.readUInt16LE(6), os_ = hd.readUInt16LE(20), x64 = hd.readUInt16LE(24) === 0x20b; const rva = hd.readUInt32LE(24 + (x64 ? 120 : 104)); const arch = x64 ? 'x64' : 'x86'; if (!rva) return { arch, dlls: [] };
    const sec = await rd(pe + 24 + os_, n * 40); const off = (r) => { for (let i = 0; i + 40 <= sec.length; i += 40) { const va = sec.readUInt32LE(i + 12), sz = Math.max(sec.readUInt32LE(i + 8), sec.readUInt32LE(i + 16)); if (r >= va && r < va + sz) return r - va + sec.readUInt32LE(i + 20); } return -1; };
    const t = await rd(off(rva), 20 * 400); const dlls = []; for (let i = 0; i + 20 <= t.length; i += 20) { const nm = t.readUInt32LE(i + 12); if (!nm) break; const o = off(nm); if (o < 0) break; const b = await rd(o, 80); dlls.push(b.toString('latin1', 0, Math.max(0, b.indexOf(0))).toLowerCase()); } return { arch, dlls };
  } finally { await h.close(); }
}
async function runtimeNeeds(dir) {
  const files = []; const have = new Set(); const walk = async (d, depth) => { for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) { if (e.isDirectory()) { if (depth < 3) await walk(path.join(d, e.name), depth + 1); } else if (/\.(exe|dll)$/i.test(e.name)) { have.add(e.name.toLowerCase()); if (files.length < 400) files.push(path.join(d, e.name)); } } }; await walk(dir, 0);
  const need = new Set(); let x64 = false;
  for (const f of files) { const r = await peImports(f).catch(() => null); if (!r) continue; if (r.arch === 'x64' && /\.exe$/i.test(f)) x64 = true; for (const d of r.dlls) if (/^(msvcp\d+|vcruntime\d+|msvcr\d{3}|mfc\d+u?|concrt\d+)(_\d+)?\.dll$/.test(d) && !have.has(d)) need.add(r.arch + ':' + d); }
  return { needs: [...need].sort(), x64 };
}

// ───── PowerShell ─────
function ps(script, timeout = 120000) {
  const full = "$ErrorActionPreference='SilentlyContinue'\n[Console]::OutputEncoding=[Text.Encoding]::UTF8\n" + script;
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(full, 'utf16le').toString('base64')], { windowsHide: true, timeout, maxBuffer: 1 << 27 }, (_e, out) => { const s = String(out || ''); const i = s.search(/[[{]/); try { res(i < 0 ? null : JSON.parse(s.slice(i))); } catch { res(null); } }));
}
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const PS_LIST = String.raw`
$l=New-Object System.Collections.ArrayList
foreach($r in @(@('HKLM','SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'),@('HKLM','SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'),@('HKCU','Software\Microsoft\Windows\CurrentVersion\Uninstall'))){
 $b=if($r[0] -eq 'HKLM'){[Microsoft.Win32.Registry]::LocalMachine}else{[Microsoft.Win32.Registry]::CurrentUser}
 $k=$b.OpenSubKey($r[1]); if(-not $k){continue}
 foreach($n in $k.GetSubKeyNames()){ $s=$k.OpenSubKey($n); if(-not $s){continue}; $g={param($x) [string]$s.GetValue($x)}
  if((& $g 'DisplayName') -and (& $g 'SystemComponent') -ne '1' -and -not (& $g 'ParentKeyName')){ [void]$l.Add([ordered]@{key=$n;name=(& $g 'DisplayName');version=(& $g 'DisplayVersion');publisher=(& $g 'Publisher');location=(& $g 'InstallLocation');uninstall=(& $g 'UninstallString');icon=(& $g 'DisplayIcon')}) } } }
ConvertTo-Json -InputObject @($l) -Compress`;
const PS_SYS = String.raw`
$sh=New-Object -ComObject WScript.Shell; $ln=New-Object System.Collections.ArrayList
$roots=@(@('programs',[Environment]::GetFolderPath('CommonPrograms')),@('programs',[Environment]::GetFolderPath('Programs')),@('desktop',[Environment]::GetFolderPath('CommonDesktopDirectory')),@('desktop',[Environment]::GetFolderPath('Desktop')))
foreach($r in $roots){ if(-not $r[1]){continue}; foreach($f in (Get-ChildItem -LiteralPath $r[1] -Recurse:($r[0] -eq 'programs') -Filter *.lnk)){ $tmp=[IO.Path]::Combine($env:TEMP,'ibra-'+[guid]::NewGuid().ToString('N')+'.lnk'); Copy-Item -LiteralPath $f.FullName $tmp; $s=$sh.CreateShortcut($tmp); [void]$ln.Add([ordered]@{place=$r[0];rel=$f.FullName.Substring($r[1].Length).TrimStart('\');target=[string]$s.TargetPath;args=[string]$s.Arguments;cwd=[string]$s.WorkingDirectory;icon=[string]$s.IconLocation;desc=[string]$s.Description}); Remove-Item -LiteralPath $tmp } }
$sv=@(Get-CimInstance Win32_Service | ForEach-Object { [ordered]@{name=$_.Name;display=$_.DisplayName;path=[string]$_.PathName;start=$_.StartMode;user=[string]$_.StartName} })
$dr=@(Get-CimInstance Win32_SystemDriver | ForEach-Object { [ordered]@{name=$_.Name;path=[string]$_.PathName} })
[ordered]@{links=@($ln);services=$sv;drivers=$dr} | ConvertTo-Json -Depth 4 -Compress`;

const exeOf = (c) => { const s = String(c || '').trim(); if (s.startsWith('"')) return s.slice(1).split('"')[0]; const m = /^(.*?\.(exe|ico|dll))\b/i.exec(s); return m ? m[1] : ''; };
const HELPER = /unins|setup|install|update|crash|report|helper|service|repair|register|console|cli\b/i;
async function mainExe(dir, hints) {
  for (const h of hints) if (h && /\.exe$/i.test(h) && under(h, dir) && !/unins/i.test(W.basename(h)) && fs.existsSync(h)) return h;
  let best = null, size = 0; for (const n of await fsp.readdir(dir).catch(() => [])) if (/\.exe$/i.test(n) && !HELPER.test(n)) { const s = (await fsp.stat(path.join(dir, n)).catch(() => ({ size: 0 }))).size; if (s > size) { size = s; best = path.join(dir, n); } } return best;
}

// ───── قائمة البرامج المنصّبة ─────
let sysCache = null;
async function listPrograms() {
  sysCache = null; const raw = arr(await ps(PS_LIST)); const out = new Map();
  for (const p of raw) {
    let dir = ''; for (const c of [p.location, W.dirname(exeOf(p.icon) || ''), /msiexec/i.test(p.uninstall) ? '' : W.dirname(exeOf(p.uninstall) || '')]) { const d = String(c || '').trim().replace(/^"|"$/g, '').replace(/\\+$/, ''); if (d && d !== '.' && !badDir(d) && fs.existsSync(d)) { dir = d; break; } }
    const id = crypto.createHash('md5').update(p.key + p.name).digest('hex').slice(0, 12); const prev = dir && [...out.values()].find((x) => low(x.dir) === low(dir)); if (prev) { if (p.name.length < prev.name.length) prev.name = p.name; continue; }
    const exe = dir ? await mainExe(dir, [exeOf(p.icon)]) : null; out.set(id, { id, name: p.name, version: p.version || '', publisher: p.publisher || '', dir, exe, ok: !!dir && !!exe });
  }
  return [...out.values()].sort((a, b) => b.ok - a.ok || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
// برنامج من ملف EXE مباشرة
async function fromExe(exe, programs = []) {
  exe = W.normalize(exe); const inside = programs.filter((p) => p.dir && under(exe, p.dir)).sort((a, b) => b.dir.length - a.dir.length)[0]; if (inside) return inside;
  const dir = W.dirname(exe); if (badDir(dir)) throw new E.EngineError('badProgDir', dir);
  return { id: crypto.createHash('md5').update(low(exe)).digest('hex').slice(0, 12), name: W.basename(exe).replace(/\.exe$/i, ''), version: '', publisher: '', dir, exe, ok: true, manual: true };
}

function reg(args, { ctl, timeout = 240000 } = {}) {
  return new Promise((res, rej) => {
    const p = spawn('reg.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); const out = []; let late = false; if (ctl) ctl.procs.add(p); const t = setTimeout(() => { late = true; p.kill(); }, timeout);
    p.stdout.on('data', (d) => out.push(d)); p.on('error', rej); p.on('close', (code) => { clearTimeout(t); if (ctl) { ctl.procs.delete(p); if (ctl.cancelled) return rej(new E.EngineError('cancelled')); } res({ code, late, out: Buffer.concat(out).toString('utf8') }); });
  });
}
async function exportKey(key, ctl) {
  const f = E.tmpFile('.reg');
  try { const r = await reg(['export', key, f, '/y', '/reg:64'], { ctl }); if (r.code !== 0) return []; return parseReg((await fsp.readFile(f)).toString('utf16le')); } finally { await fsp.rm(f, { force: true }).catch(() => {}); }
}
const subkeys = async (key, ctl) => { const r = await reg(['query', key, '/reg:64'], { ctl, timeout: 30000 }); const full = shortHive(key).toLowerCase(); return r.out.split(/\r?\n/).filter((l) => /^HKEY_/.test(l)).map((l) => shortHive(l.trim())).filter((l) => l.toLowerCase().startsWith(full + '\\')).map((l) => l.slice(full.length + 1)); };

// ───── فحص برنامج واحد: كلشي تابع إله ─────
async function analyze(a, { ctl, onProgress, all = [] } = {}) {
  const step = (pct, f) => onProgress && onProgress({ pct, file: f }); const warnings = []; const terms = termsOf(a); const tok = tokenizer(a.dir); const items = [];
  if (badDir(a.dir)) throw new E.EngineError('badProgDir', a.dir);
  step(2, a.dir); const m = await E.measure([a.dir], ctl); items.push({ id: 'dir', kind: 'dir', label: a.dir, size: m.size, files: m.files, on: true, lock: true });
  for (const o of all) if (o.id !== a.id && o.dir && under(o.dir, a.dir)) warnings.push({ code: 'nested', detail: o.name });
  // مجلدات البيانات
  const cand = [['PROGRAMDATA', process.env.ProgramData, false], ['APPDATA', process.env.APPDATA, true], ['LOCALAPPDATA', process.env.LOCALAPPDATA, true]]; let xn = 0;
  for (const [, base, user] of cand) {
    if (!base) continue; const names = (d) => fsp.readdir(d, { withFileTypes: true }).then((l) => l.filter((e) => e.isDirectory()).map((e) => e.name)).catch(() => []);
    const add = async (d) => { if (under(a.dir, d) || under(d, a.dir) || badDir(d)) return; const s = await E.measure([d], ctl); items.push({ id: 'x' + xn, kind: user ? 'user' : 'data', src: 'x' + xn++, label: d, size: s.size, files: s.files, on: !user, to: tokenizer(null)(d) }); };
    for (const n of await names(base)) { const k = norm(n); if (terms.names.has(k)) await add(W.join(base, n)); else if (terms.pubs.has(k)) for (const c of await names(W.join(base, n))) if (terms.names.has(norm(c))) await add(W.join(base, n, c)); }
  }
  // الرجستري: بالاسم أولاً، وبعدها بحث كامل عن مسار البرنامج
  step(12, 'Registry'); const units = new Map(); const addUnit = (u) => { if (!u || !u.key) return; const k = u.key.toLowerCase() + (u.valueOnly ? '|' + u.name : ''); if (![...units.keys()].some((x) => k.startsWith(x + '\\'))) { for (const x of [...units.keys()]) if (x.startsWith(k + '\\')) units.delete(x); units.set(k, u); } };
  for (const base of ['HKLM\\SOFTWARE', 'HKLM\\SOFTWARE\\WOW6432Node', 'HKCU\\Software']) for (const n of await subkeys(base, ctl)) { const k = norm(n); if (VENDOR_DENY.has(n.toLowerCase()) && !terms.names.has(k)) { if (!terms.pubs.has(k) || n.toLowerCase() === 'microsoft') continue; } if (terms.names.has(k) && n.toLowerCase() !== 'microsoft' && n.toLowerCase() !== 'classes') addUnit({ key: base + '\\' + n, kind: 'app' }); else if (terms.pubs.has(k)) for (const c of await subkeys(base + '\\' + n, ctl)) if (terms.names.has(norm(c))) addUnit({ key: `${base}\\${n}\\${c}`, kind: 'app' }); }
  for (const [i, hive] of ['HKLM\\SOFTWARE', 'HKCU\\Software'].entries()) {
    step(20 + i * 40, hive); const r = await reg(['query', hive, '/s', '/f', a.dir, '/d', '/reg:64'], { ctl }); if (r.late) warnings.push({ code: 'regSlow' });
    for (const h of parseHits(r.out)) { if (!tok(h.data).includes('<<IBRA:DIR>>')) continue; const u = unitOf(h.key, terms); if (u) addUnit(u.valueOnly ? { ...u, name: h.name } : u); }
  }
  // التسجيل بقائمة «البرامج الافتراضية»
  const appKeys = [...units.values()].filter((u) => u.kind === 'app').map((u) => u.key.replace(/^HK(LM|CU)\\/i, '').toLowerCase());
  for (const h of ['HKLM\\SOFTWARE\\RegisteredApplications', 'HKCU\\Software\\RegisteredApplications']) for (const x of parseHits((await reg(['query', h, '/reg:64'], { ctl, timeout: 20000 })).out)) if (appKeys.some((k) => x.data.toLowerCase().startsWith(k))) addUnit({ key: h, kind: 'app', valueOnly: true, name: x.name });
  step(82, 'Registry'); let rn = 0; const data = {}; const full = new Map();
  for (const u of units.values()) {
    let keys; if (u.valueOnly) { if (!full.has(u.key)) full.set(u.key, await exportKey(u.key, ctl)); const k0 = full.get(u.key)[0]; keys = k0 ? [{ k: k0.k, v: k0.v.filter((v) => v.n === u.name) }] : []; } else keys = await exportKey(u.key, ctl);
    if (!keys.length || !keys.some((k) => k.v.length)) continue; const id = 'r' + rn++; data[id] = tokenKeys(keys, tok); items.push({ id, kind: u.kind === 'run' ? 'run' : 'reg', label: shortHive(u.key) + (u.valueOnly ? '  →  ' + u.name : ''), count: keys.reduce((s, k) => s + k.v.length, 0), on: u.kind !== 'run', cls: u.kind === 'class' });
  }
  // خدمات واختصارات ودرايفرات
  step(90, 'Services'); if (!sysCache) sysCache = (await ps(PS_SYS)) || { links: [], services: [], drivers: [] };
  for (const s of arr(sysCache.services)) { const bin = exeOf(s.path) || s.path; if (!under(bin, a.dir)) continue; const okUser = /^(localsystem|nt authority\\(localservice|networkservice|local service|network service))$/i.test(s.user || 'LocalSystem'); if (!okUser) { warnings.push({ code: 'svcUser', detail: s.display }); continue; } const id = 's' + items.length; data[id] = { name: s.name, display: s.display, path: tok(s.path), start: { Auto: 2, Manual: 3, Disabled: 4 }[s.start] || 3, user: /localsystem/i.test(s.user || 'LocalSystem') ? '' : s.user }; items.push({ id, kind: 'svc', label: s.display || s.name, on: true }); const par = await exportKey(`HKLM\\SYSTEM\\CurrentControlSet\\Services\\${s.name}\\Parameters`, ctl); if (par.length) data[id].params = tokenKeys(par, tok); }
  const drivers = arr(sysCache.drivers).filter((d) => under(d.path.replace(/^\\\?\?\\/, ''), a.dir)); if (drivers.length) warnings.push({ code: 'driver', detail: drivers.map((d) => d.name).join(', ') });
  const seen = new Set(); const hints = [a.exe];
  for (const l of arr(sysCache.links)) { if (!under(l.target, a.dir) || /unins/i.test(l.target)) continue; const k = l.place + '|' + l.rel.toLowerCase(); if (seen.has(k)) continue; seen.add(k); if (/\.exe$/i.test(l.target)) hints.push(l.target); const im = /^(.*?)(?:,(-?\d+))?$/.exec(l.icon || ''); const id = 'l' + items.length; data[id] = { place: l.place, rel: l.rel, target: tok(l.target), args: tok(l.args || ''), cwd: tok(l.cwd || ''), icon: tok(im[1] || ''), idx: Number(im[2]) || 0, desc: l.desc || '' }; items.push({ id, kind: 'link', place: l.place, label: l.rel.replace(/\.lnk$/i, ''), on: true }); }
  const main = await mainExe(a.dir, hints);
  if (main) for (const place of ['programs', 'desktop']) if (!items.some((i) => i.kind === 'link' && i.place === place)) { const id = 'l' + items.length; data[id] = { place, rel: a.name.replace(/[\\/:*?"<>|]/g, ' ').trim() + '.lnk', target: tok(main), args: '', cwd: '<<IBRA:DIR>>', icon: '', idx: 0, desc: '' }; items.push({ id, kind: 'link', place, label: a.name, on: true }); }
  step(96, 'Visual C++'); const rt = await runtimeNeeds(a.dir); if (rt.needs.length) warnings.push({ code: 'vc', detail: rt.needs.join(', ') }); step(100);
  return { ...a, exe: main || a.exe, items, data, warnings, needs: rt.needs, x64: rt.x64 };
}

// ───── بناء ملف التنصيب ─────
const LIMIT = 3.5 * 1024 ** 3; // الويندوز ما يشغّل ملف EXE أكبر من 4 جيكا
function manifestOf(plans, choice, meta) {
  return { v: 1, title: meta.title, lang: meta.lang || 'ar', created: new Date().toISOString(), apps: plans.map((p) => {
    const on = new Set(p.items.filter((i) => i.lock || (choice[p.id] ? choice[p.id].includes(i.id) : i.on)).map((i) => i.id)); const of = (k) => p.items.filter((i) => on.has(i.id) && i.kind === k); const svc = of('svc').map((i) => p.data[i.id]);
    return { name: p.name, version: p.version, publisher: p.publisher, dir: tokenizer(null)(p.dir), main: p.exe ? W.relative(p.dir, p.exe) : '', x64: p.x64, needs: p.needs, size: p.items.filter((i) => on.has(i.id) && i.size).reduce((s, i) => s + i.size, 0),
      extra: [...of('data'), ...of('user')].map((i) => ({ src: i.src, to: i.to, from: i.label })), reg: [...of('reg'), ...of('run')].flatMap((i) => p.data[i.id]).concat(svc.flatMap((s) => s.params || [])), svc: svc.map(({ params, ...s }) => s), links: of('link').map((i) => p.data[i.id]) };
  }) };
}
async function appIcon(exe) { // أيقونة البرنامج نفسه لملف التنصيب
  if ((await fsp.stat(exe)).size > 400 * 1048576) return null; const R = await import('resedit'); const b = await fsp.readFile(exe); const r = R.NtExecutableResource.from(R.NtExecutable.from(b, { ignoreCert: true })); const g = R.Resource.IconGroupEntry.fromEntries(r.entries)[0]; if (!g) return null;
  const ico = new R.Data.IconFile(); ico.icons = g.getIconItemsFromEntries(r.entries).map((d, i) => ({ width: g.icons[i].width, height: g.icons[i].height, colors: g.icons[i].colors, planes: g.icons[i].planes, bitCount: g.icons[i].bitCount, data: d })); const f = E.tmpFile('.ico'); await fsp.writeFile(f, Buffer.from(ico.generate())); return f;
}
async function build(out, plans, choice, { title, lang, level = 'normal', icon, defaultIcon, replace, ctl, onProgress } = {}) {
  if (!plans.length) throw new E.EngineError('noFiles'); out = path.resolve(out); const dat = out.replace(/\.exe$/i, '') + '.dat';
  if (!replace && (fs.existsSync(out) || fs.existsSync(dat))) throw new E.EngineError('outExists', out); await fsp.rm(dat, { force: true });
  const man = manifestOf(plans, choice, { title, lang }); const total = man.apps.reduce((s, a) => s + a.size, 0); const external = total > LIMIT; if (external) man.external = path.basename(dat);
  const stage = await fsp.mkdtemp(path.join(os.tmpdir(), 'ibrapack-')); const links = []; let tmpIco = null, ok = false; const stubFile = path.join(stage, 'stub.bin');
  const link = async (to, at) => { await fsp.mkdir(path.dirname(at), { recursive: true }); await fsp.symlink(to, at, 'junction'); links.push(at); };
  try {
    for (const [i, a] of plans.entries()) { const d = path.join(stage, 'pkg', String(i)); await link(a.dir, path.join(d, 'f')); for (const x of man.apps[i].extra) await link(x.from, path.join(d, x.src)); }
    for (const a of man.apps) for (const x of a.extra) delete x.from;
    if (!icon && plans.length === 1 && plans[0].exe) icon = tmpIco = await appIcon(plans[0].exe).catch(() => null);
    const exe = await E.sfxStub('setup.stub', icon || defaultIcon); const gz = zlib.deflateRawSync(Buffer.from(JSON.stringify(man), 'utf8'), { level: 9 }); // raw حتى 7-Zip ما يحسبه أرشيف gzip
    const len = Buffer.alloc(4); len.writeInt32LE(gz.length);
    const stub = Buffer.concat([exe, Buffer.from('IBRAPK01'), len, gz]); if (stub.length > 7.5 * 1048576 && !external) throw new E.EngineError('regHuge'); // حد بحث 7-Zip عن بداية الأرشيف
    await fsp.writeFile(stubFile, stub);
    const target = external ? dat : out; const args = ['a', '-t7z', '-bsp1', '-bse2', '-mx=' + (E.LEVELS[level] ?? 5), '-ssw', ...(external ? [] : ['-sfx' + stubFile]), ...E.COMMON, target, path.join(stage, 'pkg')];
    const r = await E.run(args, { ctl, onProgress, okCodes: [0, 1] }); if (external) await fsp.writeFile(out, stub);
    const warn = r.code === 1 ? (r.stderr.match(/^.+ : .+$/gm) || ['?']).slice(0, 30) : []; ok = true;
    let size = (await fsp.stat(out)).size; if (external) size += (await fsp.stat(dat)).size; return { file: out, size, total, volumes: external ? 2 : 1, external: external ? path.basename(dat) : '', skipped: warn };
  } finally {
    for (const l of links) await fsp.unlink(l).catch(() => fsp.rmdir(l).catch(() => {})); // نشيل الروابط أولاً: ما نلمس ملفات البرنامج الأصلية أبداً
    const left = links.some((l) => fs.existsSync(l)); if (!left) await fsp.rm(stage, { recursive: true, force: true }).catch(() => {}); if (tmpIco) await fsp.rm(tmpIco, { force: true }); if (!ok) { await fsp.rm(out, { force: true }); await fsp.rm(dat, { force: true }); }
  }
}

module.exports = { tokenizer, parseReg, tokenKeys, unitOf, parseHits, termsOf, badDir, runtimeNeeds, peImports, listPrograms, fromExe, analyze, manifestOf, build };

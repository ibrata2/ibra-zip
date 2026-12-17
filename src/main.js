// IBRA ZIP — العملية الرئيسية
// برمجة وتطوير ابراهيم الخزرجي — IBRAPROGRAM
'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, nativeTheme } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const E = require('./engine');
const Reg = require('./integration');
const Pack = require('./repack');
const Shell = require('./shellext');

const IS_WIN = process.platform === 'win32';
const VERSION = require('../package.json').version;
if (process.env.IBRA_USERDATA) app.setPath('userData', process.env.IBRA_USERDATA);

const EXE = process.execPath;
const res = (n, dev) => (app.isPackaged ? path.join(process.resourcesPath, n) : path.join(__dirname, '..', 'build', dev));
const FILE_ICO = res('file.ico', 'file.ico');

// ───── الإعدادات ─────
const dataFile = (f) => path.join(app.getPath('userData'), f);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(dataFile(f), 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(dataFile(f), JSON.stringify(v, null, 1)); } catch { } };
const DEFAULTS = { lang: 'ar', theme: 'glass-red', format: 'zip', level: 'normal', openAfter: true, smart: true, recents: [], firstRun: true };
const settings = () => ({ ...DEFAULTS, ...readJSON('settings.json', {}) });
const save = (s) => writeJSON('settings.json', { ...readJSON('settings.json', {}), ...s });

// ───── أوامر التشغيل (من الزر اليمين أو فتح ملف) ─────
const APP_DIR = path.dirname(process.execPath);
const ACTIONS = ['--open', '--here', '--to', '--add', '--zip', '--7z', '--test'];
// قائمة ملفات طويلة تجي من القائمة الرئيسية (ملف مؤقت UTF-16 نقراه ونمسحه)
function readList(f) {
  try { // المسار ممكن يجي مختصر (RUNNER~1)، فنقارن المسار الحقيقي
    const real = (p) => fs.realpathSync.native(p).toLowerCase(); if (!/^ibz[0-9a-f]+\.tmp$/i.test(path.basename(f)) || ![os.tmpdir(), process.env.LOCALAPPDATA].some((r) => r && real(f).startsWith(real(r) + path.sep))) return [];
    const l = fs.readFileSync(f, 'utf16le').split('\n').filter((p) => path.isAbsolute(p) && fs.existsSync(p)); fs.rmSync(f, { force: true }); return l; } catch { return []; }
}
function parseArgs(argv) {
  const a = argv.slice(1).filter((x) => app.isPackaged || path.resolve(x) !== app.getAppPath()); let action = null; const paths = [];
  for (const x of a) {
    if (ACTIONS.includes(x)) action = x.slice(2);
    else if (x.startsWith('--list=')) paths.push(...readList(x.slice(7)));
    else if (!x.startsWith('--') && path.isAbsolute(x) && fs.existsSync(x)) paths.push(x);
  }
  return paths.length ? { action: action || 'open', paths } : null;
}

const argv = process.argv;
const CLI = parseArgs(argv); // مرة وحدة فقط: قائمة الملفات تنمسح بعد القراءة
if (argv.includes('--register') || argv.includes('--unregister')) {
  app.whenReady().then(async () => {
    const s = settings(); let r;
    if (argv.includes('--register')) r = await Reg.register(EXE, FILE_ICO, s.lang, s.menu !== false && !(await Shell.state(APP_DIR))); else { await Shell.remove(); r = await Reg.unregister(s.prevAssoc || {}); }
    app.exit(r.ok ? 0 : 1);
  });
} else if (!app.requestSingleInstanceLock({ args: CLI })) {
  app.exit(0);
} else start();

function start() {
  let win = null;                    // النافذة الرئيسية
  const archives = new Map();        // مسار → معلومات الأرشيف
  const secrets = new Map();         // مسار → كلمة السر (بالذاكرة فقط، ما تنحفظ)
  const jobs = new Map();
  const quick = new Map();           // نوافذ المهام السريعة: id → مهمة
  let jobSeq = 0;
  const tempDirs = new Set();

  // ───── الستايلات ─────
  const GLASS = IS_WIN && Number(os.release().split('.')[2] || 0) >= 22000; // ويندوز 11
  const THEMES = {
    'glass-red': { dark: true, bg: '#0c0a0b', bar: '#120b0d', sym: '#ff5a6b', glass: true },
    'glass-white-red': { dark: false, bg: '#f7eff0', bar: '#f7eff0', sym: '#c4142c', glass: true },
    'glass-white': { dark: false, bg: '#f1f3f7', bar: '#f4f5f8', sym: '#333333', glass: true },
    'glass-clear': { dark: true, bg: '#101010', bar: '#141414', sym: '#ffffff', glass: true },
    dark: { dark: true, bg: '#111214', bar: '#111214', sym: '#e6e6e6' },
    light: { dark: false, bg: '#f6f6f9', bar: '#ffffff', sym: '#222222' },
  };
  const themeKey = (n) => (n === 'system' ? (nativeTheme.shouldUseDarkColorsForSystemPreference ? 'dark' : 'light') : THEMES[n] ? n : 'glass-red');
  function applyTheme(name) {
    const key = themeKey(name), t = THEMES[key], glass = !!(t.glass && GLASS);
    nativeTheme.themeSource = name === 'system' ? 'system' : t.dark ? 'dark' : 'light';
    for (const w of BrowserWindow.getAllWindows()) {
      if (IS_WIN) {
        try { w.setBackgroundMaterial(glass ? 'acrylic' : 'none'); } catch { }
        try { w.setTitleBarOverlay({ color: glass ? '#00000000' : t.bar, symbolColor: t.sym, height: 40 }); } catch { }
      }
      w.setBackgroundColor(glass ? '#00000000' : t.bg);
    }
    return { name, key, light: !t.dark, glassOn: glass, supportsGlass: GLASS };
  }
  nativeTheme.on('updated', () => { if (settings().theme === 'system') broadcast('theme:changed', applyTheme('system')); });

  const broadcast = (ch, d) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, d); };
  const winOf = (e) => BrowserWindow.fromWebContents(e.sender);

  function makeWindow(file, opts) {
    const t = THEMES[themeKey(settings().theme)];
    const w = new BrowserWindow({
      backgroundColor: t.bg, icon: path.join(__dirname, '..', 'build', 'icon.png'), show: false,
      titleBarStyle: IS_WIN ? 'hidden' : 'default', titleBarOverlay: IS_WIN ? { color: t.bar, symbolColor: t.sym, height: 40 } : undefined,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }, ...opts,
    });
    w.removeMenu();
    w.loadFile(path.join(__dirname, 'renderer', file), opts.query ? { query: opts.query } : undefined);
    w.once('ready-to-show', () => { applyTheme(settings().theme); w.show(); });
    w.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
    w.webContents.on('will-navigate', (ev) => ev.preventDefault()); // إفلات ملف بالغلط ما يبدل الصفحة
    return w;
  }
  const openLink = (url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };

  let mainReady = false; const waiting = [];
  function showMain() {
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); return win; }
    mainReady = false;
    win = makeWindow('index.html', { width: 1240, height: 800, minWidth: 940, minHeight: 600, title: 'IBRA ZIP' });
    win.on('closed', () => { win = null; });
    return win;
  }
  function toMain(msg) { showMain(); if (mainReady) win.webContents.send('cli', msg); else waiting.push(msg); }
  ipcMain.handle('main:ready', () => { mainReady = true; return waiting.splice(0); });

  // تجميع: الويندوز يشغل البرنامج مرة لكل ملف محدد، فنجمعهم بمهمة وحدة
  const pending = new Map(); let timer = null;
  function handle(cmd) {
    if (!cmd) return showMain();
    const cur = pending.get(cmd.action) || []; cur.push(...cmd.paths.filter((p) => !cur.includes(p))); pending.set(cmd.action, cur);
    clearTimeout(timer); timer = setTimeout(flush, 650);
  }
  function flush() {
    for (const [action, paths] of pending) {
      if (action === 'open') { for (const p of paths.slice(0, 1)) toMain({ action, paths: [p] }); } else if (action === 'add') toMain({ action, paths });
      else {
        const id = String(++jobSeq);
        quick.set(id, { action, paths });
        const w = makeWindow('job.html', { width: 520, height: 330, resizable: false, maximizable: false, title: 'IBRA ZIP', query: { id } });
        w.on('closed', () => { const t = quick.get(id); quick.delete(id); if (t && t.job) { const j = jobs.get(t.job); if (j) E.cancel(j); } });
      }
    }
    pending.clear();
  }
  ipcMain.handle('quick:task', (_e, id) => quick.get(id) || null);
  ipcMain.handle('win:close', (e) => winOf(e).close());
  ipcMain.handle('win:height', (e, h) => { const w = winOf(e); if (w !== win) { const [cw] = w.getContentSize(); w.setContentSize(cw, Math.max(250, Math.min(640, Math.ceil(h)))); } });

  app.on('second-instance', (_e, _argv, _cwd, data) => handle(data && data.args));
  app.whenReady().then(() => { cleanOldTemp(); const a = CLI; if (a) handle(a); else showMain(); });
  app.on('window-all-closed', () => { if (!pending.size) app.quit(); });
  app.on('will-quit', () => { for (const j of jobs.values()) E.cancel(j); for (const d of tempDirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { } } });

  // ───── مجلدات مؤقتة لفتح الملفات من داخل الأرشيف ─────
  const TMP_PREFIX = 'ibrazip-open-';
  async function tempDir() { const d = await fsp.mkdtemp(path.join(os.tmpdir(), TMP_PREFIX)); tempDirs.add(d); return d; }
  async function cleanOldTemp() {
    try { for (const n of await fsp.readdir(os.tmpdir())) if (n.startsWith(TMP_PREFIX)) { const p = path.join(os.tmpdir(), n); if (Date.now() - (await fsp.stat(p)).mtimeMs > 864e5) await fsp.rm(p, { recursive: true, force: true }); } } catch { }
  }

  // كل الأوامر ترجع {ok, ...} أو {ok:false, code, detail}
  const safe = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => {
    try { return { ok: true, value: await fn(e, ...a) }; } catch (err) { return { ok: false, code: err.code || 'failed', detail: String(err.detail || err.message || err).trim().slice(0, 1500) }; }
  });

  // ───── معلومات عامة ─────
  ipcMain.handle('app:info', () => ({ version: VERSION, settings: settings(), theme: applyTheme(settings().theme), isWin: IS_WIN, packaged: app.isPackaged, hasRar: !!E.findRar(), exts: E.ARCHIVE_EXT, home: os.homedir(), sep: path.sep }));
  ipcMain.handle('settings:save', async (_e, s) => { save(s); if (s.lang && IS_WIN && app.isPackaged) { if (await Reg.menuState()) await Reg.register(EXE, FILE_ICO, s.lang, true); else await Reg.setLang(s.lang); } return true; });
  ipcMain.handle('theme:set', (_e, n) => { save({ theme: n }); const r = applyTheme(n); broadcast('theme:changed', r); return r; });

  // ───── الربط مع الويندوز ─────
  ipcMain.handle('reg:state', async () => (IS_WIN && app.isPackaged ? { available: true, win11: Shell.supported(), main: await Shell.state(APP_DIR), menu: await Reg.menuState(), def: await Reg.defaultState() } : { available: false, win11: false, main: false, menu: false, def: false }));
  ipcMain.handle('reg:menu', async (_e, on) => { if (!IS_WIN || !app.isPackaged) return { ok: false }; save({ menu: on }); if (!on) await Shell.remove(); return Reg.setMenu(on && !(await Shell.state(APP_DIR)), EXE, settings().lang); });
  // القائمة الرئيسية لويندوز 11: إذا نجحت نشيل القديمة حتى ما تتكرر، وإذا ما نجحت القديمة تبقى
  ipcMain.handle('reg:main', async (_e, on) => {
    if (!IS_WIN || !app.isPackaged) return { ok: false, code: 'shellNo' }; await Reg.setLang(settings().lang);
    const r = on ? await Shell.install(APP_DIR) : (await Shell.remove(), { ok: true }); const active = await Shell.state(APP_DIR); if (on && active) save({ menu: true }); await Reg.setMenu(settings().menu !== false && !active, EXE, settings().lang); return r;
  });
  ipcMain.handle('reg:default', async (_e, on) => {
    if (!IS_WIN || !app.isPackaged) return { ok: false };
    await Reg.register(EXE, FILE_ICO, settings().lang, settings().menu !== false && !(await Shell.state(APP_DIR)));
    const r = await Reg.setDefault(on, settings().prevAssoc || {}); if (on) save({ prevAssoc: r.previous }); return r;
  });
  ipcMain.handle('reg:openSettings', () => { if (IS_WIN) shell.openExternal('ms-settings:defaultapps?registeredAppUser=IBRA%20ZIP'); });

  // ───── تصفح القرص ─────
  ipcMain.handle('fs:places', async () => {
    const places = ['desktop', 'downloads', 'documents', 'pictures', 'videos', 'music'].map((k) => { try { return { id: k, path: app.getPath(k) }; } catch { return null; } }).filter((p) => p && fs.existsSync(p.path));
    const drives = [];
    for (const l of IS_WIN ? 'CDEFGHIJKLMNOPQRSTUVWXYZAB' : '/') {
      const d = IS_WIN ? l + ':\\' : '/';
      try { const s = await Promise.race([fsp.statfs(d), new Promise((_r, j) => setTimeout(j, 1500))]); if (s.blocks) drives.push({ path: d, total: s.blocks * s.bsize, free: s.bavail * s.bsize }); } catch { }
    }
    return { places, drives };
  });
  safe('fs:list', async (_e, dir) => {
    const out = []; dir = path.resolve(dir);
    for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      try { const st = await fsp.stat(p); const isDir = st.isDirectory(); out.push({ name: d.name, full: p, dir: isDir, size: isDir ? 0 : st.size, mtime: st.mtimeMs, arc: !isDir && E.looksArchive(d.name) }); } catch { }
    }
    const up = path.dirname(dir); return { dir, up: up === dir ? null : up, entries: out };
  });
  safe('fs:stat', async (_e, paths) => { const r = []; for (const p of paths) { try { const s = await fsp.stat(p); r.push({ path: p, name: path.basename(p), dir: s.isDirectory(), size: s.size, arc: !s.isDirectory() && E.looksArchive(p), parent: path.dirname(p) }); } catch { } } return r; });
  safe('fs:measure', (_e, paths) => E.measure(paths));
  safe('fs:trash', async (_e, paths) => { for (const p of paths) await shell.trashItem(path.resolve(p)); });
  safe('fs:rename', async (_e, p, name) => { if (/[\\/:*?"<>|]/.test(name) || !name.trim()) throw new E.EngineError('badName'); const to = path.join(path.dirname(p), name); if (fs.existsSync(to) && to.toLowerCase() !== p.toLowerCase()) throw new E.EngineError('outExists', name); await fsp.rename(p, to); });
  ipcMain.handle('path:suggest', async (_e, sources, ext) => {
    const s = sources[0]; let dir = path.dirname(s), base;
    if (sources.length === 1) { let isDir = false; try { isDir = fs.statSync(s).isDirectory(); } catch { } base = isDir ? path.basename(s) : path.basename(s).replace(/\.[^.]+$/, '') || path.basename(s); } else base = path.basename(dir) || 'Archive';
    if (!base) { base = 'Archive'; }
    try { fs.accessSync(dir, fs.constants.W_OK); } catch { dir = app.getPath('documents'); }
    const p = await E.uniquePath(path.join(dir, base + ext)); return { dir, name: path.basename(p).slice(0, -ext.length) };
  });
  ipcMain.handle('path:info', (_e, p) => ({ dir: path.dirname(p), name: path.basename(p), base: E.baseName(p), exists: fs.existsSync(p) }));
  ipcMain.handle('path:join', (_e, ...p) => path.join(...p));

  // ───── النوافذ والقشرة ─────
  ipcMain.handle('dlg:files', async (e, o = {}) => { const r = await dialog.showOpenDialog(winOf(e), { properties: [o.folder ? 'openDirectory' : 'openFile', ...(o.multi ? ['multiSelections'] : [])], filters: o.filters, defaultPath: o.dir }); return r.canceled ? [] : r.filePaths; });
  ipcMain.handle('sh:show', (_e, p) => { if (fs.existsSync(p)) { if (fs.statSync(p).isDirectory()) shell.openPath(p); else shell.showItemInFolder(p); } });
  ipcMain.handle('sh:open', async (_e, p) => (await shell.openPath(p)) === '');
  ipcMain.handle('sh:link', (_e, u) => openLink(u));
  ipcMain.handle('clip', (_e, t) => clipboard.writeText(String(t)));

  // ───── الأرشيف ─────
  const key = (p) => path.resolve(p).toLowerCase();
  async function openArc(file, o = {}) {
    const first = E.firstVolume(path.resolve(file)); const k = key(first);
    const password = o.password || secrets.get(k);
    const info = await E.list(first, { password, codepage: o.codepage, ctl: o.ctl });
    info.codepage = o.codepage || ''; archives.set(k, info); if (o.password) secrets.set(k, o.password);
    return info;
  }
  const getArc = async (f) => archives.get(key(E.firstVolume(f))) || openArc(f);
  const pwOf = (info) => secrets.get(key(info.file));
  const view = (i) => ({ ...i, unlocked: !!pwOf(i) });
  function addRecent(file) { const r = settings().recents.filter((x) => x.toLowerCase() !== file.toLowerCase()); r.unshift(file); save({ recents: r.slice(0, 12) }); }
  safe('arc:open', async (_e, file, o) => { const i = await openArc(file, o); if (!o || !o.silent) addRecent(i.file); return view(i); });
  safe('arc:password', async (_e, file, password) => {
    // نتأكد من كلمة السر على أصغر ملف مشفر قبل ما نعتمدها
    const info = await getArc(file); const enc = info.entries.filter((x) => x.enc && !x.dir && x.size > 0).sort((a, b) => a.size - b.size)[0];
    if (enc) { try { await E.readEntry(info, enc.path, { password, codepage: info.codepage, maxBytes: 64 << 20 }); } catch (e) { if (e.code !== 'tooBig') throw (e.code === 'corrupt' ? new E.EngineError('password') : e); } }
    secrets.set(key(info.file), password); return true;
  });
  ipcMain.handle('arc:recents', () => settings().recents.filter((f) => fs.existsSync(f)).map((f) => { const v = E.volumesOf(f); let size = 0; for (const x of v) { try { size += fs.statSync(x).size; } catch { } } return { path: f, name: path.basename(f), dir: path.dirname(f), size, volumes: v.length }; }));
  ipcMain.handle('arc:clearRecents', () => save({ recents: [] }));
  safe('arc:plan', async (_e, file, dest, mode, sel) => {
    const info = await getArc(file); const d = await E.resolveDest(info, path.resolve(dest), mode);
    return { dest: d, conflicts: await E.conflicts(info, d, sel || {}) };
  });
  safe('arc:preview', async (_e, file, entry) => { const info = await getArc(file); return E.readEntry(info, entry, { password: pwOf(info), codepage: info.codepage }); });

  // ───── حزم البرامج المنصّبة ─────
  let programs = []; const plans = new Map(); const icons = new Map();
  safe('pack:list', async () => { if (!IS_WIN) return programs; programs = await Pack.listPrograms(); return programs; });
  safe('pack:exe', async (_e, exe) => { const p = await Pack.fromExe(exe, programs.filter((x) => x.ok)); if (!programs.some((x) => x.id === p.id)) programs.unshift(p); return p; });
  ipcMain.handle('pack:icon', async (_e, id) => { const p = programs.find((x) => x.id === id); if (!p || !p.exe) return ''; if (!icons.has(id)) icons.set(id, await app.getFileIcon(p.exe, { size: 'normal' }).then((i) => i.toDataURL()).catch(() => '')); return icons.get(id); });

  // ───── المهام الطويلة ─────
  const num = (x) => (Number(x) > 0 ? Number(x) : 0);
  const RUN = {
    async extract({ file, dest, overwrite, paths, strip, trash }, h) {
      const info = await getArc(file);
      await E.extract(info, path.resolve(dest), { password: pwOf(info), codepage: info.codepage, overwrite, paths, strip, ...h });
      if (trash) for (const v of E.volumesOf(info.file)) await shell.trashItem(v);
      return { dest };
    },
    async test({ file }, h) { const info = await getArc(file); await E.test(info, { password: pwOf(info), ...h }); return { files: info.files }; },
    async create({ out, sources, opts, test, trash, unique }, h) {
      if (unique) out = await E.uniquePath(out);
      const o = { ...opts, volume: num(opts.volume), ...h };
      if (o.format === 'exe' && !o.icon) o.icon = FILE_ICO;
      const r = await E.create(out, sources, o);
      archives.delete(key(r.file));
      if (o.password) secrets.set(key(r.file), o.password);
      if (test || trash) { const i = await E.list(r.file, { password: o.password }); await E.test(i, { password: o.password, ctl: h.ctl }); } // ما نحذف الأصل إلا بعد فحص ناجح
      if (trash) for (const s of sources) await shell.trashItem(path.resolve(s));
      addRecent(r.file); return r;
    },
    async add({ file, sources, into }, h) { const i = await getArc(file); await E.add(i, sources, { password: pwOf(i), into, ...h }); await openArc(i.file, { codepage: i.codepage }); },
    async remove({ file, paths }, h) { const i = await getArc(file); await E.remove(i, paths, { password: pwOf(i), ...h }); await openArc(i.file, { codepage: i.codepage }); },
    async rename({ file, from, to }, h) { const i = await getArc(file); await E.rename(i, [[from, to]], { password: pwOf(i), ...h }); await openArc(i.file, { codepage: i.codepage }); },
    async convert({ file, out, opts, unique }, h) { const i = await getArc(file); if (unique) out = await E.uniquePath(out); const o = { ...opts, volume: num(opts.volume), srcPassword: pwOf(i), codepage: i.codepage, ...h }; if (o.format === 'exe') o.icon = FILE_ICO; return E.convert(i, out, o); },
    split: ({ file, dir, size }, h) => E.splitFile(file, dir, size, h),
    join: ({ file, out, replace }, h) => E.joinFiles(file, out, { replace, ...h }),
    hash: ({ file }, h) => E.checksums(file, h),
    setup: ({ out, folder, opts }, h) => E.makeSetup(out, folder, { ...opts, icon: opts.icon || res('app.ico', 'icon.ico'), ...h }),
    async analyze({ id, batch = [] }, h) { const a = programs.find((x) => x.id === id); if (!a) throw new E.EngineError('notFound'); const p = await Pack.analyze(a, { ...h, all: programs.filter((x) => x.ok), batch: programs.filter((x) => batch.includes(x.id)) }); plans.set(id, p); const { data, ...v } = p; return v; },
    async pack({ out, ids, choice, opts }, h) { const list = ids.map((i) => plans.get(i)).filter(Boolean); if (list.length !== ids.length) throw new E.EngineError('notFound'); return Pack.build(out, list, choice, { title: opts.title, lang: opts.lang, level: opts.level, icon: opts.icon, replace: opts.replace, defaultIcon: res('app.ico', 'icon.ico'), ...h }); },
    async scan({ file }, h) {
      if (!IS_WIN) throw new E.EngineError('noDefender');
      const base = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform'); let exe = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
      try { const v = fs.readdirSync(base).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop(); const p = v && path.join(base, v, 'MpCmdRun.exe'); if (p && fs.existsSync(p)) exe = p; } catch { }
      if (!fs.existsSync(exe)) throw new E.EngineError('noDefender');
      return new Promise((ok, no) => {
        const p = execFile(exe, ['-Scan', '-ScanType', '3', '-File', path.resolve(file), '-DisableRemediation'], { windowsHide: true, timeout: 30 * 60000 }, (err, out) => {
          h.ctl.procs.delete(p);
          if (h.ctl.cancelled) return no(new E.EngineError('cancelled'));
          const threats = [...String(out).matchAll(/Threat\s+:\s+(.+)/g)].map((m) => m[1].trim());
          if (!err) return ok({ clean: true }); if (err.code === 2 && (threats.length || /found \d+ threat/i.test(out))) return ok({ clean: false, threats });
          no(new E.EngineError('noDefender', String(out).slice(-600)));
        });
        h.ctl.procs.add(p);
      });
    },
    // فتح ملف من داخل الأرشيف. البرامج تحتاج ملفاتها وياها، فنفك الكل
    async openEntry({ file, entry, all }, h) {
      const i = await getArc(file); const d = await tempDir();
      await E.extract(i, d, { password: pwOf(i), codepage: i.codepage, overwrite: 'overwrite', paths: all ? null : [entry], ...h });
      const err = await shell.openPath(path.join(d, ...entry.split('/'))); if (err) throw new E.EngineError('openFailed', err);
    },
  };
  ipcMain.handle('job:run', async (e, id, kind, params) => {
    const ctl = E.newCtl(); jobs.set(id, ctl); const w = winOf(e); let last = 0;
    for (const t of quick.values()) if (w !== win && t.paths) t.job = id;
    const onProgress = (p) => { const n = Date.now(); if (n - last < 80 && p.pct < 100) return; last = n; if (w && !w.isDestroyed()) { w.webContents.send('job:progress', { id, ...p }); w.setProgressBar(p.pct / 100); } };
    try { if (!Object.hasOwn(RUN, kind)) throw new Error('unknown job'); return { ok: true, value: await RUN[kind](params, { ctl, onProgress }) }; }
    catch (err) { return { ok: false, code: err.code || 'failed', detail: String(err.detail || err.message || err).trim().slice(0, 3000) }; }
    finally { jobs.delete(id); if (w && !w.isDestroyed()) { w.setProgressBar(-1); if (!w.isFocused()) w.flashFrame(true); } }
  });
  ipcMain.handle('job:cancel', (_e, id) => { const j = jobs.get(id); if (j) E.cancel(j); });

  require('./updater')({ ipcMain, send: broadcast });
}

// IBRA ZIP — الربط مع الويندوز: قائمة الزر اليمين، أيقونة الملفات، والبرنامج الافتراضي
// كل شي ينكتب بحساب المستخدم فقط (HKCU) وبدون صلاحيات مسؤول
'use strict';
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const CLS = 'HKEY_CURRENT_USER\\Software\\Classes';
const PROG = 'IbraZip.Archive';
// الصيغ اللي يصير البرنامج افتراضي إلها
const DEFAULT_EXT = ['zip', 'rar', '7z', 'zipx', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'txz', 'zst', 'lzh', 'arj', 'cab', '001'];
// صيغ نضيفلها خيارات الفك بالزر اليمين فقط (بدون ما نغير برنامجها الافتراضي)
const MENU_EXT = [...DEFAULT_EXT, 'iso', 'wim', 'msi', 'jar', 'apk', 'deb', 'rpm', 'cbz', 'cbr', 'dmg', 'vhd'];
const LABELS = {
  ar: { c: 'IBRA ZIP: ضغط', add: 'ضغط مع خيارات...', zip: 'ضغط سريع إلى ZIP', sz: 'ضغط سريع إلى 7z', x: 'IBRA ZIP: فك الضغط', here: 'فك هنا', to: 'فك إلى مجلد باسم الملف', open: 'فتح المحتوى', test: 'فحص سلامة الملف', type: 'ملف مضغوط' },
  en: { c: 'IBRA ZIP: Compress', add: 'Compress with options...', zip: 'Quick compress to ZIP', sz: 'Quick compress to 7z', x: 'IBRA ZIP: Extract', here: 'Extract here', to: 'Extract to a named folder', open: 'Open contents', test: 'Test archive', type: 'Compressed file' },
};
const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

function regFile(sections) {
  const L = ['Windows Registry Editor Version 5.00', ''];
  for (const [key, vals] of sections) {
    if (vals === null) { L.push(`[-${key}]`, ''); continue; }
    L.push(`[${key}]`);
    for (const [n, v] of Object.entries(vals)) L.push(`${n === '' ? '@' : q(n)}=${v === null ? '-' : q(v)}`);
    L.push('');
  }
  return L.join('\r\n');
}
function importReg(sections) {
  const f = path.join(os.tmpdir(), `ibrazip-${process.pid}-${Date.now()}.reg`);
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(regFile(sections), 'utf16le')]));
  return new Promise((res) => execFile('reg.exe', ['import', f], { windowsHide: true }, (e, _o, err) => { fs.rm(f, { force: true }, () => {}); res({ ok: !e, error: e ? String(err || e.message) : '' }); }));
}
function query(key, name) {
  return new Promise((res) => execFile('reg.exe', ['query', key, ...(name ? ['/v', name] : ['/ve'])], { windowsHide: true }, (e, out) => {
    if (e) return res(null); const m = /REG_(?:EXPAND_)?SZ\s+(.*)/.exec(out); res(m ? m[1].trim() : null);
  }));
}

function menuSections(exe, lang) {
  const t = LABELS[lang] || LABELS.ar; const out = [];
  const cmd = (a) => `"${exe}" ${a} "%1"`;
  const cascade = (root, id, label, items) => {
    out.push([`${root}\\shell\\${id}`, { MUIVerb: label, Icon: `${exe},0`, SubCommands: '', MultiSelectModel: 'Player' }]);
    items.forEach(([a, l], i) => {
      const k = `${root}\\shell\\${id}\\shell\\${i + 1}${a.replace(/\W/g, '')}`;
      out.push([k, { MUIVerb: l, MultiSelectModel: 'Player' }], [k + '\\command', { '': cmd(a) }]);
    });
  };
  const comp = [['--add', t.add], ['--zip', t.zip], ['--7z', t.sz]];
  cascade(`${CLS}\\*`, 'IbraZip', t.c, comp);
  cascade(`${CLS}\\Directory`, 'IbraZip', t.c, comp);
  for (const e of MENU_EXT) cascade(`${CLS}\\SystemFileAssociations\\.${e}`, 'IbraZipX', t.x, [['--here', t.here], ['--to', t.to], ['--open', t.open], ['--test', t.test]]);
  return out;
}
const menuRemoval = () => [[`${CLS}\\*\\shell\\IbraZip`, null], [`${CLS}\\Directory\\shell\\IbraZip`, null], ...MENU_EXT.map((e) => [`${CLS}\\SystemFileAssociations\\.${e}\\shell\\IbraZipX`, null])];

function baseSections(exe, fileIcon, lang) {
  const t = LABELS[lang] || LABELS.ar; const caps = 'HKEY_CURRENT_USER\\Software\\IbraZip\\Capabilities';
  return [
    [`${CLS}\\${PROG}`, { '': t.type }], [`${CLS}\\${PROG}\\DefaultIcon`, { '': `"${fileIcon}"` }], [`${CLS}\\${PROG}\\shell\\open\\command`, { '': `"${exe}" --open "%1"` }],
    [caps, { ApplicationName: 'IBRA ZIP', ApplicationDescription: 'IBRA ZIP - IBRAPROGRAM', ApplicationIcon: `${exe},0` }],
    [`${caps}\\FileAssociations`, Object.fromEntries(DEFAULT_EXT.map((e) => ['.' + e, PROG]))],
    ['HKEY_CURRENT_USER\\Software\\IbraZip', { Lang: lang }], // تقراها إضافة القائمة الرئيسية
    ['HKEY_CURRENT_USER\\Software\\RegisteredApplications', { 'IBRA ZIP': 'Software\\IbraZip\\Capabilities' }],
    ...DEFAULT_EXT.map((e) => [`${CLS}\\.${e}\\OpenWithProgids`, { [PROG]: '' }]),
  ];
}

const refresh = () => new Promise((r) => execFile('ie4uinit.exe', ['-show'], { windowsHide: true }, () => r()));

module.exports = {
  DEFAULT_EXT, regFile, menuSections, menuRemoval, baseSections,
  async register(exe, fileIcon, lang, menu = true) {
    const r = await importReg([...menuRemoval(), ...baseSections(exe, fileIcon, lang), ...(menu ? menuSections(exe, lang) : [])]); await refresh(); return r;
  },
  setLang: (lang) => importReg([['HKEY_CURRENT_USER\\Software\\IbraZip', { Lang: lang }]]),
  async setMenu(on, exe, lang) { return importReg([...menuRemoval(), ...(on ? menuSections(exe, lang) : [])]); },
  async menuState() { return (await query(`${CLS}\\Directory\\shell\\IbraZip`, 'MUIVerb')) !== null; },
  async defaultState() { return (await query(`${CLS}\\.7z`)) === PROG; },
  // يرجع القيم القديمة حتى نكدر نرجعها إذا المستخدم بطّل
  async setDefault(on, previous = {}) {
    const prev = {}; const sec = [];
    for (const e of DEFAULT_EXT) {
      const cur = await query(`${CLS}\\.${e}`);
      if (on) { prev[e] = cur === PROG ? (previous[e] ?? null) : cur; sec.push([`${CLS}\\.${e}`, { '': PROG }]); } else if (cur === PROG) sec.push([`${CLS}\\.${e}`, { '': previous[e] || null }]);
    }
    const r = sec.length ? await importReg(sec) : { ok: true }; await refresh();
    return { ...r, previous: prev };
  },
  async unregister(previous = {}) {
    await module.exports.setDefault(false, previous);
    const r = await importReg([...menuRemoval(), [`${CLS}\\${PROG}`, null], ['HKEY_CURRENT_USER\\Software\\IbraZip\\Capabilities', null],
      ['HKEY_CURRENT_USER\\Software\\RegisteredApplications', { 'IBRA ZIP': null }], ...DEFAULT_EXT.map((e) => [`${CLS}\\.${e}\\OpenWithProgids`, { [PROG]: null }])]);
    await refresh(); return r;
  },
};

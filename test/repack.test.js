'use strict';
const { test } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'), path = require('path'), os = require('os'); const R = require('../src/repack');
const env = [['LOCALAPPDATA', 'C:\\Users\\ali\\AppData\\Local'], ['APPDATA', 'C:\\Users\\ali\\AppData\\Roaming'], ['PROFILE', 'C:\\Users\\ali'], ['PF', 'C:\\Program Files'], ['PF86', 'C:\\Program Files (x86)'], ['WIN', 'C:\\Windows']];
const tk = R.tokenizer('C:\\Program Files\\App', env);
test('المسارات تتحول لرموز', () => {
  assert.equal(tk('"c:\\program files\\app\\a.exe" "%1"'), '"<<IBRA:DIR>>\\a.exe" "%1"'); assert.equal(tk('C:\\Program Files\\App2\\x'), '<<IBRA:PF>>\\App2\\x'); assert.equal(tk('C:\\Program Files (x86)\\Z'), '<<IBRA:PF86>>\\Z'); assert.equal(tk('C:\\Users\\ali\\AppData\\Local\\App'), '<<IBRA:LOCALAPPDATA>>\\App'); assert.equal(tk('C:\\Users\\alim\\x'), 'C:\\Users\\alim\\x');
});
test('قراءة ملف reg بكل الأنواع', () => {
  const hex = (s) => [...Buffer.from(s, 'utf16le')].map((b) => b.toString(16).padStart(2, '0')).join(',');
  const t = `Windows Registry Editor Version 5.00\r\n\r\n[HKEY_LOCAL_MACHINE\\SOFTWARE\\App]\r\n@="\\"C:\\\\Program Files\\\\App\\\\a.exe\\""\r\n"a\\"b"="line1\r\nline2 [x]"\r\n"d"=dword:ffffffff\r\n"q"=hex(b):01,00,00,00,00,00,00,80\r\n"e"=hex(2):${hex('%TEMP%\\x\0').replace(/^(.{20}),/, '$1,\\\r\n  ')}\r\n"m"=hex(7):${hex('C:\\Program Files\\App\\1\0ب\0\0')}\r\n"b"=hex:de,ad\r\n"n"=hex(0):\r\n\r\n[HKEY_LOCAL_MACHINE\\SOFTWARE\\App\\خط]\r\n`;
  const k = R.parseReg(t); assert.equal(k.length, 2); assert.equal(k[1].k, 'HKEY_LOCAL_MACHINE\\SOFTWARE\\App\\خط'); const v = Object.fromEntries(R.tokenKeys(k, tk)[0].v.map((x) => [x.n, x]));
  assert.equal(v[''].d, '"<<IBRA:DIR>>\\a.exe"'); assert.equal(v['a"b'].d, 'line1\r\nline2 [x]'); assert.equal(v.d.d, 4294967295); assert.equal(v.q.d, '9223372036854775809'); assert.deepEqual([v.e.t, v.e.d], ['expand', '%TEMP%\\x']); assert.deepEqual(v.m.d, ['<<IBRA:DIR>>\\1', 'ب']); assert.equal(v.b.d, 'dead'); assert.equal(v.n.t, 'none');
});
test('تحديد مفاتيح البرنامج بدون مفاتيح الويندوز', () => {
  const tm = R.termsOf({ name: 'VLC media player', dir: 'C:\\Program Files\\VideoLAN\\VLC', publisher: 'VideoLAN', exe: 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe' }); const u = (k) => { const x = R.unitOf(k, tm); return x && x.key; };
  assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\VideoLAN\\VLC\\a'), 'HKLM\\SOFTWARE\\VideoLAN\\VLC'); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\VLC.mp3\\shell\\open\\command'), 'HKLM\\SOFTWARE\\Classes\\VLC.mp3'); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\WOW6432Node\\CLSID\\{A}\\InprocServer32'), 'HKLM\\SOFTWARE\\Classes\\WOW6432Node\\CLSID\\{A}');
  assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\shell\\AddToVLC\\command'), 'HKLM\\SOFTWARE\\Classes\\Directory\\shell\\AddToVLC'); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\x'), null); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\.mp3\\x'), null); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\CLSID'), null);
  assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Installer\\UserData\\x'), null); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VLC'), null); assert.equal(u('HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\vlc.exe'), 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\vlc.exe');
  const h = R.parseHits('\r\nHKEY_CURRENT_USER\\Software\\X\r\n    (Default)    REG_SZ    C:\\a b\r\n    n m    REG_DWORD    0x1\r\n'); assert.deepEqual(h[1], { key: 'HKEY_CURRENT_USER\\Software\\X', name: 'n m', type: 'REG_DWORD', data: '0x1' });
});
test('مجلدات ممنوعة', () => {
  const e = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', USERPROFILE: 'C:\\Users\\ali', APPDATA: 'C:\\Users\\ali\\AppData\\Roaming' }; for (const d of ['C:\\', 'C:\\Windows\\System32', 'C:\\Program Files', 'C:\\Users', 'C:\\Users\\ali', 'C:\\Users\\ali\\Downloads', 'C:\\Program Files\\WindowsApps\\X', '']) assert.equal(R.badDir(d, e), true, d); for (const d of ['C:\\Program Files\\App', 'D:\\Games\\X', 'C:\\Users\\ali\\AppData\\Roaming\\App']) assert.equal(R.badDir(d, e), false, d);
});
test('بناء ملف واحد لبرنامجين بدون لمس الأصل', { skip: !fs.existsSync(path.join(__dirname, '../engine/win/setup.stub')) }, async () => {
  const E = require('../src/engine'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-')); const mk = (n) => { const p = path.join(d, n); fs.mkdirSync(path.join(p, 'sub'), { recursive: true }); fs.writeFileSync(path.join(p, n + '.exe'), 'MZ' + n); fs.writeFileSync(path.join(p, 'sub', 'ملف.txt'), n); return p; };
  const plan = (n) => ({ id: n, name: n, version: '1', publisher: 'p', dir: mk(n), exe: null, needs: [], items: [{ id: 'dir', kind: 'dir', lock: true, size: 10, on: true }, { id: 'r0', kind: 'reg', on: true }, { id: 'r1', kind: 'run', on: false }], data: { r0: [{ k: 'HKLM\\SOFTWARE\\' + n, v: [] }], r1: [{ k: 'x', v: [] }] } });
  const out = path.join(d, 'الحزمة.exe'); const r = await R.build(out, [plan('AppA'), plan('AppB')], { AppB: ['r1'] }, { title: 'حزمتي', defaultIcon: path.join(__dirname, '../build/icon.ico') });
  const i = await E.list(out); assert.ok(i.entries.some((e) => e.path === 'pkg/0/f/AppA.exe') && i.entries.some((e) => e.path === 'pkg/1/f/sub/ملف.txt'), JSON.stringify(i.entries.map((e) => e.path))); await E.test(i);
  assert.ok(fs.existsSync(path.join(d, 'AppA', 'sub', 'ملف.txt'))); assert.equal(r.volumes, 1); assert.ok(!fs.readdirSync(os.tmpdir()).some((x) => x.startsWith('ibrapack-')));
  const b = fs.readFileSync(out); const p = b.indexOf('IBRAPK01', 1000000); const m = JSON.parse(require('zlib').inflateRawSync(b.subarray(p + 12, p + 12 + b.readInt32LE(p + 8)))); assert.equal(m.apps[0].reg[0].k, 'HKLM\\SOFTWARE\\AppA'); assert.equal(m.apps[1].reg[0].k, 'x'); fs.rmSync(d, { recursive: true });
});

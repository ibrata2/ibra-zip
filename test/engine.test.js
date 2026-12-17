'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const E = require('../src/engine');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ibz-test-'));
process.on('exit', () => fs.rmSync(ROOT, { recursive: true, force: true }));
const SRC = path.join(ROOT, 'ملفاتي');
fs.mkdirSync(path.join(SRC, 'صور', 'sub dir'), { recursive: true });
fs.writeFileSync(path.join(SRC, 'ملاحظات.txt'), 'هلا بيك\n'.repeat(2000));
fs.writeFileSync(path.join(SRC, '-dash @name.txt'), 'dash');
fs.writeFileSync(path.join(SRC, 'صور', 'big.bin'), crypto.randomBytes(900000));
fs.writeFileSync(path.join(SRC, 'صور', 'sub dir', 'x.txt'), 'x');
const tree = (d, b = d, o = {}) => { for (const n of fs.readdirSync(d).sort()) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) tree(p, b, o); else o[path.relative(b, p).replace(/\\/g, '/')] = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex'); } return o; };
const WANT = tree(SRC);
let n = 0; const dir = () => { const d = path.join(ROOT, 'd' + ++n); fs.mkdirSync(d); return d; };
const code = (c) => (e) => { assert.equal(e.code, c, e.code + ' ' + e.detail); return true; };

for (const format of ['zip', '7z', 'tar', 'tar.gz', 'tar.bz2', 'tar.xz', 'wim']) {
  test('ضغط وفك ' + format, async () => {
    const d = dir(); const out = path.join(d, 'ناتج' + E.FORMATS[format].ext); const seen = [];
    const r = await E.create(out, [SRC], { format, onProgress: (p) => seen.push(p.pct) });
    assert.equal(r.file, out);
    const info = await E.list(out);
    assert.equal(info.files, 4); assert.ok(info.entries.some((e) => e.path === 'ملفاتي/صور/sub dir/x.txt'));
    await E.test(info);
    await E.extract(info, path.join(d, 'o'));
    assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
  });
}

test('بارتات: تجزئة وفتح من أي بارت وبارت ناقص', async () => {
  for (const format of ['zip', '7z', 'tar.gz']) {
    const d = dir(); const out = path.join(d, 'p' + E.FORMATS[format].ext);
    const r = await E.create(out, [SRC], { format, volume: 200000 });
    assert.ok(r.volumes >= 5, format + ' ' + r.volumes); assert.match(r.file, /\.001$/);
    for (const v of E.volumesOf(r.file).slice(0, -1)) assert.equal(fs.statSync(v).size, 200000);
    const info = await E.list(out + '.003'); assert.equal(info.file, out + '.001'); assert.equal(info.files, 4); assert.equal(info.writable, false);
    await E.extract(info, path.join(d, 'o')); assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
    fs.rmSync(out + '.003');
    await assert.rejects(async () => E.extract(await E.list(out + '.001'), path.join(d, 'bad')), (e) => ['missingVolume', 'truncated', 'notArchive', 'corrupt', 'failed'].includes(e.code));
  }
  const d = dir(); const one = await E.create(path.join(d, 'one.7z'), [SRC], { format: '7z', volume: 50e6 });
  assert.equal(one.file, path.join(d, 'one.7z')); assert.equal(one.volumes, 1);
});

test('كلمة السر (عربي) وإخفاء الأسماء', async () => {
  for (const format of ['zip', '7z']) {
    const d = dir(); const out = path.join(d, 's' + E.FORMATS[format].ext); const secret = format === '7z' ? 'سر 12 %3\\' : 'pa ss1%2\\';
    await assert.rejects(E.create(out, [SRC], { format, password: 'a"b' }), code('quotePassword'));
    if (format === 'zip') await assert.rejects(E.create(out, [SRC], { format, password: 'سر' }), code('zipPassword'));
    await E.create(out, [SRC], { format, password: secret, encryptNames: format === '7z' });
    if (format === '7z') await assert.rejects(E.list(out), code('password'));
    const info = await E.list(out, { password: secret }); assert.ok(info.encrypted);
    await assert.rejects(E.extract(info, path.join(d, 'w'), { password: 'غلط' }), code('password'));
    await assert.rejects(E.extract(info, path.join(d, 'w2')), code('password'));
    await E.extract(info, path.join(d, 'o'), { password: secret }); assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
  }
});

test('إضافة وحذف وإعادة تسمية', async () => {
  for (const format of ['zip', '7z']) {
    const d = dir(); const out = path.join(d, 'e' + E.FORMATS[format].ext); await E.create(out, [SRC], { format });
    const extra = path.join(d, 'جديد.txt'); fs.writeFileSync(extra, 'new');
    let info = await E.list(out); assert.ok(info.writable);
    await E.add(info, [extra], { into: 'ملفاتي/صور' });
    info = await E.list(out); assert.ok(info.entries.some((e) => e.path === 'ملفاتي/صور/جديد.txt')); assert.ok(!info.entries.some((e) => e.path === 'جديد.txt'));
    await E.rename(info, [['ملفاتي/صور', 'ملفاتي/photos']]);
    info = await E.list(out); assert.ok(info.entries.some((e) => e.path === 'ملفاتي/photos/sub dir/x.txt'), JSON.stringify(info.entries.map((e) => e.path)));
    await E.remove(info, ['ملفاتي/photos']);
    info = await E.list(out); assert.equal(info.files, 2);
  }
});

test('فك مختار بدون المسار الطويل + أوضاع التعارض', async () => {
  for (const format of ['7z', 'tar.gz']) {
    const d = dir(); const out = path.join(d, 'a' + E.FORMATS[format].ext); await E.create(out, [SRC], { format }); const info = await E.list(out);
    const o = path.join(d, 'o'); const sel = { paths: ['ملفاتي/صور/sub dir'], strip: 'ملفاتي/صور' };
    await E.extract(info, o, sel); assert.deepEqual(Object.keys(tree(o)), ['sub dir/x.txt']);
    fs.writeFileSync(path.join(o, 'sub dir', 'x.txt'), 'mine');
    assert.deepEqual(await E.conflicts(info, o, sel), ['sub dir/x.txt']);
    await E.extract(info, o, { ...sel, overwrite: 'skip' }); assert.equal(fs.readFileSync(path.join(o, 'sub dir', 'x.txt'), 'utf8'), 'mine');
    await E.extract(info, o, { ...sel, overwrite: 'rename' }); assert.equal(Object.keys(tree(o)).length, 2);
    await E.extract(info, o, { ...sel, overwrite: 'overwrite' }); assert.equal(fs.readFileSync(path.join(o, 'sub dir', 'x.txt'), 'utf8'), 'x');
    assert.equal((await E.readEntry(info, 'ملفاتي/صور/sub dir/x.txt')).toString(), 'x');
    assert.deepEqual(fs.readdirSync(o), ['sub dir']);
  }
});

test('فك ذكي يحدد المجلد', async () => {
  const d = dir(); const a = path.join(d, 'one.zip'), b = path.join(d, 'many.part.zip');
  await E.create(a, [SRC], {}); await E.create(b, [path.join(SRC, 'ملاحظات.txt'), path.join(SRC, '-dash @name.txt')], {});
  assert.equal(await E.resolveDest(await E.list(a), d, 'smart'), d);
  assert.equal(await E.resolveDest(await E.list(b), d, 'smart'), path.join(d, 'many.part'));
});

test('تجزئة ودمج أي ملف', async () => {
  const d = dir(); const f = path.join(SRC, 'صور', 'big.bin');
  const r = await E.splitFile(f, d, 250000); assert.equal(r.volumes, 4);
  await E.joinFiles(path.join(d, 'big.bin.002'), path.join(d, 'back.bin')); assert.ok(fs.readFileSync(f).equals(fs.readFileSync(path.join(d, 'back.bin'))));
  fs.rmSync(path.join(d, 'big.bin.002'));
  await assert.rejects(E.joinFiles(path.join(d, 'big.bin.001'), path.join(d, 'z.bin')), code('missingVolume')); assert.ok(!fs.existsSync(path.join(d, 'z.bin')));
});

test('ملف EXE يفك نفسه + صانع التنصيب', async () => {
  const d = dir(); const ico = path.join(__dirname, '..', 'build', 'file.ico');
  const r = await E.create(path.join(d, 'فك.exe'), [SRC], { format: 'exe', icon: ico });
  assert.equal(fs.readFileSync(r.file).subarray(0, 2).toString(), 'MZ');
  await E.extract(await E.list(r.file), path.join(d, 'o')); assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
  const app = path.join(d, 'app'); fs.mkdirSync(app); fs.writeFileSync(path.join(app, 'setup.cmd'), 'echo hi');
  const s = await E.makeSetup(path.join(d, 'Setup.exe'), app, { title: 'برنامجي', run: 'setup.cmd', icon: ico });
  assert.ok(fs.readFileSync(s.file).includes(Buffer.from('RunProgram="setup.cmd"')));
  assert.equal((await E.list(s.file)).files, 1);
});

test('تحويل الصيغ', async () => {
  const d = dir(); await E.create(path.join(d, 'a.zip'), [SRC], {});
  const r = await E.convert(await E.list(path.join(d, 'a.zip')), path.join(d, 'b.7z'), { format: '7z' });
  await E.extract(await E.list(r.file), path.join(d, 'o')); assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
  assert.deepEqual(fs.readdirSync(d).sort(), ['a.zip', 'b.7z', 'o']);
});

test('ملف تالف / مو أرشيف / إلغاء / ما يستبدل', async () => {
  const d = dir(); const j = path.join(d, 'j.zip'); fs.writeFileSync(j, 'not an archive');
  await assert.rejects(E.list(j), code('notArchive'));
  const z = path.join(d, 'c.7z'); await E.create(z, [SRC], { format: '7z', level: 'store' });
  const b = fs.readFileSync(z); for (let i = 5000; i < 5100; i++) b[i] ^= 255; fs.writeFileSync(z, b);
  await assert.rejects(async () => E.test(await E.list(z)), code('corrupt'));
  await assert.rejects(E.create(z, [SRC], { format: '7z' }), code('outExists'));
  const big = path.join(d, 'big'); fs.writeFileSync(big, crypto.randomBytes(40e6)); const ctl = E.newCtl();
  const p = E.create(path.join(d, 'x.7z'), [big], { format: '7z', level: 'ultra', ctl }); setTimeout(() => E.cancel(ctl), 400);
  await assert.rejects(p, code('cancelled')); assert.ok(!fs.readdirSync(d).some((x) => x.startsWith('x.7z')));
});

test('أسماء خبيثة ../ ما تطلع برا المجلد', async () => {
  const d = dir(); const name = Buffer.from('../../evil.txt'); const data = Buffer.from('evil'); const crc = require('zlib').crc32(data);
  const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(crc, 14); l.writeUInt32LE(4, 18); l.writeUInt32LE(4, 22); l.writeUInt16LE(name.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(4, 20); c.writeUInt32LE(4, 24); c.writeUInt16LE(name.length, 28);
  const off = 30 + name.length + 4; const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + name.length, 12); e.writeUInt32LE(off, 16);
  const z = path.join(d, 'evil.zip'); fs.writeFileSync(z, Buffer.concat([l, name, data, c, name, e]));
  const o = path.join(d, 'a', 'b'); await E.extract(await E.list(z), o).catch(() => {});
  assert.ok(!fs.existsSync(path.join(d, 'evil.txt')));
});

test('RAR عبر WinRAR (إذا منصب)', { skip: !E.findRar() }, async () => {
  const d = dir(); const r = await E.create(path.join(d, 'r.rar'), [SRC], { format: 'rar', password: 'abc', encryptNames: true });
  await assert.rejects(E.list(r.file), code('password'));
  await E.extract(await E.list(r.file, { password: 'abc' }), path.join(d, 'o'), { password: 'abc' }); assert.deepEqual(tree(path.join(d, 'o', 'ملفاتي')), WANT);
  const v = await E.create(path.join(d, 'v.rar'), [SRC], { format: 'rar', volume: 200000 }); assert.ok(v.volumes >= 5); assert.match(v.file, /part0*1\.rar$/);
  const info = await E.list(E.volumesOf(v.file)[2]); await E.extract(info, path.join(d, 'o2')); assert.deepEqual(tree(path.join(d, 'o2', 'ملفاتي')), WANT);
});

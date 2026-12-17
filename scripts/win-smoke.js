// فحص النسخة المنصّبة على ويندوز حقيقي: الربط، ملفات EXE، المهام السريعة، والواجهة
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const E = require('../src/engine');
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'IBRA ZIP', 'IBRA ZIP.exe');
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-')); const out = path.resolve('smoke'); fs.mkdirSync(out, { recursive: true });
const reg = (k, v) => { const r = spawnSync('reg', ['query', k, ...(v ? ['/v', v] : ['/ve'])], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : null; };
const C = 'HKCU\\Software\\Classes\\';
const wait = async (f, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
const step = (n) => console.log('✔', n);
(async () => {
  assert(fs.existsSync(exe), 'installed exe');
  assert(reg(C + 'Directory\\shell\\IbraZip', 'MUIVerb')); assert(/--here/.test(reg(C + 'SystemFileAssociations\\.rar\\shell\\IbraZipX\\shell\\1here\\command') || ''), 'rar menu'); assert(/file\.ico/.test(reg(C + 'IbraZip.Archive\\DefaultIcon'))); step('registry');

  const src = path.join(W, 'ملفاتي'); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'ملاحظة.txt'), 'هلا'); fs.writeFileSync(path.join(src, 'run.cmd'), `@echo ok> "${path.join(W, 'ran.txt')}"\r\n`);
  // ملف يفك نفسه يشتغل فعلاً
  const s = await E.create(path.join(W, 'sfx.exe'), [src], { format: 'exe', icon: path.resolve('build/file.ico') });
  execFileSync(s.file, ['-y', '-o' + path.join(W, 'sfxout')], { timeout: 60000 }); assert.equal(fs.readFileSync(path.join(W, 'sfxout', 'ملفاتي', 'ملاحظة.txt'), 'utf8'), 'هلا'); step('self-extracting exe');
  const su = await E.makeSetup(path.join(W, 'Setup.exe'), src, { title: 'تجربة', run: 'run.cmd', icon: path.resolve('build/icon.ico') });
  spawnSync(su.file, ['-y'], { timeout: 60000 }); assert(await wait(() => fs.existsSync(path.join(W, 'ran.txt')), 20000), 'setup ran program'); step('setup maker exe');
  // ترميز عربي قديم (1256)
  const py = `import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],'w')\ni=zipfile.ZipInfo('x');i.filename='QQQQ.txt';z.writestr(i,'a');z.close()\nb=open(sys.argv[1],'rb').read().replace(b'QQQQ','\\u0645\\u0644\\u0641\\u064a'.encode('cp1256'));open(sys.argv[1],'wb').write(b)`;
  spawnSync('python', ['-c', py, path.join(W, 'old.zip')]); const old = await E.list(path.join(W, 'old.zip'), { codepage: '1256' }); assert.equal(old.entries[0].path, 'ملفي.txt'); step('arabic 1256 names');
  // علامة «من الإنترنت» تنتقل للملفات المفكوكة
  const z = await E.create(path.join(W, 'net.zip'), [src], {}); fs.writeFileSync(z.file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n'); await E.extract(await E.list(z.file), path.join(W, 'net')); assert(/ZoneId=3/.test(fs.readFileSync(path.join(W, 'net', 'ملفاتي', 'run.cmd') + ':Zone.Identifier', 'utf8'))); step('mark of the web');

  // أوامر الزر اليمين من النسخة المنصّبة
  spawnSync(exe, ['--zip', src], { timeout: 60000 }); assert(await wait(() => fs.existsSync(path.join(W, 'ملفاتي.zip')))); step('right-click zip');
  const many = path.join(W, 'multi'); fs.mkdirSync(many); fs.copyFileSync(path.join(W, 'ملفاتي.zip'), path.join(many, 'a.zip')); spawnSync(exe, ['--to', path.join(many, 'a.zip')], { timeout: 60000 }); assert(await wait(() => fs.existsSync(path.join(many, 'a', 'ملفاتي', 'ملاحظة.txt')))); step('right-click extract');
  spawnSync('taskkill', ['/F', '/IM', 'IBRA ZIP.exe']);

  const { _electron } = require('playwright-core');
  const a = await _electron.launch({ executablePath: exe, args: [path.join(W, 'ملفاتي.zip')] }); const p = await a.firstWindow(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.waitForSelector('.arc [data-i]', { timeout: 60000 }); await p.waitForTimeout(800); await p.screenshot({ path: path.join(out, 'archive.png') }); step('open by double-click');
  await p.click('[data-go=settings]'); await p.waitForSelector('#rMenu:checked', { state: 'attached' }); await p.locator('label:has(#rDef)').click(); assert(await wait(() => /IbraZip\.Archive/.test(reg(C + '.rar') || ''))); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, 'settings.png') }); step('set default app');
  await p.locator('label:has(#rDef)').click(); assert(await wait(() => !/IbraZip\.Archive/.test(reg(C + '.rar') || ''))); step('restore default app');
  await p.click('[data-go=home]'); await p.waitForTimeout(6000); await p.screenshot({ path: path.join(out, 'home.png') }); console.log('store slider visible:', await p.locator('.iss').count()); assert.deepEqual(errs, []); await a.close(); step('ui');

  execFileSync(path.join(path.dirname(exe), 'Uninstall IBRA ZIP.exe'), ['/S']); assert(await wait(() => !fs.existsSync(exe) && reg(C + 'Directory\\shell\\IbraZip', 'MUIVerb') === null && reg(C + 'IbraZip.Archive') === null), 'clean uninstall'); step('clean uninstall');
})().catch((e) => { console.error('✖', e); process.exit(1); });

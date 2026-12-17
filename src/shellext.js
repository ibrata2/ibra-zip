// IBRA ZIP — القائمة الرئيسية للزر اليمين بويندوز 11
// الويندوز يعرض بالقائمة الرئيسية فقط الإضافات المسجلة كحزمة. التسجيل يحتاج موافقة المسؤول مرة وحدة
'use strict';
const { execFile } = require('child_process'); const path = require('path'), fs = require('fs'), os = require('os');
const NAME = 'IBRAPROGRAM.IbraZip.Shell', VERSION = '1.0.0.0', DIR = 'shell-1';
const supported = () => process.platform === 'win32' && process.arch === 'x64' && Number(os.release().split('.')[2] || 0) >= 22000;
const enc = (s) => Buffer.from(s, 'utf16le').toString('base64'); const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const ps = (s, timeout = 120000) => new Promise((r) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc("$ProgressPreference='SilentlyContinue'\n[Console]::OutputEncoding=[Text.Encoding]::UTF8\n" + s)], { windowsHide: true, timeout }, (e, out, err) => r({ ok: !e, out: String(out || '').trim(), err: String(err || '') })));
async function state(appDir) { // مسجلة، وبنفس مكان البرنامج الحالي؟
  if (!supported()) return false; const r = await ps(`$p=Get-AppxPackage -Name ${q(NAME)} | Select-Object -First 1; if($p){ 'V='+$p.Version; 'E='+$p.EffectiveExternalPath }`); const v = (/^V=(.*)$/m.exec(r.out) || [])[1], loc = ((/^E=(.*)$/m.exec(r.out) || [])[1] || '').trim(); if (!v || v.trim() !== VERSION) return false;
  return !loc || !appDir || path.resolve(loc).toLowerCase() === path.resolve(appDir, 'resources', DIR).toLowerCase();
}
// مهم: مكان الحزمة هو مجلد shell-1 فقط. إذا صار مجلد البرنامج كله، IBRA ZIP.exe ياخذ هوية الحزمة ويطيح عند التشغيل
async function install(appDir) {
  const msix = path.join(appDir, 'resources', DIR, 'IbraZipShell.msix'); if (!supported() || !fs.existsSync(msix)) return { ok: false, code: 'shellNo' };
  const log = path.join(os.tmpdir(), `ibrazip-shell-${process.pid}-${Date.now()}.txt`);
  const inner = `$ProgressPreference='SilentlyContinue'; try { Get-AppxPackage -Name ${q(NAME)} | Remove-AppxPackage -ErrorAction SilentlyContinue; Add-AppxPackage -Path ${q(msix)} -ExternalLocation ${q(path.join(appDir, 'resources', DIR))} -AllowUnsigned -ErrorAction Stop; 'ok' | Out-File -LiteralPath ${q(log)} -Encoding utf8 } catch { [string]$_.Exception.Message | Out-File -LiteralPath ${q(log)} -Encoding utf8 }`;
  const r = await ps(`try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',${q(enc(inner))} -ErrorAction Stop } catch { 'denied' }`, 180000);
  let msg = ''; try { msg = fs.readFileSync(log, 'utf8').replace(/^\uFEFF/, '').trim(); fs.rmSync(log, { force: true }); } catch { }
  if (/denied/.test(r.out)) return { ok: false, code: 'shellDenied' }; return (await state(appDir)) ? { ok: true } : { ok: false, code: 'shellFail', detail: msg || r.err };
}
const remove = async () => { if (supported()) await ps(`Get-AppxPackage -Name ${q(NAME)} | Remove-AppxPackage`); };
module.exports = { supported, state, install, remove, NAME, VERSION, DIR };

// يبني إضافة القائمة الرئيسية لويندوز 11 (DLL + حزمة MSIX خفيفة). ويندوز فقط، يحتاج Visual C++ و Windows SDK
'use strict';
const { execFileSync } = require('child_process'); const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, 'shell'), out = path.join(root, 'engine', 'shell'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
if (process.platform !== 'win32') { fs.writeFileSync(path.join(out, 'skipped.txt'), ''); console.log('shell extension skipped (Windows only)'); process.exit(0); }
const pf = process.env['ProgramFiles(x86)']; const vs = execFileSync(path.join(pf, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe'), ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' }).trim();
const tmp = path.join(root, 'dist', 'shell-tmp'); fs.mkdirSync(tmp, { recursive: true }); const bat = path.join(tmp, 'b.cmd');
fs.writeFileSync(bat, `@call "${vs}\\VC\\Auxiliary\\Build\\vcvars64.bat" >nul\r\n@cl /nologo /utf-8 /std:c++17 /EHsc /O1 /MT /W3 /DUNICODE /LD "${src}\\IbraZipShell.cpp" /Fo"${tmp}\\\\" /Fe"${out}\\IbraZipShell.dll" /link /DEF:"${src}\\IbraZipShell.def" /IMPLIB:"${tmp}\\x.lib" || exit /b 1\r\n@cl /nologo /utf-8 /O1 /MT "${src}\\Host.cpp" /Fo"${tmp}\\\\" /Fe"${out}\\IbraZipShellHost.exe" /link /SUBSYSTEM:WINDOWS\r\n`);
execFileSync('cmd.exe', ['/c', bat], { stdio: 'inherit' });
const kits = path.join(pf, 'Windows Kits', '10', 'bin'); const ver = fs.readdirSync(kits).filter((v) => fs.existsSync(path.join(kits, v, 'x64', 'makeappx.exe'))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
const pk = path.join(tmp, 'pkg'); fs.rmSync(pk, { recursive: true, force: true }); fs.mkdirSync(pk); for (const f of ['AppxManifest.xml', 'logo.png', 'logo44.png']) fs.copyFileSync(path.join(src, f), path.join(pk, f));
execFileSync(path.join(kits, ver, 'x64', 'makeappx.exe'), ['pack', '/o', '/nv', '/d', pk, '/p', path.join(out, 'IbraZipShell.msix')], { stdio: 'inherit' }); fs.rmSync(tmp, { recursive: true, force: true }); console.log(fs.readdirSync(out));

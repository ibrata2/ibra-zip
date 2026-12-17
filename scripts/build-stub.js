// يبني قالب ملف التنصيب المُحزّم (engine/win/setup.stub) بمترجم C# الموجود بالويندوز نفسه (أو mcs على لينكس للاختبار)
'use strict';
const { execFileSync } = require('child_process'); const fs = require('fs'), path = require('path'), zlib = require('zlib'), os = require('os');
const root = path.join(__dirname, '..'), eng = path.join(root, 'engine', 'win'), src = path.join(root, 'stub'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stub-'));
const res = ['7z.exe', '7z.dll'].map((n) => { const f = path.join(tmp, n + '.gz'); fs.writeFileSync(f, zlib.gzipSync(fs.readFileSync(path.join(eng, n)), { level: 9 })); return `-resource:${f},${n}.gz`; });
const win = process.platform === 'win32'; const out = path.join(eng, 'setup.stub');
const csc = win ? path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe') : 'mcs';
execFileSync(csc, [...(win ? ['-nologo', '-utf8output', '-win32manifest:' + path.join(src, 'app.manifest'), '-win32icon:' + path.join(root, 'build', 'icon.ico')] : ['-langversion:5', '-win32icon:' + path.join(root, 'build', 'icon.ico')]), '-codepage:65001', '-target:winexe', '-platform:anycpu', '-optimize+', '-out:' + out, '-r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll', ...res, path.join(src, 'Core.cs'), path.join(src, 'Ui.cs')], { stdio: 'inherit' });
execFileSync(csc, [...(win ? ['-nologo', '-utf8output'] : ['-langversion:5']), '-codepage:65001', '-target:exe', '-platform:anycpu', '-optimize+', '-out:' + path.join(eng, 'regscan.exe'), '-r:System.dll,System.Core.dll,System.Web.Extensions.dll', path.join(src, 'RegScan.cs')], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true }); console.log('setup.stub', fs.statSync(out).size);

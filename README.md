<p align="center"><img src="build/icon.png" width="170" alt="IBRA ZIP"></p>

# IBRA ZIP

برنامج ويندوز مجاني لفتح وضغط وتجزئة الملفات المضغوطة.

**برمجة وتطوير ابراهيم الخزرجي** — [موقع تطبيقاتي](https://ibraprogram.netlify.app/) • [تيليكرام](https://t.me/ibraprogram) • تيك توك: ibraprogram

![الرئيسية](docs/store/01-home.jpg)
![داخل ملف مضغوط](docs/store/02-archive.jpg)

## المميزات
- **فتح:** ZIP وRAR (القديم وRAR5) و7z وTAR وGZ وBZ2 وXZ وZST وISO وCAB وMSI وWIM وأغلب ملفات التنصيب EXE.
- **ضغط:** ZIP و7z وTAR وTAR.GZ وTAR.XZ وTAR.BZ2 وWIM. إنشاء RAR متوفر إذا WinRAR منصب بالجهاز، لأن الصيغة ملكه.
- **بارتات:** تقسيم بأي حجم، فتح من أي بارت، تجزئة ودمج أي ملف.
- **حماية:** AES-256 وإخفاء الأسماء بصيغة 7z. كلمات السر ما تنحفظ على القرص.
- **EXE:** ملف يفك نفسه، وصانع ملف Setup يشغل برنامج بعد الفك.
- **تعديل داخل الأرشيف:** إضافة، حذف، تسمية، معاينة نصوص وصور.
- **حزم البرامج:** ملف Setup واحد من برنامج أو أكثر منصّب بجهازك، ويا الرجستري والخدمات والاختصارات (`src/repack.js` + قالب التنصيب `stub/`).
- **أدوات:** تحويل الصيغ، فك مجموعة، بصمات، مولّد كلمات سر، فحص بحماية الويندوز.
- **ويندوز:** القائمة الرئيسية للزر اليمين بويندوز 11 (`shell/`: إضافة IExplorerCommand بحزمة MSIX غير موقّعة، تتسجل بموافقة المسؤول)، ربط الامتدادات، سحب وإفلات، تحديث داخلي.

## التطوير
```bash
npm install
npm run stub     # يبني قالب ملف التنصيب (C#)
npm start        # على ويندوز
npm test         # اختبارات المحرك
npm run dist     # dist/IBRA-ZIP-Setup-<version>.exe (يحتاج NSIS)
```
على لينكس: `IBRA_7Z=/path/to/7zz npm test`.

## نشر إصدار جديد
غيّر `version` بملف `package.json`، اكتب `releases/notes/<الإصدار>.md`، وارفع على `main`. الباقي تلقائي: بناء، تجربة على ويندوز حقيقي، ونشر.

## التراخيص
مجلد `engine/win` بيه ملفات 7-Zip 26.00 الرسمية من Igor Pavlov بدون تعديل (GNU LGPL، وكود RAR بقيود unRAR، شوف `engine/win/License.txt`)، و`7zSD.sfx` من LZMA SDK (ملك عام). المصدر: https://www.7-zip.org و https://github.com/ip7z/7zip. خط Cairo برخصة OFL.

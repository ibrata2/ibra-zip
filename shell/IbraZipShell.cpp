// IBRA ZIP — أوامر القائمة الرئيسية للزر اليمين بويندوز 11 (IExplorerCommand)
// برمجة وتطوير ابراهيم الخزرجي — IBRAPROGRAM
#define _WIN32_WINNT 0x0A00
#define NTDDI_VERSION 0x0A00000C
#include <windows.h>
#include <shobjidl_core.h>
#include <shlwapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shldisp.h>
#include <exdisp.h>
#include <servprov.h>
#include <wrl/module.h>
#include <wrl/implements.h>
#include <string>
#include <vector>
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "oleaut32.lib")
#pragma comment(lib, "runtimeobject.lib")
using namespace Microsoft::WRL;
static HMODULE g_mod;

static std::wstring ExePath() { // resources\shell-N\IbraZipShell.dll  →  IBRA ZIP.exe
  wchar_t b[2048]; DWORD n = GetModuleFileNameW(g_mod, b, 2048); std::wstring s(b, n);
  for (int i = 0; i < 3; i++) { size_t p = s.find_last_of(L'\\'); if (p == std::wstring::npos) return L""; s.resize(p); }
  return s + L"\\IBRA ZIP.exe";
}
static bool Arabic() { wchar_t v[8] = L""; DWORD c = sizeof(v); RegGetValueW(HKEY_CURRENT_USER, L"Software\\IbraZip", L"Lang", RRF_RT_REG_SZ, nullptr, v, &c); return _wcsicmp(v, L"en") != 0; }
static std::vector<std::wstring> Paths(IShellItemArray* a) {
  std::vector<std::wstring> r; DWORD n = 0; if (!a || FAILED(a->GetCount(&n))) return r;
  for (DWORD i = 0; i < n; i++) { ComPtr<IShellItem> it; PWSTR p = nullptr; if (SUCCEEDED(a->GetItemAt(i, &it)) && SUCCEEDED(it->GetDisplayName(SIGDN_FILESYSPATH, &p)) && p) { r.push_back(p); CoTaskMemFree(p); } }
  return r;
}
static bool IsArchive(const std::wstring& p) {
  static const wchar_t* X[] = { L"zip", L"zipx", L"rar", L"7z", L"tar", L"gz", L"tgz", L"bz2", L"tbz2", L"xz", L"txz", L"zst", L"tzst", L"lzh", L"arj", L"cab", L"iso", L"wim", L"msi", L"jar", L"apk", L"deb", L"rpm", L"cbz", L"cbr", L"dmg", L"vhd", L"001" };
  const wchar_t* e = PathFindExtensionW(p.c_str()); if (!*e) return false; for (auto x : X) if (_wcsicmp(e + 1, x) == 0) return true; return false;
}
static bool AllArchives(IShellItemArray* a) { DWORD n = 0; if (!a || FAILED(a->GetCount(&n)) || !n || n > 200) return false; for (auto& p : Paths(a)) if (!IsArchive(p)) return false; return true; }
static std::wstring Leaf(const std::wstring& p) { std::wstring s = p; while (!s.empty() && s.back() == L'\\') s.pop_back(); size_t i = s.find_last_of(L'\\'); return i == std::wstring::npos ? s : s.substr(i + 1); }
static std::wstring Base(IShellItemArray* a) { // نفس الاسم اللي يطلعه البرنامج
  auto v = Paths(a); if (v.empty()) return L""; std::wstring s;
  if (v.size() == 1) { s = Leaf(v[0]); if (!PathIsDirectoryW(v[0].c_str())) { size_t d = s.find_last_of(L'.'); if (d != std::wstring::npos && d > 0) s.resize(d); } } else { std::wstring up = v[0]; size_t i = up.find_last_of(L'\\'); if (i != std::wstring::npos) up.resize(i); s = Leaf(up); }
  if (s.size() > 40) s = s.substr(0, 37) + L"..."; return s;
}
static std::wstring Quote(const std::wstring& p) { std::wstring s = p; if (!s.empty() && s.back() == L'\\') s += L'\\'; return L"\"" + s + L"\""; }
static HRESULT Launch(const wchar_t* verb, IShellItemArray* a) {
  auto v = Paths(a); if (v.empty()) return S_OK; std::wstring args = verb; for (auto& p : v) args += L" " + Quote(p);
  if (args.size() > 1800) { // عدد كبير من الملفات: نمررهم بملف قائمة
    wchar_t d[MAX_PATH], f[MAX_PATH]; if (!GetTempPathW(MAX_PATH, d) || !GetTempFileNameW(d, L"ibz", 0, f)) return E_FAIL;
    HANDLE h = CreateFileW(f, GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return E_FAIL; DWORD w; for (auto& p : v) { std::wstring l = p + L"\n"; WriteFile(h, l.data(), (DWORD)(l.size() * 2), &w, nullptr); } CloseHandle(h); args = std::wstring(verb) + L" " + Quote(std::wstring(L"--list=") + f);
  }
  // التشغيل عن طريق المستكشف نفسه: إذا شغلناه من هنا ياخذ هوية الحزمة ومحرك الواجهة (Chromium) يطيح
  std::wstring exe = ExePath(), cwd = exe.substr(0, exe.find_last_of(L'\\'));
  ComPtr<IShellWindows> w; ComPtr<IDispatch> d; long hwnd = 0; VARIANT e = {}; VARIANT loc = {}; loc.vt = VT_I4; loc.lVal = CSIDL_DESKTOP;
  ComPtr<IServiceProvider> sp; ComPtr<IShellBrowser> br; ComPtr<IShellView> vw; ComPtr<IDispatch> bg; ComPtr<IShellFolderViewDual> fv; ComPtr<IDispatch> ap; ComPtr<IShellDispatch2> sh; HRESULT hr;
  if (SUCCEEDED(hr = CoCreateInstance(CLSID_ShellWindows, nullptr, CLSCTX_LOCAL_SERVER, IID_PPV_ARGS(&w))) && SUCCEEDED(hr = w->FindWindowSW(&loc, &e, SWC_DESKTOP, &hwnd, SWFO_NEEDDISPATCH, &d)) && d && SUCCEEDED(hr = d.As(&sp)) && SUCCEEDED(hr = sp->QueryService(SID_STopLevelBrowser, IID_PPV_ARGS(&br))) && SUCCEEDED(hr = br->QueryActiveShellView(&vw))
    && SUCCEEDED(hr = vw->GetItemObject(SVGIO_BACKGROUND, IID_PPV_ARGS(&bg))) && SUCCEEDED(hr = bg.As(&fv)) && SUCCEEDED(hr = fv->get_Application(&ap)) && SUCCEEDED(hr = ap.As(&sh))) {
    AllowSetForegroundWindow(ASFW_ANY); BSTR f = SysAllocString(exe.c_str()); VARIANT va, vd, vo = {}, vs = {}; va.vt = VT_BSTR; va.bstrVal = SysAllocString(args.c_str()); vd.vt = VT_BSTR; vd.bstrVal = SysAllocString(cwd.c_str()); vs.vt = VT_I4; vs.lVal = SW_SHOWNORMAL;
    hr = sh->ShellExecuteW(f, va, vd, vo, vs); SysFreeString(f); VariantClear(&va); VariantClear(&vd); if (hr == S_OK) return S_OK;
  }
  return FAILED(hr) ? hr : E_FAIL;
}

struct Def { const wchar_t* verb; const wchar_t* ar; const wchar_t* en; int kind; }; // kind: 0 دائماً، 1 أرشيف فقط، 2 عنوان باسم الملف
static const Def DEFS[] = {
  { L"--here", L"فك هنا", L"Extract here", 1 }, { L"--to", L"فك إلى مجلد باسم الملف", L"Extract to a named folder", 1 }, { L"--open", L"فتح المحتوى", L"Open contents", 1 }, { L"--test", L"فحص سلامة الملف", L"Test archive", 1 },
  { L"--add", L"ضغط مع خيارات...", L"Compress with options...", 0 }, { L"--zip", L"ضغط إلى \x2066%s.zip\x2069", L"Compress to \"%s.zip\"", 2 }, { L"--7z", L"ضغط إلى \x2066%s.7z\x2069", L"Compress to \"%s.7z\"", 2 } };

class Command : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IExplorerCommand> {
  const Def* _d;
public:
  Command(const Def* d) : _d(d) {}
  IFACEMETHODIMP GetTitle(IShellItemArray* a, LPWSTR* o) override { std::wstring f = Arabic() ? _d->ar : _d->en; size_t i = f.find(L"%s"); if (i != std::wstring::npos) f.replace(i, 2, Base(a)); return SHStrDupW(f.c_str(), o); }
  IFACEMETHODIMP GetIcon(IShellItemArray*, LPWSTR* o) override { return SHStrDupW((ExePath() + L",0").c_str(), o); }
  IFACEMETHODIMP GetToolTip(IShellItemArray*, LPWSTR* o) override { *o = nullptr; return E_NOTIMPL; }
  IFACEMETHODIMP GetCanonicalName(GUID* g) override { *g = GUID_NULL; return S_OK; }
  IFACEMETHODIMP GetState(IShellItemArray* a, BOOL, EXPCMDSTATE* s) override { *s = _d->kind == 1 && !AllArchives(a) ? ECS_HIDDEN : ECS_ENABLED; return S_OK; }
  IFACEMETHODIMP Invoke(IShellItemArray* a, IBindCtx*) override { return Launch(_d->verb, a); }
  IFACEMETHODIMP GetFlags(EXPCMDFLAGS* f) override { *f = ECF_DEFAULT; return S_OK; }
  IFACEMETHODIMP EnumSubCommands(IEnumExplorerCommand** e) override { *e = nullptr; return E_NOTIMPL; }
};
class Enum : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IEnumExplorerCommand> {
  ULONG _i = 0;
public:
  IFACEMETHODIMP Next(ULONG c, IExplorerCommand** o, ULONG* got) override { ULONG n = 0; while (n < c && _i < ARRAYSIZE(DEFS)) { auto k = Make<Command>(&DEFS[_i++]); if (!k) return E_OUTOFMEMORY; o[n++] = k.Detach(); } if (got) *got = n; return n == c ? S_OK : S_FALSE; }
  IFACEMETHODIMP Skip(ULONG c) override { _i += c; return S_OK; } IFACEMETHODIMP Reset() override { _i = 0; return S_OK; } IFACEMETHODIMP Clone(IEnumExplorerCommand** o) override { *o = nullptr; return E_NOTIMPL; }
};
class __declspec(uuid("6E1B7C52-3D0A-4F6E-9B41-1BA0A21B5A50")) Root : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IExplorerCommand> {
public:
  IFACEMETHODIMP GetTitle(IShellItemArray*, LPWSTR* o) override { return SHStrDupW(L"IBRA ZIP", o); }
  IFACEMETHODIMP GetIcon(IShellItemArray*, LPWSTR* o) override { return SHStrDupW((ExePath() + L",0").c_str(), o); }
  IFACEMETHODIMP GetToolTip(IShellItemArray*, LPWSTR* o) override { *o = nullptr; return E_NOTIMPL; }
  IFACEMETHODIMP GetCanonicalName(GUID* g) override { *g = __uuidof(Root); return S_OK; }
  IFACEMETHODIMP GetState(IShellItemArray*, BOOL, EXPCMDSTATE* s) override { *s = ECS_ENABLED; return S_OK; }
  IFACEMETHODIMP Invoke(IShellItemArray*, IBindCtx*) override { return S_OK; }
  IFACEMETHODIMP GetFlags(EXPCMDFLAGS* f) override { *f = ECF_HASSUBCOMMANDS; return S_OK; }
  IFACEMETHODIMP EnumSubCommands(IEnumExplorerCommand** e) override { auto x = Make<Enum>(); if (!x) return E_OUTOFMEMORY; *e = x.Detach(); return S_OK; }
};
CoCreatableClass(Root)
STDAPI DllGetClassObject(REFCLSID c, REFIID i, void** o) { return Module<InProc>::GetModule().GetClassObject(c, i, o); }
STDAPI DllCanUnloadNow() { return Module<InProc>::GetModule().GetObjectCount() == 0 ? S_OK : S_FALSE; }
BOOL APIENTRY DllMain(HMODULE m, DWORD r, LPVOID) { if (r == DLL_PROCESS_ATTACH) { g_mod = m; DisableThreadLibraryCalls(m); } return TRUE; }

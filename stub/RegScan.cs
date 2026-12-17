// IBRA ZIP — قارئ الرجستري لحزم البرامج: بحث سريع عن مسارات عدة برامج بمرور واحد، وتصدير مفاتيح كاملة (قراءة فقط، Unicode كامل)
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

static class RegScan {
  static readonly HashSet<string> Skip = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    @"HKLM\SOFTWARE\Microsoft", @"HKCU\Software\Microsoft", @"HKLM\SOFTWARE\WOW6432Node\Microsoft", @"HKLM\SOFTWARE\WOW6432Node\Classes", @"HKLM\SOFTWARE\Policies", @"HKCU\Software\Policies", @"HKLM\SOFTWARE\Classes\Installer", @"HKLM\SOFTWARE\Classes\Interface", @"HKLM\SOFTWARE\Classes\WOW6432Node\Interface",
    @"HKLM\SOFTWARE\Classes\Extensions", @"HKLM\SOFTWARE\Classes\ActivatableClasses", @"HKCU\Software\Classes\Local Settings", @"HKCU\Software\Classes\Extensions", @"HKCU\Software\Classes\ActivatableClasses", @"HKLM\SOFTWARE\Classes\Local Settings" };
  static readonly string[] Roots = { @"HKLM\SOFTWARE", @"HKCU\Software", @"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths", @"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Run", @"HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run", @"HKCU\Software\Microsoft\Windows\CurrentVersion\App Paths", @"HKCU\Software\Microsoft\Windows\CurrentVersion\Run" };
  static RegistryKey Open(string p) { int i = p.IndexOf('\\'); RegistryHive h = p.Substring(0, i) == "HKLM" ? RegistryHive.LocalMachine : RegistryHive.CurrentUser; using (RegistryKey b = RegistryKey.OpenBaseKey(h, Environment.Is64BitOperatingSystem ? RegistryView.Registry64 : RegistryView.Default)) return b.OpenSubKey(p.Substring(i + 1)); }
  static string Flat(object v) { string s = v as string; if (s != null) return s; string[] a = v as string[]; return a != null ? string.Join("\n", a) : null; }
  static Dictionary<string, object> D(params object[] kv) { Dictionary<string, object> d = new Dictionary<string, object>(); for (int i = 0; i < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1]; return d; }

  static void Search(RegistryKey k, string path, string[] dirs, List<object> hits, int depth) {
    try { foreach (string n in k.GetValueNames()) { string s = null; try { s = Flat(k.GetValue(n, null, RegistryValueOptions.DoNotExpandEnvironmentNames)); } catch { } if (s == null || s.Length < 4) continue; for (int i = 0; i < dirs.Length; i++) if (s.IndexOf(dirs[i], StringComparison.OrdinalIgnoreCase) >= 0) hits.Add(D("i", i, "key", path, "name", n, "data", s.Length > 2000 ? s.Substring(0, 2000) : s)); } } catch { }
    if (depth > 60) return; string[] subs; try { subs = k.GetSubKeyNames(); } catch { return; }
    foreach (string s in subs) { string p = path + "\\" + s; if (Skip.Contains(p)) continue; try { using (RegistryKey c = k.OpenSubKey(s)) if (c != null) Search(c, p, dirs, hits, depth + 1); } catch { } }
  }
  static void Export(RegistryKey k, string path, List<object> keys, ref int left) {
    List<object> v = new List<object>();
    foreach (string n in k.GetValueNames()) { try { object o = k.GetValue(n, null, RegistryValueOptions.DoNotExpandEnvironmentNames); if (o == null) continue; string t; object d;
        switch (k.GetValueKind(n)) { case RegistryValueKind.String: t = "sz"; d = o; break; case RegistryValueKind.ExpandString: t = "expand"; d = o; break; case RegistryValueKind.MultiString: t = "multi"; d = o; break; case RegistryValueKind.DWord: t = "dword"; d = unchecked((uint)(int)o); break; case RegistryValueKind.QWord: t = "qword"; d = unchecked((ulong)(long)o).ToString(); break; case RegistryValueKind.Binary: t = "bin"; d = BitConverter.ToString((byte[])o).Replace("-", ""); break; case RegistryValueKind.None: t = "none"; d = o is byte[] ? BitConverter.ToString((byte[])o).Replace("-", "") : ""; break; default: continue; }
        v.Add(D("n", n, "t", t, "d", d)); } catch { } }
    keys.Add(D("k", path, "v", v)); string[] subs; try { subs = k.GetSubKeyNames(); } catch { return; }
    foreach (string s in subs) { if (--left < 0) return; try { using (RegistryKey c = k.OpenSubKey(s)) if (c != null) Export(c, path + "\\" + s, keys, ref left); } catch { } }
  }
  static int Main(string[] a) {
    JavaScriptSerializer js = new JavaScriptSerializer(); js.MaxJsonLength = int.MaxValue; js.RecursionLimit = 200; string[] list = js.Deserialize<string[]>(File.ReadAllText(a[1], Encoding.UTF8)); object result;
    if (a[0] == "search") { List<object> hits = new List<object>(); foreach (string r in Roots) using (RegistryKey k = Open(r)) if (k != null) Search(k, r, list, hits, 0); result = hits; }
    else { Dictionary<string, object> m = new Dictionary<string, object>(); foreach (string p in list) using (RegistryKey k = Open(p)) { if (k == null) { m[p] = new object[0]; continue; } if (a[0] == "subkeys") m[p] = k.GetSubKeyNames(); else { List<object> keys = new List<object>(); int left = 20000; Export(k, p, keys, ref left); m[p] = keys; } } result = m; }
    using (Stream o = Console.OpenStandardOutput()) { byte[] b = new UTF8Encoding(false).GetBytes(js.Serialize(result)); o.Write(b, 0, b.Length); } return 0;
  }
}

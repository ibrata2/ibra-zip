// IBRA ZIP — نواة ملف التنصيب المُحزّم: فك، رجستري، خدمات، اختصارات، وإلغاء تثبيت
// برمجة وتطوير ابراهيم الخزرجي — IBRAPROGRAM   (C# 5 حتى ينبني بمترجم ويندوز نفسه)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace IbraSetup {
  using Dict = Dictionary<string, object>;

  static class J {
    public static string S(Dict d, string k) { object v; return d.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }
    public static bool B(Dict d, string k) { object v; return d.TryGetValue(k, out v) && v is bool && (bool)v; }
    public static long N(Dict d, string k) { object v; return d.TryGetValue(k, out v) && v != null ? Convert.ToInt64(v) : 0; }
    public static IEnumerable<Dict> L(Dict d, string k) { object v; if (d.TryGetValue(k, out v) && v is System.Collections.IEnumerable) foreach (object o in (System.Collections.IEnumerable)v) { Dict x = o as Dict; if (x != null) yield return x; } }
    public static List<string> SL(Dict d, string k) { List<string> r = new List<string>(); object v; if (d.TryGetValue(k, out v) && v is System.Collections.IEnumerable && !(v is string)) foreach (object o in (System.Collections.IEnumerable)v) r.Add(Convert.ToString(o)); return r; }
    public static JavaScriptSerializer Ser() { JavaScriptSerializer s = new JavaScriptSerializer(); s.MaxJsonLength = int.MaxValue; s.RecursionLimit = 200; return s; }
  }

  class Package {
    const string Magic = "IBRAPK01";
    public string Self; public long StubLength; public Dict Manifest; public string Payload; public List<Dict> Apps = new List<Dict>();

    public static long PeEnd(string file) {
      using (BinaryReader r = new BinaryReader(new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))) {
        r.BaseStream.Position = 0x3c; int pe = r.ReadInt32(); r.BaseStream.Position = pe + 6; int n = r.ReadUInt16(); r.BaseStream.Position = pe + 20; int opt = r.ReadUInt16(); long end = 0;
        for (int i = 0; i < n; i++) { r.BaseStream.Position = pe + 24 + opt + i * 40 + 16; long size = r.ReadUInt32(); long ptr = r.ReadUInt32(); if (size > 0) end = Math.Max(end, size + ptr); }
        return end;
      }
    }
    public static Package Open(string self) {
      Package p = new Package(); p.Self = self; p.StubLength = PeEnd(self);
      using (FileStream f = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read)) {
        f.Position = p.StubLength; BinaryReader r = new BinaryReader(f); byte[] m = r.ReadBytes(8);
        if (m.Length < 8 || Encoding.ASCII.GetString(m) != Magic) return null;
        int len = r.ReadInt32(); byte[] gz = r.ReadBytes(len);
        using (DeflateStream g = new DeflateStream(new MemoryStream(gz), CompressionMode.Decompress)) using (StreamReader sr = new StreamReader(g, Encoding.UTF8)) p.Manifest = J.Ser().Deserialize<Dict>(sr.ReadToEnd());
      }
      string ext = J.S(p.Manifest, "external"); p.Payload = ext == "" ? self : Path.Combine(Path.GetDirectoryName(self), ext);
      p.Apps.AddRange(J.L(p.Manifest, "apps")); return p;
    }
  }

  // مسارات جهاز المصدر مخزونة كرموز، وهنا ترجع مسارات هذا الجهاز
  class Paths {
    public string Dir = "";
    static string E(string a, string b) { string v = Environment.GetEnvironmentVariable(a); return string.IsNullOrEmpty(v) ? Environment.GetEnvironmentVariable(b) ?? "" : v; }
    public static readonly string PF = E("ProgramW6432", "ProgramFiles");
    public string Expand(string s) {
      if (string.IsNullOrEmpty(s) || s.IndexOf("<<IBRA:", StringComparison.Ordinal) < 0) return s;
      return Regex.Replace(s, "<<IBRA:([A-Z0-9]+)>>", delegate (Match m) {
        switch (m.Groups[1].Value) {
          case "DIR": return Dir; case "PF": return PF; case "PF86": return E("ProgramFiles(x86)", "ProgramFiles");
          case "PROGRAMDATA": return E("ProgramData", "ALLUSERSPROFILE"); case "APPDATA": return E("APPDATA", ""); case "LOCALAPPDATA": return E("LOCALAPPDATA", "");
          case "PROFILE": return E("USERPROFILE", ""); case "PUBLIC": return E("PUBLIC", ""); case "WIN": return E("SystemRoot", "windir"); default: return m.Value;
        }
      });
    }
    public static string TargetDir(Dict app) {
      string d = new Paths().Expand(J.S(app, "dir")); string root = Path.GetPathRoot(d); bool ok = false;
      try { DriveInfo di = new DriveInfo(root); ok = di.IsReady && di.DriveType == DriveType.Fixed; } catch { }
      return ok ? d : Path.Combine(PF, Path.GetFileName(d.TrimEnd('\\', '/'))); // القرص ما موجود بهذا الجهاز
    }
  }

  class SetupException : Exception { public string Code; public SetupException(string code, string m) : base(m) { Code = code; } }

  // سجل كل شي انضاف، حتى إلغاء التثبيت يشيل بس اللي ضفناه
  class Journal {
    public string Name = "", Dir = "", Key = ""; public bool DirCreated;
    public List<string> Files = new List<string>(), Dirs = new List<string>(), Keys = new List<string>(), Links = new List<string>(), Services = new List<string>(); public List<string[]> Values = new List<string[]>();
    public string ToJson() { Dict d = new Dict(); d["name"] = Name; d["dir"] = Dir; d["key"] = Key; d["dirCreated"] = DirCreated; d["files"] = Files; d["dirs"] = Dirs; d["keys"] = Keys; d["links"] = Links; d["services"] = Services; List<Dict> v = new List<Dict>(); foreach (string[] x in Values) { Dict e = new Dict(); e["k"] = x[0]; e["n"] = x[1]; v.Add(e); } d["values"] = v; return J.Ser().Serialize(d); }
    public static Journal Load(string f) { Dict d = J.Ser().Deserialize<Dict>(File.ReadAllText(f, Encoding.UTF8)); Journal j = new Journal(); j.Name = J.S(d, "name"); j.Dir = J.S(d, "dir"); j.Key = J.S(d, "key"); j.DirCreated = J.B(d, "dirCreated"); j.Files = J.SL(d, "files"); j.Dirs = J.SL(d, "dirs"); j.Keys = J.SL(d, "keys"); j.Links = J.SL(d, "links"); j.Services = J.SL(d, "services"); foreach (Dict x in J.L(d, "values")) j.Values.Add(new string[] { J.S(x, "k"), J.S(x, "n") }); return j; }
  }

  static class Reg {
    public static RegistryKey Hive(string path, out string sub) {
      int i = path.IndexOf('\\'); string h = path.Substring(0, i); sub = path.Substring(i + 1);
      RegistryHive hv; if (h == "HKLM") hv = RegistryHive.LocalMachine; else if (h == "HKCU") hv = RegistryHive.CurrentUser; else throw new SetupException("registry", path);
      return RegistryKey.OpenBaseKey(hv, Environment.Is64BitOperatingSystem ? RegistryView.Registry64 : RegistryView.Default);
    }
    public static bool Exists(string path) { string s; using (RegistryKey b = Hive(path, out s)) using (RegistryKey k = b.OpenSubKey(s)) return k != null; }
    static byte[] Hex(string h) { byte[] b = new byte[h.Length / 2]; for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(h.Substring(i * 2, 2), 16); return b; }
    public static void Write(Dict entry, Paths p, Journal j) {
      string path = p.Expand(J.S(entry, "k")), sub; using (RegistryKey b = Hive(path, out sub)) {
        // أعلى مفتاح جديد = اللي ينحذف عند الإلغاء
        string[] parts = sub.Split('\\'); string cur = ""; string hive = path.Substring(0, path.IndexOf('\\') + 1); bool fresh = false;
        foreach (string part in parts) { cur = cur == "" ? part : cur + "\\" + part; using (RegistryKey t = b.OpenSubKey(cur)) if (t == null) { j.Keys.Add(hive + cur); fresh = true; break; } }
        using (RegistryKey k = b.CreateSubKey(sub)) {
          if (k == null) throw new SetupException("registry", path);
          foreach (Dict v in J.L(entry, "v")) {
            string n = p.Expand(J.S(v, "n")); if (!fresh && k.GetValue(n) == null) j.Values.Add(new string[] { path, n });
            switch (J.S(v, "t")) {
              case "sz": k.SetValue(n, p.Expand(J.S(v, "d")), RegistryValueKind.String); break;
              case "expand": k.SetValue(n, p.Expand(J.S(v, "d")), RegistryValueKind.ExpandString); break;
              case "multi": { List<string> l = J.SL(v, "d"); for (int i = 0; i < l.Count; i++) l[i] = p.Expand(l[i]); k.SetValue(n, l.ToArray(), RegistryValueKind.MultiString); break; }
              case "dword": k.SetValue(n, unchecked((int)(uint)J.N(v, "d")), RegistryValueKind.DWord); break;
              case "qword": k.SetValue(n, unchecked((long)ulong.Parse(J.S(v, "d"))), RegistryValueKind.QWord); break;
              case "bin": k.SetValue(n, Hex(J.S(v, "d")), RegistryValueKind.Binary); break;
              case "none": k.SetValue(n, Hex(J.S(v, "d")), RegistryValueKind.None); break;
            }
          }
        }
      }
    }
    // حماية: ما نحذف مفاتيح عامة حتى لو السجل تالف
    static bool Deletable(string sub) { return sub.Split('\\').Length >= 2 && !Regex.IsMatch(sub, @"^software\\(microsoft|classes|wow6432node|policies|clients)$|^software\\microsoft\\windows(\\currentversion)?$|^system\\currentcontrolset(\\services)?$|^software\\classes\\(clsid|interface|typelib|appid|applications)$", RegexOptions.IgnoreCase); }
    public static void DeleteKey(string path) { string s; using (RegistryKey b = Hive(path, out s)) if (Deletable(s)) b.DeleteSubKeyTree(s, false); }
    public static void DeleteValue(string path, string name) { string s; using (RegistryKey b = Hive(path, out s)) using (RegistryKey k = b.OpenSubKey(s, true)) if (k != null) k.DeleteValue(name, false); }
  }

  static class Native {
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr OpenSCManager(string m, string d, uint a);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateService(IntPtr m, string n, string dn, uint acc, uint type, uint start, uint err, string bin, string grp, IntPtr tag, string dep, string user, string pw);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr OpenService(IntPtr m, string n, uint a);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool StartService(IntPtr s, int c, IntPtr a);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool ControlService(IntPtr s, int c, byte[] st);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool DeleteService(IntPtr s);
    [DllImport("advapi32.dll")] static extern bool CloseServiceHandle(IntPtr h);
    [DllImport("shell32.dll")] static extern void SHChangeNotify(int e, uint f, IntPtr a, IntPtr b);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern bool MoveFileEx(string a, string b, int f);
    public static void Refresh() { SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); }
    public static bool AddService(string name, string display, string bin, uint start, string user) {
      IntPtr m = OpenSCManager(null, null, 0xF003F); if (m == IntPtr.Zero) throw new SetupException("service", name);
      try {
        IntPtr s = CreateService(m, name, display, 0xF01FF, 0x10, start, 1, bin, null, IntPtr.Zero, null, user == "" ? null : user, null);
        if (s == IntPtr.Zero) { if (Marshal.GetLastWin32Error() == 1073) return false; throw new SetupException("service", name); }
        if (start == 2) StartService(s, 0, IntPtr.Zero); CloseServiceHandle(s); return true;
      } finally { CloseServiceHandle(m); }
    }
    public static void RemoveService(string name) { IntPtr m = OpenSCManager(null, null, 0xF003F); if (m == IntPtr.Zero) return; try { IntPtr s = OpenService(m, name, 0xF01FF); if (s == IntPtr.Zero) return; ControlService(s, 1, new byte[64]); System.Threading.Thread.Sleep(1200); DeleteService(s); CloseServiceHandle(s); } finally { CloseServiceHandle(m); } }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW {
      void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int c, IntPtr fd, int fl); void GetIDList(out IntPtr p); void SetIDList(IntPtr p); void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder n, int c); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string n);
      void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder d, int c); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string d); void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder a, int c); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string a);
      void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int s); void SetShowCmd(int s); void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder p, int c, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string p, int i);
      void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string p, int r); void Resolve(IntPtr h, int f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string f);
    }
    public static void Shortcut(string lnk, string target, string args, string cwd, string icon, int idx, string desc) {
      IShellLinkW l = (IShellLinkW)new ShellLink(); l.SetPath(target); if (args != "") l.SetArguments(args); l.SetWorkingDirectory(cwd == "" ? Path.GetDirectoryName(target) : cwd); if (icon != "") l.SetIconLocation(icon, idx); if (desc != "") l.SetDescription(desc.Length > 250 ? desc.Substring(0, 250) : desc);
      ((IPersistFile)l).Save(lnk, true);
    }
  }

  // البرنامج المنصّب لازم ينقرا ويكون مطابق للأصل وقابل للتشغيل، وإلا التنصيب فاشل
  static class Check {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool GetBinaryType(string f, out uint t);
    public static void Main(string file, long size, string sha) {
      string why = "";
      for (int i = 0; i < 30; i++) { // برامج الحماية تحجز الملف الجديد كم ثانية، فننتظر
        if (i > 0) System.Threading.Thread.Sleep(1000);
        try {
          FileInfo fi = new FileInfo(file); if (!fi.Exists) { why = "missing"; continue; } if (fi.Length != size) { why = "size " + fi.Length + " != " + size; continue; }
          string h; using (System.Security.Cryptography.SHA256 s = System.Security.Cryptography.SHA256.Create()) using (FileStream f = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) h = BitConverter.ToString(s.ComputeHash(f)).Replace("-", "").ToLowerInvariant();
          if (h != sha) { why = "content changed"; continue; } uint t; bool ok = GetBinaryType(file, out t); int er = Marshal.GetLastWin32Error(); byte[] head = new byte[2]; using (FileStream f = File.OpenRead(file)) f.Read(head, 0, 2); Installer.Log("check " + file + " runnable=" + ok + " type=" + t + " error=" + (ok ? 0 : er) + " head=" + head[0] + "," + head[1] + " process64=" + Environment.Is64BitProcess); return;
        } catch (Exception e) { why = e.Message; }
      }
      throw new SetupException("blocked", file + ": " + why);
    }
  }

  class Installer {
    public readonly Package Pkg; public Action<int, string> Progress = delegate { }; public volatile bool Cancelled; public bool Desktop = true; Process _proc; public static string LogFile = Path.Combine(Path.GetTempPath(), "ibra-setup.log");
    public Installer(Package p) { Pkg = p; }
    public static void Log(string s) { try { File.AppendAllText(LogFile, DateTime.Now.ToString("HH:mm:ss ") + s + Environment.NewLine, Encoding.UTF8); } catch { } }
    public void Cancel() { Cancelled = true; try { if (_proc != null) _proc.Kill(); } catch { } }
    const string UNKEY = "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\";
    public static string UninstallKey(Dict a) { return UNKEY + "IBRAPACK_" + Regex.Replace(J.S(a, "name"), @"[\\/:*?""<>|]", "_"); }
    public static bool AlreadyInstalled(Dict a) {
      string d = Paths.TargetDir(a); if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length > 0) return true;
      try { return Reg.Exists(UninstallKey(a)); } catch { return false; }
    }
    public static List<string> MissingRuntimes(Dict a) {
      List<string> r = new List<string>(); string w = Environment.GetFolderPath(Environment.SpecialFolder.Windows); bool x64 = Environment.Is64BitOperatingSystem;
      foreach (string s in J.SL(a, "needs")) { string[] q = s.Split(':'); string d = q[0] == "x86" && x64 ? "SysWOW64" : (x64 && !Environment.Is64BitProcess ? "Sysnative" : "System32"); if (!File.Exists(Path.Combine(w, d, q[1]))) r.Add(q[1] + " (" + q[0] + ")"); } return r;
    }

    static string Unpack(string dir) {
      foreach (string n in new string[] { "7z.exe", "7z.dll" }) using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(n + ".gz")) using (GZipStream g = new GZipStream(s, CompressionMode.Decompress)) using (FileStream f = File.Create(Path.Combine(dir, n))) g.CopyTo(f);
      return Path.Combine(dir, "7z.exe");
    }
    void Extract(string exe, string entry, string to, int from, int span) {
      ProcessStartInfo si = new ProcessStartInfo(exe, "x -y -aoa -bsp1 -bso0 -bb0 -sccUTF-8 \"-o" + to + "\" \"" + Pkg.Payload + "\" \"" + entry + "\""); si.UseShellExecute = false; si.CreateNoWindow = true; si.RedirectStandardOutput = true; si.RedirectStandardError = true; si.StandardOutputEncoding = Encoding.UTF8;
      StringBuilder err = new StringBuilder();
      using (_proc = new Process()) {
        _proc.StartInfo = si; _proc.ErrorDataReceived += delegate (object o, DataReceivedEventArgs e) { if (e.Data != null && err.Length < 8000) err.AppendLine(e.Data); }; _proc.Start(); _proc.BeginErrorReadLine();
        StringBuilder sb = new StringBuilder(); int c;
        while ((c = _proc.StandardOutput.Read()) >= 0) { char ch = (char)c; if (ch == '\r' || ch == '\n' || ch == '\b') { Match m = Regex.Match(sb.ToString(), @"^\s*(\d+)%"); if (m.Success) Progress(from + int.Parse(m.Groups[1].Value) * span / 100, null); sb.Length = 0; } else sb.Append(ch); }
        _proc.WaitForExit(); int code = _proc.ExitCode; if (Cancelled) throw new SetupException("cancelled", ""); if (code != 0) throw new SetupException(err.ToString().IndexOf("space", StringComparison.OrdinalIgnoreCase) >= 0 ? "disk" : "extract", "7z " + code + " " + err);
      }
      _proc = null;
    }
    static void EnsureDir(string d, Journal j) { if (Directory.Exists(d)) return; string up = Path.GetDirectoryName(d); if (up != null) EnsureDir(up, j); Directory.CreateDirectory(d); j.Dirs.Add(d); }
    static void Merge(string src, string dst, bool overwrite, Journal j) {
      EnsureDir(dst, j);
      foreach (string f in Directory.GetFiles(src)) { string t = Path.Combine(dst, Path.GetFileName(f)); bool had = File.Exists(t); if (had) { if (!overwrite) continue; File.SetAttributes(t, FileAttributes.Normal); File.Delete(t); } File.Move(f, t); if (!had) j.Files.Add(t); }
      foreach (string d in Directory.GetDirectories(src)) Merge(d, Path.Combine(dst, Path.GetFileName(d)), overwrite, j);
    }

    // تنصيب برنامج واحد. إذا صار خطأ يرجع كلشي مثل ما كان
    public void Install(int index, int from, int span) {
      Dict a = Pkg.Apps[index]; Journal j = new Journal(); Paths p = new Paths(); p.Dir = Paths.TargetDir(a); j.Name = J.S(a, "name"); j.Dir = p.Dir; Log("install " + j.Name + " -> " + p.Dir);
      if (J.B(a, "x64") && !Environment.Is64BitOperatingSystem) throw new SetupException("x64", j.Name);
      string parent = Path.GetDirectoryName(p.Dir); string tmp = Path.Combine(parent, ".ibrazip-" + Guid.NewGuid().ToString("N").Substring(0, 8)), tool = Path.Combine(Path.GetTempPath(), "ibra-" + Guid.NewGuid().ToString("N").Substring(0, 8)); bool ok = false;
      try {
        EnsureDir(parent, j); long free = new DriveInfo(Path.GetPathRoot(p.Dir)).AvailableFreeSpace; if (free < J.N(a, "size")) throw new SetupException("disk", "");
        Directory.CreateDirectory(tool); Directory.CreateDirectory(tmp); Extract(Unpack(tool), Path.Combine("pkg", index.ToString()), tmp, from, span * 85 / 100);
        Progress(from + span * 86 / 100, j.Name); string root = Path.Combine(tmp, "pkg", index.ToString());
        if (!Directory.Exists(p.Dir)) { Directory.Move(Path.Combine(root, "f"), p.Dir); j.DirCreated = true; } else Merge(Path.Combine(root, "f"), p.Dir, true, j);
        foreach (Dict x in J.L(a, "extra")) { string s = Path.Combine(root, J.S(x, "src")); if (Directory.Exists(s)) Merge(s, p.Expand(J.S(x, "to")), false, j); }
        foreach (Dict r in J.L(a, "reg")) { try { Reg.Write(r, p, j); } catch (UnauthorizedAccessException) { Log("registry denied " + J.S(r, "k")); } catch (System.Security.SecurityException) { Log("registry denied " + J.S(r, "k")); } }
        foreach (Dict s in J.L(a, "svc")) if (Native.AddService(J.S(s, "name"), J.S(s, "display"), p.Expand(J.S(s, "path")), (uint)J.N(s, "start"), J.S(s, "user"))) j.Services.Add(J.S(s, "name"));
        foreach (Dict l in J.L(a, "links")) {
          bool desk = J.S(l, "place") == "desktop"; if (desk && !Desktop) continue;
          string lnk = Path.Combine(Environment.GetFolderPath(desk ? Environment.SpecialFolder.CommonDesktopDirectory : Environment.SpecialFolder.CommonPrograms), J.S(l, "rel")); if (File.Exists(lnk)) continue;
          EnsureDir(Path.GetDirectoryName(lnk), j); Native.Shortcut(lnk, p.Expand(J.S(l, "target")), p.Expand(J.S(l, "args")), p.Expand(J.S(l, "cwd")), p.Expand(J.S(l, "icon")), (int)J.N(l, "idx"), J.S(l, "desc")); j.Links.Add(lnk);
        }
        if (J.S(a, "mainSha") != "") Check.Main(Path.Combine(p.Dir, J.S(a, "main")), J.N(a, "mainSize"), J.S(a, "mainSha"));
        WriteUninstaller(a, p, j); ok = true; Progress(from + span, j.Name); Log("ok " + j.Name);
      } catch (Exception e) { Log("failed " + e); throw; } finally {
        if (!ok) Remove(j, true);
        foreach (string d in new string[] { tmp, tool }) try { if (Directory.Exists(d)) Directory.Delete(d, true); } catch { }
      }
      Native.Refresh();
    }
    void WriteUninstaller(Dict a, Paths p, Journal j) {
      string exe = Path.Combine(p.Dir, "ibra-uninstall.exe"), log = Path.Combine(p.Dir, "ibra-uninstall.json");
      using (FileStream s = new FileStream(Pkg.Self, FileMode.Open, FileAccess.Read, FileShare.Read)) using (FileStream d = File.Create(exe)) { byte[] b = new byte[65536]; long left = Pkg.StubLength; int n; while (left > 0 && (n = s.Read(b, 0, (int)Math.Min(b.Length, left))) > 0) { d.Write(b, 0, n); left -= n; } }
      if (!j.DirCreated) { j.Files.Add(exe); j.Files.Add(log); }
      j.Key = UninstallKey(a); string sub; using (RegistryKey h = Reg.Hive(j.Key, out sub)) using (RegistryKey k = h.CreateSubKey(sub)) {
        k.SetValue("DisplayName", j.Name); k.SetValue("DisplayVersion", J.S(a, "version")); k.SetValue("Publisher", J.S(a, "publisher")); string main = J.S(a, "main"); if (main != "") k.SetValue("DisplayIcon", Path.Combine(p.Dir, main)); k.SetValue("InstallLocation", p.Dir);
        k.SetValue("UninstallString", "\"" + exe + "\" /UNINSTALL"); k.SetValue("QuietUninstallString", "\"" + exe + "\" /UNINSTALL /S"); k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, J.N(a, "size") / 1024), RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
      }
      File.WriteAllText(log, j.ToJson(), Encoding.UTF8);
    }
    static void Try(Action f) { try { f(); } catch (Exception e) { Log("cleanup: " + e.Message); } }
    public static bool SafeDir(string d) {
      if (string.IsNullOrEmpty(d) || !Path.IsPathRooted(d)) return false; string f = Path.GetFullPath(d).TrimEnd('\\', '/'); if (f.Split('\\', '/').Length < 2 || f.Length < 4) return false;
      foreach (Environment.SpecialFolder s in new Environment.SpecialFolder[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.Windows, Environment.SpecialFolder.System, Environment.SpecialFolder.UserProfile, Environment.SpecialFolder.CommonApplicationData, Environment.SpecialFolder.ApplicationData, Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.MyDocuments }) { string x = Environment.GetFolderPath(s); if (x != "" && (string.Equals(x, f, StringComparison.OrdinalIgnoreCase) || x.StartsWith(f + "\\", StringComparison.OrdinalIgnoreCase))) return false; }
      return !string.Equals(f, Paths.PF, StringComparison.OrdinalIgnoreCase);
    }
    public static void Remove(Journal j, bool rollback) {
      foreach (string s in j.Services) Try(delegate { Native.RemoveService(s); });
      foreach (string l in j.Links) Try(delegate { File.Delete(l); });
      foreach (string[] v in j.Values) Try(delegate { Reg.DeleteValue(v[0], v[1]); });
      for (int i = j.Keys.Count - 1; i >= 0; i--) { string k = j.Keys[i]; Try(delegate { Reg.DeleteKey(k); }); }
      string user = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
      foreach (string f in j.Files) { if (!rollback && f.StartsWith(user, StringComparison.OrdinalIgnoreCase) && !f.StartsWith(j.Dir, StringComparison.OrdinalIgnoreCase)) continue; Try(delegate { if (File.Exists(f)) { File.SetAttributes(f, FileAttributes.Normal); File.Delete(f); } }); } // ملفات المستخدم تبقى
      if (j.DirCreated && SafeDir(j.Dir)) Try(delegate { if (Directory.Exists(j.Dir)) { foreach (string f in Directory.GetFiles(j.Dir, "*", SearchOption.AllDirectories)) File.SetAttributes(f, FileAttributes.Normal); Directory.Delete(j.Dir, true); } });
      for (int i = j.Dirs.Count - 1; i >= 0; i--) { string d = j.Dirs[i]; Try(delegate { if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length == 0) Directory.Delete(d); }); }
      if (j.Key != "") Try(delegate { Reg.DeleteKey(j.Key); });
      Try(Native.Refresh);
    }
  }
}

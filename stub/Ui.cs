// IBRA ZIP — واجهة ملف التنصيب المُحزّم
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace IbraSetup {
  using Dict = Dictionary<string, object>;

  static class Program {
    static bool Has(string[] a, string s) { foreach (string x in a) if (string.Equals(x, s, StringComparison.OrdinalIgnoreCase)) return true; return false; }
    static string Val(string[] a, string s) { foreach (string x in a) if (x.StartsWith(s, StringComparison.OrdinalIgnoreCase)) return x.Substring(s.Length); return null; }
    [STAThread] static int Main(string[] args) {
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      string self = System.Reflection.Assembly.GetExecutingAssembly().Location; bool silent = Has(args, "/S");
      try {
        if (Has(args, "/UNINSTALL") || Val(args, "/JOURNAL=") != null) return Uninstall(self, args, silent);
        Package p = Package.Open(self); bool ar = p == null || J.S(p.Manifest, "lang") != "en";
        if (p == null) { if (!silent) MessageBox.Show(new T(ar)["bad"], "IBRA ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error); return 2; }
        if (!File.Exists(p.Payload)) { if (!silent) MessageBox.Show(new T(ar)["nodat"] + "\n" + Path.GetFileName(p.Payload), J.S(p.Manifest, "title"), MessageBoxButtons.OK, MessageBoxIcon.Error); return 2; }
        if (silent) { Installer i = new Installer(p); int bad = 0; for (int n = 0; n < p.Apps.Count; n++) try { i.Install(n, 0, 100); } catch { bad++; } return bad == 0 ? 0 : 1; }
        Application.Run(new MainForm(p, ar, Val(args, "/SHOT="))); return MainForm.Exit;
      } catch (Exception e) { Installer.Log(e.ToString()); if (!silent) MessageBox.Show(e.Message, "IBRA ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error); return 1; }
    }
    static int Uninstall(string self, string[] args, bool silent) {
      string jf = Val(args, "/JOURNAL=");
      if (jf == null) {
        jf = Path.Combine(Path.GetDirectoryName(self), "ibra-uninstall.json"); Journal j = Journal.Load(jf); bool ar = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ar" || !IsAscii(j.Name); T t = new T(ar);
        if (!silent && MessageBox.Show(string.Format(t["unask"], j.Name), j.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2, ar ? MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign : 0) != DialogResult.Yes) return 3;
        // ننسخ نفسنا للمؤقت حتى نكدر نمسح المجلد كامل
        string d = Path.Combine(Path.GetTempPath(), "ibra-un-" + Guid.NewGuid().ToString("N").Substring(0, 8)); Directory.CreateDirectory(d); string c = Path.Combine(d, "uninstall.exe"), k = Path.Combine(d, "journal.json"); File.Copy(self, c); File.Copy(jf, k);
        ProcessStartInfo si = new ProcessStartInfo(c, "\"/JOURNAL=" + k + "\" /PID=" + Process.GetCurrentProcess().Id + (silent ? " /S" : "") + (ar ? " /AR" : "")); si.UseShellExecute = false; si.WorkingDirectory = d; Process.Start(si); return 0;
      }
      try { Process.GetProcessById(int.Parse(Val(args, "/PID=") ?? "0")).WaitForExit(15000); } catch { }
      Journal x = Journal.Load(jf); Installer.Remove(x, false); Native.MoveFileEx(self, null, 4); Native.MoveFileEx(jf, null, 4); T tt = new T(Has(args, "/AR"));
      bool left = x.DirCreated && Directory.Exists(x.Dir); if (!silent) MessageBox.Show(string.Format(tt[left ? "unleft" : "undone"], x.Name, x.Dir), x.Name, MessageBoxButtons.OK, left ? MessageBoxIcon.Warning : MessageBoxIcon.Information); return left ? 1 : 0;
    }
    static bool IsAscii(string s) { foreach (char c in s) if (c > 127) return false; return true; }
  }

  class T {
    readonly int _i; public T(bool ar) { _i = ar ? 0 : 1; }
    static readonly Dictionary<string, string[]> D = new Dictionary<string, string[]> {
      { "pick", new string[] { "اختار البرامج اللي تريد تنصبها", "Choose the programs to install" } }, { "install", new string[] { "تنصيب", "Install" } }, { "close", new string[] { "إغلاق", "Close" } }, { "cancel", new string[] { "إلغاء", "Cancel" } },
      { "desk", new string[] { "اختصارات على سطح المكتب", "Desktop shortcuts" } }, { "exists", new string[] { "موجود بهذا الجهاز. التنصيب يستبدل ملفاته", "Already on this PC. Installing replaces its files" } }, { "needs", new string[] { "يحتاج Microsoft Visual C++ Runtime:", "Needs Microsoft Visual C++ Runtime:" } },
      { "work", new string[] { "جارِ تنصيب: ", "Installing: " } }, { "wait", new string[] { "بالانتظار", "Waiting" } }, { "ok", new string[] { "تم التنصيب", "Installed" } }, { "fail", new string[] { "ما تنصب: ", "Not installed: " } }, { "done", new string[] { "اكتمل التنصيب", "Installation complete" } }, { "some", new string[] { "اكتمل، بس أكو برامج ما تنصبت", "Finished, but some programs were not installed" } },
      { "blocked", new string[] { "برنامج الحماية حجب ملف البرنامج أو غيّره", "Your antivirus blocked or changed the program file" } }, { "cancelled", new string[] { "انلغى", "Cancelled" } }, { "disk", new string[] { "المساحة ما تكفي بالقرص", "Not enough disk space" } }, { "extract", new string[] { "ملف التنصيب تالف أو ناقص", "The setup file is damaged or incomplete" } }, { "x64", new string[] { "يحتاج ويندوز 64-bit", "Needs 64-bit Windows" } }, { "service", new string[] { "خدمة البرنامج ما انضافت", "Its Windows service could not be added" } }, { "registry", new string[] { "ما كدرنا نكتب بالرجستري", "The registry could not be written" } }, { "other", new string[] { "الملفات مفتوحة أو الويندوز منعها", "Files are in use or Windows blocked them" } },
      { "bad", new string[] { "ملف التنصيب تالف. حمّله مرة ثانية.", "This setup file is damaged. Download it again." } }, { "nodat", new string[] { "هذا الملف لازم يكون بنفس المجلد:", "This file must be in the same folder:" } },
      { "unask", new string[] { "تريد تلغي تثبيت {0}؟", "Uninstall {0}?" } }, { "undone", new string[] { "انلغى تثبيت {0}.", "{0} was uninstalled." } }, { "unleft", new string[] { "بقت ملفات مفتوحة من {0} بالمجلد:\n{1}", "Some files of {0} are in use in:\n{1}" } }
    };
    public string this[string k] { get { string[] v; return D.TryGetValue(k, out v) ? v[_i] : D["other"][_i]; } }
  }

  class Btn : Button {
    public bool Primary; public Btn() { FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; Cursor = Cursors.Hand; Font = new Font("Segoe UI", 10.5f, FontStyle.Bold); SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true); }
    protected override void OnPaint(PaintEventArgs e) {
      Graphics g = e.Graphics; g.Clear(Parent.BackColor); g.SmoothingMode = SmoothingMode.AntiAlias; Rectangle r = new Rectangle(1, 1, Width - 3, Height - 3); bool hot = ClientRectangle.Contains(PointToClient(MousePosition));
      using (GraphicsPath p = MainForm.Round(r, 10)) {
        if (Primary) { using (LinearGradientBrush b = new LinearGradientBrush(r, Enabled ? (hot ? Color.FromArgb(246, 48, 72) : Color.FromArgb(224, 20, 44)) : Color.FromArgb(80, 40, 46), Enabled ? Color.FromArgb(143, 6, 23) : Color.FromArgb(60, 32, 37), 90f)) g.FillPath(b, p); } else { using (SolidBrush b = new SolidBrush(hot ? Color.FromArgb(58, 44, 48) : Color.FromArgb(42, 32, 35))) g.FillPath(b, p); }
        if (Focused) using (Pen n = new Pen(Color.FromArgb(255, 150, 160), 2)) g.DrawPath(n, p);
      }
      TextRenderer.DrawText(g, Text, Font, ClientRectangle, Enabled ? Color.White : Color.Gray, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
    protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); Invalidate(); } protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); Invalidate(); }
  }

  class MainForm : Form {
    public static int Exit = 3; readonly Package _p; readonly T _t; readonly bool _ar; readonly List<CheckBox> _cb = new List<CheckBox>(); readonly List<Label> _st = new List<Label>(); readonly Btn _go = new Btn(), _no = new Btn(); readonly CheckBox _desk = new CheckBox(); readonly Label _msg = new Label(); readonly Panel _bar = new Panel(); int _pct; bool _busy; Installer _i;
    static readonly Color Bg = Color.FromArgb(16, 11, 13), Card = Color.FromArgb(30, 21, 24), Mut = Color.FromArgb(184, 170, 173);
    public static GraphicsPath Round(Rectangle r, int d) { GraphicsPath p = new GraphicsPath(); d *= 2; p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p; }
    static string Human(long b) { string[] u = new string[] { "B", "KB", "MB", "GB" }; double v = b; int i = 0; while (v >= 1024 && i < 3) { v /= 1024; i++; } return "\u200e" + v.ToString(i > 0 && v < 100 ? "0.0" : "0", System.Globalization.CultureInfo.InvariantCulture) + " " + u[i]; }
    public MainForm(Package p, bool ar, string shot) {
      _p = p; _t = new T(ar); AutoScaleDimensions = new SizeF(96, 96); AutoScaleMode = AutoScaleMode.Dpi; ClientSize = new Size(620, 520); BackColor = Bg; ForeColor = Color.White; Font = new Font("Segoe UI", 10f); FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; Text = J.S(p.Manifest, "title"); RightToLeft = ar ? RightToLeft.Yes : RightToLeft.No; _ar = ar;
      try { Icon = Icon.ExtractAssociatedIcon(p.Self); } catch { }
      Panel head = new Panel(); head.SetBounds(0, 0, 620, 92); head.BackColor = Color.FromArgb(58, 8, 16); Controls.Add(head);
      PictureBox ic = new PictureBox(); ic.SetBounds(22, 18, 56, 56); ic.SizeMode = PictureBoxSizeMode.Zoom; try { ic.Image = new Icon(Icon, 256, 256).ToBitmap(); } catch { } head.Controls.Add(ic);
      Label h = L(Text, 17f, FontStyle.Bold, Color.White); h.SetBounds(92, 16, 506, 36); h.AutoEllipsis = true; head.Controls.Add(h); Label s = L(_t["pick"], 10f, FontStyle.Regular, Color.FromArgb(235, 205, 210)); s.SetBounds(92, 52, 506, 24); head.Controls.Add(s);
      FlowLayoutPanel list = new FlowLayoutPanel(); list.SetBounds(20, 106, 580, 262); list.AutoScroll = true; list.FlowDirection = FlowDirection.TopDown; list.WrapContents = false; Controls.Add(list);
      foreach (Dict a in p.Apps) {
        Panel r = new Panel(); r.Size = new Size(554, 60); r.Margin = new Padding(0, 0, 0, 8); r.BackColor = Card; bool ex = false; List<string> need = new List<string>(); try { ex = Installer.AlreadyInstalled(a); need = Installer.MissingRuntimes(a); } catch { }
        CheckBox c = new CheckBox(); c.SetBounds(14, 6, 420, 28); c.Text = J.S(a, "name") + (J.S(a, "version") == "" ? "" : "  \u200e" + J.S(a, "version")); c.UseMnemonic = false; c.AutoEllipsis = true; c.Checked = !ex; c.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold); c.CheckedChanged += delegate { Sync(); }; r.Controls.Add(c); _cb.Add(c);
        Label z = L(Human(J.N(a, "size")), 9.5f, FontStyle.Regular, Mut); z.SetBounds(440, 8, 104, 24); z.TextAlign = ContentAlignment.MiddleRight; r.Controls.Add(z);
        Label st = L(ex ? _t["exists"] : need.Count > 0 ? _t["needs"] + " \u200e" + string.Join(", ", need.ToArray()) : J.S(a, "publisher"), 9f, FontStyle.Regular, ex || need.Count > 0 ? Color.FromArgb(255, 176, 100) : Mut); st.SetBounds(34, 34, 508, 20); st.AutoEllipsis = true; r.Controls.Add(st); _st.Add(st); list.Controls.Add(r);
      }
      _desk.SetBounds(24, 376, 570, 26); _desk.Text = _t["desk"]; _desk.Checked = true; Controls.Add(_desk);
      _msg.SetBounds(22, 404, 576, 24); _msg.UseMnemonic = false; _msg.AutoEllipsis = true; _msg.ForeColor = Mut; Controls.Add(_msg); _bar.SetBounds(22, 430, 576, 10); _bar.Visible = false; _bar.Paint += PaintBar; Controls.Add(_bar);
      _go.Primary = true; _go.Text = _t["install"]; _go.SetBounds(418, 456, 180, 46); _go.Click += delegate { Start(); }; Controls.Add(_go); _no.Text = _t["close"]; _no.SetBounds(296, 456, 112, 46); _no.Click += delegate { if (_busy) { _no.Enabled = false; _i.Cancel(); } else Close(); }; Controls.Add(_no);
      LinkLabel w = new LinkLabel(); w.Text = "IBRA ZIP"; w.LinkColor = Color.FromArgb(255, 107, 124); w.ActiveLinkColor = Color.White; w.SetBounds(22, 468, 200, 24); w.LinkClicked += delegate { try { Process.Start("https://ibraprogram.netlify.app/"); } catch { } }; Controls.Add(w);
      if (ar) Mirror(this);
      AcceptButton = _go; Sync(); FormClosing += delegate (object o, FormClosingEventArgs e) { if (_busy) e.Cancel = true; };
      if (shot != null) Shown += delegate { System.Windows.Forms.Timer q = new System.Windows.Forms.Timer(); q.Interval = 700; q.Tick += delegate { q.Stop(); using (Bitmap b = new Bitmap(Width, Height)) { DrawToBitmap(b, new Rectangle(0, 0, Width, Height)); b.Save(shot); } Close(); }; q.Start(); };
    }
    // قلب الترتيب للعربي يدوياً: ويندوز ما يقلب محتوى اللوحات الداخلية
    static void Mirror(Control p) { foreach (Control c in p.Controls) { if (!(p is FlowLayoutPanel)) c.Left = p.ClientSize.Width - c.Right; if (c.Controls.Count > 0) Mirror(c); } }
    static Label L(string s, float z, FontStyle f, Color c) { Label l = new Label(); l.Text = s; l.Font = new Font("Segoe UI", z, f); l.ForeColor = c; l.BackColor = Color.Transparent; l.UseMnemonic = false; return l; }
    void PaintBar(object o, PaintEventArgs e) { e.Graphics.Clear(Card); int w = _bar.Width * _pct / 100; if (w < 1) return; using (LinearGradientBrush b = new LinearGradientBrush(_bar.ClientRectangle, Color.FromArgb(143, 6, 23), Color.FromArgb(255, 70, 92), 0f)) e.Graphics.FillRectangle(b, _ar ? _bar.Width - w : 0, 0, w, _bar.Height); }
    void Sync() { bool any = false; foreach (CheckBox c in _cb) any |= c.Checked; _go.Enabled = any && !_busy; }
    void Start() {
      List<int> q = new List<int>(); for (int n = 0; n < _cb.Count; n++) { if (_cb[n].Checked) q.Add(n); _cb[n].Enabled = false; } _busy = true; _desk.Enabled = false; _bar.Visible = true; _no.Text = _t["cancel"]; Sync(); _no.Focus(); _i = new Installer(_p); _i.Desktop = _desk.Checked; foreach (int n in q) { _st[n].Text = _t["wait"]; _st[n].ForeColor = Mut; }
      _i.Progress = delegate (int v, string m) { BeginInvoke((Action)delegate { if (v != _pct) { _pct = Math.Min(100, v); _bar.Invalidate(); } }); };
      Thread th = new Thread(delegate () {
        int bad = 0;
        for (int k = 0; k < q.Count; k++) {
          int n = q[k]; string name = J.S(_p.Apps[n], "name"); BeginInvoke((Action)delegate { _msg.Text = _t["work"] + name; _st[n].Text = _t["work"] + name; }); string err = null;
          if (_i.Cancelled) err = "cancelled"; else try { _i.Install(n, k * 100 / q.Count, 100 / q.Count); } catch (SetupException x) { err = x.Code; } catch (Exception) { err = "other"; }
          if (err != null) bad++; BeginInvoke((Action)delegate { _st[n].Text = err == null ? _t["ok"] : _t["fail"] + _t[err]; _st[n].ForeColor = err == null ? Color.FromArgb(69, 217, 155) : Color.FromArgb(255, 127, 143); });
        }
        BeginInvoke((Action)delegate { _busy = false; _pct = 100; _bar.Invalidate(); _msg.Text = _t[bad == 0 ? "done" : "some"]; _msg.ForeColor = bad == 0 ? Color.FromArgb(69, 217, 155) : Color.FromArgb(255, 176, 100); _no.Text = _t["close"]; _no.Enabled = true; _go.Visible = false; Exit = bad == 0 ? 0 : 1; });
      }); th.IsBackground = true; th.Start();
    }
  }
}

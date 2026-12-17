// اختبار: يستدعي إضافة القائمة مثل ما يستدعيها مستكشف ويندوز
using System; using System.Runtime.InteropServices; using System.Text;
static class P {
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("a08ce4d0-fa25-44ab-b57c-c7b1c323e0b9")] interface ICmd { void GetTitle(IntPtr a, [MarshalAs(UnmanagedType.LPWStr)] out string s); void GetIcon(IntPtr a, [MarshalAs(UnmanagedType.LPWStr)] out string s); [PreserveSig] int GetToolTip(IntPtr a, out IntPtr s); void GetCanonicalName(out Guid g); void GetState(IntPtr a, [MarshalAs(UnmanagedType.Bool)] bool slow, out uint st); void Invoke(IntPtr a, IntPtr b); void GetFlags(out uint f); void EnumSubCommands(out IEnumCmd e); }
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("a88826f8-186f-4987-aade-ea0cef8fbfe8")] interface IEnumCmd { [PreserveSig] int Next(uint c, [MarshalAs(UnmanagedType.Interface)] out ICmd o, out uint got); void Skip(uint c); void Reset(); void Clone(out IEnumCmd e); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHParseDisplayName(string n, IntPtr b, out IntPtr pidl, uint a, out uint o);
  [DllImport("shell32.dll", PreserveSig = false)] static extern void SHCreateShellItemArrayFromIDLists(uint c, IntPtr[] p, out IntPtr a);
  [DllImport("ole32.dll", PreserveSig = false)] static extern void CoCreateInstance(ref Guid c, IntPtr o, uint ctx, ref Guid i, [MarshalAs(UnmanagedType.Interface)] out ICmd r);
  [STAThread] static int Main(string[] a) {
    Console.OutputEncoding = new UTF8Encoding(false); string run = a[0]; IntPtr[] p = new IntPtr[a.Length - 1]; uint x; for (int i = 1; i < a.Length; i++) SHParseDisplayName(a[i], IntPtr.Zero, out p[i - 1], 0, out x); IntPtr arr; SHCreateShellItemArrayFromIDLists((uint)p.Length, p, out arr);
    Guid c = new Guid("6e1b7c52-3d0a-4f6e-9b41-1ba0a21b5a50"), ii = typeof(ICmd).GUID; ICmd r; CoCreateInstance(ref c, IntPtr.Zero, 4, ref ii, out r); string s; r.GetTitle(arr, out s); Console.WriteLine("ROOT " + s); r.GetIcon(arr, out s); Console.WriteLine("ICON " + s); IEnumCmd e; r.EnumSubCommands(out e); ICmd k; uint g; int n = 0;
    while (e.Next(1, out k, out g) == 0 && g == 1) { uint st; k.GetTitle(arr, out s); k.GetState(arr, true, out st); if (st == 0) Console.WriteLine("ITEM " + s); if (run == n.ToString()) { k.Invoke(arr, IntPtr.Zero); Console.WriteLine("INVOKED"); } n++; } return 0;
  }
}

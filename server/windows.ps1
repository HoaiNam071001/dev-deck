# Cửa sổ trên Windows cho tính năng "Mở cửa sổ" của trang AI (giai đoạn 16b).
#   -Mode list            : danh sách cửa sổ thấy được [{hwnd, pid, title, cls}], cửa sổ trên cùng trước
#   -Mode focus -Hwnd N   : đưa cửa sổ N lên trước (khôi phục nếu đang thu nhỏ) → {ok}
# Không đóng, không gõ phím, không thay đổi gì khác.
param([string]$Mode = 'list', [long]$Hwnd = 0)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$src = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Win {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  public static List<string[]> List() {
    var res = new List<string[]>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var t = new StringBuilder(512); GetWindowText(h, t, 512);
      if (t.Length == 0) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      uint pid; GetWindowThreadProcessId(h, out pid);
      res.Add(new string[] { h.ToInt64().ToString(), pid.ToString(), t.ToString(), c.ToString() });
      return true;
    }, IntPtr.Zero);
    return res;
  }
  public static bool Focus(long hwnd) {
    var h = (IntPtr)hwnd;
    if (!IsWindow(h)) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    // Windows chỉ cho tiến trình đang nhận input đổi cửa sổ trước: gắn tạm vào luồng của cửa sổ đang ở trước
    uint pid; var fg = GetForegroundWindow();
    uint fgThread = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out pid);
    uint cur = GetCurrentThreadId();
    bool att = fgThread != 0 && fgThread != cur && AttachThreadInput(cur, fgThread, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (att) AttachThreadInput(cur, fgThread, false);
    return GetForegroundWindow() == h;
  }
}
'@
# Biên dịch C# có lúc mất ~10s: làm một lần ra DLL trong %TEMP% (như procs.ps1). Đổi mã C# thì tăng số phiên bản trong tên file.
$dll = Join-Path $env:TEMP 'devdeck-win-v1.dll'
if (-not (Test-Path $dll)) {
  $tmp = "$dll.$PID.tmp"
  Add-Type -TypeDefinition $src -OutputAssembly $tmp
  try { Move-Item $tmp $dll -Force } catch { Remove-Item $tmp -Force }
}
if (Test-Path $dll) { Add-Type -Path $dll } else { Add-Type -TypeDefinition $src }
if ($Mode -eq 'focus') {
  if ($Hwnd -le 0) { '{"ok":false}'; exit }
  $ok = [Win]::Focus($Hwnd)
  if ($ok) { '{"ok":true}' } else { '{"ok":false}' }
} else {
  $rows = @([Win]::List() | ForEach-Object { [pscustomobject]@{ hwnd = [int64]$_[0]; pid = [int]$_[1]; title = ($_[2] -replace '[\x00-\x1f\x7f]', ' '); cls = $_[3] } })
  ConvertTo-Json -InputObject $rows -Compress -Depth 3
}

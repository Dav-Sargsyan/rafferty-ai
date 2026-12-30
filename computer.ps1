# Hands and eyes of the agent: reads one JSON command per line, answers one JSON line.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Hand {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public int data; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  static void Mouse(uint flags, int data) { var i = new INPUT[1]; i[0].type = 0; i[0].u.mi.flags = flags; i[0].u.mi.data = data; if (SendInput(1, i, Marshal.SizeOf(typeof(INPUT))) == 0) throw new Exception("Windows blocked the input. The window probably runs as administrator."); }
  static void Key(ushort vk, ushort scan, uint flags) { var i = new INPUT[1]; i[0].type = 1; i[0].u.ki.vk = vk; i[0].u.ki.scan = scan; i[0].u.ki.flags = flags; if (SendInput(1, i, Marshal.SizeOf(typeof(INPUT))) == 0) throw new Exception("Windows blocked the input. The window probably runs as administrator."); }
  public static void Click(int x, int y, bool right, int times) { SetCursorPos(x, y); System.Threading.Thread.Sleep(25); for (int k = 0; k < times; k++) { Mouse(right ? 0x8u : 0x2u, 0); Mouse(right ? 0x10u : 0x4u, 0); System.Threading.Thread.Sleep(40); } }
  public static void Drag(int[] p) { SetCursorPos(p[0], p[1]); System.Threading.Thread.Sleep(30); Mouse(0x2, 0); for (int i = 2; i + 1 < p.Length; i += 2) { int x0 = p[i - 2], y0 = p[i - 1]; int n = Math.Max(1, (Math.Abs(p[i] - x0) + Math.Abs(p[i + 1] - y0)) / 14); for (int k = 1; k <= n; k++) { SetCursorPos(x0 + (p[i] - x0) * k / n, y0 + (p[i + 1] - y0) * k / n); System.Threading.Thread.Sleep(4); } } System.Threading.Thread.Sleep(20); Mouse(0x4, 0); }
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  public static System.Collections.Generic.List<string> Windows() { var l = new System.Collections.Generic.List<string>(); EnumWindows((h, x) => { int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4); if (IsWindowVisible(h) && cloaked == 0) { var b = new StringBuilder(200); GetWindowText(h, b, 200); if (b.Length > 0 && b.ToString() != "Program Manager") l.Add(h.ToInt64() + "|" + b); } return true; }, IntPtr.Zero); return l; }
  public static void Focus(long h) { var p = new IntPtr(h); if (IsIconic(p)) ShowWindow(p, 9); Press(0x12, true); Press(0x12, false); SetForegroundWindow(p); System.Threading.Thread.Sleep(120); if (GetForegroundWindow() != p) { ShowWindow(p, 6); ShowWindow(p, 9); System.Threading.Thread.Sleep(150); } if (GetForegroundWindow() != p) throw new Exception("The window did not come to the front. Look at the screen again."); }
  public static void Scroll(int x, int y, int amount) { SetCursorPos(x, y); Mouse(0x800, amount); }
  public static void Text(string s) { foreach (char c in s) { if (c == '\r') continue; if (c == '\n') { Press(0x0D, true); Press(0x0D, false); } else { Key(0, c, 4); Key(0, c, 6); } System.Threading.Thread.Sleep(10); } }
  public static void Press(int vk, bool down) { bool ext = (vk >= 0x21 && vk <= 0x2E) || vk == 0x5B; Key((ushort)vk, 0, (down ? 0u : 2u) | (ext ? 1u : 0u)); }
  public static string Title() { var b = new StringBuilder(300); GetWindowText(GetForegroundWindow(), b, 300); return b.ToString(); }
}
'@
[void][Hand]::SetProcessDpiAwarenessContext([IntPtr](-4))
Add-Type -AssemblyName System.Drawing, System.Windows.Forms, UIAutomationClient, UIAutomationTypes
$utf8 = New-Object Text.UTF8Encoding($false)
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$jpeg = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$AE = [Windows.Automation.AutomationElement]
$CT = [Windows.Automation.ControlType]
$types = $CT::Button, $CT::Edit, $CT::Hyperlink, $CT::MenuItem, $CT::TabItem, $CT::ListItem, $CT::CheckBox, $CT::ComboBox, $CT::RadioButton, $CT::TreeItem, $CT::Document, $CT::SplitButton, $CT::Text, $CT::Slider, $CT::DataItem
$isType = New-Object Windows.Automation.OrCondition([Windows.Automation.Condition[]]($types | ForEach-Object { New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $_) }))
$visible = New-Object Windows.Automation.AndCondition($isType, (New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty, $false)))

function Get-Elements {
  $list = New-Object Collections.ArrayList
  $words = New-Object Text.StringBuilder
  try {
    $h = [Hand]::GetForegroundWindow()
    if ($h -ne [IntPtr]::Zero) {
      $cache = New-Object Windows.Automation.CacheRequest
      foreach ($p in $AE::NameProperty, $AE::BoundingRectangleProperty, $AE::ControlTypeProperty, $AE::IsEnabledProperty) { $cache.Add($p) }
      $scope = $cache.Activate()
      try { $found = $AE::FromHandle($h).FindAll([Windows.Automation.TreeScope]::Descendants, $visible) } finally { $scope.Dispose() }
      foreach ($e in $found) {
        $c = $e.Cached
        $name = ([string]$c.Name).Trim()
        if ($c.ControlType -eq $CT::Text) { if ($name -and $words.Length -lt 1800) { [void]$words.Append($name).Append(' / ') }; continue }
        if ($list.Count -ge 80) { continue }
        $r = $c.BoundingRectangle
        if ($r.IsEmpty -or $r.Width -lt 4 -or $r.Height -lt 4 -or -not $c.IsEnabled) { continue }
        if ($name.Length -gt 60) { $name = $name.Substring(0, 60) }
        [void]$list.Add(@{ type = $c.ControlType.ProgrammaticName.Replace('ControlType.', ''); name = $name; x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2) })
      }
    }
  } catch { }
  return @{ elements = $list; text = $words.ToString() }
}
function Get-Shot {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $full = New-Object Drawing.Bitmap($b.Width, $b.Height)
  $g = [Drawing.Graphics]::FromImage($full)
  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $full.Size)
  $k = [Math]::Min(1, 1100 / $b.Width)
  $small = New-Object Drawing.Bitmap($full, [int]($b.Width * $k), [int]($b.Height * $k))
  $ms = New-Object IO.MemoryStream
  $q = New-Object Drawing.Imaging.EncoderParameters(1)
  $q.Param[0] = New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality, [long]60)
  $small.Save($ms, $jpeg, $q)
  $g.Dispose(); $full.Dispose(); $small.Dispose()
  return @{ width = $b.Width; height = $b.Height; image = [Convert]::ToBase64String($ms.ToArray()) }
}
# Waits until the picture stops changing instead of sleeping a fixed time
function Wait-Still([int]$Max) {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $full = New-Object Drawing.Bitmap($b.Width, $b.Height); $tiny = New-Object Drawing.Bitmap(96, 54)
  $g = [Drawing.Graphics]::FromImage($full); $t = [Drawing.Graphics]::FromImage($tiny)
  $clock = [Diagnostics.Stopwatch]::StartNew(); $last = ''; $same = 0
  Start-Sleep -Milliseconds 90
  while ($clock.ElapsedMilliseconds -lt $Max -and $same -lt 2) {
    $g.CopyFromScreen($b.X, $b.Y, 0, 0, $full.Size); $t.DrawImage($full, 0, 0, 96, 54)
    $ms = New-Object IO.MemoryStream; $tiny.Save($ms, [Drawing.Imaging.ImageFormat]::Bmp); $now = [Convert]::ToBase64String($ms.ToArray())
    if ($now -eq $last) { $same++ } else { $same = 0; $last = $now }
    Start-Sleep -Milliseconds 45
  }
  $g.Dispose(); $t.Dispose(); $full.Dispose(); $tiny.Dispose()
}
function Get-State([bool]$Picture) {
  $e = Get-Elements
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $o = @{ ok = $true; window = [Hand]::Title(); width = $b.Width; height = $b.Height; elements = @($e.elements); text = $e.text; windows = @([Hand]::Windows() | Select-Object -First 14) }
  # A picture is needed when the window does not describe itself
  $typed = Get-Typed
  if ($typed) { $o.typed = $typed.Substring(0, [Math]::Min(300, $typed.Length)) }
  if ($Picture -or $e.elements.Count -lt 6) { $o.image = (Get-Shot).image }
  $script:unseen = $false
  return $o
}
# Text already written in the place where the cursor is
function Get-Typed {
  try {
    $f = $AE::FocusedElement
    if ($f.Current.IsPassword) { return '' }
    $p = $null
    if ($f.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$p)) { return ([string]$p.DocumentRange.GetText(400)).Trim() }
    if ($f.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$p)) { return ([string]$p.Current.Value).Trim() }
  } catch { }
  return ''
}
# Fast typing loses letters in some programs, so longer text is pasted. The clipboard is put back afterwards
function Send-Text([string]$t) {
  if ($t.Length -lt 25 -and $t -notmatch '[^\x20-\x7e]') { [Hand]::Text($t); return }
  $CB = [Windows.Forms.Clipboard]
  $old = $null; $can = $false
  try { $can = -not ($CB::ContainsImage() -or $CB::ContainsFileDropList() -or $CB::ContainsAudio()); if ($can -and $CB::ContainsText()) { $old = $CB::GetText() } } catch { $can = $false }
  if (-not $can) { [Hand]::Text($t); return }
  $was = Get-Typed
  try { $CB::SetText($t.Replace("`r", '').Replace("`n", "`r`n")) } catch { [Hand]::Text($t); return }
  [Hand]::Press(17, $true); [Hand]::Press(86, $true); [Hand]::Press(86, $false); [Hand]::Press(17, $false)
  Start-Sleep -Milliseconds 350
  try { if ($null -ne $old) { $CB::SetText($old) } else { $CB::Clear() } } catch { }
  # An empty field that stayed empty does not accept pasting
  if (-not $was -and -not (Get-Typed)) {
    $p = $null; $known = $false
    try { $f = $AE::FocusedElement; $known = $f.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$p) -or $f.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$p) } catch { }
    if ($known) { [Hand]::Text($t) }
  }
}
function Assert-Seen {
  if (-not $script:unseen) { return }
  if ((Get-Typed).Length -gt 0) { throw "The window '$([Hand]::Title())' already contains the user's text, so nothing was typed or deleted. Open a new document or tab first, then type." }
}
$script:unseen = $false # a window was opened but nobody has looked at it yet
function Invoke-One($c) {
  switch ($c.do) {
    'click' { [Hand]::Click($c.x, $c.y, $c.button -eq 'right', $(if ($c.double) { 2 } else { 1 })) }
    'drag' { [Hand]::Drag([int[]]$c.points) }
    'scroll' { [Hand]::Scroll($c.x, $c.y, $c.amount) }
    'type' {
      $secret = $false
      try { $secret = $AE::FocusedElement.Current.IsPassword } catch { }
      if ($secret) { throw 'PASSWORD_FIELD' }
      # A program may open with the user's own document: never type into it blindly
      Assert-Seen
      $script:unseen = $false
      Send-Text ([string]$c.text)
    }
    'keys' {
      if ([string]$c.keys -match '^\s*(delete|backspace|ctrl\s*\+\s*[xsav])\s*$') { Assert-Seen }
      $codes = @(foreach ($k in ([string]$c.keys).ToLower().Split('+')) {
        $k = $k.Trim()
        if ($vk.ContainsKey($k)) { $vk[$k] } elseif ($k -match '^[a-z0-9]$') { [int][char]$k.ToUpper() } else { throw "UNKNOWN_KEY $k" }
      })
      foreach ($k in $codes) { [Hand]::Press($k, $true) }
      [Array]::Reverse($codes)
      foreach ($k in $codes) { [Hand]::Press($k, $false) }
    }
    'focus' { [Hand]::Focus([long]$c.handle); $script:unseen = $true }
    'launch' { if ($c.app) { Start-Process explorer.exe "shell:AppsFolder\$($c.app)" } else { Start-Process ([string]$c.url) }; $script:unseen = $true }
    'wait' { Start-Sleep -Milliseconds ([int]$c.ms) }
    default { throw 'UNKNOWN_COMMAND' }
  }
}
$vk = @{ enter = 13; tab = 9; esc = 27; escape = 27; space = 32; backspace = 8; delete = 46; insert = 45; home = 36; end = 35; pageup = 33; pagedown = 34; left = 37; up = 38; right = 39; down = 40; ctrl = 17; control = 17; alt = 18; shift = 16; win = 91 }
1..12 | ForEach-Object { $vk["f$_"] = 111 + $_ }

while ($null -ne ($line = $in.ReadLine())) {
  try {
    $c = $line | ConvertFrom-Json
    switch ($c.do) {
      'look' { $res = Get-State ([bool]$c.picture) }
      'apps' { $res = @{ ok = $true; apps = @(Get-StartApps | ForEach-Object { @{ name = $_.Name; id = $_.AppID } }) } }
      'act' {
        $n = 0; $problem = ''; $mine = $null
        foreach ($a in $c.actions) {
          # The person took the mouse: let go at once
          if ($mine) { $p = [Windows.Forms.Cursor]::Position; if ([Math]::Abs($p.X - $mine.X) + [Math]::Abs($p.Y - $mine.Y) -gt 40) { $problem = 'USER_MOVED_MOUSE'; break } }
          try { Invoke-One $a; $n++ } catch { $problem = $_.Exception.Message; break }
          Wait-Still $(if ($a.do -eq 'launch') { 2500 } elseif ($a.do -in 'type', 'scroll', 'drag') { 250 } else { 700 })
          if ($a.do -ne 'launch' -and $a.do -ne 'wait') { $mine = [Windows.Forms.Cursor]::Position }
        }
        $res = Get-State ([bool]$c.picture)
        $res.done = $n; $res.problem = $problem
      }
      default { throw 'UNKNOWN_COMMAND' }
    }
  } catch { $res = @{ ok = $false; error = $_.Exception.Message } }
  $out.WriteLine(($res | ConvertTo-Json -Compress -Depth 5))
}

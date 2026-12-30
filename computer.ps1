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
  public static void Click(int x, int y, bool right, int times) { SetCursorPos(x, y); System.Threading.Thread.Sleep(60); for (int k = 0; k < times; k++) { Mouse(right ? 0x8u : 0x2u, 0); Mouse(right ? 0x10u : 0x4u, 0); System.Threading.Thread.Sleep(70); } }
  public static void Scroll(int x, int y, int amount) { SetCursorPos(x, y); Mouse(0x800, amount); }
  public static void Text(string s) { foreach (char c in s) { if (c == '\r') continue; if (c == '\n') { Press(0x0D, true); Press(0x0D, false); } else { Key(0, c, 4); Key(0, c, 6); } System.Threading.Thread.Sleep(6); } }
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
$types = $CT::Button, $CT::Edit, $CT::Hyperlink, $CT::MenuItem, $CT::TabItem, $CT::ListItem, $CT::CheckBox, $CT::ComboBox, $CT::RadioButton, $CT::TreeItem, $CT::Document, $CT::SplitButton
$isType = New-Object Windows.Automation.OrCondition([Windows.Automation.Condition[]]($types | ForEach-Object { New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $_) }))
$visible = New-Object Windows.Automation.AndCondition($isType, (New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty, $false)))

function Get-Elements {
  $list = @()
  try {
    $h = [Hand]::GetForegroundWindow()
    if ($h -eq [IntPtr]::Zero) { return $list }
    $cache = New-Object Windows.Automation.CacheRequest
    foreach ($p in $AE::NameProperty, $AE::BoundingRectangleProperty, $AE::ControlTypeProperty, $AE::IsEnabledProperty) { $cache.Add($p) }
    $scope = $cache.Activate()
    try { $found = $AE::FromHandle($h).FindAll([Windows.Automation.TreeScope]::Descendants, $visible) } finally { $scope.Dispose() }
    foreach ($e in $found) {
      if ($list.Count -ge 90) { break }
      $r = $e.Cached.BoundingRectangle
      if ($r.IsEmpty -or $r.Width -lt 4 -or $r.Height -lt 4 -or -not $e.Cached.IsEnabled) { continue }
      $name = [string]$e.Cached.Name
      if ($name.Length -gt 70) { $name = $name.Substring(0, 70) }
      $list += @{ type = $e.Cached.ControlType.ProgrammaticName.Replace('ControlType.', ''); name = $name; x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2) }
    }
  } catch { }
  return $list
}
function Get-Shot {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $full = New-Object Drawing.Bitmap($b.Width, $b.Height)
  $g = [Drawing.Graphics]::FromImage($full)
  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $full.Size)
  $k = [Math]::Min(1, 1280 / $b.Width)
  $small = New-Object Drawing.Bitmap($full, [int]($b.Width * $k), [int]($b.Height * $k))
  $ms = New-Object IO.MemoryStream
  $q = New-Object Drawing.Imaging.EncoderParameters(1)
  $q.Param[0] = New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality, [long]72)
  $small.Save($ms, $jpeg, $q)
  $g.Dispose(); $full.Dispose(); $small.Dispose()
  return @{ width = $b.Width; height = $b.Height; image = [Convert]::ToBase64String($ms.ToArray()) }
}
$vk = @{ enter = 13; tab = 9; esc = 27; escape = 27; space = 32; backspace = 8; delete = 46; insert = 45; home = 36; end = 35; pageup = 33; pagedown = 34; left = 37; up = 38; right = 39; down = 40; ctrl = 17; control = 17; alt = 18; shift = 16; win = 91 }
1..12 | ForEach-Object { $vk["f$_"] = 111 + $_ }

while ($null -ne ($line = $in.ReadLine())) {
  try {
    $c = $line | ConvertFrom-Json
    $res = @{ ok = $true }
    switch ($c.do) {
      'look' { $s = Get-Shot; $res = @{ ok = $true; window = [Hand]::Title(); width = $s.width; height = $s.height; image = $s.image; elements = @(Get-Elements) } }
      'click' { [Hand]::Click($c.x, $c.y, $c.button -eq 'right', $(if ($c.double) { 2 } else { 1 })) }
      'scroll' { [Hand]::Scroll($c.x, $c.y, $c.amount) }
      'type' {
        $secret = $false
        try { $secret = $AE::FocusedElement.Current.IsPassword } catch { }
        if ($secret) { throw 'PASSWORD_FIELD' }
        [Hand]::Text([string]$c.text)
      }
      'keys' {
        $codes = @(foreach ($k in ([string]$c.keys).ToLower().Split('+')) {
          $k = $k.Trim()
          if ($vk.ContainsKey($k)) { $vk[$k] } elseif ($k -match '^[a-z0-9]$') { [int][char]$k.ToUpper() } else { throw "UNKNOWN_KEY $k" }
        })
        foreach ($k in $codes) { [Hand]::Press($k, $true) }
        [Array]::Reverse($codes)
        foreach ($k in $codes) { [Hand]::Press($k, $false) }
      }
      'open' { Start-Process -FilePath ([string]$c.target) | Out-Null }
      default { throw 'UNKNOWN_COMMAND' }
    }
  } catch { $res = @{ ok = $false; error = $_.Exception.Message } }
  $out.WriteLine(($res | ConvertTo-Json -Compress -Depth 5))
}

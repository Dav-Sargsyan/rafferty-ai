# Walks through the installer window with UI Automation (no mouse) and captures only that window.
param([string]$Exe, [string]$Arguments = '', [switch]$Real, [string]$Out, [string[]]$Steps)
Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Snap {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr d, uint f);
  public struct R { public int l, t, r, b; }
}
'@
[void][Snap]::SetProcessDpiAwarenessContext([IntPtr](-4))
$AE = [Windows.Automation.AutomationElement]
# Without -Real the window only pretends: nothing is installed or removed
$Arguments = "$Arguments $(if (-not $Real) { '/PREVIEW' })".Trim()
$since = Get-Date
if ($Arguments) { $p = Start-Process $Exe -ArgumentList $Arguments -PassThru } else { $p = Start-Process $Exe -PassThru }
$win = $null
for ($i = 0; $i -lt 60 -and -not $win; $i++) {
  Start-Sleep -Milliseconds 250
  $c = New-Object Windows.Automation.PropertyCondition($AE::NameProperty, 'Rafferty AI')
  foreach ($e in $AE::RootElement.FindAll('Children', $c)) {
    $q = Get-Process -Id $e.Current.ProcessId -ErrorAction SilentlyContinue
    if ($q -and $q.StartTime -ge $since.AddSeconds(-1) -and $e.Current.ClassName -match '^(Window|HwndWrapper)') { $win = $e }
  }
}
if (-not $win) { 'NO WINDOW'; exit 1 }
$owner = $win.Current.ProcessId
$h = [IntPtr]$win.Current.NativeWindowHandle
function Get-Part($id) { $win.FindFirst('Descendants', (New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty, $id))) }
foreach ($s in $Steps) {
  $k, $v = $s.Split(':', 2)
  switch ($k) {
    'wait' { Start-Sleep -Milliseconds ([int]$v) }
    'shot' {
      $r = New-Object Snap+R; [void][Snap]::GetWindowRect($h, [ref]$r)
      $b = New-Object Drawing.Bitmap(($r.r - $r.l), ($r.b - $r.t)); $g = [Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
      [void][Snap]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $b.Save((Join-Path $Out "$v.png")); $g.Dispose(); $b.Dispose()
      "$v | $((Get-Part 'Head').Current.Name) | $((Get-Part 'Sub').Current.Name -replace "`n", ' ') | $((Get-Part 'Go').Current.Name)"
    }
    'click' { (Get-Part $v).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
    'toggle' { (Get-Part $v).GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Toggle() }
    'until' { $t = Get-Date; while ((Get-Part 'Head').Current.Name -ne $v -and ((Get-Date) - $t).TotalSeconds -lt 50) { Start-Sleep -Milliseconds 200 }; "$v after $([int]((Get-Date) - $t).TotalSeconds) s" }
  }
}
Start-Sleep -Milliseconds 600
"closed: $(-not (Get-Process -Id $owner -ErrorAction SilentlyContinue))"

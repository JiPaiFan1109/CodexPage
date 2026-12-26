$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
# Only the private, sleeping test program is ever a candidate. Pin it for the
# whole test, including a rejected timestamp and the final real process exit.
$root = Join-Path ([IO.Path]::GetTempPath()) ('guard-probe-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$exe = Join-Path $root 'GuardFixture.exe'
$script:fixture = $null
# Opened when the first one was ended, as Skydive does with Codex.
$script:again = $null
$script:stops = 0
# The mouse moves all the time.
function Get-DreamSkinLastInputUtc { return [datetime]::UtcNow }
function Stop-Process {
  param([Diagnostics.Process]$InputObject, [switch]$Force, $ErrorAction)
  if (!$script:fixture -or $script:fixture.HasExited -or $InputObject.Id -ne $script:fixture.Id -or
      $InputObject.StartTime -ne $script:fixture.StartTime -or $InputObject.Path -ine $exe) {
    throw 'Refusing anything except the owned fixture'
  }
  $script:stops++
  Microsoft.PowerShell.Management\Stop-Process -InputObject $InputObject -Force -ErrorAction Stop
  if ($script:stops -eq 4) { $script:again = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru }
}
try {
  Initialize-DreamSkinLaunchGuardProbe
  # Its windows are like those of Codex, made when a file asks for them: one that is never
  # shown, or two far outside the screen. One of two closes, the last one only hides.
  Add-Type -TypeDefinition @"
using System; using System.IO; using System.Runtime.InteropServices; using System.Threading;
public static class GuardFixture {
  delegate IntPtr Procedure(IntPtr window, uint message, IntPtr a, IntPtr b);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Class { public uint Style; public Procedure Procedure; public int A, B; public IntPtr Instance, Icon, Cursor, Brush; public string Menu, Name; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassW(ref Class value);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowExW(uint extended, string name, string title, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr value);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProcW(IntPtr window, uint message, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessageW(byte[] message);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
  [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool PeekMessageW(byte[] message, IntPtr window, uint from, uint to, uint remove);
  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandleW(IntPtr name);
  static readonly Procedure Default = Answer;
  static int shown, asked;
  static IntPtr Answer(IntPtr window, uint message, IntPtr a, IntPtr b) {
    if (message != 0x10) return DefWindowProcW(window, message, a, b);
    asked++;
    if (shown > 1) { shown--; DestroyWindow(window); } else ShowWindow(window, 0);
    File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "asked"), asked.ToString());
    return IntPtr.Zero;
  }
  public static void Main() {
    string folder = AppDomain.CurrentDomain.BaseDirectory; IntPtr window = IntPtr.Zero;
    for (int i = 0; i < 1800; i++) {
      if (window == IntPtr.Zero && File.Exists(Path.Combine(folder, "window"))) {
        var kind = new Class { Procedure = Default, Instance = GetModuleHandleW(IntPtr.Zero), Name = "Chrome_WidgetWin_1" };
        RegisterClassW(ref kind);
        shown = File.ReadAllText(Path.Combine(folder, "window")) == "two" ? 2 : 0;
        for (int n = Math.Max(shown, 1); n > 0; n--) {
          window = CreateWindowExW(0x08000080, kind.Name, "Codex", 0x80000000, -30000, -30000, 200, 100, IntPtr.Zero, IntPtr.Zero, kind.Instance, IntPtr.Zero);
          if (shown > 0) ShowWindow(window, 4);
        }
        File.WriteAllText(Path.Combine(folder, "made"), window == IntPtr.Zero ? "failed" : "ok");
      }
      var message = new byte[64]; while (PeekMessageW(message, IntPtr.Zero, 0, 0, 1)) DispatchMessageW(message);
      Thread.Sleep(25);
    }
  }
}
"@ -OutputType WindowsApplication -OutputAssembly $exe
  $before = [CodexPage.LaunchGuardProbe]::CurrentIds('GuardFixture')
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  $record = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId=" + $script:fixture.Id) -ErrorAction Stop
  if (!$record -or $record.ExecutablePath -ine $exe -or $record.ParentProcessId -ne $PID) { throw 'Invalid fixture identity' }
  if (![CodexPage.LaunchGuardProbe]::WaitForNewProcess('GuardFixture', $before, 1800, 300)) {
    throw 'A new process between the monitor snapshot and the wait was lost'
  }
  if ([CodexPage.LaunchGuardProbe]::WaitForNewProcess('GuardFixture', [int[]]@($before + $script:fixture.Id), 320, 100)) {
    throw 'Existing process caused a busy loop'
  }
  # Every sign-in session has a csrss of its own. The ones of other people are no news.
  $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
  $all = @(Get-Process csrss); $mine = @($all | Where-Object SessionId -eq $session | ForEach-Object Id)
  if (!$mine.Count -or $mine.Count -eq $all.Count) { throw 'This check needs two sessions' }
  if ((@([CodexPage.LaunchGuardProbe]::CurrentIds('csrss') | Sort-Object) -join ',') -ne (@($mine | Sort-Object) -join ',')) { throw 'Programs of other people were listed' }
  if ([CodexPage.LaunchGuardProbe]::WaitForNewProcess('csrss', [int[]]$mine, 320, 100)) { throw 'The wait ended at once for a program of somebody else' }
  $stale = [pscustomobject]@{ProcessId=$record.ProcessId;CreationDate=$record.CreationDate.AddSeconds(-1);ExecutablePath=$exe}
  if ((Stop-DreamSkinUnconnectedCodex -Process $stale -Processes @()) -or $script:fixture.HasExited -or $script:stops) {
    throw 'Stale fixture identity accepted'
  }
  if (!(Stop-DreamSkinUnconnectedCodex -Process $record -Processes @()) -or !$script:fixture.WaitForExit(3000) -or $script:stops -ne 1) {
    throw 'The owned hidden program was not identified and replaced correctly'
  }
  'PASS verified a real hidden Windows process handle, WMI birth time, stale identity refusal and owned exit'
  # A window that nobody can see protects it as well: that is what a closed Codex looks like.
  $script:fixture.Dispose()
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  $record = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId=" + $script:fixture.Id) -ErrorAction Stop
  if (Test-DreamSkinProcessOwnsWindow $script:fixture.Id) { throw 'A program without a window was taken for one in use' }
  [IO.File]::WriteAllText((Join-Path $root 'window'), '')
  $limit = [datetime]::UtcNow.AddSeconds(8)
  while (!(Test-Path -LiteralPath (Join-Path $root 'made')) -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 30 }
  if ([IO.File]::ReadAllText((Join-Path $root 'made')) -ne 'ok') { throw 'The fixture has no window' }
  if ((Test-DreamSkinProcessHasVisibleWindow $script:fixture.Id) -or !(Test-DreamSkinProcessOwnsWindow $script:fixture.Id)) { throw 'The hidden window was not recognized' }
  if ((Stop-DreamSkinUnconnectedCodex -Process $record -Processes @()) -or $script:fixture.HasExited -or $script:stops -ne 1) { throw 'A Codex with a hidden window was closed' }
  $script:fixture.Kill(); $null = $script:fixture.WaitForExit(3000)
  foreach ($name in 'window', 'made') { [IO.File]::Delete((Join-Path $root $name)) }
  # So does every doubt.
  $probe = ${function:Initialize-DreamSkinLaunchGuardProbe}
  function Initialize-DreamSkinLaunchGuardProbe { throw 'blocked by security software' }
  if (!(Test-DreamSkinProcessOwnsWindow $PID) -or (Test-DreamSkinProcessOwnsWindow $PID -Unknown $false)) { throw 'Without an answer from Windows nothing may be closed' }
  ${function:Initialize-DreamSkinLaunchGuardProbe} = $probe
  'PASS a hidden window protects its program, input elsewhere does not'
  $script:fixture.Dispose()
  $script:fixture = $null
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  $script:tick = [datetime]::UtcNow
  function Get-Date { $script:tick = $script:tick.AddSeconds(16); return $script:tick }
  function Get-DreamSkinCodexProcesses {
    param($Codex)
    if ($Codex.Executable -ine $exe) { throw 'Unexpected target' }
    foreach ($process in @($script:fixture, $script:again)) {
      if (!$process) { continue }
      $row = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId=" + $process.Id) -ErrorAction Stop
      if (!$row) { continue }
      if ($row.ExecutablePath -ine $exe -or $row.ParentProcessId -ne $PID) { throw 'Unexpected process identity' }
      $row
    }
  }
  $target = [pscustomobject]@{Executable=$exe}
  $approved = @(Get-DreamSkinCodexProcesses $target)
  if ($approved.Count -ne 1) { throw 'Missing test process' }
  $mismatch = $false
  try { Stop-DreamSkinCodex -Codex $target -ExpectedProcesses @($stale) -AllowForce } catch { $mismatch = $true }
  if (!$mismatch -or $script:fixture.HasExited -or $script:stops -ne 1) { throw 'Restart targeted a different process' }
  Stop-DreamSkinCodex -Codex $target -ExpectedProcesses $approved -AllowForce
  if (!$script:fixture.WaitForExit(3000) -or $script:stops -ne 2) { throw 'Approved session was not stopped by handle' }
  'PASS confirmed restart checked the original snapshot against a real pinned Windows handle'
  # The window is still there but hidden: a closed Codex in the tray never ends by itself.
  Remove-Item Function:\Get-Date
  $script:fixture.Dispose()
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  [IO.File]::WriteAllText((Join-Path $root 'window'), '')
  $limit = [datetime]::UtcNow.AddSeconds(8)
  while (!(Test-Path -LiteralPath (Join-Path $root 'made')) -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 30 }
  $approved = @(Get-DreamSkinCodexProcesses $target)
  $watch = [Diagnostics.Stopwatch]::StartNew()
  Stop-DreamSkinCodex -Codex $target -ExpectedProcesses $approved -AllowForceWhenHidden
  if (!$script:fixture.WaitForExit(3000) -or $script:stops -ne 3 -or $watch.Elapsed.TotalSeconds -ge 12) { throw "A Codex in the tray took $($watch.Elapsed.TotalSeconds) s" }
  'PASS confirmed restart ended a program that only hides its window, after ' + $watch.Elapsed.TotalSeconds.ToString('N1') + ' s'
  foreach ($name in 'window', 'made') { [IO.File]::Delete((Join-Path $root $name)) }
  $script:fixture.Dispose()
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  [IO.File]::WriteAllText((Join-Path $root 'window'), 'two')
  $limit = [datetime]::UtcNow.AddSeconds(8)
  while (!(Test-Path -LiteralPath (Join-Path $root 'made')) -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 30 }
  if (!(Test-DreamSkinProcessHasVisibleWindow $script:fixture.Id)) { throw 'The two windows are not shown' }
  $approved = @(Get-DreamSkinCodexProcesses $target)
  $watch = [Diagnostics.Stopwatch]::StartNew()
  Stop-DreamSkinCodex -Codex $target -ExpectedProcesses $approved -AllowForceWhenHidden
  if (!$script:fixture.WaitForExit(3000) -or $script:stops -ne 4 -or [IO.File]::ReadAllText((Join-Path $root 'asked')) -ne '2') { throw 'Each of two windows must be asked to close once' }
  if (!$script:again -or $script:again.HasExited) { throw 'The one that opened again was closed as well' }
  'PASS confirmed restart closed one window after the other and kept the program that opened again, after ' + $watch.Elapsed.TotalSeconds.ToString('N1') + ' s'
}finally{
  foreach ($process in @($script:fixture, $script:again)) {
    if (!$process) { continue }
    if (!$process.HasExited) { $process.Kill(); $null=$process.WaitForExit(3000) }
    $process.Dispose()
  }
  foreach ($name in 'window', 'made', 'asked') { [IO.File]::Delete((Join-Path $root $name)) }
  if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
  [IO.Directory]::Delete($root, $false)
}

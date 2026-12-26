$ErrorActionPreference = 'Stop'
# What happens after a click, against the clock: Codex that is closing, that ends
# before it shows a window, or that the user closes again. The launcher under test
# is the shipped source with a few substitutions: the program name, the activation,
# the name of the operation lock, the patience with the monitor and a disk that is
# asleep. No Codex is opened, shown or stopped.
$repo = Split-Path $PSScriptRoot -Parent
# A short name: the start entries below add 135 characters, and Windows allows 260 for a path.
$root = Join-Path ([IO.Path]::GetTempPath()) ('qof-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$launcher = Join-Path $root 'engine/launcher'; $scripts = Join-Path $root 'engine/scripts'
$app = Join-Path $root 'WindowsApps\OpenAI.Codex_fixture\app'
$program = 'Flow' + [guid]::NewGuid().ToString('N').Substring(0, 10) + '.exe'
$exe = Join-Path $app $program; $start = Join-Path $launcher 'CodexDynamicSkinLauncher.exe'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
function Replace-Once([string]$Text, [string]$Old, [string]$New) {
  if ($Text.IndexOf($Old) -lt 0 -or $Text.IndexOf($Old) -ne $Text.LastIndexOf($Old)) { throw "Update this fixture: $Old" }
  return $Text.Replace($Old, $New)
}
function Read-Lines([string]$Name) { $path = Join-Path $root $Name; if (Test-Path -LiteralPath $path) {
    # Another process may be writing it right now.
    for ($try = 1; ; $try++) { try { return @([IO.File]::ReadAllLines($path)) } catch [IO.IOException] { if ($try -ge 20) { throw }; Start-Sleep -Milliseconds 25 } }
  } }
function Get-StandIns { return @(Get-Process ([IO.Path]::GetFileNameWithoutExtension($program)) -ErrorAction SilentlyContinue) }
# One that is ending by itself right now cannot be stopped any more.
function Stop-StandIns { foreach ($process in Get-StandIns) { try { $process.Kill() } catch { }; $null = $process.WaitForExit(3000) } }
function Reset-Fixture([string[]]$Plan) {
  Stop-StandIns
  foreach ($name in 'plan.txt', 'activations.txt', 'scripts.txt', 'state.json', 'native-launch.json', 'paused', 'started.txt', 'lines.txt', 'ready.txt', 'asleep', 'activation-arguments-dropped.txt') { $path = Join-Path $root $name; if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
  # One line for every program start, in that order.
  [IO.File]::WriteAllLines((Join-Path $root 'plan.txt'), $Plan)
  [IO.File]::WriteAllText((Join-Path $root 'state.json'), '{"codexPackageFamilyName":"OpenAI.Codex_fixture","port":1111}')
}
$connected = '--remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 "--user-data-dir=' + (Join-Path $root 'cdp-profile') + '"'
function Start-Old([string]$Arguments, [string]$Path = $exe) {
  $options = @{ FilePath = $Path; PassThru = $true }; if ($Arguments) { $options.ArgumentList = $Arguments }
  $old = Start-Process @options
  $limit = [datetime]::UtcNow.AddSeconds(10)
  while (@(Read-Lines 'started.txt').Count -lt 1) { if ([datetime]::UtcNow -gt $limit) { throw 'The stand-in did not start' }; Start-Sleep -Milliseconds 20 }
  return $old
}
# Until the first program has its window: on the screen, or hidden when that is the plan. That takes a while on a busy computer.
function Wait-Window {
  $limit = [datetime]::UtcNow.AddSeconds(10)
  while (!(Test-Path -LiteralPath (Join-Path $root 'ready.txt'))) { if ([datetime]::UtcNow -gt $limit) { throw 'The stand-in has no window' }; Start-Sleep -Milliseconds 20 }
}
# Runs one click to its end. Attach: the port the monitor records after a while.
function Invoke-Click([switch]$Attach, [scriptblock]$Meanwhile) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $click = Start-Process $start -PassThru
  try {
    while (!$click.HasExited) {
      if ($watch.Elapsed.TotalSeconds -gt 40) { throw 'The launcher did not finish' }
      $line = @(Read-Lines 'activations.txt')[-1]
      if ($Attach -and $watch.ElapsedMilliseconds -gt 1200 -and "$line" -match 'port=(\d+)') { [IO.File]::WriteAllText((Join-Path $root 'state.json'), '{"codexPackageFamilyName":"OpenAI.Codex_fixture","port":' + $matches[1] + '}') }
      if ($Meanwhile) { & $Meanwhile $watch }
      Start-Sleep -Milliseconds 100
    }
    Assert ($click.ExitCode -eq 0) "The launcher failed with $($click.ExitCode)"
    return $watch.Elapsed.TotalSeconds
  } finally { if (!$click.HasExited) { $click.Kill() }; $click.Dispose() }
}
# The connected Codex was closing already. It ends as soon as a click was handed to it, however busy the computer is.
# Until it is really gone, Windows refuses to end it once more.
$closes = { if (!$old.HasExited -and @(Read-Lines 'activations.txt').Count) { try { $old.Kill() } catch { } } }
function Wait-Scripts { $limit = [datetime]::UtcNow.AddSeconds(15); while (!@(Read-Lines 'scripts.txt').Count -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 100 }; return @(Read-Lines 'scripts.txt') }
function Set-SignIn([int]$MinutesAgo) { [IO.File]::WriteAllText((Join-Path $root 'signed-in.txt'), [string][datetime]::Now.AddMinutes(-$MinutesAgo).Ticks) }
$entry = Join-Path $root 'user\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData\OpenAI.Codex_fixture\Start'
$monitor = $null
try {
  foreach ($folder in $launcher, $scripts, $app) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
  $source = [IO.File]::ReadAllText((Join-Path $repo 'engine/scripts/quick-launcher.cs')).Replace("`r`n", "`n").Replace('ChatGPT.exe', $program)
  # Only the two stand-ins for registered packages may be started directly.
  $source = Replace-Once $source '    static bool RegisteredProgram(string program, string entry) {' @"
    static bool RegisteredProgram(string program, string entry) {
      if (program == @"$exe" || program == @"$root\WindowsApps\OpenAI.Codex_locked\app\$program") return true;
"@
  $source = Replace-Once $source '    static int Activate(string entry, string arguments) {' @"
    static int Activate(string entry, string arguments) {
      File.AppendAllText(@"$root\activations.txt", "> " + arguments + Environment.NewLine);
      using (var started = Process.Start(new ProcessStartInfo(@"$exe", arguments) { UseShellExecute = false })) return started.Id;
    }
    static int ActivateCodex(string entry, string arguments) {
"@
  $source = Replace-Once $source '".Operation"' ('".' + [guid]::NewGuid().ToString('N') + '"')
  $source = Replace-Once $source 'MonitorPatience = 15000' 'MonitorPatience = 3000'
  $source = Replace-Once $source 'name.ToString() == "Chrome_WidgetWin_1"' 'name.ToString().StartsWith("WindowsForms10.")'
  $source = Replace-Once $source '      try { using (Process.Start(new ProcessStartInfo(program, arguments)' @"
      try { if (File.Exists(@"$root\unavailable")) throw new Win32Exception(32);
        using (Process.Start(new ProcessStartInfo(program, arguments)
"@
  # The time of signing in comes from a file.
  # The start entries are folders here, with the switch in a file. The registry is not touched.
  $source = (Replace-Once $source 'using Microsoft.Win32;' '') + @"
sealed class Key : System.IDisposable {
  readonly string path; public Key(string path) { this.path = path; } public void Dispose() { }
  public Key OpenSubKey(string name) { string at = System.IO.Path.Combine(path, name); return System.IO.Directory.Exists(at) ? new Key(at) : null; }
  public string[] GetSubKeyNames() { return System.Array.ConvertAll(System.IO.Directory.GetDirectories(path), System.IO.Path.GetFileName); }
  public object GetValue(string name) { string at = System.IO.Path.Combine(path, name); return System.IO.File.Exists(at) ? (object)int.Parse(System.IO.File.ReadAllText(at)) : null; }
}
static class Registry { public static readonly Key CurrentUser = new Key(@"$root\user"); }
"@
  $source = Replace-Once $source 'return first == DateTime.MaxValue ?' 'if (first < DateTime.MaxValue) first = new DateTime(long.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(AppDomain.CurrentDomain.BaseDirectory.TrimEnd((char)92))), "signed-in.txt")))); return first == DateTime.MaxValue ?'
  # A wallpaper on a disk that is asleep.
  $source = Replace-Once $source '      string metadata = Path.Combine(root, "active-theme", "theme.json");' '      if (File.Exists(Path.Combine(root, "asleep"))) Thread.Sleep(8000); string metadata = Path.Combine(root, "active-theme", "theme.json");'
  $code = Join-Path $root 'launcher.cs'; [IO.File]::WriteAllText($code, $source)
  & $compiler /nologo /target:winexe "/out:$start" $code; if ($LASTEXITCODE) { throw 'The launcher fixture does not compile' }
  # window=<ms>, exit=<ms>, hidden (it has a window, but does not show it yet), closing (it has none any more),
  # forward: like Codex, a second start only hands its click over.
  $standIn = Join-Path $root 'standin.cs'; [IO.File]::WriteAllText($standIn, @"
using System; using System.Drawing; using System.IO; using System.Threading; using System.Windows.Forms;
class Quiet : Form { public Quiet() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Location = new Point(-30000, -30000); Size = new Size(20, 20); } protected override bool ShowWithoutActivation { get { return true; } } }
static class StandIn {
  static int Number(string line, string name) { foreach (string part in line.Split(';')) if (part.StartsWith(name + "=")) return int.Parse(part.Substring(name.Length + 1)); return -1; }
  static void Main() {
    string line = "", plan = @"$root\plan.txt";
    using (var turn = new Mutex(false, @"Local\$program")) { turn.WaitOne(); try {
      string[] all = File.ReadAllLines(plan); if (all.Length > 0) { line = all[0]; var rest = new string[all.Length - 1]; Array.Copy(all, 1, rest, 0, rest.Length); File.WriteAllLines(plan, rest); }
      File.AppendAllText(@"$root\lines.txt", Environment.CommandLine + Environment.NewLine);
      File.AppendAllText(@"$root\started.txt", line + Environment.NewLine); } finally { turn.ReleaseMutex(); } }
    int window = Number(line, "window"), exit = Number(line, "exit");
    if (line == "forward") { Thread.Sleep(150); return; }
    if (exit >= 0) { var end = new Thread(() => { Thread.Sleep(exit); Environment.Exit(0); }); end.IsBackground = true; end.Start(); }
    if (window < 0) { Thread.Sleep(30000); return; }
    var form = new Quiet { Text = "Codex" };
    form.Shown += delegate { File.WriteAllText(@"$root\ready.txt", ""); };
    if (line.Contains("hidden")) { var handle = form.Handle; File.WriteAllText(@"$root\ready.txt", ""); }
    Thread.Sleep(window); Application.Run(form);
  }
}
"@); & $compiler /nologo /target:winexe "/out:$exe" $standIn; if ($LASTEXITCODE) { throw 'The stand-in does not compile' }
  [IO.File]::WriteAllText((Join-Path $scripts 'launch-dream-skin.ps1'), "param([switch]`$AttachOnly)`r`n[IO.File]::AppendAllText('$root\scripts.txt', `"attach=`$AttachOnly`r`n`")", [Text.UTF8Encoding]::new($true))
  . (Join-Path $repo 'engine/scripts/multi-instance.ps1')
  Set-SignIn 60
  [IO.File]::WriteAllText((Join-Path $root 'installed-files.json'), '{}')   # Notes for the guard are only written in an installation.
  $monitor = [Threading.Mutex]::new($true, (Get-DreamSkinInstanceMonitorMutexName $root))

  # Nothing runs: open, wait for the window and for the monitor's record.
  Reset-Fixture 'window=700'
  $null = Invoke-Click -Attach
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and @(Read-Lines 'activations.txt')[0] -match '--remote-debugging-port=\d+' -and !@(Read-Lines 'scripts.txt').Count) 'One connected start is enough when the monitor attaches'

  # It ends before it ever shows a window: once more, then the scripts with their own fallbacks.
  Reset-Fixture 'exit=500', 'exit=500'
  $null = Invoke-Click
  $ran = @(Wait-Scripts)
  Assert (@(Read-Lines 'activations.txt').Count -eq 2 -and $ran.Count -eq 1 -and $ran[0] -eq 'attach=False') "A click without any window must reach the scripts: $ran"

  # The connected Codex was just closing and takes the click with it.
  Reset-Fixture 'closing', 'forward', 'window=300'
  $old = Start-Old $connected
  $null = Invoke-Click -Attach -Meanwhile $closes
  $asked = @(Read-Lines 'activations.txt')
  Assert ($asked.Count -eq 2 -and $asked[0] -match 'port=23456' -and $asked[1] -notmatch 'port=23456' -and !@(Read-Lines 'scripts.txt').Count) 'A click lost by a closing Codex must open a new one'

  # The window is on screen already. If it goes away afterwards, that was the user.
  Reset-Fixture 'window=0;exit=2500', 'forward'
  $old = Start-Old $connected; Wait-Window
  $seconds = Invoke-Click
  $null = $old.WaitForExit(6000); Start-Sleep -Milliseconds 600
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and !@(Get-StandIns).Count -and $seconds -lt 2.5) 'A Codex the user closes must stay closed'

  # Codex waits in the background. Showing its window ends the click, without the slow scripts.
  Reset-Fixture 'window=1500', 'forward'
  $old = Start-Old $connected
  $null = Invoke-Click
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and !@(Read-Lines 'scripts.txt').Count) 'A Codex from the background only has to be shown'

  # The connected Codex is closing, and an ordinary one has its window on the screen. That window is no answer to the
  # click. The next try comes to the only Codex that is left.
  Reset-Fixture 'closing', 'window=0', 'forward', 'forward'
  $old = Start-Old $connected
  $null = Start-Old ''; Wait-Window
  $null = Invoke-Click -Meanwhile $closes
  $asked = @(Read-Lines 'activations.txt')
  Assert ($asked.Count -eq 2 -and $asked[0] -match 'port=23456' -and $asked[1] -eq '> ' -and $old.HasExited -and !@(Read-Lines 'scripts.txt').Count) "A lost click must be repeated beside an ordinary Codex: $($asked -join ' | ')"

  # Where Windows drops the arguments, that would open a Codex without the wallpaper. The program itself is started
  # instead, also while the wallpaper is paused. Windows 10 does not let it start. The one that runs was opened by an
  # activation with its arguments then, and another one works as well.
  $locked = Join-Path $root "WindowsApps\OpenAI.Codex_locked\app\$program"
  [IO.Directory]::CreateDirectory((Split-Path $locked)) | Out-Null; [IO.File]::Copy($exe, $locked)
  foreach ($case in 'dropped', 'paused', 'refused') {
    Reset-Fixture 'window=1500;hidden', 'forward'
    [IO.File]::WriteAllText((Join-Path $root 'activation-arguments-dropped.txt'), $exe)
    if ($case -eq 'paused') { [IO.File]::WriteAllText((Join-Path $root 'paused'), '') }
    $old = Start-Old $connected $(if ($case -eq 'refused') { $locked } else { $exe }); Wait-Window
    if ($case -eq 'refused') {
      $access = [IO.File]::GetAccessControl($locked)
      $access.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.WindowsIdentity]::GetCurrent().User, 'ExecuteFile', 'Deny'))
      [IO.File]::SetAccessControl($locked, $access)
    }
    $null = Invoke-Click
    # The program that hands the click over takes a moment to start on a busy computer.
    $limit = [datetime]::UtcNow.AddSeconds(10)
    while (@(Read-Lines 'lines.txt').Count -lt 2 -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 50 }
    $asked = @(Read-Lines 'activations.txt'); $lines = @(Read-Lines 'lines.txt'); $ran = @(Read-Lines 'scripts.txt')
    Assert ($lines.Count -eq 2 -and $lines[1] -match 'port=23456' -and $lines[1] -match 'cdp-profile' -and !$ran.Count -and !$old.HasExited) "The running Codex must get the click ($case): $($lines -join ' | ') $ran"
    Assert ($asked.Count -eq [int]($case -eq 'refused')) "An activation would open another Codex ($case): $asked"
  }

  Reset-Fixture 'window=1500;hidden', 'forward'
  [IO.File]::WriteAllText((Join-Path $root 'activation-arguments-dropped.txt'), $exe)
  [IO.File]::WriteAllText((Join-Path $root 'unavailable'), '')
  $old = Start-Old $connected; Wait-Window
  $null = Invoke-Click
  $ran = @(Wait-Scripts)
  Assert ($ran.Count -eq 1 -and !@(Read-Lines 'activations.txt').Count) 'A temporary failure opened the ordinary profile'
  [IO.File]::Delete((Join-Path $root 'unavailable'))

  # A path with the right shape but no package registration must go through the full checks.
  $copy = Join-Path $root "WindowsApps\OpenAI.Codex_copy\app\$program"
  [IO.Directory]::CreateDirectory((Split-Path $copy)) | Out-Null; [IO.File]::Copy($exe, $copy)
  Reset-Fixture 'window=1500;hidden', 'forward'
  [IO.File]::WriteAllText((Join-Path $root 'activation-arguments-dropped.txt'), $copy)
  $old = Start-Old $connected $copy; Wait-Window
  $null = Invoke-Click
  $ran = @(Wait-Scripts)
  Assert ($ran.Count -eq 1 -and $ran[0] -eq 'attach=False' -and @(Read-Lines 'lines.txt').Count -eq 1 -and !@(Read-Lines 'activations.txt').Count) 'An unregistered program was started again'

  # An ordinary Codex is just closing: wait for it, then open one with the wallpaper.
  Reset-Fixture 'exit=1500', 'window=300'
  $old = Start-Old ''
  $null = Invoke-Click -Attach
  $asked = @(Read-Lines 'activations.txt')
  Assert ($asked.Count -eq 1 -and $asked[0] -match '--remote-debugging-port=\d+' -and !(Test-Path -LiteralPath (Join-Path $root 'native-launch.json'))) 'A click on a closing Codex must not open one without the wallpaper'

  # An ordinary Codex waits in the background: show it as it is, and leave the guard alone.
  Reset-Fixture 'window=4000', 'forward'
  $old = Start-Old ''
  $null = Invoke-Click
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and @(Read-Lines 'activations.txt')[0] -eq '> ' -and !(Test-Path -LiteralPath (Join-Path $root 'native-launch.json')) -and !@(Read-Lines 'scripts.txt').Count) 'Handing a click over is no wish for the original appearance'

  # The usual background: closing its last window only hid it. Nothing has to be waited for.
  Reset-Fixture 'window=4000;hidden', 'forward'
  $old = Start-Old ''; Wait-Window
  $null = Invoke-Click
  $took = [regex]::Match((@([IO.File]::ReadAllLines((Join-Path $root 'logs/quick-launch.log')))[-1]), 'original appearance, (\d+) ms').Groups[1].Value
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and $took -and [int]$took -lt 1500) "A window that was only closed must come back at once, not after $took ms"

  # Windows started it at sign-in, or Skydive did: its window was hidden from the beginning. One that only
  # goes on with a queued task has none at all. The wallpaper opens beside it, in the data folder of its own,
  # and the one in the background is not touched.
  [IO.Directory]::CreateDirectory($entry) | Out-Null
  [IO.File]::WriteAllText((Join-Path $entry 'State'), '2')
  foreach ($case in 'sign-in', 'skydive', 'queued task') {
    Set-SignIn $(if ($case -eq 'sign-in') { 1 } else { 60 })
    Reset-Fixture $(if ($case -eq 'queued task') { 'window=20000' } else { 'window=20000;hidden' }), 'window=300'
    $old = Start-Old $(switch ($case) { 'skydive' { '--open-skydive' } 'queued task' { '--single-argument codex://threads/wake/68f0a1b2-0000-4000-8000-000000000002' } })
    if ($case -eq 'queued task') { Start-Sleep -Milliseconds 600 } else { Wait-Window }
    $seconds = Invoke-Click
    $asked = @(Read-Lines 'activations.txt')
    Assert ($asked.Count -eq 1 -and $asked[0] -match '--remote-debugging-port=\d+' -and $asked[0] -match 'cdp-profile' -and !$old.HasExited -and @(Get-StandIns).Count -eq 2) "A click must open the wallpaper beside a Codex in the background ($case): $asked"
    # The monitor does not record a session while another Codex runs.
    Assert ($seconds -lt 8 -and !@(Read-Lines 'scripts.txt').Count) "Nobody may wait for a record that is not written ($case): $seconds s"
  }
  # The click is repeated when the new one ends at once. The one in the background is no answer to it.
  Set-SignIn 1
  Reset-Fixture 'window=20000;hidden', 'exit=400', 'window=300'
  $old = Start-Old ''; Wait-Window
  $null = Invoke-Click
  Assert (@(Read-Lines 'activations.txt').Count -eq 2 -and !$old.HasExited -and !@(Read-Lines 'scripts.txt').Count) 'A lost click must be repeated beside a Codex in the background'
  # Everything else stays with the running one: a window on the screen, a start by hand, no wallpaper, lost arguments.
  foreach ($case in 'visible', 'by hand', 'restored', 'dropped') {
    [IO.File]::WriteAllText((Join-Path $entry 'State'), $(if ($case -eq 'by hand') { '1' } else { '2' }))
    Reset-Fixture $(if ($case -eq 'visible') { 'window=0' } else { 'window=1500;hidden' }), 'forward'
    if ($case -eq 'restored') { [IO.File]::Delete((Join-Path $root 'state.json')); [IO.File]::WriteAllText((Join-Path $root 'codex-entry.json'), '{"PackageFamilyName":"OpenAI.Codex_fixture","ApplicationId":"App"}') }
    if ($case -eq 'dropped') { [IO.File]::WriteAllText((Join-Path $root 'activation-arguments-dropped.txt'), $exe) }
    $old = Start-Old ''; Wait-Window
    $null = Invoke-Click
    [IO.File]::Delete((Join-Path $root 'codex-entry.json'))
    $asked = @(Read-Lines 'activations.txt'); $ran = @(Read-Lines 'scripts.txt')
    Assert ($asked.Count -eq 1 -and $asked[0] -eq '> ' -and !$ran.Count) "The running Codex must be shown ($case): $($asked -join ' | ') $ran"
  }
  Set-SignIn 60

  # The disk with the wallpaper is asleep. The launch guard does not wait for it either.
  Reset-Fixture 'window=300'; [IO.File]::WriteAllText((Join-Path $root 'asleep'), '')
  $null = Invoke-Click -Attach
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and @(Read-Lines 'activations.txt')[0] -match '--remote-debugging-port=\d+' -and !@(Read-Lines 'scripts.txt').Count) 'A sleeping disk must not lead to the slow scripts'

  # Paused: open the original appearance and say so to the guard.
  Reset-Fixture 'window=200'; [IO.File]::WriteAllText((Join-Path $root 'paused'), '')
  $null = Invoke-Click
  Assert (@(Read-Lines 'activations.txt')[0] -eq '> ' -and (Test-Path -LiteralPath (Join-Path $root 'native-launch.json'))) 'A paused wallpaper opens the original appearance'

  # An update begins while the launcher follows the window: get out of its way at once.
  Reset-Fixture 'window=60000'
  $script:gate = $null
  try {
    $seconds = Invoke-Click -Meanwhile { param($watch) if (!$script:gate -and $watch.ElapsedMilliseconds -gt 1500) { try { $script:gate = [IO.File]::Open((Join-Path $root '.update-gate'), 'OpenOrCreate', 'ReadWrite', 'None') } catch { } } }
    Assert ($script:gate -and $seconds -lt 6) 'Setup must get the update gate, and the launcher must leave'
  } finally { if ($script:gate) { $script:gate.Dispose() } }

  # Right after signing in the monitor is a little late.
  $monitor.ReleaseMutex(); $monitor.Dispose(); $monitor = $null
  Reset-Fixture 'window=300'
  $script:late = $null
  try {
    $null = Invoke-Click -Attach -Meanwhile { param($watch) if (!$script:late -and $watch.ElapsedMilliseconds -gt 1000) { $script:late = [Threading.Mutex]::new($true, (Get-DreamSkinInstanceMonitorMutexName $root)) } }
    Assert ($script:late -and !@(Read-Lines 'scripts.txt').Count) 'The monitor needs a moment. Nothing else may start meanwhile'
  } finally { if ($script:late) { $script:late.ReleaseMutex(); $script:late.Dispose() } }

  # Nobody monitors this installation: attach through the script, and only attach.
  Reset-Fixture 'window=500'
  $null = Invoke-Click
  $ran = @(Wait-Scripts)
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and $ran.Count -eq 1 -and $ran[0] -eq 'attach=True') "Without a monitor the script must attach: $ran"
  'PASS: open, crash, closing Codex, user close, background windows, one started by Windows, Skydive or a queued task, sleeping disk, pause, update, late and missing monitor'
} finally {
  Stop-StandIns
  if ($monitor) { $monitor.ReleaseMutex(); $monitor.Dispose() }
  $resolved = [IO.Path]::GetFullPath($root)
  if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe cleanup' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

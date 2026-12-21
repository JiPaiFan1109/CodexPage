$ErrorActionPreference = 'Stop'
# What happens after a click, against the clock: Codex that is closing, that ends
# before it shows a window, or that the user closes again. The launcher under test
# is the shipped source with a few substitutions: the program name, the activation,
# the name of the operation lock, the patience with the monitor and a disk that is
# asleep. No Codex is opened, shown or stopped.
$repo = Split-Path $PSScriptRoot -Parent
$root = Join-Path ([IO.Path]::GetTempPath()) ('quick-open-flow-' + [guid]::NewGuid().ToString('N'))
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
function Read-Lines([string]$Name) { $path = Join-Path $root $Name; if (Test-Path -LiteralPath $path) { return @([IO.File]::ReadAllLines($path)) } }
function Get-StandIns { return @(Get-Process ([IO.Path]::GetFileNameWithoutExtension($program)) -ErrorAction SilentlyContinue) }
function Reset-Fixture([string[]]$Plan) {
  foreach ($process in Get-StandIns) { $process.Kill(); $null = $process.WaitForExit(3000) }
  foreach ($name in 'plan.txt', 'activations.txt', 'scripts.txt', 'state.json', 'native-launch.json', 'paused', 'started.txt', 'asleep') { $path = Join-Path $root $name; if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
  # One line for every program start, in that order.
  [IO.File]::WriteAllLines((Join-Path $root 'plan.txt'), $Plan)
  [IO.File]::WriteAllText((Join-Path $root 'state.json'), '{"codexPackageFamilyName":"OpenAI.Codex_fixture","port":1111}')
}
$connected = '--remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 "--user-data-dir=' + (Join-Path $root 'cdp-profile') + '"'
function Start-Old([string]$Arguments) {
  $options = @{ FilePath = $exe; PassThru = $true }; if ($Arguments) { $options.ArgumentList = $Arguments }
  $old = Start-Process @options
  $limit = [datetime]::UtcNow.AddSeconds(10)
  while (@(Read-Lines 'started.txt').Count -lt 1) { if ([datetime]::UtcNow -gt $limit) { throw 'The stand-in did not start' }; Start-Sleep -Milliseconds 20 }
  return $old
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
function Wait-Scripts { $limit = [datetime]::UtcNow.AddSeconds(15); while (!@(Read-Lines 'scripts.txt').Count -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 100 }; return @(Read-Lines 'scripts.txt') }
$monitor = $null
try {
  foreach ($folder in $launcher, $scripts, $app) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
  $source = [IO.File]::ReadAllText((Join-Path $repo 'engine/scripts/quick-launcher.cs')).Replace("`r`n", "`n").Replace('ChatGPT.exe', $program)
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
  # A wallpaper on a disk that is asleep.
  $source = Replace-Once $source '      string metadata = Path.Combine(root, "active-theme", "theme.json");' '      if (File.Exists(Path.Combine(root, "asleep"))) Thread.Sleep(8000); string metadata = Path.Combine(root, "active-theme", "theme.json");'
  $code = Join-Path $root 'launcher.cs'; [IO.File]::WriteAllText($code, $source)
  & $compiler /nologo /target:winexe "/out:$start" $code; if ($LASTEXITCODE) { throw 'The launcher fixture does not compile' }
  # window=<ms>, exit=<ms>, hidden (it has a window, but does not show it yet), forward:
  # like Codex, a second start only hands its click over.
  $standIn = Join-Path $root 'standin.cs'; [IO.File]::WriteAllText($standIn, @"
using System; using System.Drawing; using System.IO; using System.Threading; using System.Windows.Forms;
class Quiet : Form { public Quiet() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Location = new Point(-30000, -30000); Size = new Size(20, 20); } protected override bool ShowWithoutActivation { get { return true; } } }
static class StandIn {
  static int Number(string line, string name) { foreach (string part in line.Split(';')) if (part.StartsWith(name + "=")) return int.Parse(part.Substring(name.Length + 1)); return -1; }
  static void Main() {
    string line = "", plan = @"$root\plan.txt";
    using (var turn = new Mutex(false, @"Local\$program")) { turn.WaitOne(); try {
      string[] all = File.ReadAllLines(plan); if (all.Length > 0) { line = all[0]; var rest = new string[all.Length - 1]; Array.Copy(all, 1, rest, 0, rest.Length); File.WriteAllLines(plan, rest); }
      File.AppendAllText(@"$root\started.txt", line + Environment.NewLine); } finally { turn.ReleaseMutex(); } }
    int window = Number(line, "window"), exit = Number(line, "exit");
    if (line == "forward") { Thread.Sleep(150); return; }
    if (exit >= 0) { var end = new Thread(() => { Thread.Sleep(exit); Environment.Exit(0); }); end.IsBackground = true; end.Start(); }
    if (window < 0) { Thread.Sleep(30000); return; }
    var form = new Quiet { Text = "Codex" };
    if (line.Contains("hidden")) { var handle = form.Handle; }
    Thread.Sleep(window); Application.Run(form);
  }
}
"@); & $compiler /nologo /target:winexe "/out:$exe" $standIn; if ($LASTEXITCODE) { throw 'The stand-in does not compile' }
  [IO.File]::WriteAllText((Join-Path $scripts 'launch-dream-skin.ps1'), "param([switch]`$AttachOnly)`r`n[IO.File]::AppendAllText('$root\scripts.txt', `"attach=`$AttachOnly`r`n`")", [Text.UTF8Encoding]::new($true))
  . (Join-Path $repo 'engine/scripts/multi-instance.ps1')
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
  Reset-Fixture 'exit=1200', 'forward', 'window=300'
  $old = Start-Old $connected
  $null = Invoke-Click -Attach
  $asked = @(Read-Lines 'activations.txt')
  Assert ($asked.Count -eq 2 -and $asked[0] -match 'port=23456' -and $asked[1] -notmatch 'port=23456' -and !@(Read-Lines 'scripts.txt').Count) 'A click lost by a closing Codex must open a new one'

  # The window is on screen already. If it goes away afterwards, that was the user.
  Reset-Fixture 'window=0;exit=2500', 'forward'
  $old = Start-Old $connected
  Start-Sleep -Milliseconds 500
  $seconds = Invoke-Click
  $null = $old.WaitForExit(6000); Start-Sleep -Milliseconds 600
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and !@(Get-StandIns).Count -and $seconds -lt 2.5) 'A Codex the user closes must stay closed'

  # Codex waits in the background. Showing its window ends the click, without the slow scripts.
  Reset-Fixture 'window=1500', 'forward'
  $old = Start-Old $connected
  $null = Invoke-Click
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and !@(Read-Lines 'scripts.txt').Count) 'A Codex from the background only has to be shown'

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
  $old = Start-Old ''
  Start-Sleep -Milliseconds 600
  $null = Invoke-Click
  $took = [regex]::Match((@([IO.File]::ReadAllLines((Join-Path $root 'logs/quick-launch.log')))[-1]), 'original appearance, (\d+) ms').Groups[1].Value
  Assert (@(Read-Lines 'activations.txt').Count -eq 1 -and $took -and [int]$took -lt 1500) "A window that was only closed must come back at once, not after $took ms"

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
  'PASS: open, crash, closing Codex, user close, background windows, sleeping disk, pause, update, late and missing monitor'
} finally {
  foreach ($process in Get-StandIns) { $process.Kill(); $null = $process.WaitForExit(3000) }
  if ($monitor) { $monitor.ReleaseMutex(); $monitor.Dispose() }
  $resolved = [IO.Path]::GetFullPath($root)
  if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe cleanup' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

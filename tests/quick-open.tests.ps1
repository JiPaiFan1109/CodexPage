$ErrorActionPreference = 'Stop'
# The native launcher opens Codex before any script runs. It must reach the same
# decisions as the scripts, and leave everything it cannot prove to them. Nothing
# here opens or stops Codex: only private fixture programs are started.
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'engine/scripts/theme-windows.ps1')
. (Join-Path $repo 'engine/scripts/multi-instance.ps1')
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
$source = Join-Path $repo 'engine/scripts/quick-launcher.cs'
Initialize-DreamSkinCodexQuery
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$root = Join-Path ([IO.Path]::GetTempPath()) ('快速打开 quick-open-' + [guid]::NewGuid().ToString('N'))
$script:children = @()
$private = [Reflection.BindingFlags]'NonPublic,Public,Static'
function Invoke-Private($Name, [object[]]$Arguments) {
  $bare = [object[]]::new($Arguments.Count)
  for ($i = 0; $i -lt $bare.Count; $i++) { $bare[$i] = $Arguments[$i].PSObject.BaseObject }
  return [CodexDynamicSkin.QuickOpen].GetMethod($Name, $private).Invoke($null, $bare)
}
try {
  [IO.Directory]::CreateDirectory((Join-Path $root 'active-theme')) | Out-Null
  $profile = Join-Path $root 'cdp-profile'

  # --- The same decision as the scripts, case by case ------------------------
  $program = 'C:\Program Files\WindowsApps\OpenAI.Codex_1_x64__test\app\ChatGPT.exe'
  $row = [CodexDynamicSkin.CodexProcess]
  function New-Row([int]$Id, [string]$Line, [int]$Parent = 1, [datetime]$Created = [datetime]::Now) {
    $item = [Activator]::CreateInstance($row)
    foreach ($pair in @(('ProcessId', $Id), ('ParentProcessId', $Parent), ('ExecutablePath', $program), ('CommandLine', $Line), ('CreationDate', $Created))) {
      $row.GetProperty($pair[0]).SetValue($item, $pair[1], $null)
    }
    return $item
  }
  $plain = '"' + $program + '"'
  function Connected([int]$Port, [string]$Folder = $profile) { return "$plain --remote-debugging-address=127.0.0.1 --remote-debugging-port=$Port `"--user-data-dir=$Folder`"" }
  # What the scripts do with the same processes. 'full' stands for the complete start.
  $script:opened = $null
  function Start-DreamSkinCodex { param($Codex, $Arguments) $script:opened = 'plain' }
  function Get-ScriptDecision([object[]]$Rows, [bool]$Paused) {
    $script:opened = $null
    $main = @(Get-DreamSkinCodexMainProcesses $Rows)
    if (Open-DreamSkinNativeShortcut -Codex @{} -Processes $Rows -Paused $Paused) { return $(if ($main.Count) { 'ShowPlain' } else { 'OpenPlain' }) }
    if (!$Rows.Count) { return 'OpenConnected' }
    foreach ($port in 1024..1030 + 23456, 9345, 65535) {
      if ((Get-DreamSkinCodexInstanceStatus -Processes $Rows -Port $port -ProfilePath $profile).IsExclusive) { return 'ShowConnected' }
    }
    return 'AskScripts'
  }
  $cases = [ordered]@{
    'nothing runs'                 = @()
    'ordinary'                     = @(New-Row 10 $plain)
    'ordinary with helpers'        = @((New-Row 10 $plain), (New-Row 11 "$plain --type=renderer --user-data-dir=C:\x" 10))
    'restarted after an update'    = @(New-Row 10 "$plain --codex-update-attempt=7")
    'connected'                    = @(New-Row 10 (Connected 23456))
    'connected, lowest port'       = @(New-Row 10 (Connected 1024))
    'connected with helpers'       = @((New-Row 10 (Connected 9345)), (New-Row 11 "$plain --type=gpu-process" 10))
    'connected, another profile'   = @(New-Row 10 (Connected 23456 'C:\other'))
    'connected, longer profile'    = @(New-Row 10 (Connected 23456 ($profile + '2')))
    'profile suffix with a space'  = @(New-Row 10 (Connected 23456 ($profile + ' backup')))
    'quoted value'                 = @(New-Row 10 ("$plain --remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 "+'--user-data-dir="'+$profile+'"'))
    'port without a profile'       = @(New-Row 10 "$plain --remote-debugging-port=23456")
    'own profile without a port'   = @(New-Row 10 "$plain --user-data-dir=$profile")
    'unreadable command line'      = @(New-Row 10 '')
    'two ordinary'                 = @((New-Row 10 $plain), (New-Row 12 $plain))
  }
  foreach ($name in $cases.Keys) {
    foreach ($paused in $false, $true) {
      $rows = @($cases[$name]); $port = 0
      $native = "$([CodexDynamicSkin.QuickOpen]::Decide([CodexDynamicSkin.CodexProcess[]]$rows, $profile, $paused, [ref]$port))"
      $expected = Get-ScriptDecision $rows $paused
      if ($name -eq 'profile suffix with a space') { Assert ($expected -eq 'AskScripts') 'The profile is only a prefix' }
      if ($name -eq 'quoted value') { Assert ($expected -eq 'ShowConnected') 'A quoted profile value must work' }
      Assert ($native -ceq $expected) "The launcher decides differently for '$name', paused=${paused}: $native instead of $expected"
    }
  }
  # A helper gets its type from a switch of its own, and only that makes it one.
  function Test-Main($Item, $Others = @()) { return [CodexDynamicSkin.CodexProcesses]::IsMain($Item, [CodexDynamicSkin.CodexProcess[]](@($Item) + $Others)) }
  foreach ($line in "$plain --type=renderer", "$plain `"--type=utility`" --x", "$plain `"--user-data-dir=C:\a b`" --type=gpu-process", 'ChatGPT.exe --type=relauncher') { Assert (!(Test-Main (New-Row 10 $line))) "A helper was taken for a Codex: $line" }
  foreach ($line in $plain, '"C:\My --type=renderer\ChatGPT.exe"', "$plain `"--user-data-dir=C:\a --type=b`"", "$plain --no--type=renderer") { Assert (Test-Main (New-Row 10 $line)) "A Codex was taken for a helper: $line" }
  # Windows does not tell what it is: it is a helper if its parent is there, and was there before it.
  $now = [datetime]::Now; $silent = New-Row 11 '' 10 $now
  Assert (Test-Main $silent) 'A process on its own is no helper'
  Assert (!(Test-Main $silent (New-Row 10 $plain 1 $now.AddSeconds(-1)))) 'The helper of an open Codex was taken for another one'
  Assert (Test-Main $silent (New-Row 10 $plain 1 $now.AddSeconds(1))) 'The number of a parent that has ended was given to another process'
  $port = 0
  $null = [CodexDynamicSkin.QuickOpen]::Decide([CodexDynamicSkin.CodexProcess[]]$cases['connected with helpers'], $profile, $false, [ref]$port)
  Assert ($port -eq 9345) 'The port must come from the running Codex'
  # Whoever clicks the icon of CodexPage means the Codex with the wallpaper, whatever else is open.
  $beside = [CodexDynamicSkin.CodexProcess[]]@((New-Row 10 $plain), (New-Row 12 (Connected 23456)))
  Assert ("$([CodexDynamicSkin.QuickOpen]::Decide($beside, $profile, $false, [ref]$port))" -ceq 'ShowConnected' -and $port -eq 23456) 'The Codex with the wallpaper must be shown beside another one'
  # Two more deliberate differences. The scripts take several seconds, these states last only a moment.
  $double = [CodexDynamicSkin.CodexProcess[]]@((New-Row 10 (Connected 23456)), (New-Row 12 (Connected 23456)))
  Assert ("$([CodexDynamicSkin.QuickOpen]::Decide($double, $profile, $false, [ref]$port))" -ceq 'ShowConnected' -and $port -eq 23456) 'A second click on the way must not start the slow path'
  $orphan = [CodexDynamicSkin.CodexProcess[]]@(New-Row 11 "$plain --type=renderer" 10)
  Assert ("$([CodexDynamicSkin.QuickOpen]::Decide($orphan, $profile, $false, [ref]$port))" -ceq 'AskScripts') 'A helper of a closing Codex is no window that could be shown'
  Assert ([CodexDynamicSkin.QuickOpen]::ConnectedArguments(23456, $profile) -ceq (ConvertTo-DreamSkinArgumentLine -Arguments @('--remote-debugging-address=127.0.0.1', '--remote-debugging-port=23456', "--user-data-dir=$profile"))) 'The arguments must be quoted like those of the scripts'
  foreach ($path in @($program, 'C:\WindowsApps\OpenAI.Codex_1\app\chatgpt.EXE')) { Assert (Invoke-Private 'IsCodex' @($path)) "Codex was not recognized: $path" }
  foreach ($path in @('C:\WindowsApps\OpenAI.ChatGPT_1\app\ChatGPT.exe', 'C:\WindowsApps\OpenAI.Codex_1\other\app\ChatGPT.exe', 'C:\WindowsApps\OpenAI.Codex_\app\ChatGPT.exe', 'C:\x\ChatGPT.exe')) {
    Assert (!(Invoke-Private 'IsCodex' @($path))) "Another program was taken for Codex: $path"
  }

  # --- Which entry point may be opened ---------------------------------------
  $entry = Join-Path $root 'codex-entry.json'; $state = Join-Path $root 'state.json'
  Assert ($null -eq (Invoke-Private 'EntryPoint' @($root))) 'Without a receipt the scripts have to look Codex up'
  [IO.File]::WriteAllText($state, '{"codexPackageFamilyName":"OpenAI.Codex_abc123"}')
  Assert ((Invoke-Private 'EntryPoint' @($root)) -ceq 'OpenAI.Codex_abc123!App') 'The session record names the package'
  [IO.File]::WriteAllText((Join-Path $root 'installed-files.json'), '{}')
  Write-DreamSkinEntryReceipt -StateRoot $root -Codex ([pscustomobject]@{ PackageFamilyName = 'OpenAI.Codex_abc123'; ApplicationId = 'Main.App' })
  Assert ((Invoke-Private 'EntryPoint' @($root)) -ceq 'OpenAI.Codex_abc123!Main.App') 'The receipt of the scripts must be readable for the launcher'
  foreach ($bad in '{"PackageFamilyName":"OpenAI.ChatGPT_abc","ApplicationId":"App"}', '{"PackageFamilyName":"OpenAI.Codex_a b","ApplicationId":"App"}', '{"PackageFamilyName":"OpenAI.Codex_abc","ApplicationId":"../x"}', '{"PackageFamilyName":', '[]', '') {
    [IO.File]::WriteAllText($entry, $bad); [IO.File]::Delete($state)
    Assert ($null -eq (Invoke-Private 'EntryPoint' @($root))) "An invalid receipt was accepted: $bad"
  }
  [IO.File]::Delete($entry)
  $note = Join-Path $root 'activation-arguments-dropped.txt'
  Assert (!(Invoke-Private 'DropsArguments' @($root)) ) 'Nothing is known about this Codex yet'
  [IO.File]::WriteAllText($note, $source); Assert (Invoke-Private 'DropsArguments' @($root)) 'A Codex that loses its arguments must be left to the scripts'
  Assert (Test-DreamSkinActivationDropsArguments $root ([pscustomobject]@{ Executable = $source })) 'The launch guard must read the same note'
  # After an update the scripts try again, and only they know another way if it still fails.
  [IO.File]::WriteAllText($note, (Join-Path $root 'removed by an update.exe'))
  Assert ((Invoke-Private 'DropsArguments' @($root)) -and !(Test-DreamSkinActivationDropsArguments $root ([pscustomobject]@{ Executable = $source }))) 'The first start after an update must not lose the wallpaper'
  Write-DreamSkinActivationNote -StateRoot $root -Launch @{ Strategy = 'direct-store-executable'; ArgumentStatus = 'forwarded' } -Executable $source
  Assert ((Invoke-Private 'DropsArguments' @($root)) -and (Test-DreamSkinActivationDropsArguments $root ([pscustomobject]@{ Executable = $source }))) 'The scripts must note a version that loses its arguments'
  Write-DreamSkinActivationNote -StateRoot $root -Launch @{ Strategy = 'package-activation'; ArgumentStatus = 'uninspectable' } -Executable $source
  Assert (Test-Path -LiteralPath $note) 'Only a readable command line proves that the arguments arrive'
  1..2 | ForEach-Object { Write-DreamSkinActivationNote -StateRoot $root -Launch @{ Strategy = 'package-activation'; ArgumentStatus = 'forwarded' } -Executable $source }
  Assert (!(Test-Path -LiteralPath $note) -and !(Invoke-Private 'DropsArguments' @($root))) 'A version that keeps its arguments must become fast again'

  # --- The same answer about missing sources ---------------------------------
  $media = Join-Path $root 'media.bin'; [IO.File]::WriteAllBytes($media, [byte[]](1..10))
  $stamp = (Get-Item -LiteralPath $media).LastWriteTimeUtc.ToString('o')
  $good = @{ path = $media; size = 10; lastWriteTimeUtc = $stamp }
  $themes = [ordered]@{
    'no source'          = @{ id = 'x' }
    'external'           = @{ externalSource = @{ path = $media; size = 10 } }
    'external changed'   = @{ externalSource = @{ path = $media; size = 11 } }
    'external gone'      = @{ externalSource = @{ path = (Join-Path $root 'gone'); size = 10 } }
    'external relative'  = @{ externalSource = @{ path = 'media.bin'; size = 10 } }
    'dependency'         = @{ sourceDependencies = @($good) }
    'four dependencies'  = @{ sourceDependencies = @($good, $good, $good, $good) }
    'five dependencies'  = @{ sourceDependencies = @($good, $good, $good, $good, $good) }
    'no dependencies'    = @{ sourceDependencies = @() }
    'dependency time'    = @{ sourceDependencies = @(@{ path = $media; size = 10; lastWriteTimeUtc = '2026-01-01T00:00:00Z' }) }
    'dependency no time' = @{ sourceDependencies = @(@{ path = $media; size = 10 }) }
    'dependency folder'  = @{ sourceDependencies = @(@{ path = $root; size = 10; lastWriteTimeUtc = $stamp }) }
  }
  $theme = Join-Path $root 'active-theme/theme.json'
  Assert ([CodexDynamicSkin.QuickOpen]::CheckSources($root, 2000) -eq 1) 'Without a theme nothing is missing'
  foreach ($name in $themes.Keys) {
    [IO.File]::WriteAllText($theme, ($themes[$name] | ConvertTo-Json -Depth 5))
    $expected = if (Test-DreamSkinExternalSourceMissing -StateRoot $root) { 0 } else { 1 }
    Assert ([CodexDynamicSkin.QuickOpen]::CheckSources($root, 2000) -eq $expected) "The launcher judges the source differently: $name"
  }
  [IO.File]::WriteAllText($theme, '{"id":')
  Assert ([CodexDynamicSkin.QuickOpen]::CheckSources($root, 2000) -eq -1 -and !(Test-DreamSkinWallpaperSourceMissing $root)) 'An unreadable theme is no proof that a source is missing'

  # --- Ports ------------------------------------------------------------------
  1..12 | ForEach-Object { $free = [CodexDynamicSkin.QuickOpen]::FreePort(); Assert ($free -ge 20000 -and $free -le 49151) "Port outside the agreed range: $free" }
  foreach ($address in '127.0.0.1', '0.0.0.0', '::1', '::') {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Parse($address), 0); $listener.Start()
    try {
      $used = $listener.LocalEndpoint.Port
      Assert (!((Invoke-Private 'CanBind' @($used, $false)) -and (Invoke-Private 'CanBind' @($used, $true)))) "A port in use on $address was offered"
    } finally { $listener.Stop() }
  }

  # --- Process queries against the Windows provider ---------------------------
  $name = 'QuickOpenFixture' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.exe'
  $exe = Join-Path $root $name
  # Like Codex, it has a hidden window of Chromium, unless it is asked to do without.
  Add-Type -OutputType WindowsApplication -OutputAssembly $exe -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading;
public static class QuickOpenFixture {
  delegate IntPtr Handler(IntPtr window, uint message, IntPtr first, IntPtr second);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct WindowClass { public uint Style; public Handler Handler; public int ClassBytes, WindowBytes; public IntPtr Instance, Icon, Cursor, Background; public string Menu, Name; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClass(ref WindowClass value);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint more, string name, string title, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr extra);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr window, uint message, IntPtr first, IntPtr second);
  static readonly Handler handler = DefWindowProc;
  public static void Main(string[] args) {
    var value = new WindowClass { Handler = handler, Name = "Chrome_MessageWindow" };
    if (Array.IndexOf(args, "--without-window") < 0 && (RegisterClass(ref value) == 0 ||
        CreateWindowEx(0, value.Name, null, 0, 0, 0, 0, 0, new IntPtr(-3), IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == IntPtr.Zero)) return;
    Thread.Sleep(40000);
  }
}
'@
  $pause = [CodexDynamicSkin.LaunchWatch].GetMethod('Pause', [Reflection.BindingFlags]'NonPublic,Static')
  foreach ($case in @($true, $false, $true, 0), @($true, $true, $false, 0), @($true, $false, $false, 900), @($false, $true, $true, 900), @($false, $true, $false, 3000)) {
    Assert ($pause.Invoke($null, [object[]]$case[0..2]) -eq $case[3]) "Input, shell and urgent: $case is the wrong pause"
  }
  # When every process was looked at, in milliseconds of the clock of LaunchWatch.
  $looked = [CodexDynamicSkin.LaunchWatch].GetField('looked', 'NonPublic,Static'); $clock = [CodexDynamicSkin.LaunchWatch].GetField('clock', 'NonPublic,Static').GetValue($null)
  $known = [Collections.Generic.HashSet[string]]::new()
  Assert (![CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 200, $false)) 'Nothing was started yet'
  foreach ($field in 'lively', 'front', 'shell') { Set-Variable $field ([CodexDynamicSkin.LaunchWatch].GetField($field, 'NonPublic,Static')) }
  $looked.SetValue($null, [long]1e15); $lively.SetValue($null, [long]0)
  $script:children += Start-Process $exe -ArgumentList '--single-argument "codex://threads/ä 中文"' -PassThru
  Assert ([CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 15000, $false)) 'A new program was not noticed by its hidden window'
  Assert ([CodexDynamicSkin.CodexProcesses]::Runs($script:children[0].Id, $script:children[0].StartTime)) 'A running program must count as running'
  Assert (![CodexDynamicSkin.CodexProcesses]::Runs($script:children[0].Id, $script:children[0].StartTime.AddTicks(1))) 'Another program with the same number is another one'
  $native = @([CodexDynamicSkin.CodexProcesses]::Snapshot($name))
  $provider = Get-CimInstance Win32_Process -Filter "Name = '$name'"
  Assert ($native.Count -eq 1 -and $native[0].ProcessId -eq $provider.ProcessId -and $native[0].ParentProcessId -eq $PID -and
    $native[0].ExecutablePath -ieq $provider.ExecutablePath -and $native[0].CommandLine -ceq $provider.CommandLine -and
    [Math]::Abs(($native[0].CreationDate - $provider.CreationDate).TotalMilliseconds) -lt 1) 'The native query must agree with the provider it replaces'
  Assert ([CodexDynamicSkin.CodexProcesses]::Runs($native[0].ProcessId, $native[0].CreationDate)) 'The native query must give the exact start of a process'
  Assert ((Get-DreamSkinProcessKey $native[0]) -ceq [CodexDynamicSkin.CodexProcesses]::Key($native[0])) 'Scripts and launcher must name a process the same way'
  $null = $known.Add([CodexDynamicSkin.CodexProcesses]::Key($native[0]))
  $script:children += Start-Process $exe -ArgumentList '--type=renderer' -PassThru
  Assert (![CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 1500, $false)) 'A helper process must not wake the monitor'
  $script:children += $silent = Start-Process $exe -ArgumentList '--without-window' -PassThru
  $before = $clock.ElapsedMilliseconds; $looked.SetValue($null, $before - 3000)
  Assert ([CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 1000, $false)) 'A program without that window must be found among all processes'
  Assert ($looked.GetValue($null) -ge $before -and $looked.GetValue($null) -le $clock.ElapsedMilliseconds) 'The next look at all processes must count from this one'
  $looked.SetValue($null, $clock.ElapsedMilliseconds); $lively.SetValue($null, [long]0)
  Assert ([CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 1, $true)) 'An urgent wait must look at once'
  # A folder or the taskbar was just left. The 3 s after that go on in the next call.
  $all = [Collections.Generic.HashSet[string]]::new()
  foreach ($process in [CodexDynamicSkin.CodexProcesses]::Snapshot($name)) { $null = $all.Add([CodexDynamicSkin.CodexProcesses]::Key($process)) }
  $front.SetValue($null, [IntPtr](-1)); $shell.SetValue($null, $true)
  Assert (![CodexDynamicSkin.LaunchWatch]::Wait($name, $all, 1, $false)) 'Nothing else was started'
  Assert ([CodexDynamicSkin.LaunchWatch]::Wait($name, $known, 600, $false)) 'What was started from a folder must be noticed at once, also in the next call'
  $silent.Kill(); $silent.WaitForExit()
  Assert (![CodexDynamicSkin.CodexProcesses]::Runs($silent.Id, $silent.StartTime)) 'A program that has ended still counts as running'
  Assert (![CodexDynamicSkin.CodexProcesses]::HasWindow($script:children[0].Id)) 'A program without a window has none'

  # --- A blocked compiler is not started in every round ------------------------
  $blocked = Start-Process (Join-Path $PSHOME 'powershell.exe') -PassThru -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes(@"
. '$($repo.Replace("'", "''"))/engine/scripts/multi-instance.ps1'
`$script:tries = 0; `$script:asked = 0
function Add-Type { `$script:tries++; throw 'blocked' }
function Get-CimInstance { `$script:asked++ }
1..4 | ForEach-Object { `$null = Get-DreamSkinCodexSnapshot }
[IO.File]::WriteAllText('$($root.Replace("'", "''"))\blocked.txt', "`$script:tries `$script:asked")
"@)))
  $script:children += $blocked
  Assert ($blocked.WaitForExit(30000) -and [IO.File]::ReadAllText((Join-Path $root 'blocked.txt')) -ceq '1 4') 'A blocked compiler must be left alone for a while'

  # --- The monitor and everything it opens run at normal priority --------------
  $scripts = Join-Path $root 'engine/scripts'; $launcher = Join-Path $root 'engine/launcher/CodexDynamicSkinLauncher.exe'
  [IO.Directory]::CreateDirectory($scripts) | Out-Null; [IO.Directory]::CreateDirectory((Split-Path $launcher)) | Out-Null
  & $compiler /nologo /warnaserror /target:winexe /optimize+ "/out:$launcher" $source
  if ($LASTEXITCODE) { throw 'The launcher does not compile without warnings' }
  $native = @'
using System; using System.Runtime.InteropServices;
public static class QuickOpenPriority {
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern uint GetPriorityClass(IntPtr p);
  [DllImport("kernel32.dll")] static extern bool SetPriorityClass(IntPtr p, uint v);
  [DllImport("kernel32.dll")] static extern bool GetProcessInformation(IntPtr p, int k, ref int v, int n);
  [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr p, int k, ref int v, int n);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr p, int k, ref int v, int n, IntPtr r);
  [DllImport("ntdll.dll")] static extern int NtSetInformationProcess(IntPtr p, int k, ref int v, int n);
  public static string Read() { var p = GetCurrentProcess(); int io = -1, memory = -1; NtQueryInformationProcess(p, 33, ref io, 4, IntPtr.Zero); GetProcessInformation(p, 0, ref memory, 4); return GetPriorityClass(p) + "," + io + "," + memory; }
  public static void Set(uint kind, int io, int memory) { var p = GetCurrentProcess(); SetPriorityClass(p, kind); NtSetInformationProcess(p, 33, ref io, 4); SetProcessInformation(p, 0, ref memory, 4); }
}
'@
  $report = Join-Path $root 'priority.txt'
  [IO.File]::WriteAllText((Join-Path $scripts 'multi-instance.ps1'), "param([string]`$StateRoot)`r`nAdd-Type -TypeDefinition @'`r`n$native`r`n'@`r`n[IO.File]::WriteAllText((Join-Path `$StateRoot 'priority.txt'),[QuickOpenPriority]::Read())", [Text.UTF8Encoding]::new($true))
  Add-Type -TypeDefinition $native
  # Exactly what Task Scheduler gives its tasks: processor, disk and memory below normal.
  [QuickOpenPriority]::Set(0x4000, 1, 2)
  try {
    Assert ([QuickOpenPriority]::Read() -ceq '16384,1,2') 'The fixture could not lower its own priority'
    $monitor = Start-Process $launcher -ArgumentList '--monitor' -PassThru; $script:children += $monitor
  } finally { [QuickOpenPriority]::Set(0x20, 2, 5) }
  Assert ($monitor.WaitForExit(30000)) 'The monitor fixture did not finish'
  $seen = [IO.File]::ReadAllText($report)
  Assert ($seen -ceq '32,2,5') "A Codex opened by the monitor would run with priority $seen for its whole life"
  'PASS: launcher decisions, entry points, sources, ports, native process query, launch watch and normal priorities'
} finally {
  foreach ($child in $script:children) { if (!$child.HasExited) { $child.Kill(); $null = $child.WaitForExit(3000) }; $child.Dispose() }
  $resolved = [IO.Path]::GetFullPath($root)
  if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe cleanup' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

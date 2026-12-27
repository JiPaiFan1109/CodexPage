$ErrorActionPreference = 'Stop'
# While one connected Codex just stays open, the monitor only waits until something changes.
# The processes are real, but private: a small program stands in for Codex and for Node.
$repo = Split-Path $PSScriptRoot -Parent
$root = Join-Path ([IO.Path]::GetTempPath()) ('monitor-calm-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$node = Join-Path $root 'engine/runtime/node/node.exe'; $statePath = Join-Path $root 'state.json'
$script:own = @{}; $script:started = @()
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
function Start-Fixture($Name) {
  $script:own[$Name] = Microsoft.PowerShell.Management\Start-Process $node -WindowStyle Hidden -PassThru
  $script:started += $script:own[$Name]
}
function Stop-Fixture($Name) { $script:own[$Name].Kill(); $script:own[$Name].WaitForExit() }
try {
  foreach ($folder in (Split-Path $node), (Join-Path $root 'active-theme')) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
  Add-Type -OutputAssembly $node -OutputType ConsoleApplication -TypeDefinition 'public static class CalmFixture { public static void Main() { System.Threading.Thread.Sleep(120000); } }'
  foreach ($name in 'common-windows', 'theme-windows', 'video-windows', 'multi-instance') { . (Join-Path $repo "engine/scripts/$name.ps1") }

  # --- A helper is compared once. After that its number and start are enough. ---
  $script:asked = 0
  function Get-Process { $script:asked++; Microsoft.PowerShell.Management\Get-Process @args }
  Initialize-DreamSkinCodexQuery
  Start-Fixture 'watcher'
  $helper = $script:own.watcher; $since = Get-DreamSkinProcessStartedAt $helper.Id; $checked = @{}
  Assert (!(Test-DreamSkinHelperRuns $checked $helper.Id $since (Join-Path $root 'other.exe'))) 'Another program was taken for the helper'
  Assert (!(Test-DreamSkinHelperRuns $checked $helper.Id '2026-01-01T00:00:00.0000000Z' $node)) 'An earlier process with that number was taken for the helper'
  Assert (Test-DreamSkinHelperRuns $checked $helper.Id $since $node) 'The running helper was not found'
  $script:asked = 0
  Assert ((Test-DreamSkinHelperRuns $checked $helper.Id $since $node) -and $script:asked -eq 0) 'A known helper must not cost a look at every process'
  Stop-Fixture 'watcher'
  Assert (!(Test-DreamSkinHelperRuns $checked $helper.Id $since $node)) 'A helper that ended still counts as running'

  # --- How often the monitor waits before it starts another round. ---
  $install = [pscustomobject]@{ Executable = 'C:\pkg\app\ChatGPT.exe'; PackageRoot = 'C:\pkg'; PackageFullName = 'OpenAI.Codex_2_x64__test'; PackageFamilyName = 'OpenAI.Codex_test'; ApplicationId = 'App'; Version = '2' }
  $mutex = 'Local\CodexPage.Test.' + [guid]::NewGuid().ToString('N')
  function Enter-DreamSkinOperationLock { return 'fixture' }
  function Exit-DreamSkinOperationLock { param($Mutex) }
  function Get-DreamSkinMediaManagerMutexName { return $mutex }
  function Get-DreamSkinRegisteredCodexInstalls { return $install }
  $script:silent = 0  # The port of a Codex whose first page is not there yet.
  function Get-DreamSkinVerifiedCdpIdentity { param($Port, $Codex) if ($Port -ne $script:silent) { return [pscustomobject]@{ BrowserId = "browser-$Port" } } }
  function Start-DreamSkinMonitorNodeCheck { param($Path, $Trust) $Trust.Stamp = 'fixture' }
  function Assert-DreamSkinMonitorNode { param($Path, $Trust) $Trust.Stamp = 'fixture' }
  function Repair-DreamSkinActiveTheme { param($StateRoot) }
  function Start-DreamSkinCodex { throw 'Nothing may be opened here' }
  function Stop-DreamSkinUnconnectedCodex { throw 'Nothing may be closed here' }
  function Open-DreamSkinVideoServer { throw 'No video server in this test' }
  function Start-Process { return [pscustomobject]@{ Id = 0; HasExited = $false } }
  function Stop-DreamSkinInstanceWorker { param($Worker, [switch]$Remove) }
  function Stop-DreamSkinRecordedInjector { param($State) return $true }
  function Write-DreamSkinInstanceStatus { param($Status, $Workers, $StateRoot) }
  function Get-DreamSkinCodexSnapshot { return $script:rows }
  function Wait-DreamSkinCodexLaunch {
    param([int[]]$KnownProcessIds, [int]$TimeoutMilliseconds, [int]$PollMilliseconds, $Known, [switch]$Urgent)
    $script:waits++; $script:urgent = [bool]$Urgent
    if ($script:waits -gt 6) { throw 'The monitor missed a change' }
    if ($script:steps[$script:waits]) { return [bool](& $script:steps[$script:waits]) }
    return $false
  }
  function New-Codex([int]$Id, [datetime]$Since, [string]$Arguments) {
    return [pscustomobject]@{ ProcessId = $Id; ParentProcessId = 1; ExecutablePath = $install.Executable; CommandLine = '"C:\pkg\app\ChatGPT.exe" ' + $Arguments; CreationDate = $Since }
  }
  function Get-Connection([int]$Port, [string]$Profile = (Join-Path $root 'cdp-profile')) { return "--remote-debugging-address=127.0.0.1 --remote-debugging-port=$Port ""--user-data-dir=$Profile""" }
  function Get-Waits([hashtable]$Steps, [object[]]$Beside = @(), [switch]$Picture, [hashtable]$Record = @{}, [int]$Rounds = 1, [int]$Poll = 1) {
    foreach ($name in 'codex', 'watcher', 'video') { if (!$script:own[$name] -or $script:own[$name].HasExited) { Start-Fixture $name } }
    $own = $script:own; $log = Join-Path $root 'logs/multi-instance/monitor-error.log'
    if (Test-Path -LiteralPath $log) { [IO.File]::Delete($log) }
    $paths = Get-DreamSkinVideoPaths $root
    $state = @{ schemaVersion = 3; platform = 'windows'; port = 23456; browserId = 'browser-23456'; injectorPid = $own.watcher.Id; injectorStartedAt = (Get-DreamSkinProcessStartedAt $own.watcher.Id)
      injectorPath = (Join-Path $repo 'engine/scripts/injector.mjs'); nodePath = $node; nodeVersion = 'v24'; videoPid = $null
      codexExe = $install.Executable; codexPackageRoot = $install.PackageRoot; codexPackageFullName = $install.PackageFullName; codexPackageFamilyName = $install.PackageFamilyName; codexVersion = '2' }
    if (!$Picture) { $state.videoPid = $own.video.Id; $state.videoStartedAt = Get-DreamSkinProcessStartedAt $own.video.Id; $state.videoScript = $paths.Server; $state.videoReadyPath = $paths.Ready }
    foreach ($name in $Record.Keys) { $state[$name] = $Record[$name] }
    Write-DreamSkinState -Path $statePath -State ([pscustomobject]$state)
    $script:rows = @(New-Codex $own.codex.Id $own.codex.StartTime (Get-Connection 23456)) + $Beside
    $script:waits = 0; $script:steps = $Steps
    Invoke-DreamSkinInstanceMonitor -StateRoot $root -MaxCycles $Rounds -PollMilliseconds $Poll
    $script:problem = if (Test-Path -LiteralPath $log) { [IO.File]::ReadAllText($log) }
    return $script:waits
  }
  $applied = { [IO.File]::WriteAllText($statePath, ([IO.File]::ReadAllText($statePath) + ' ')) }
  $changes = [ordered]@{
    'an applied theme'        = $applied
    'a restored Codex'        = { [IO.File]::Delete($statePath) }
    'the end of the watcher'  = { Stop-Fixture 'watcher' }
    'the end of the video'    = { Stop-Fixture 'video' }
    'the end of Codex'        = { Stop-Fixture 'codex' }
    'another start of Codex'  = { $true }
  }
  foreach ($change in $changes.Keys) {
    $waits = Get-Waits @{ 3 = $changes[$change] }
    Assert ($waits -eq 3 -and !$script:problem) "Until $change in the third wait there was nothing to do, but the round ended after $waits. $script:problem"
  }
  Assert ((Get-Waits @{ 3 = $applied } -Picture) -eq 3 -and !$script:problem) "The same goes for a picture. $script:problem"
  Assert (!$script:urgent) 'With a connected Codex alone, a click elsewhere can be noticed a little later'

  # --- Whatever still waits for something is looked at again in the next round. ---
  $old = [datetime]::Now.AddHours(-2); $before = '2026-01-01T00:00:00.0000000Z'
  $plain = New-Codex 999990 $old ''
  Assert ((Get-Waits @{} $plain) -eq 1) 'An unconnected Codex beside it must be watched'
  # A new process hands its click to that one within a second, although it belongs to the one with the wallpaper.
  Assert $script:urgent 'With an unconnected Codex beside it, a click must be noticed at once'
  $script:answer = [pscustomobject]@{ Decision = 'redirected' }
  $guardItself = ${function:Invoke-DreamSkinLaunchGuard}
  function Invoke-DreamSkinLaunchGuard { return $script:answer }
  Assert ((Get-Waits @{} $plain) -eq 1 -and $script:urgent) 'Right after a click, another one must be noticed at once'
  ${function:Invoke-DreamSkinLaunchGuard} = $guardItself
  $script:urgent = $false; $script:waits = 0; $script:steps = @{ 1 = { $true } }
  Wait-DreamSkinEndpointReady -Port 23456 -Known @() -TimeoutMilliseconds 1000
  Assert ($script:waits -eq 1 -and $script:urgent) 'While the first page is awaited, another click must be noticed at once'
  function Write-DreamSkinInstanceStatus { throw 'The file is busy' }
  Assert ((Get-Waits @{}) -eq 1) 'A status that could not be written must be written in the next round'
  function Write-DreamSkinInstanceStatus { param($Status, $Workers, $StateRoot) }
  $second = New-Codex 999991 $old (Get-Connection 23457 'C:\other')
  Assert ((Get-Waits @{} $second) -eq 1) 'The watcher of a second window must be looked after'
  $script:silent = 23457
  Assert ((Get-Waits @{} $second) -eq 1) 'A second Codex that is still starting gets its wallpaper as soon as it answers'
  # One that does not answer for a minute is asked again as well.
  function Wait-DreamSkinEndpointReady { $pending.Until = [datetime]::MinValue }
  $script:states = @()
  function Write-DreamSkinInstanceStatus { param($Status, $Workers, $StateRoot) $script:states += $Status.RecoveryState }
  $script:silent = 23456
  Assert ((Get-Waits @{} -Rounds 2) -eq 1) 'The only Codex does not answer yet, so there is something to wait for'
  Assert (($script:states -join ',') -eq 'reconnecting,connection-required') 'An expired first-page wait must stop claiming a connection is in progress'
  $script:silent = 0
  function Write-DreamSkinInstanceStatus { param($Status, $Workers, $StateRoot) }
  # Another program of that name can be a Codex that Windows is still registering, or one that has only just started.
  $measure = { $script:rest = ($calm.Until - [datetime]::UtcNow).TotalSeconds; $true }
  Assert ((Get-Waits @{ 1 = $measure }) -eq 1 -and $script:rest -gt 25) "Everything is settled, but the next round comes after $($script:rest) seconds"
  $stranger = New-Codex 999992 $old ''; $stranger.ExecutablePath = 'C:\new\app\ChatGPT.exe'
  $twice = @{ 1 = { $null = & $measure; $script:first = $script:rest; $unrelated[$stranger.ExecutablePath].Until = [datetime]::MinValue; $true }; 2 = $measure }
  Assert ((Get-Waits $twice $stranger -Rounds 2) -eq 2 -and $script:first -gt 0 -and $script:first -le 5) "Windows is asked again after 5 seconds, not after $($script:first)"
  Assert ($script:rest -gt 25) "It is another program, but the next round comes after $($script:rest) seconds"
  $stranger.ExecutablePath = $stranger.CommandLine = $null
  Assert ((Get-Waits @{} $stranger) -eq 1) 'A program that does not tell its path must be looked at again'
  $stranger.ParentProcessId = $script:own.codex.Id
  Assert ((Get-Waits @{} $stranger) -eq 1) 'The parent of that program has ended, and Codex only got its number'
  $stranger.CreationDate = [datetime]::Now
  Assert ((Get-Waits @{ 3 = $applied } $stranger) -eq 3) 'A helper that does not tell its path is no Codex'
  Assert ((Get-Waits @{} -Record @{ browserId = 'browser-earlier' }) -eq 1) 'The recorded watcher belongs to an earlier Codex, so another one must be looked after'
  Assert ((Get-Waits @{} -Record @{ videoStartedAt = $before }) -eq 1 -and $script:problem -match 'No video server') "A missing video server must be tried again. $script:problem"

  # --- A replacement is practised once: after a round, before the first wait, and not while others need the lock. ---
  $script:practised = @(); $script:locked = $false
  function Enter-DreamSkinOperationLock { $script:locked = $true; return 'fixture' }
  function Exit-DreamSkinOperationLock { param($Mutex) $script:locked = $false }
  function Initialize-DreamSkinLaunchGuard { param($StateRoot, $State, $Installs) $script:practised += "$($script:locked) $($script:waits) $($State.port) $($Installs[0].Version)" }
  $null = Get-Waits @{} $plain -Rounds 3
  Assert ($script:waits -eq 3 -and ($script:practised -join ', ') -ceq 'False 0 23456 2') "The first replacement must be practised once: $($script:practised -join ', ')"
  # It takes most of a second. Right after a click, when the next look is due in half a second, it has to wait.
  function Invoke-DreamSkinLaunchGuard { return $script:answer }
  $script:practised = @()
  Assert ((Get-Waits @{} $plain -Poll 1000) -eq 1 -and !$script:practised.Count) 'Practising must not get in the way of a second click'
  ${function:Invoke-DreamSkinLaunchGuard} = $guardItself

  # --- What the watcher of a new session says is heard at once. ---
  function Write-NewWatcher($State) {
    Start-Fixture 'watcher'
    $State.injectorPid = $script:own.watcher.Id; $State.injectorStartedAt = Get-DreamSkinProcessStartedAt $script:own.watcher.Id
    Write-DreamSkinState -Path $statePath -State $State
  }
  function Connect-DreamSkinManagedSession {
    param([string]$StateRoot, $State, $Endpoint, [string]$Node, [string]$Injector, [bool]$Video, $Worker)
    Write-NewWatcher $State
    return $State
  }
  function Write-Report($Report, $Id = $script:own.watcher.Id) { [IO.File]::WriteAllText((Join-Path $root 'injector.log'), "@session:${Id}:$Report`n") }
  foreach ($word in 'hidden', 'sign-in') {
    $waits = Get-Waits @{ 2 = { Write-Report $word }; 5 = { Write-Report 'visible' } } -Picture -Record @{ injectorStartedAt = $before } -Rounds 2
    Assert ($waits -eq 5 -and !$script:problem) "Two waits until the watcher says $word and three until the wallpaper shows, not $waits. $script:problem"
  }
  # One without a word for 90 seconds counts as silent. That is settled as well.
  $waits = Get-Waits @{ 2 = { $session.Started = $session.Started.AddSeconds(-91) }; 4 = $applied } -Picture -Record @{ injectorStartedAt = $before } -Rounds 2
  Assert ($waits -eq 4 -and !$script:problem) "Two waits until the watcher counts as silent and two until the change, not $waits. $script:problem"
  # After that its log no longer matters.
  $waits = Get-Waits @{ 1 = { Write-Report 'visible' }; 2 = { [IO.File]::Delete((Join-Path $root 'injector.log')) }; 4 = $applied } -Picture -Record @{ injectorStartedAt = $before } -Rounds 2
  Assert ($waits -eq 4 -and !$script:problem) "One wait until the report and three until the change, not $waits. $script:problem"
  $steps = @{ 1 = { $script:earlier = $script:own.watcher.Id; Write-NewWatcher (Read-DreamSkinState -Path $statePath) }; 2 = { Write-Report 'hidden' $script:earlier }; 4 = $applied }
  $waits = Get-Waits $steps -Picture -Record @{ injectorStartedAt = $before } -Rounds 2
  Assert ($waits -eq 4 -and !$script:problem) "A watcher that was replaced has nothing to say: one wait until then and three until the change, not $waits. $script:problem"

  # --- A click that was handed to the open Codex is followed until its window shows. ---
  function Invoke-DreamSkinLaunchGuard {
    param([string]$StateRoot, $State, [object[]]$Installs, [object[]]$Processes, [hashtable]$Guard, [string]$LogDirectory)
    $Guard.Opened = @{ ProcessId = 1; At = [datetime]::UtcNow; Install = $install; Handed = $true }
  }
  Assert ((Get-Waits @{}) -eq 1) 'Until then, closing Codex means that the click was lost'
  'PASS: a quiet monitor waits for a start, an end or an applied theme, and looks after everything that is not settled'
} finally {
  foreach ($process in $script:started) { if (!$process.HasExited) { $process.Kill(); $null = $process.WaitForExit(3000) } }
  $full = [IO.Path]::GetFullPath($root)
  if ($full.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase) -and [IO.Directory]::Exists($full)) { Remove-Item -LiteralPath $full -Recurse -Force }
}

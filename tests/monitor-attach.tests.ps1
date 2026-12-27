$ErrorActionPreference = 'Stop'
# The monitor attaches the wallpaper to a starting Codex by itself. The processes
# are real, but private: a small program stands in for Node, and no Codex exists.
$repo = Split-Path $PSScriptRoot -Parent
$root = Join-Path ([IO.Path]::GetTempPath()) ('monitor-attach-' + [guid]::NewGuid().ToString('N'))
$scripts = Join-Path $root 'engine/scripts'; $runtime = Join-Path $root 'engine/runtime/node'
$node = Join-Path $runtime 'node.exe'
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
function Get-Fixture { return @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.ExecutablePath -and [IO.Path]::GetFullPath($_.ExecutablePath) -ieq [IO.Path]::GetFullPath($node) }) }
function Stop-Fixture {
  foreach ($row in Get-Fixture) { Stop-Process -Id $row.ProcessId -Force -ErrorAction SilentlyContinue }
  $limit = [datetime]::UtcNow.AddSeconds(5)
  while (@(Get-Fixture).Count -and [datetime]::UtcNow -lt $limit) { Start-Sleep -Milliseconds 50 }
}
function Wait-Until([scriptblock]$Test, [string]$What) {
  $limit = [datetime]::UtcNow.AddSeconds(15)
  while (-not (& $Test)) { if ([datetime]::UtcNow -gt $limit) { throw "Waited in vain: $What" }; Start-Sleep -Milliseconds 50 }
}
try {
  foreach ($folder in $scripts, $runtime, (Join-Path $root 'active-theme')) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
  foreach ($name in 'multi-instance', 'common-windows', 'loopback-http', 'config-utf8', 'theme-windows', 'video-windows', 'fast-resume') { Copy-Item (Join-Path $repo "engine/scripts/$name.ps1") $scripts }
  Copy-Item (Join-Path $repo 'engine/scripts/quick-launcher.cs') $scripts
  foreach ($name in 'injector.mjs', 'video-server.mjs') { [IO.File]::WriteAllText((Join-Path $scripts $name), '// fixture') }
  Add-Type -OutputAssembly $node -OutputType ConsoleApplication -TypeDefinition @'
using System; using System.Diagnostics; using System.IO; using System.Security.Cryptography; using System.Text; using System.Threading;
static class AttachFixture {
  static bool Told(string root, string name) { return File.Exists(Path.Combine(root, name)); }
  static void Main(string[] args) {
    string root = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory + @"..\..\..");
    int id = Process.GetCurrentProcess().Id, ready = Array.IndexOf(args, "--ready");
    bool signIn = false, hidden = false, done = false;
    for (int i = 0; i < 1200; i++, Thread.Sleep(50)) {
      if (ready >= 0) {
        if (done || !Told(root, "video-go")) continue;
        string token = new string('a', 64), hash;
        using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(token))).Replace("-", "").ToLowerInvariant();
        File.WriteAllText(args[ready + 1] + ".new", "{\"schema\":\"codex-dream-skin-video-ready/1\",\"host\":\"127.0.0.1\",\"port\":23999,\"pid\":" + id + ",\"token\":\"" + token + "\",\"tokenSha256\":\"" + hash +
          "\",\"url\":\"http://127.0.0.1:23999/" + token + "/video.mp4\",\"fileSize\":10,\"fileSha256\":\"" + new string('b', 64) + "\",\"startedAt\":\"x\"}");
        File.Move(args[ready + 1] + ".new", args[ready + 1]);
        done = true;
      } else {
        if (!signIn && Told(root, "say-sign-in")) { signIn = true; Console.WriteLine("@session:" + id + ":sign-in"); }
        if (!hidden && Told(root, "say-hidden")) { hidden = true; Console.WriteLine("@session:" + id + ":hidden"); }
        if (!done && Told(root, "say-visible")) { done = true; Console.WriteLine("@session:" + id + ":visible"); }
      }
    }
  }
}
'@
  . (Join-Path $scripts 'common-windows.ps1'); . (Join-Path $scripts 'theme-windows.ps1'); . (Join-Path $scripts 'video-windows.ps1')
  . (Join-Path $scripts 'fast-resume.ps1'); . (Join-Path $scripts 'multi-instance.ps1')
  . (Join-Path $repo 'scripts/check-upgrade.ps1')
  $ErrorActionPreference = 'Continue'   # As in the monitor itself.

  $install = [pscustomobject]@{ Executable = 'C:\pkg\app\ChatGPT.exe'; PackageRoot = 'C:\pkg'; PackageFullName = 'OpenAI.Codex_2_x64__test'; PackageFamilyName = 'OpenAI.Codex_test'; ApplicationId = 'App'; Version = '2' }
  $mutex = 'Local\CodexPage.Test.' + [guid]::NewGuid().ToString('N')
  function Enter-DreamSkinOperationLock { return 'fixture' }
  function Exit-DreamSkinOperationLock { param($Mutex) }
  function Get-DreamSkinMediaManagerMutexName { return $mutex }
  function Get-DreamSkinRegisteredCodexInstalls { return $install }
  function Assert-DreamSkinMonitorNode { param($Path, $Trust) $Trust.Stamp = 'fixture' }
  function Test-DreamSkinProcessHasVisibleWindow { param($ProcessId) return $true }
  function Start-DreamSkinCodex { throw 'The monitor must not open anything here' }
  function Repair-DreamSkinActiveTheme { param($StateRoot) }
  function Get-DreamSkinVerifiedCdpIdentity { param($Port, $Codex) if ($script:page -contains $Port) { return [pscustomobject]@{ BrowserId = $(if ($script:newBrowser) { "next-$Port" } else { "browser-$Port" }) } } }
  # Runs once per round: arrange what happens next, after looking at the last round.
  function Get-DreamSkinCodexSnapshot {
    $script:round++
    if ($script:steps.Count -ge $script:round) { try { & $script:steps[$script:round - 1] } catch { if (!$script:broken) { $script:broken = $_.Exception.Message } } }
    return $script:rows
  }
  function New-Codex([int]$Id, [string]$Line, [int]$Days = 0) {
    return [pscustomobject]@{ ProcessId = $Id; ParentProcessId = 1; ExecutablePath = $install.Executable; CommandLine = $Line; CreationDate = [datetime]::Now.AddDays(-$Days) }
  }
  $connected = '"C:\pkg\app\ChatGPT.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 "--user-data-dir=' + (Join-Path $root 'cdp-profile') + '"'
  $statePath = Join-Path $root 'state.json'; $intent = Join-Path $root 'recovery-intent.json'
  function Read-State { return [IO.File]::ReadAllText($statePath) | ConvertFrom-Json }
  function Read-Status { return [IO.File]::ReadAllText((Join-Path $root 'multi-instance-status.json')) | ConvertFrom-Json }
  function Invoke-Rounds([object[]]$Rows, [int[]]$Page, [hashtable]$State, [scriptblock[]]$Steps) {
    Stop-Fixture
    foreach ($name in 'say-sign-in', 'say-hidden', 'say-visible', 'video-go', 'video-ready.json', 'injector.log', 'recovery-intent.json', 'logs/multi-instance/monitor-error.log') { $path = Join-Path $root $name; if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
    $saved = @{ schemaVersion = 3; platform = 'windows'; port = 9345; browserId = 'old'; injectorPid = 999999; injectorStartedAt = '2026-01-01T00:00:00.0000000Z'
      injectorPath = (Join-Path $scripts 'injector.mjs'); nodePath = $node; nodeVersion = 'v24'; videoPid = $null
      codexExe = $install.Executable; codexPackageRoot = $install.PackageRoot; codexPackageFullName = $install.PackageFullName; codexPackageFamilyName = $install.PackageFamilyName; codexVersion = '1' }
    foreach ($key in $State.Keys) { $saved[$key] = $State[$key] }
    Write-DreamSkinState -Path $statePath -State ([pscustomobject]$saved)
    $script:rows = $Rows; $script:page = $Page; $script:steps = $Steps; $script:round = 0; $script:broken = $null
    Invoke-DreamSkinInstanceMonitor -StateRoot $root -MaxCycles $Steps.Count -PollMilliseconds 0
    if ($script:broken) { throw $script:broken }
  }
  function Assert-NoError { $log = Join-Path $root 'logs/multi-instance/monitor-error.log'; if (Test-Path -LiteralPath $log) { throw ([IO.File]::ReadAllText($log)) } }
  function Assert-Recorded($What) {
    # Setup refuses to replace files while a process is not in the records.
    $reason = Invoke-DynamicUpgradePreparation $root -ValidateOnly
    Assert (!$reason) "$What would block the next upgrade: $reason"
  }

  # --- A picture. Codex may have been open for longer than an Int32 of milliseconds. ---
  Invoke-Rounds @(New-Codex 10 $connected 40) @(23456) @{ renderingPending = $true } @(
    { },
    { Assert (!(Read-State).renderingPending) 'What was noted about the window of an earlier Codex says nothing about this one'
      [IO.File]::WriteAllText((Join-Path $root 'say-sign-in'), ''); Wait-Until { Read-DreamSkinProgressMarker (Join-Path $root 'injector.log') '@session:[0-9]+:sign-in' } 'report of a page that asks to sign in' },
    { Assert ((Read-State).renderingPending -eq $true) 'Nobody is signed in, so the manager must not call the wallpaper shown'
      [IO.File]::WriteAllText((Join-Path $root 'say-hidden'), ''); Wait-Until { Read-DreamSkinProgressMarker (Join-Path $root 'injector.log') '@session:[0-9]+:hidden' } 'hidden report' },
    { Assert ((Read-State).renderingPending -eq $true) 'A hidden window leaves a check to the manager'
      Assert ((Get-Content -Raw $intent | ConvertFrom-Json).port -eq 23456) 'The session must be recoverable once the wallpaper is installed'
      [IO.File]::WriteAllText((Join-Path $root 'say-visible'), ''); Wait-Until { Read-DreamSkinProgressMarker (Join-Path $root 'injector.log') '@session:[0-9]+:visible' } 'visible report' },
    { Assert ((Read-State).renderingPending -eq $false) 'Showing the window must clear the pending check by itself' },
    { }
  )
  Assert-NoError
  $state = Read-State; $running = @(Get-Fixture)
  Assert ($running.Count -eq 1 -and $running[0].ProcessId -eq $state.injectorPid) 'Exactly one watcher must be started, and it must be the recorded one'
  Assert ($state.port -eq 23456 -and $state.browserId -ceq 'browser-23456' -and $state.attachedExisting -eq $false -and $state.codexVersion -eq '2') 'The connected Codex must become the current session'
  $status = Read-Status
  Assert ($status.RecoveryState -eq 'monitoring' -and $status.VerifiedConnections -eq 1 -and $status.AdditionalWatchers -eq 0 -and !@($status.Workers).Count) 'The current session must not also be listed as a worker'
  $row = [pscustomobject]@{ ProcessId = $running[0].ProcessId; ExecutablePath = $running[0].ExecutablePath; CommandLine = $running[0].CommandLine; StartedAt = (Get-DreamSkinProcessStartedAt $running[0].ProcessId) }
  Assert (Test-DreamSkinFastResumeState -State $state -Codex $install -StateRoot $root -Processes @($row)) 'The manager and the shortcut must be able to reuse this session'
  Assert-Recorded 'The attached watcher'
  Assert ([IO.File]::ReadAllText((Join-Path $root 'logs/multi-instance/attach.log')) -match 'codex=10 port=23456 watcher=\d+ after=\d+ms') 'The log must say how long it took'

  # A quick re-open can beat the old watcher's exit. The only verified, managed
  # window must be reusable immediately, even if a browser reuses the same port.
  foreach ($next in 23456,23457) {
    Invoke-Rounds @(New-Codex 31 $connected) @(23456) @{} @(
      { },
      { $script:oldWatcher = (Read-State).injectorPid
        $script:rows = @(New-Codex 32 ($connected.Replace('23456', "$next")))
        $script:page = @($next)
        $script:newBrowser = $true },
      { $current = Read-State
        Assert ($current.port -eq $next -and $current.browserId -ceq "next-$next" -and $current.injectorPid -ne $script:oldWatcher) 'A lingering watcher masked the newly verified window'
        Assert ((Read-Status).AdditionalWatchers -eq 0) 'A replacement window needs only the main watcher' }
    )
    $script:newBrowser = $false
    Assert-NoError
    Assert (@(Get-Fixture).Count -eq 1) 'A retired watcher remained active'
  }

  # The durable opt-in is not a live session. Recheck the browser and helper
  # before reconstructing a lost session record, without starting a second watcher.
  Invoke-Rounds @(New-Codex 33 $connected) @(23456) @{} @(
    { },
    { $current = Read-State; $script:watcher = $current.injectorPid
      Write-DreamSkinRecoveryIntent $root $current
      [IO.File]::Delete($statePath) },
    { }, # A round reads the record before taking its process snapshot.
    { Assert ([IO.File]::Exists($statePath) -and (Read-State).injectorPid -eq $script:watcher) 'A verified live session was left invisible to the manager' }
  )
  Assert-NoError
  Assert (@(Get-Fixture).Count -eq 1) 'Recovering the record duplicated a live watcher'

  # An early visibility report cannot authorize recovery. In particular a pause
  # or a package mismatch still applies when the session record vanishes.
  $pauseFile = Join-Path $root 'paused'
  foreach ($fault in 'paused','old-package','older-intent','older-watcher','reused-pid') {
    try {
      Invoke-Rounds @(New-Codex 34 $connected) @(23456) @{} @(
        { $script:previous = Read-State },
        { $current = Read-State; $script:watcher = $current.injectorPid
          if ($fault -eq 'paused') { [IO.File]::WriteAllText($pauseFile, '') }
          if ($fault -eq 'old-package') { $current.codexPackageFullName = 'OpenAI.Codex_1_x64__test' }
          if ($fault -eq 'older-intent') { $current = $script:previous }
          if ($fault -eq 'older-watcher') { $current.injectorPid = $script:previous.injectorPid; $current.injectorStartedAt = $script:previous.injectorStartedAt }
          if ($fault -eq 'reused-pid') { $current.browserId = 'old'; $current.injectorStartedAt = $script:previous.injectorStartedAt }
          Write-DreamSkinRecoveryIntent $root $current
          [IO.File]::Delete($statePath) },
        { [IO.File]::WriteAllText((Join-Path $root 'say-visible'), '')
          Wait-Until { Read-DreamSkinProgressMarker (Join-Path $root 'injector.log') '@session:[0-9]+:visible' } 'late report' },
        { $children = @(Get-Fixture)
          Assert ($children.Count -eq 1 -and $children[0].ProcessId -eq $script:watcher) "A stale record duplicated the watcher: $fault"
          if ($fault -in 'older-intent','older-watcher','reused-pid') {
            Assert ((Read-State).injectorPid -eq $script:watcher) 'The monitor lost its own live session before the first report'
          } else {
            Assert (![IO.File]::Exists($statePath)) "A visibility report bypassed the recovery check: $fault"
          } }
      )
      Assert-NoError
    } finally { [IO.File]::Delete($pauseFile) }
  }

  # The commit is complete even if a backup program takes an exclusive read
  # lock immediately afterwards. The same round must not create a second child.
  $script:writeState = ${function:Write-DreamSkinState}
  $script:getCandidate = ${function:Get-DreamSkinUpdateRecoveryCandidate}
  $script:readLock = $null
  try {
    function Write-DreamSkinState {
      param($Path,$State)
      & $script:writeState -Path $Path -State $State
      if ($Path -eq $statePath -and $State.injectorPid -ne 999999) {
        $script:readLock = [IO.File]::Open($statePath,'Open','Read','None')
      }
    }
    function Get-DreamSkinUpdateRecoveryCandidate {
      param($State,$Installs,$Processes)
      if ($script:readLock) { $script:readLock.Dispose(); $script:readLock = $null }
    }
    Invoke-Rounds @(New-Codex 35 $connected) @(23456) @{} @(
      { },
      { Assert (@(Get-Fixture).Count -eq 1 -and !(Read-Status).AdditionalWatchers) 'A busy cache read created a competing watcher' }
    )
    Assert-NoError
  } finally {
    if ($script:readLock) { $script:readLock.Dispose() }
    ${function:Write-DreamSkinState} = $script:writeState
    ${function:Get-DreamSkinUpdateRecoveryCandidate} = $script:getCandidate
  }

  # --- The record cannot be written: a worker shows the wallpaper instead. ---
  $script:lock = $null
  try {
    Invoke-Rounds @(New-Codex 11 $connected) @(23456) @{} @(
      { $script:lock = [IO.File]::Open($statePath, 'Open', 'Read', 'Read') },
      { $status = Read-Status
        Assert ($status.AdditionalWatchers -eq 1 -and @(Get-Fixture).Count -eq 1 -and @(Get-Fixture)[0].ProcessId -eq $status.Workers[0].Id) 'A failed attach must leave one recorded worker and nothing else' },
      { }
    )
  } finally { if ($script:lock) { $script:lock.Dispose() } }
  Assert ((Read-State).injectorPid -eq 999999) 'The old record must stay as it was'
  Assert (!@(Get-Fixture).Count) 'Workers end with their monitor'

  # --- Another Codex runs beside it: nobody is made the current session. ---
  Invoke-Rounds @((New-Codex 12 $connected), (New-Codex 13 '"C:\pkg\app\ChatGPT.exe"' 1)) @(23456) @{} @({ }, { Assert ((Read-Status).AdditionalWatchers -eq 1) 'The connected window still gets its wallpaper' })
  Assert ((Read-State).injectorPid -eq 999999) 'With two Codex windows the record must not change'

  # --- A second click while Codex starts: its process hands over and ends. ---
  Invoke-Rounds @(New-Codex 20 $connected) @() @{} @(
    { },
    { $script:page = @(23456); $script:rows = @($script:rows) + @(New-Codex 21 $connected) },
    { Assert (!@(Get-Fixture).Count -and (Read-State).injectorPid -eq 999999) 'A click on its way must not be taken for a second Codex'
      $script:rows = @($script:rows[0]) },
    { }
  )
  Assert-NoError
  Assert ((Read-State).port -eq 23456 -and (Read-Status).AdditionalWatchers -eq 0) 'The session must be recorded right after the click was handed over'
  # One that stays is not on its way anywhere, and the window still gets its wallpaper.
  Invoke-Rounds @((New-Codex 22 $connected 1), (New-Codex 23 $connected 1)) @(23456) @{} @({ }, { Assert ((Read-Status).AdditionalWatchers -eq 1) 'A second process that stays must not keep the wallpaper away' })

  # --- Another program shares the file name: that changes nothing. ---
  $other = New-Codex 16 '"C:\Program Files\WindowsApps\OpenAI.ChatGPT-Desktop_1\app\ChatGPT.exe"' 1
  $other.ExecutablePath = 'C:\Program Files\WindowsApps\OpenAI.ChatGPT-Desktop_1\app\ChatGPT.exe'
  Invoke-Rounds @((New-Codex 17 $connected), $other) @(23456) @{ renderingPending = $true; browserId = 'browser-23456' } @({ }, { })
  Assert-NoError
  Assert ((Read-State).port -eq 23456 -and (Read-Status).AdditionalWatchers -eq 0) 'A program that only shares the name must not keep the session from being recorded'
  Assert ((Read-State).renderingPending -eq $true) 'The window of this Codex is still hidden. The manager waits for it, whoever watches'

  # --- The other Codex is gone: its worker becomes the session as it is. ---
  Invoke-Rounds @((New-Codex 18 $connected), (New-Codex 19 '"C:\pkg\app\ChatGPT.exe"' 1)) @(23456) @{ renderingPending = $true } @(
    { },
    { $script:watcher = @(Get-Fixture)[0].ProcessId; $script:rows = @($script:rows[0]) },
    { $state = Read-State
      Assert ($state.port -eq 23456 -and $state.renderingPending -eq $true) 'The manager would call the wallpaper shown before anybody has seen it'
      [IO.File]::WriteAllText((Join-Path $root 'say-visible'), ''); Wait-Until { Read-DreamSkinProgressMarker (Join-Path $root 'logs/multi-instance/watcher-23456.log') '@session:[0-9]+:visible' } 'report of the worker' },
    { }
  )
  Assert-NoError
  $state = Read-State; $running = @(Get-Fixture)
  Assert ($state.port -eq 23456 -and $running.Count -eq 1 -and $running[0].ProcessId -eq $script:watcher -and $state.injectorPid -eq $script:watcher) 'Another watcher would install the same wallpaper again'
  Assert ($state.renderingPending -eq $false -and (Read-Status).AdditionalWatchers -eq 0) 'Its own log tells that the wallpaper is shown'
  $row = [pscustomobject]@{ ProcessId = $running[0].ProcessId; ExecutablePath = $running[0].ExecutablePath; CommandLine = $running[0].CommandLine; StartedAt = (Get-DreamSkinProcessStartedAt $running[0].ProcessId) }
  Assert (Test-DreamSkinFastResumeState -State $state -Codex $install -StateRoot $root -Processes @($row)) 'The manager must be able to reuse this session'
  Assert-Recorded 'A worker that became the session'

  # --- The guard opened Codex again, its first page answered, and the user ends it. ---
  $original = ${function:Invoke-DreamSkinLaunchGuard}
  function Test-DreamSkinProcessHasVisibleWindow { param($ProcessId) return $false }
  function Invoke-DreamSkinLaunchGuard {
    param($StateRoot, $State, $Installs, $Processes, [hashtable]$Guard, $LogDirectory)
    if ($script:round -ne 1) { return }
    $Guard.Opened = @{ ProcessId = 24; At = [datetime]::UtcNow; Install = $install; Replay = @(); Handed = $false; Again = $false }
    return [pscustomobject]@{ Decision = 'replaced'; ProcessId = 1; Port = 23456 }
  }
  Invoke-Rounds @(New-Codex 24 $connected) @() @{} @({ }, { $script:page = @(23456) }, { $script:rows = @() }, { })
  Assert-NoError
  $guardLog = Join-Path $root 'logs/multi-instance/launch-guard.log'
  Assert (!(Test-Path -LiteralPath $guardLog) -or [IO.File]::ReadAllText($guardLog) -notmatch 'reopen') 'A Codex the user ended must not come back'
  ${function:Invoke-DreamSkinLaunchGuard} = $original
  function Test-DreamSkinProcessHasVisibleWindow { param($ProcessId) return $true }

  # --- A video whose server did not survive the last restart of Windows. ---
  $media = Join-Path $root 'wallpaper.mp4'; [IO.File]::WriteAllBytes($media, [byte[]](1..10))
  [IO.File]::WriteAllText((Join-Path $root 'video-theme.json'), (@{ schema = 'codex-dream-skin-video/1'; filePath = $media; expectedSize = 10; expectedSha256 = ('b' * 64) } | ConvertTo-Json))
  $video = @{ videoPid = 999998; videoStartedAt = '2026-01-01T00:00:00.0000000Z'; videoScript = (Join-Path $scripts 'video-server.mjs'); videoReadyPath = (Join-Path $root 'video-ready.json') }
  Invoke-Rounds @(New-Codex 14 $connected) @() $video @(
    { },
    { $script:server = @(Get-Fixture)
      Assert ($script:server.Count -eq 1 -and $script:server[0].CommandLine -match '--ready' -and (Read-State).videoPid -eq $script:server[0].ProcessId) 'The server must start with Codex, before its first page, and be recorded at once'
      Assert-Recorded 'A server that is still starting'
      $script:page = @(23456) },
    { Assert (@(Get-Fixture).Count -eq 1) 'The picture must not be installed a moment before the video'
      [IO.File]::WriteAllText((Join-Path $root 'video-go'), ''); Wait-Until { Test-Path -LiteralPath (Join-Path $root 'video-ready.json') } 'video server' },
    { }
  )
  Assert-NoError
  $state = Read-State; $watcher = @(Get-Fixture | Where-Object { $_.CommandLine -match '--watch' })
  Assert ($watcher.Count -eq 1 -and $watcher[0].ProcessId -eq $state.injectorPid -and $watcher[0].CommandLine -match '--video-state' -and $state.videoPid -eq $script:server[0].ProcessId) 'The video must be attached once its server is ready'
  Assert-Recorded 'The attached video session'

  # --- The server takes too long: show the picture meanwhile. ---
  $script:DreamSkinVideoHoldSeconds = 0
  Invoke-Rounds @(New-Codex 15 $connected) @(23456) $video @({ }, { }, { $status = Read-Status; Assert ($status.VideoFallback -and $status.AdditionalWatchers -eq 1) 'A slow video server must not leave the window without a wallpaper' })
  Assert (!@(Get-Fixture | Where-Object { $_.CommandLine -match '--watch' }).Count) 'The picture worker ends with its monitor'
  Assert ((Read-State).videoPid -eq @(Get-Fixture)[0].ProcessId) 'The server keeps starting and stays on record'
  'PASS: attach, pending windows, failed records, a second Codex, video startup without waiting, picture fallback and upgrade records'
} finally {
  Stop-Fixture
  $resolved = [IO.Path]::GetFullPath($root)
  if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe cleanup' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

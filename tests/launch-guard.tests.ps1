$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
$root = Join-Path ([IO.Path]::GetTempPath()) ('skin-launch-guard-' + [guid]::NewGuid().ToString('N'))
$now = [datetime]'2026-11-21T12:00:00Z'
$state = [pscustomobject]@{ codexVersion = '26.1117.4957.0'; codexPackageFamilyName = 'OpenAI.Codex_test'; port = 9345 }
function New-Fixture([int]$Id, [double]$AgeSeconds, [string]$CommandLine = '"C:\pkg\app\ChatGPT.exe"', [int]$Parent = 1) {
  [pscustomobject]@{ ProcessId = $Id; ParentProcessId = $Parent; CreationDate = $now.AddSeconds(-$AgeSeconds); ExecutablePath = 'C:\pkg\app\ChatGPT.exe'; CommandLine = $CommandLine }
}
function Decide($Process, [hashtable]$Options = @{}) {
  $arguments = @{ Process = $Process; State = $state; Now = $now; NativeLaunchUtc = $null; History = @(); Paused = $false; HasWindow = $false; HasOwner = $false }
  foreach ($key in $Options.Keys) { $arguments[$key] = $Options[$key] }
  Get-DreamSkinLaunchGuardDecision @arguments
}
try {
  [IO.Directory]::CreateDirectory($root) | Out-Null

  # --- Decision rules -------------------------------------------------------
  Assert ((Decide (New-Fixture 10 1)) -eq 'replace') 'A launch noticed within a second must be replaced'
  Assert ((Decide (New-Fixture 10 1) @{ HasWindow = $true }) -eq 'in-use') 'A Codex with a window, on screen or hidden, must never be closed'
  Assert (!(Get-Command Get-DreamSkinLaunchGuardDecision).Parameters.ContainsKey('LastInputUtc')) 'Moving the mouse after the click is no sign that Codex is in use'
  Assert ((Decide (New-Fixture 10 1 'ChatGPT.exe --user-data-dir=C:\fixture')) -eq 'other-profile') 'Custom profiles stay independent'
  Assert ((Decide (New-Fixture 10 1 'ChatGPT.exe --open-file a.txt')) -eq 'other-profile') 'File launches must retain their original arguments'
  Assert ((Decide (New-Fixture 10 1 'ChatGPT.exe --option --single-argument codex://threads/abc')) -eq 'other-profile') 'Extra switches must not be lost'
  Assert ((Decide (New-Fixture 10 1 'ChatGPT.exe --single-argument https://example.com')) -eq 'other-profile') 'Unknown link types are not replayable'
  Assert ((Decide (New-Fixture 10 1 '"C:\My App\ChatGPT.exe" --single-argument "codex://threads/abc"')) -eq 'replace') 'Supported links in a path with spaces remain replayable'
  Assert ((Decide (New-Fixture 10 1 '')) -eq 'other-profile') 'Unknown startup arguments are not safe to replace'
  Assert ((Decide (New-Fixture 10 1) @{ Paused = $true }) -eq 'paused') 'Paused wallpaper must leave Codex alone'
  Assert ((Decide (New-Fixture 10 1) @{ State = $null }) -eq 'no-wallpaper') 'Without a wallpaper there is nothing to connect'
  Assert ((Decide (New-Fixture 10 1 '"C:\pkg\app\ChatGPT.exe" --remote-debugging-port=9345')) -eq 'connected') 'Connected launches are ignored'
  Assert ((Decide (New-Fixture 10 1) @{ NativeLaunchUtc = $now.AddSeconds(-2) }) -eq 'intentional-native') 'CodexPage''s own plain launch must not be replaced'
  Assert ((Decide (New-Fixture 10 1) @{ NativeLaunchUtc = $now.AddMinutes(-5) }) -eq 'replace') 'An old marker must not suppress a new launch'
  $history = @($now.AddMinutes(-1), $now.AddMinutes(-2), $now.AddMinutes(-3))
  Assert ((Decide (New-Fixture 10 1) @{ History = $history }) -eq 'throttled') 'Repeated replacements must stop'
  Assert ((Decide (New-Fixture 10 1) @{ History = @($now.AddMinutes(-11), $now.AddMinutes(-12), $now.AddMinutes(-13)) }) -eq 'replace') 'Old replacements expire'
  Assert ((Decide (New-Fixture 10 31)) -eq 'in-use') 'An old instance may already be working in the background'
  foreach ($age in 9, 12, 25) { Assert ((Decide (New-Fixture 10 $age)) -eq 'replace') "A plain launch without any window is still starting ($age)" }
  Assert ((Decide (New-Fixture 10 12) @{ HasWindow = $true }) -eq 'in-use') 'A window, on screen or hidden, ends that at once'
  Assert ((Decide (New-Fixture 10 12 'ChatGPT.exe --single-argument codex://threads/42')) -eq 'in-use' -and (Decide (New-Fixture 10 9 'ChatGPT.exe --single-argument codex://threads/42')) -eq 'replace') 'A link may be work without a window'
  # This one always is: Codex goes on with a queued task and opens no window.
  $wake = 'codex://threads/wake/68f0a1b2-0000-4000-8000-000000000002'
  foreach ($line in $wake, "`"$wake`"", "$wake/", "$wake`?a=1", 'codex://threads/wake') { Assert ((Decide (New-Fixture 10 1 "ChatGPT.exe --single-argument $line")) -eq 'other-profile') "A task in the background must not be interrupted: $line" }
  Assert ((Decide (New-Fixture 10 1 'ChatGPT.exe --single-argument codex://threads/wakeful')) -eq 'replace') 'Only that one link is meant'
  Assert ((Decide (New-Fixture 10 120)) -eq 'in-use') 'Older instances are never stopped'
  Assert ((Decide ([pscustomobject]@{ ProcessId = 1; CreationDate = $null; CommandLine = '' })) -eq 'unknown-age') 'Unknown age is never stopped'

  Assert ((Decide (New-Fixture 10 1) @{ HasOwner = $true }) -eq 'handoff') 'A second click on a running Codex must only hand itself over'
  Assert ((Decide (New-Fixture 10 1) @{ HasOwner = $true; HasWindow = $true }) -eq 'in-use') 'A second Codex with a window is not a click handed over'
  Assert ((Decide (New-Fixture 10 11) @{ HasOwner = $true }) -eq 'in-use') 'A second Codex that stays must not be checked again forever'
  Assert ((Decide (New-Fixture 10 1 '"C:\pkg\app\ChatGPT.exe" --open-skydive')) -eq 'other-profile') 'The Skydive entry of the same program must be left alone'

  # Windows starts Codex like this after an update. Left alone, it would stay without the wallpaper.
  $restarted = '"C:\pkg\app\ChatGPT.exe" --codex-update-attempt=0f3a-19'
  Assert ((Decide (New-Fixture 10 1 $restarted)) -eq 'replace') 'A restart after an update must get the wallpaper back'
  Assert ((Decide (New-Fixture 10 1 "$restarted --single-argument codex://threads/abc")) -eq 'replace') 'It may carry a link as well'
  foreach ($unexpected in @('ChatGPT.exe --single-argument "codex://threads/abc" --codex-update-attempt=7',
      "$restarted --codex-update-attempt=another", "$restarted --single-argument codex://a --codex-update-attempt=8")) {
    Assert ((Decide (New-Fixture 10 1 $unexpected)) -eq 'other-profile') 'Leave the original launch alone when the link is not last or the update marker is ambiguous'
  }
  Assert ((Decide (New-Fixture 10 1 "$restarted --open-skydive")) -eq 'other-profile' -and (Decide (New-Fixture 10 1 '"C:\pkg\app\ChatGPT.exe" --codex-update-attempt=a;b')) -eq 'other-profile') 'Nothing else may be lost'

  # The jump list, the menu of a folder and links to chatgpt.com have one fixed form each.
  # What Codex 26.1215.8310 writes into its jump list: a new chat, and up to eight recent ones.
  function New-Jump([string]$Json) { '--chatgpt-shell=' + [uri]::EscapeDataString($Json) }
  $jump = New-Jump '{"kind":"chat","accountId":"b3a1c2d4-0000-4000-8000-000000000001","conversationId":"68f0a1b2-0000-4000-8000-000000000002","projectId":null}'
  $jumpProject = New-Jump '{"kind":"chat","accountId":"user:1","conversationId":"WEB:68f0a1b2","projectId":"g-p-68f0a1b2"}'
  $jumpNew = New-Jump '{"kind":"new-chat"}'
  $fixed = [ordered]@{
    $jump = @($jump)
    $jumpProject = @($jumpProject)
    $jumpNew = @($jumpNew)
    '--open-project "C:\work\my project"' = @('--open-project', 'C:\work\my project')
    '--open-project "D:\\"' = @('--open-project', 'D:\')
    '--open-project "\\server\share\a b"' = @('--open-project', '\\server\share\a b')
    '--app-uri-handler --single-argument https://chatgpt.com/c/42?x=1#y' = @('--app-uri-handler', '--single-argument', 'https://chatgpt.com/c/42?x=1#y')
  }
  foreach ($line in $fixed.Keys) {
    foreach ($program in '"C:\pkg\app\ChatGPT.exe"', 'ChatGPT.exe') {
      Assert ((Decide (New-Fixture 10 1 "$program $line")) -eq 'replace') "This entry must get the wallpaper as well: $line"
      Assert (((Get-DreamSkinLaunchRequest "$program $line").Replay -join '|') -ceq ($fixed[$line] -join '|')) "The request was changed: $line"
    }
  }
  foreach ($line in '--chatgpt-shell={"kind":"new-chat"}', '--chatgpt-shell=', "$jump --other", "$jump $jump", "--codex-update-attempt=7 $jump", "$jump --single-argument codex://a",
      '--open-project', '--open-project ""', '--open-project "work"', '--open-project "..\work"', '--open-project "C:work"', '--open-project "\work"', '--open-project "\\?\C:\work"', '--open-project "\\.\C:\work"',
      '--open-project C:\work', '--open-project "D:\"', '--open-project "C:\a" "C:\b"', '--open-project "C:\a" --user-data-dir=C:\x', '--open-project="C:\a"', "$jump --open-project `"C:\a`"",
      '--app-uri-handler', '--app-uri-handler --single-argument codex://a', '--app-uri-handler --single-argument https://example.com/', '--app-uri-handler --single-argument https://chatgpt.com.example.com/',
      '--app-uri-handler --single-argument http://chatgpt.com/', '--app-uri-handler --single-argument https://chatgpt.com/a b', '--app-uri-handler --single-argument "https://chatgpt.com/a', '--single-argument https://chatgpt.com/c/42',
      '"C:\work\report.docx"') {
    Assert ((Decide (New-Fixture 10 1 "`"C:\pkg\app\ChatGPT.exe`" $line")) -eq 'other-profile') "What cannot be repeated exactly must be left alone: $line"
  }
  # Codex takes some of these and ignores the others. It has written none of them itself.
  foreach ($line in '{"kind":"orbit"}', '{"kind":"space"}', '{"kind":"settings"}', '{"kind":"new-chat","title":"a"}', '{"kind":"chat"}', '{"kind":"chat","title":"a"}',
      '{"kind":"chat","accountId":"a","conversationId":"b"}', '{"kind":"chat","conversationId":"b","accountId":"a","projectId":null}', '{"kind":"chat","accountId":"","conversationId":"b","projectId":null}',
      '{"kind":"chat","accountId":"a","conversationId":"b","projectId":1}', '{"kind":"chat","accountId":"a","conversationId":"b\"c","projectId":null}', ('{"kind":"chat","accountId":"a","conversationId":"' + 'b' * 257 + '","projectId":null}'), 'new-chat') {
    Assert ((Decide (New-Fixture 10 1 "ChatGPT.exe $(New-Jump $line)")) -eq 'other-profile') "Only entries of the jump list may be repeated: $line"
  }
  foreach ($line in $jumpNew.Substring(0, $jumpNew.Length - 3), ($jumpNew + '%7D'), $jumpNew.Replace('%7B', '%7b'), $jump.Replace('%22b3a1', '%2b3a1')) {
    Assert ((Decide (New-Fixture 10 1 "ChatGPT.exe $line")) -eq 'other-profile') "A damaged entry must be left alone: $line"
  }

  # --- Started by Windows at sign-in ----------------------------------------
  $entries = 'HKCU:\Software\CodexPage.Test.' + [guid]::NewGuid().ToString('N')
  try {
    $null = New-Item -Path "$entries\OpenAI.Codex_test\App" -Force
    $null = New-Item -Path "$entries\OpenAI.Codex_test\Schemas" -Force
    $script:DreamSkinSignInUtc = $now.ToUniversalTime().AddMinutes(-1)
    $package = [pscustomobject]@{ PackageFamilyName = 'OpenAI.Codex_test' }
    function Test-SignIn($Process, $Install = $package) { Test-DreamSkinSignInLaunch -Process $Process -Install $Install -Entries $entries }
    foreach ($value in $null, 0, 1, 2, 3, 4) {
      if ($null -ne $value) { Set-ItemProperty -LiteralPath "$entries\OpenAI.Codex_test\App" -Name State -Value $value -Type DWord }
      Assert ((Test-SignIn (New-Fixture 10 1)) -eq ($value -in 2, 4)) "The start entry was read wrongly: $value"
    }
    Assert (!(Test-SignIn (New-Fixture 10 1 'ChatGPT.exe --single-argument codex://a'))) 'Windows passes no link when somebody signs in'
    Assert (!(Test-SignIn (New-Fixture 10 1) ([pscustomobject]@{ PackageFamilyName = 'OpenAI.Other_test' }))) 'A package without a start entry is started by people'
    $script:DreamSkinSignInUtc = $now.ToUniversalTime().AddMinutes(-6)
    Assert (!(Test-SignIn (New-Fixture 10 1))) 'Long after signing in, people start it'
    $script:DreamSkinSignInUtc = $null
    $null = Test-SignIn (New-Fixture 10 1)
    Assert ($script:DreamSkinSignInUtc -and $script:DreamSkinSignInUtc -le [datetime]::UtcNow) 'The time of signing in must be known'
  } finally { Remove-Item -LiteralPath $entries -Recurse -Force -ErrorAction SilentlyContinue }

  # --- Deep links -----------------------------------------------------------
  Assert ((Get-DreamSkinLaunchForwardUrl '"C:\pkg\app\ChatGPT.exe" --single-argument codex://threads/abc?x=1') -ceq 'codex://threads/abc?x=1') 'codex:// link must be forwarded'
  Assert ((Get-DreamSkinLaunchForwardUrl '"C:\pkg\app\ChatGPT.exe" --single-argument "codex://threads/abc"') -ceq 'codex://threads/abc') 'Quoted link must be forwarded'
  Assert (-not (Get-DreamSkinLaunchForwardUrl '"C:\pkg\app\ChatGPT.exe" --single-argument https://example.com')) 'Only codex:// links are forwarded'
  Assert (-not (Get-DreamSkinLaunchForwardUrl '"C:\pkg\app\ChatGPT.exe" --single-argument codex://a --remote-debugging-port=1')) 'Extra switches must never be forwarded'
  Assert (-not (Get-DreamSkinLaunchForwardUrl '"C:\pkg\app\ChatGPT.exe"')) 'Plain launches forward nothing'

  # --- Replacement ----------------------------------------------------------
  $install = [pscustomobject]@{ Executable = 'C:\pkg\app\ChatGPT.exe'; Version = '26.1117.4957.0'; PackageFamilyName = 'OpenAI.Codex_test' }
  $script:stopped = @(); $script:started = @(); $script:liveStart = $null; $script:alive = @{}
  function Stop-Process { param($InputObject, [switch]$Force, $ErrorAction) $script:stopped += $InputObject.Id; $script:alive.Remove($InputObject.Id) }
  function Get-Process {
    param([int]$Id, $ErrorAction)
    if (-not $script:alive.ContainsKey($Id)) { return $null }
    [pscustomobject]@{ Id = $Id; Path = $(if ($Id -eq $script:elsewhere) { 'C:\other\app\ChatGPT.exe' } else { $install.Executable }); StartTime = $script:alive[$Id] }
  }
  function Start-Process { param($FilePath, $ArgumentList, [switch]$NoNewWindow, $ErrorAction, $RedirectStandardOutput, $RedirectStandardError) $script:started += , $ArgumentList }
  function Get-DreamSkinGuardUtcNow {
    if($script:ageRace){return $now.AddSeconds(32)}
    return $now.ToUniversalTime()
  }
  $script:windowChecks=0; $script:hiddenChecks=0
  # Somebody types and moves the mouse all the time. That must not matter anywhere here.
  function Get-DreamSkinLastInputUtc { throw 'The guard must not ask for input' }
  # 52 was closed to the notification area, 59 was started by Windows in the background.
  $script:owning = @(52)
  function Test-DreamSkinProcessOwnsWindow {
    param([int]$ProcessId)
    return ($script:owning -contains $ProcessId -or ($script:hiddenRace -and (++$script:hiddenChecks -gt 1)))
  }
  # The processes that Windows started at sign-in.
  $script:signIn=@()
  function Test-DreamSkinSignInLaunch { param($Process,$Install) return $script:signIn -contains $Process.ProcessId }
  function Test-DreamSkinProcessHasVisibleWindow {
    param([int]$ProcessId)
    if($script:childWindow -and $ProcessId -eq 42){return $true}
    # The first window of the main process, just after its helper was looked at.
    if($script:lateWindow -and $ProcessId -eq 42){$script:visible=@(41)}
    if($script:visible -contains $ProcessId){return $true}
    return ($script:windowRace -and (++$script:windowChecks -gt 1))
  }
  $script:connected = @()
  $script:snapshot = @(); $script:native = 0; $script:missing = $false
  function Start-DreamSkinCodex { param($Codex, $Arguments) if (@($Arguments) -match '^--remote-debugging-port=') { $script:connected += , @($Arguments); return 900 } else { $script:nativeArgs = @($Arguments); $script:native++; return 901 } }
  function Test-DreamSkinPortAvailable { param($Port) $true }
  $script:busy = 0
  function Get-DreamSkinCodexSnapshot { if ($script:busy-- -gt 0) { throw 'The process list is busy' } return $script:snapshot }
  function Test-DreamSkinWallpaperSourceMissing { param($StateRoot) return $script:missing }

  # A snapshot can arrive before Windows publishes the program path or arguments.
  # No incomplete or previously shown process may be redirected on this basis.
  $lookup = @{ StateRoot = $root; State = $state; Installs = @($install); LogDirectory = $root }
  foreach ($case in 'path','line','shown','owns-window','wake','other-profile','expired','unknown-age','paused') {
    $starting = New-Fixture 61 0.2
    $script:alive[61] = $starting.CreationDate.ToLocalTime()
    $guard = @{}
    if ($case -in 'path','shown') { $starting.ExecutablePath = $null } else { $starting.CommandLine = '' }
    if ($case -eq 'shown') { $script:visible = @(61) }
    if ($case -eq 'owns-window') { $script:owning = @(61) }
    if ($case -eq 'unknown-age') { $starting.CreationDate = $null }
    if ($case -eq 'paused') { [IO.File]::WriteAllText((Join-Path $root 'paused'), '') }
    $null = Invoke-DreamSkinLaunchGuard @lookup -Processes @($starting) -Guard $guard -Now $now
    Assert (!$script:stopped.Count -and !$script:connected.Count) "Acted before the launch was identified: $case"
    Assert ($guard.Recheck -eq ($case -notin 'shown','owns-window','unknown-age','paused')) "Incorrect short retry: $case"
    if ($case -eq 'paused') { [IO.File]::Delete((Join-Path $root 'paused')) }
    if ($case -eq 'expired') {
      $null = Invoke-DreamSkinLaunchGuard @lookup -Processes @($starting) -Guard $guard -Now $now.AddSeconds(4)
      Assert (!$guard.Recheck) 'An unreadable process caused unlimited fast polling'
    }
    $script:visible = @(); $script:owning = @(52)
    $starting.ExecutablePath = $install.Executable
    if ($case -eq 'unknown-age') { $starting.CreationDate = $now.AddMilliseconds(-200) }
    $starting.CommandLine = switch ($case) {
      'wake' { 'ChatGPT.exe --single-argument codex://threads/wake/1' }
      'other-profile' { 'ChatGPT.exe --user-data-dir=C:\other' }
      default { 'ChatGPT.exe' }
    }
    $script:snapshot = @($starting)
    $result = Invoke-DreamSkinLaunchGuard @lookup -Processes @($starting) -Guard $guard -Now $now.AddMilliseconds(500)
    if ($case -in 'path','line') {
      Assert ($result.Decision -eq 'replaced' -and $script:connected.Count -eq 1) "A complete, fresh launch was lost: $case"
    } else { Assert (!$script:stopped.Count -and !$script:connected.Count) "A previously protected launch was disturbed: $case" }
    $script:stopped = @(); $script:connected = @(); $script:alive = @{}; $script:snapshot = @()
  }

  # During a double click the owner can be the last one to publish its path.
  # Do not treat the newer handoff as the user's only Codex.
  foreach ($ownerCase in 'starting','path','time') {
    $guard = @{}
    $onScreen = $ownerCase -ne 'starting'
    $prior = New-Fixture 62 0.7
    if ($ownerCase -ne 'time') { $prior.ExecutablePath = $null }
    $handoff = New-Fixture 63 0.2
    $script:visible = @(if ($onScreen) { 62 })
    $script:alive[62] = $prior.CreationDate.ToLocalTime(); $script:alive[63] = $handoff.CreationDate.ToLocalTime()
    if ($ownerCase -eq 'time') { $prior.CreationDate = $null }
    $script:snapshot = @($handoff,$prior)
    $null = Invoke-DreamSkinLaunchGuard @lookup -Processes $script:snapshot -Guard $guard -Now $now
    Assert (!$script:stopped.Count -and !$script:connected.Count) 'A handoff preempted a possible owner with a temporarily missing path'
    $prior.ExecutablePath = $install.Executable
    $prior.CreationDate = $now.AddMilliseconds(-700)
    $script:visible = @()
    $script:snapshot = @($prior)
    $null = Invoke-DreamSkinLaunchGuard @lookup -Processes $script:snapshot -Guard $guard -Now $now.AddMilliseconds(500)
    Assert ($script:connected.Count -eq [int](!$onScreen) -and $script:stopped -notcontains 63) "The first window was disturbed or missed after a handoff: $ownerCase"
    $script:stopped = @(); $script:connected = @(); $script:alive = @{}; $script:snapshot = @()
  }

  $fresh = New-Fixture 20 1 '"C:\pkg\app\ChatGPT.exe" --single-argument codex://threads/42'
  $child = New-Fixture 21 1 '"C:\pkg\app\ChatGPT.exe" --type=renderer' 20
  $script:alive[20] = $fresh.CreationDate.ToLocalTime(); $script:alive[21] = $fresh.CreationDate.ToLocalTime()
  $guard = @{}
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($fresh, $child) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'replaced') "Fresh launch must be replaced, got $($result.Decision)"
  Assert ($script:stopped -contains 20 -and $script:stopped -contains 21) 'The unconnected browser process and its children must stop'
  Assert ($script:connected.Count -eq 1 -and ($script:connected[0] -contains '--remote-debugging-port=9345') -and ($script:connected[0] -contains 'codex://threads/42') -and $script:connected[0][-2] -eq '--single-argument') 'The connected Codex opens at once on the saved port, carrying the link last'
  Assert ($script:connected[0] -contains ('--user-data-dir=' + (Join-Path $root 'cdp-profile'))) 'The connected Codex uses the wallpaper profile'
  Assert ($script:started.Count -eq 0) 'No further script host may compete with the starting Codex'
  Assert ($result.Port -eq 9345 -and $guard.Opened.ProcessId -eq 900 -and !$guard.Opened.Handed) 'The guard must remember the window it owes the user'
  $again = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($fresh) -Guard $guard -LogDirectory $root -Now $now
  Assert (-not $again -and $script:connected.Count -eq 1) 'One process is handled at most once'

  # Whoever clicks an icon gets a window: a request that got lost is repeated once, then the ordinary way.
  $lost = @{ StateRoot = $root; State = $state; LogDirectory = $root }
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @((New-Fixture 900 1 'ChatGPT.exe --remote-debugging-port=9345'))
  Assert ($guard.Opened -and $script:connected.Count -eq 1) 'A Codex without a window yet is still starting'
  $next = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @((New-Fixture 902 1 'ChatGPT.exe --type=renderer' 900))
  Assert ($next.Port -eq 9345 -and $script:connected.Count -eq 2 -and $script:connected[1] -contains 'codex://threads/42') 'A lost request must be repeated with its link'
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @()
  Assert ($script:connected.Count -eq 2 -and $script:native -eq 1 -and !$guard.Opened) 'A Codex that does not stay with a connection opens the ordinary way'
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @()
  Assert ($script:native -eq 1) 'Nothing is opened again after that'
  Assert (($script:nativeArgs -join ' ') -ceq '--single-argument codex://threads/42') 'An ordinary retry must still take the user to the selected thread'
  foreach ($line in @((New-Fixture 903 1 '')), @((New-Fixture 904 1 'ChatGPT.exe'))) {
    # Another folder after an update, or a process that does not tell its path yet.
    $line[0].ExecutablePath = if ($line[0].CommandLine) { 'C:\Program Files\WindowsApps\OpenAI.Codex_9_x64__test\app\ChatGPT.exe' } else { $null }
    $guard.Opened = @{ ProcessId = 900; At = [datetime]::UtcNow; Install = $install; Replay = $null; Handed = $false; Again = $false }
    $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes $line
    Assert ($guard.Opened -and $script:connected.Count -eq 2 -and $script:native -eq 1) 'Whenever some Codex may be running, no second one is opened'
  }
  foreach ($end in 'window', 'paused', 'late') {
    $guard.Opened = @{ ProcessId = 900; At = [datetime]::UtcNow; Install = $install; Replay = $null; Handed = $false; Again = $false }
    $script:childWindow = $end -eq 'window'
    if ($end -eq 'paused') { [IO.File]::WriteAllText((Join-Path $root 'paused'), 'fixture') }
    if ($end -eq 'late') { $guard.Opened.At = $guard.Opened.At.AddSeconds(-16) }
    $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @($(if ($end -eq 'window') { New-Fixture 42 1 'ChatGPT.exe --remote-debugging-port=9345' }))
    Assert (!$guard.Opened -and $script:connected.Count -eq 2 -and $script:native -eq 1) "Nothing may be reopened: $end"
    Remove-Item -LiteralPath (Join-Path $root 'paused') -ErrorAction SilentlyContinue
  }
  $script:childWindow = $false

  # A connected Codex already runs in the background: the click goes to it.
  $profile = '"--user-data-dir=' + (Join-Path $root 'cdp-profile') + '"'
  $background = New-Fixture 50 600 ('"C:\pkg\app\ChatGPT.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 ' + $profile)
  $script:stopped = @(); $script:connected = @(); $guard = @{}
  $script:alive[51] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($background, (New-Fixture 51 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'redirected' -and $script:connected[0] -contains '--remote-debugging-port=23456' -and $guard.Opened.Handed) 'A click must show the connected Codex on the port it really has'
  Assert ($guard.History.Count -eq 0 -and $script:stopped -notcontains 50) 'Showing a window is no restart and never touches the running Codex'

  # That stays true after several restarts, and while the picture is on a disk that is away.
  foreach ($case in 'restarts', 'source') {
    $script:stopped = @(); $script:connected = @(); $script:missing = $case -eq 'source'
    $guard = @{ History = $(if ($case -eq 'restarts') { @($now.AddMinutes(-1), $now.AddMinutes(-2), $now.AddMinutes(-3)) } else { @() }) }
    $script:alive[51] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($background, (New-Fixture 51 1)) -Guard $guard -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'redirected') "Another Codex must not be opened beside the connected one: $case, got $($result.Decision)"
  }
  $script:missing = $false
  $script:alive[51] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($background, (New-Fixture 51 1)) -Guard @{ Redirects = @(1..10 | ForEach-Object { $now.ToUniversalTime().AddSeconds(-$_) }) } -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'throttled') 'Endless redirects must stop as well'

  # An older ordinary Codex beside it changes nothing: nothing new is opened, and it is not touched.
  $script:stopped = @(); $script:connected = @()
  $script:alive[51] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($background, (New-Fixture 52 900), (New-Fixture 51 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'redirected' -and $script:connected[0] -contains '--remote-debugging-port=23456' -and $script:stopped -notcontains 52) 'The click must go to the Codex with the wallpaper'

  # The restart after an update keeps its number, also when it has to be repeated.
  $script:stopped = @(); $script:connected = @(); $guard = @{}
  $script:alive[58] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @(New-Fixture 58 1 $restarted) -Guard $guard -LogDirectory $root -Now $now
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @()
  Assert ($result.Decision -eq 'replaced' -and $script:connected.Count -eq 2 -and !@($script:connected | Where-Object { $_ -notcontains '--codex-update-attempt=0f3a-19' }).Count) 'Codex needs the number to finish its update'

  # So does an entry with a request: no Codex runs yet, or the one with the wallpaper does.
  foreach ($line in $fixed.Keys) {
    foreach ($case in 'replaced', 'redirected') {
      $script:stopped = @(); $script:connected = @(); $guard = @{}
      $script:alive[62] = $now.AddSeconds(-1).ToLocalTime()
      $rows = @(if ($case -eq 'redirected') { $background }) + @(New-Fixture 62 1 "`"C:\pkg\app\ChatGPT.exe`" $line")
      $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes $rows -Guard $guard -LogDirectory $root -Now $now
      Assert ($result.Decision -eq $case -and $script:stopped -contains 62) "$line must be $case, got $($result.Decision)"
      $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @()
      Assert ($script:connected.Count -eq 2) 'A lost request must be repeated'
      foreach ($sent in $script:connected) {
        Assert ($sent[0] -like '--remote-debugging-address=*' -and $sent[1] -like '--remote-debugging-port=*' -and $sent[2] -like '--user-data-dir=*' -and (@($sent | Select-Object -Skip 3) -join '|') -ceq ($fixed[$line] -join '|')) "The request must follow the connection unchanged: $($sent -join ' ')"
      }
    }
  }
  # Windows splits the line into the same words again.
  Assert ((ConvertTo-DreamSkinArgumentLine @('--open-project', 'C:\my work\')) -ceq '--open-project "C:\my work\\"' -and (ConvertTo-DreamSkinArgumentLine @('--open-project', 'D:\')) -ceq '--open-project D:\') 'A folder must not end inside its quotation marks'

  # An ordinary Codex already runs: the new process only hands the click to it.
  $script:stopped = @(); $script:connected = @(); $guard = @{}
  $script:alive[53] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 52 600), (New-Fixture 53 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'handoff' -and $guard.Recheck -and !$script:stopped.Count -and !$script:connected.Count) 'Replacing it would open a second Codex beside the first'
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 53 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'replaced') 'If the older Codex was just closing, the new one is an ordinary launch'
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 54 1 'ChatGPT.exe --type=gpu-process' 52)) -Guard @{} -LogDirectory $root -Now $now
  Assert (!$result) 'A helper left behind by a closing Codex is no launch'

  # Windows started a Codex at sign-in, in the background. A connected one would put a window on the screen.
  $script:stopped = @(); $script:connected = @(); $script:signIn = @(59); $guard = @{}
  $script:alive[59] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 59 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'startup' -and !$script:stopped.Count -and !$script:connected.Count) 'Signing in must not open a window'
  # It ends, and somebody opens Codex from the Start menu. Windows is not doing that a second time.
  $script:signIn = @(59, 63); $script:alive[63] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 63 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'replaced' -and $script:stopped -contains 63) "A click after that must open the wallpaper: $($result.Decision)"
  # That is known too when the monitor came late and only saw the running one.
  $script:stopped = @(); $script:connected = @(); $script:owning = @(52, 59); $guard = @{}
  $null = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 59 40)) -Guard $guard -LogDirectory $root -Now $now
  $script:alive[63] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 63 1)) -Guard $guard -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'replaced' -and $script:stopped -notcontains 59) "The monitor may have missed the start: $($result.Decision)"
  # 12 s old and without a window: the monitor was late, the start is not finished.
  foreach ($case in 'plain', 'hidden window') {
    $script:stopped = @(); $script:connected = @(); $script:signIn = @(); $script:owning = @(52) + $(if ($case -eq 'hidden window') { 64 })
    $script:alive[64] = $now.AddSeconds(-12).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 64 12)) -Guard @{} -LogDirectory $root -Now $now
    Assert ($result.Decision -eq $(if ($case -eq 'plain') { 'replaced' } else { 'in-use' }) -and $script:stopped.Count -eq $(if ($case -eq 'plain') { 1 } else { 0 })) "A late look ($case): $($result.Decision)"
  }
  $script:signIn = @(59); $script:owning = @(52)
  # A click later on opens the wallpaper beside it, and the one in the background keeps working. Codex
  # creates its hidden window by itself a few seconds after the start. That is no sign of use.
  foreach ($case in @(5, 'startup'), @(25, 'startup'), @(600, 'startup'), @(600, 'in-use'), @(600, ''), @(600, 'skydive'), @(25, 'queued task'), @(600, 'no window')) {
    $age = $case[0]; $row = New-Fixture 59 $age
    $script:signIn = @(if ($case[1] -notin 'skydive', 'queued task', 'no window') { 59 }); $script:owning = @(52) + $(if ($case[1] -notin 'queued task', 'no window') { 59 })
    if ($case[1] -eq 'skydive') { $row.CommandLine += ' --open-skydive' }
    if ($case[1] -eq 'queued task') { $row.CommandLine += " --single-argument $wake" }
    $guard = @{ Seen = $(if ($case[1] -in 'startup', 'in-use') { @{ "59|$($row.CreationDate)" = $case[1] } } else { @{} }) }
    $script:stopped = @(); $script:connected = @()
    $script:alive[60] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($row, (New-Fixture 60 1)) -Guard $guard -LogDirectory $root -Now $now
    # The first one may be a Codex that somebody opened and that has no window yet.
    if ($age -eq 5) { Assert ($result.Decision -eq 'handoff' -and !$script:stopped.Count -and !$script:connected.Count) "Two windows would open: $($result.Decision)"; continue }
    Assert ($result.Decision -eq 'replaced' -and $script:stopped -contains 60 -and $script:stopped -notcontains 59 -and $script:connected.Count -eq 1) "A click beside a background Codex must open the wallpaper ($($case -join ' ')): $($result.Decision)"
  }
  # Once it has shown a window, it is a Codex like any other, also when that window is closed again. So is
  # one that somebody opened and closed to the notification area, and one that is only starting.
  foreach ($case in 'visible', 'shown', 'late', 'opened', 'starting') {
    $row = New-Fixture 59 $(if ($case -eq 'starting') { 30 } else { 600 })
    $script:signIn = @(if ($case -in 'visible', 'shown', 'late') { 59 })
    $guard = @{ Seen = $(if ($case -in 'visible', 'shown') { @{ "59|$($row.CreationDate)" = 'startup' } } else { @{} }) }
    $script:stopped = @(); $script:connected = @(); $script:owning = @(52) + $(if ($case -ne 'starting') { 59 })
    $script:visible = @()
    # The monitor came late: its hidden window was already there when it was seen first.
    if ($case -eq 'late') {
      $null = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($row) -Guard $guard -LogDirectory $root -Now $now
    }
    $script:visible = @(if ($case -in 'visible', 'shown', 'late') { 59 })
    if ($case -in 'shown', 'late') {
      $null = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($row) -Guard $guard -LogDirectory $root -Now $now
      $script:visible = @()
    }
    $script:alive[60] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($row, (New-Fixture 60 1)) -Guard $guard -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'handoff' -and !$script:stopped.Count -and !$script:connected.Count) "A click must go to the Codex that is in use ($case): $($result.Decision)"
  }
  $script:owning = @(52); $script:signIn = @(); $script:visible = @()
  # Beside one in the background, a click still never ends without a window.
  $guard = @{}; $script:connected = @(); $script:native = 0
  $script:alive[60] = $now.AddSeconds(-1).ToLocalTime()
  $null = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 59 600), (New-Fixture 60 1)) -Guard $guard -LogDirectory $root -Now $now
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @((New-Fixture 59 600))
  $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @((New-Fixture 59 600))
  Assert ($script:connected.Count -eq 2 -and $script:native -eq 1) 'A lost launch must be repeated although another Codex is in the background'
  $script:native = 0

  # Clicked twice: two processes with the same request, and an ordinary Codex in the background that would take
  # the second click. One window with the wallpaper answers both. They are listed in any order.
  $icon = '"C:\pkg\app\ChatGPT.exe"'; $link = $icon + ' --single-argument codex://threads/42'
  # Two folders that look the same: the second one writes its last letter as an e and an accent.
  $folder = $icon + ' --open-project "E:\caf' + [char]0xE9 + '"'; $lookalike = $icon + ' --open-project "E:\cafe' + [char]0x301 + '"'
  foreach ($case in 'icon', 'link', 'folder', 'connected', 'later') {
    $line = if ($case -eq 'link') { $link } elseif ($case -eq 'folder') { $folder } else { $icon }
    $first = New-Fixture 65 1.2 $line; $second = New-Fixture 66 1 $line
    foreach ($row in $first, $second) { $script:alive[$row.ProcessId] = $row.CreationDate.ToLocalTime() }
    $script:stopped = @(); $script:connected = @(); $guard = @{}
    $script:snapshot = @((New-Fixture 59 600), $second, $first)
    # Later: it was not there yet when the monitor looked.
    $rows = @(if ($case -eq 'connected') { $background }) + @(New-Fixture 59 600) + @(if ($case -ne 'later') { $second }) + $first
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes $rows -Guard $guard -LogDirectory $root -Now $now
    Assert ($result.Decision -eq $(if ($case -eq 'connected') { 'redirected' } else { 'replaced' }) -and $script:connected.Count -eq 1 -and
      (($script:stopped | Sort-Object) -join ',') -eq '65,66') "Two clicks must open one window with the wallpaper ($case): $($result.Decision), stopped $($script:stopped), opened $($script:connected.Count)"
  }
  # Whatever may be something else keeps running: another request, one that Windows started before, one with a window,
  # another program, one that the guard knows already, and one that CodexPage opened without wallpaper on purpose.
  $marker = Join-Path $root 'native-launch.json'
  foreach ($case in 'another link', 'another folder', 'sign-in', 'window', 'busy', 'another program', 'known', 'on purpose') {
    $first = New-Fixture 65 2.2 $(if ($case -eq 'another folder') { $folder } else { $icon })
    $second = New-Fixture 66 $(if ($case -eq 'sign-in') { 25 } else { 0.8 }) $(if ($case -eq 'another link') { $link } elseif ($case -eq 'another folder') { $lookalike } else { $icon })
    $script:elsewhere = if ($case -eq 'another program') { 66 } else { 0 }
    if ($script:elsewhere) { $second.ExecutablePath = 'C:\other\app\ChatGPT.exe' }
    $guard = @{ Seen = $(if ($case -eq 'known') { @{ "66|$($second.CreationDate)" = 'startup' } } else { @{} }) }
    if ($case -eq 'on purpose') { [IO.File]::WriteAllText($marker, '{"At":"' + $now.ToUniversalTime().ToString('o') + '"}') }
    foreach ($row in $first, $second) { $script:alive[$row.ProcessId] = $row.CreationDate.ToLocalTime() }
    $script:stopped = @(); $script:connected = @()
    $script:signIn = @(if ($case -eq 'sign-in') { 66 }); $script:owning = @(52) + $(if ($case -eq 'window') { 66 })
    $script:snapshot = @($first, $second); $script:busy = if ($case -eq 'busy') { 1 } else { 0 }
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($first, $second) -Guard $guard -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'replaced' -and $script:connected.Count -eq 1 -and ($script:stopped -join ',') -eq '65') "Only the same request again belongs to the click ($case): $($result.Decision), stopped $($script:stopped)"
  }
  $script:owning = @(52); $script:busy = 0; [IO.File]::Delete($marker)
  # Right after signing in, Windows starts Codex while somebody clicks the icon. Nobody can tell which one is which.
  $rows = @((New-Fixture 65 2.2), (New-Fixture 66 0.8)); $script:signIn = @(65, 66); $script:snapshot = $rows
  $script:stopped = @(); $script:connected = @()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes $rows -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'handoff' -and !$script:stopped.Count -and !$script:connected.Count) "The start of Windows belongs to no click: $($result.Decision), stopped $($script:stopped)"
  $script:signIn = @(); $script:snapshot = @()

  # Without its picture or video there is nothing to connect for. Nothing is paused either.
  $script:stopped = @(); $script:connected = @(); $script:missing = $true
  $script:alive[55] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 55 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'source-missing' -and !$script:stopped.Count -and !(Test-Path -LiteralPath (Join-Path $root 'paused'))) 'A missing source must leave the opened window alone, for this launch only'
  $script:missing = $false

  # Windows did not pass the arguments on: keep that window, and remember it for this version.
  $script:snapshot = @((New-Fixture 900 0 '"C:\pkg\app\ChatGPT.exe"'))
  foreach ($id in 56, 57) {
    $script:stopped = @(); $guard = @{}
    $script:alive[$id] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture $id 1)) -Guard $guard -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'arguments-dropped' -and $script:stopped.Count -eq $(if ($id -eq 56) { 1 } else { 0 }) -and !$guard.Opened) 'A Codex that loses its arguments must be replaced at most once'
  }
  $script:snapshot = @(); [IO.File]::Delete((Join-Path $root 'activation-arguments-dropped.txt'))

  # PID reuse: the live process no longer matches the recorded start time.
  $script:stopped = @(); $script:connected = @()
  $reused = New-Fixture 30 1
  $script:alive[30] = $now.AddHours(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($reused) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'stop-failed' -and $script:stopped.Count -eq 0 -and $script:connected.Count -eq 0) 'A reused PID must never be stopped'

  # A child that is older than its parent had another parent with the same number. It belongs to another Codex.
  foreach ($line in '"C:\pkg\app\ChatGPT.exe"', 'ChatGPT.exe --type=renderer') {
    $script:stopped = @(); $script:connected = @()
    $script:alive[41] = $now.AddSeconds(-1).ToLocalTime(); $script:alive[43] = $now.AddSeconds(-90).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 41 1), (New-Fixture 43 90 $line 41)) -Guard @{} -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'replaced' -and ($script:stopped -join ',') -eq '41') "A process with a reused parent number was stopped: $($script:stopped), $line"
  }
  $script:stopped = @(); $script:connected = @()

  $strangers = [ordered]@{
    'stranger' = '"C:\pkg\app\ChatGPT.exe"'; 'unreadable' = $null
    # Only the four types of Codex end with it. The one for a restart opens the next Codex.
    'no type' = 'ChatGPT.exe --type='; 'other type' = 'ChatGPT.exe --type=renderer-task'; 'restart' = '"C:\pkg\app\ChatGPT.exe" --type=relauncher --- ChatGPT.exe'
    'folder' = '"C:\pkg\app\ChatGPT.exe" --open-project "C:\my --type=renderer"'
  }
  foreach($race in @('hidden','window','child','gone','child-window','age','late-window') + $strangers.Keys){
    $script:ageRace=$race -eq 'age'
    $script:childWindow=$race -eq 'child-window'
    $script:lateWindow=$race -eq 'late-window'
    $script:visible=@()
    $script:hiddenRace=$race -eq 'hidden'
    $script:windowRace=$race -eq 'window'
    $script:alive[41]=$now.AddSeconds(-1).ToLocalTime()
    if($race -eq 'gone'){$script:alive.Remove(41)}
    $cases=@(New-Fixture 41 1)
    if($race -in 'child','child-window','late-window'){
      $cases+=New-Fixture 42 1 'ChatGPT.exe --type=renderer' 41
      $script:alive[42]=if($race -ne 'child'){$script:alive[41]}else{$now.AddHours(-1).ToLocalTime()}
    }
    # Codex starts only helpers from its own program. Another one can be the Codex that follows it.
    if($strangers.Contains($race)){
      $cases+=New-Fixture 44 0 $strangers[$race] 41
      $script:alive[44]=$now.ToLocalTime()
    }
    $result=Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes $cases -Guard @{} -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'stop-failed' -and !$script:stopped.Count -and !$script:connected.Count) "Race did not protect the original session: $race"
  }

  $script:ageRace=$false
  $script:childWindow=$false
  $script:lateWindow=$false
  $script:visible=@()

  # A different package family (for example another OpenAI app) is ignored.
  $other = [pscustomobject]@{ Executable = 'C:\pkg\app\ChatGPT.exe'; Version = '1'; PackageFamilyName = 'OpenAI.ChatGPT_test' }
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($other) -Processes @((New-Fixture 31 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert (-not $result -and $script:stopped.Count -eq 0) 'Other packages are never touched'

  # Setup holds the update gate exclusively: no replacement during an upgrade.
  $gate = [IO.File]::Open((Join-Path $root '.update-gate'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  try {
    $script:alive[32] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 32 1)) -Guard @{} -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'updating' -and $script:stopped.Count -eq 0) 'Updates must block the guard'
  } finally { $gate.Dispose() }

  # Opening the connected Codex failing reopens Codex the ordinary way.
  function Start-DreamSkinCodex { param($Codex, $Arguments) if (@($Arguments) -match '^--remote-debugging-port=') { throw 'fixture activation failure' } else { $script:nativeArgs = @($Arguments); $script:native++ } }
  $script:native = 0
  $script:alive[34] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 34 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'start-failed' -and $script:native -eq 1) 'Codex must never disappear after a failed replacement'
  $script:alive[61] = $now.AddSeconds(-1).ToLocalTime()
  $replay = '--codex-update-attempt=0f3a-19 --single-argument codex://threads/42?tab=2'
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 61 1 "ChatGPT.exe $replay")) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'start-failed' -and $script:native -eq 2 -and ($script:nativeArgs -join ' ') -ceq $replay) 'Keep the update marker and the link when activation fails'
  foreach ($answer in 'absent', 'starting') {
    $script:snapshot = @(if ($answer -eq 'starting') { New-Fixture 905 0 'ChatGPT.exe --remote-debugging-port=9345' })
    $script:native = 0; $script:nativeArgs = @()
    $guard = @{ Opened = @{ At = [datetime]::UtcNow; Install = $install; Replay = @('--codex-update-attempt=0f3a-19', '--single-argument', 'codex://threads/42?tab=2'); Again = $false } }
    $null = Restore-DreamSkinLostLaunch @lost -Guard $guard -Processes @()
    Assert (!$guard.Opened) 'A failed retry must finish the recovery'
    if ($answer -eq 'absent') { Assert ($script:native -eq 1 -and ($script:nativeArgs -join ' ') -ceq $replay) 'A failed retry must reopen the same request without the connection' }
    else { Assert (!$script:native) 'Do not duplicate a window Windows started despite an activation error' }
  }
  $script:snapshot = @((New-Fixture 59 600)); $script:native = 0
  $script:alive[36] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 59 600), (New-Fixture 36 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'start-failed' -and $script:native -eq 1) 'One in the background is no window for the user'
  # Windows can report an error although it is already starting the program.
  $script:snapshot = @((New-Fixture 905 0 'ChatGPT.exe --remote-debugging-port=9345'))
  $script:alive[35] = $now.AddSeconds(-1).ToLocalTime()
  $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @((New-Fixture 35 1)) -Guard @{} -LogDirectory $root -Now $now
  Assert ($result.Decision -eq 'start-failed' -and $script:native -eq 1) 'A failed report must not open a second Codex'
  # The one with the wallpaper runs, so the click was meant for its window. It is asked once more, and nothing else opens.
  function Start-DreamSkinCodex { param($Codex, $Arguments) $script:connected += , @($Arguments); if ($script:fails-- -gt 0) { throw 'fixture activation failure' } return 900 }
  $script:snapshot = @($background)
  foreach ($failures in 1, 5) {
    $script:fails = $failures; $script:connected = @()
    $script:alive[37] = $now.AddSeconds(-1).ToLocalTime()
    $result = Invoke-DreamSkinLaunchGuard -StateRoot $root -State $state -Installs @($install) -Processes @($background, (New-Fixture 37 1 $link)) -Guard @{} -LogDirectory $root -Now $now
    Assert ($result.Decision -eq 'start-failed' -and $script:connected.Count -eq 2 -and
      !@($script:connected | Where-Object { $_ -notcontains '--remote-debugging-port=23456' -or $_[-1] -cne 'codex://threads/42' }).Count) "A click for the running Codex must be repeated once ($failures failures): $($script:connected.Count) tries"
  }

  # --- Practice -------------------------------------------------------------
  # The monitor goes through a replacement once before the first click, also right after signing in.
  # It has to come as far as the process that would be closed, and must not touch anything.
  $script:stopped = @(); $script:connected = @(); $script:native = 0; $script:asked = @(); $script:signIn = 0..9
  function Get-Process { param([int]$Id, $ErrorAction) $script:asked += $Id }
  $log = [IO.File]::ReadAllText((Join-Path $root 'launch-guard.log'))
  Initialize-DreamSkinLaunchGuard $root $state @($install)
  Assert ($script:asked.Count -eq 1 -and $script:asked[0] % 4) "Practising has to end at a process number that Windows never gives: $($script:asked)"
  Assert (!$script:stopped.Count -and !$script:connected.Count -and !$script:native -and [IO.File]::ReadAllText((Join-Path $root 'launch-guard.log')) -ceq $log) 'Practising must not close, open or note anything'

  # --- Old restart prompt is gone ------------------------------------------
  $startup = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1')
  Assert ($startup -match '(?m)^\s*if\(\$UpdateRecoveryKey\)\{exit 0\}') 'Helpers from an older monitor must exit without a prompt'
  Assert ($startup -notmatch 'update-recovery-notice') 'The restart prompt receipt must be gone'
  $monitor = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
  Assert ($monitor -notmatch 'Request-DreamSkinUpdateRecovery|UpdateRecoveryKey') 'The monitor must not request restart prompts'

  # --- Probe works on this machine ------------------------------------------
  Remove-Item Function:Get-Process
  Initialize-DreamSkinLaunchGuardProbe
  $last = [CodexPage.LaunchGuardProbe]::LastInputUtc()
  Assert ($last -le [datetime]::UtcNow.AddSeconds(1) -and $last -gt [datetime]::UtcNow.AddDays(-60)) 'Last input time must be plausible'
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $woke = Wait-DreamSkinCodexLaunch -KnownProcessIds @(Get-DreamSkinCodexProcessIds) -TimeoutMilliseconds 600 -PollMilliseconds 100
  $watch.Stop()
  Assert (-not $woke -and $watch.ElapsedMilliseconds -ge 500) 'Without a new Codex process the wait must last its timeout'
  'PASS: launch guard decisions, deep links, replacement, PID reuse, package isolation, update gate, start failure fallback, prompt removal and native probe'
} finally {
  $resolved = [IO.Path]::GetFullPath($root)
  if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe cleanup' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

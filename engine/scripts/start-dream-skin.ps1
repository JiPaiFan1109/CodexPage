[CmdletBinding()]
param(
  [int]$Port = 9345,
  [switch]$RestartExisting,
  [switch]$PromptRestart,
  [switch]$FromManager,
  [switch]$FromShortcut,
  [switch]$AutomaticConnection,
  [switch]$ConnectionOnly,
  [string]$ProfilePath,
  [switch]$ForegroundInjector,
  [ValidateRange(0, 300000)][int]$OperationLockTimeoutMilliseconds = 20000,
  [switch]$RequireUnpaused,
  # Accepted only so that a helper spawned by an older monitor exits quietly.
  [ValidatePattern('^[a-f0-9]{64}$')][string]$UpdateRecoveryKey,
  # Set by the launch guard after it replaced an unconnected Codex launch.
  [switch]$LaunchGuard,
  # The shortcut launcher has just opened the connected Codex. Attach to that
  # window only: never open, activate, restart or close one.
  [switch]$WindowOpened,
  [ValidatePattern('^codex://[A-Za-z0-9\-._~:/?#\[\]@!$&''()*+,;=%]{0,2000}$')][string]$ForwardUrl,
  [ValidatePattern('^[a-f0-9]{32}$')][string]$ResultToken
)

$ErrorActionPreference = 'Stop'
$PortExplicit = $PSBoundParameters.ContainsKey('Port')
$ProfilePathExplicit = $PSBoundParameters.ContainsKey('ProfilePath') -and [bool]$ProfilePath
$Injector = Join-Path $PSScriptRoot 'injector.mjs'
. (Join-Path $PSScriptRoot 'common-windows.ps1')
. (Join-Path $PSScriptRoot 'theme-windows.ps1')
. (Join-Path $PSScriptRoot 'localization-windows.ps1')
. (Join-Path $PSScriptRoot 'video-windows.ps1')
. (Join-Path $PSScriptRoot 'fast-resume.ps1')
. (Join-Path $PSScriptRoot 'existing-session.ps1')
. (Join-Path $PSScriptRoot 'multi-instance.ps1')

# Closes the Codex with the connection, if it is still there. Another one beside it stays
# open, for example the ordinary one that Skydive opens after a restart.
# Keep interactive inspection read-only. Theme recovery and preset refresh
# can replace files, so run them only after winning the cancellation race
# and still before closing anything. The fast path never needed this store.
function Initialize-DreamSkinManagerSession {
  if(!$script:FromManager){return}
  Enter-DreamSkinManagerCommit
  Assert-DreamSkinManagerDeadline
  if(!$script:managerStoreReady){
    $script:themePaths=Initialize-DreamSkinThemeStore -SkillRoot (Split-Path -Parent $PSScriptRoot) -StateRoot $script:StateRoot
    $script:managerStoreReady=$true
  }
  Assert-DreamSkinManagerDeadline
}

function Request-DreamSkinRollbackClose {
  param([int[]]$Preserve = @())
  $running = @(Get-DreamSkinCodexProcessesExcept -Codex $codex -PreserveProcessIds $Preserve)
  $targets = @(Select-DreamSkinWallpaperProcesses -Processes $running -StateRoot $StateRoot -SessionPort $Port)
  if (-not $targets.Count) { return }
  if ($LaunchGuard -or $AutomaticConnection) { throw 'Rollback restart declined.' }
  $confirmed = Confirm-DreamSkinRestart -Message '壁纸没加载成功，需要重启 Codex 以关闭调试端口。请先保存工作，确认后再重启。如果取消，请稍后右键点击任务栏右下角的 Codex 图标，选择菜单最后一项退出。'
  # A refused or failed rollback must not prompt for a second restart when the manager restores the old files.
  $script:rollbackClosePending = $true
  if (-not $confirmed) { throw 'Rollback restart declined.' }
  $Preserve += @($running | Where-Object { $targets -notcontains $_ } | ForEach-Object { [int]$_.ProcessId })
  # This compares what is running now with $targets before it closes anything.
  Stop-DreamSkinCodex -Codex $codex -PreserveProcessIds $Preserve -ExpectedProcesses $targets -AllowForceWhenHidden
  $script:rollbackClosePending = $false
}

# Closing can end Codex and still fail, for example when one of its helpers does not
# go away. The user keeps an open Codex then, without wallpaper, and sees the error.
# Only -RestartExisting ends a window that stays open, an answer to the prompt does not.
function Stop-DreamSkinCodexForRestart {
  param([Parameter(Mandatory = $true)][object]$Target, [AllowEmptyCollection()][object[]]$Processes = @())
  if($FromManager){Initialize-DreamSkinManagerSession}
  try { Stop-DreamSkinCodex -Codex $Target -ExpectedProcesses $Processes -AllowForce:$RestartExisting -AllowForceWhenHidden } catch {
    $closeError = $_
    try {
      # When Skydive has opened an ordinary Codex already, this only brings it forward.
      if (-not (Test-DreamSkinCodexStillOpen -Codex $Target -Processes $Processes)) { $null = Start-DreamSkinCodex -Codex $currentCodex }
    } catch { Write-Warning 'Codex was closed but could not be reopened automatically.' }
    throw $closeError
  }
}

function Invoke-DreamSkinStartupAppearanceRecovery {
  param(
    [AllowNull()][object]$Transaction,
    [Parameter(Mandatory = $true)][string]$ConfigPath,
    [Parameter(Mandatory = $true)][string]$BackupPath
  )
  if ($null -eq $Transaction) { return 'not-needed' }
  try {
    $result = Restore-DreamSkinManagedAppearanceSnapshot `
      -ConfigPath $ConfigPath -BackupPath $BackupPath -Transaction $Transaction
    if ($result.ConflictedKeys.Count -gt 0 -or
      "$($result.MarkerStatus)" -ceq 'conflict-preserved') {
      Write-Warning 'Startup appearance recovery preserved newer user changes instead of overwriting them.'
      return 'conflict-preserved'
    }
    return 'restored'
  } catch {
    Write-Warning 'Startup appearance recovery could not commit safely; the current config and ownership marker were preserved.'
    return 'blocked'
  }
}

# A Codex dialog (for example a notice after an update) can cover the home
# screen while the wallpaper underneath is already installed and correct. That
# is not a failure: keep the session, and the watcher keeps the wallpaper once
# the dialog closes. Only plain opens use this; apply transactions still need
# full visible proof.
function Test-DreamSkinOverlayPendingVerificationOutput {
  param([AllowEmptyCollection()][object[]]$Output)
  try {
    $payload = ($Output -join "`n") | ConvertFrom-Json -ErrorAction Stop
    $targets = @($payload.targets)
    if ($targets.Count -eq 0) { return $false }
    foreach ($target in $targets) {
      $r = $target.result
      if ($r.installed -ne $true -or $r.stylePresent -ne $true -or
          "$($r.scope.state)" -cne 'overlay' -or
          -not $r.expectedVersion -or $r.version -cne $r.expectedVersion -or
          -not $r.expectedRevision -or $r.revision -cne $r.expectedRevision -or
          -not $r.expectedThemeId -or $r.themeId -cne $r.expectedThemeId -or
          $r.businessClassPollution -ne 0 -or $r.readiness.viewportPass -ne $true -or
          ($r.image.expected -eq $true -and $r.image.present -ne $true) -or
          ($r.video.expected -eq $true -and $r.video.present -ne $true)) { return $false }
    }
    return $true
  } catch { return $false }
}

function Test-DreamSkinRenderedVerificationOutput {
  param([AllowEmptyCollection()][object[]]$Output)
  try {
    $payload = ($Output -join "`n") | ConvertFrom-Json -ErrorAction Stop
    foreach ($target in @($payload.targets)) {
      $result = $target.result
      $readiness = $result.readiness
      if ($result.installed -is [bool] -and [bool]$result.installed -and
        $result.stylePresent -is [bool] -and [bool]$result.stylePresent -and
        $readiness.documentPass -is [bool] -and [bool]$readiness.documentPass -and
        $readiness.viewportPass -is [bool] -and [bool]$readiness.viewportPass -and
        $readiness.structurePass -is [bool] -and [bool]$readiness.structurePass) {
        return $true
      }
    }
  } catch {
    return $false
  }
  return $false
}

$StateRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$ConfigPath = Join-Path $HOME '.codex\config.toml'
$BackupPath = Join-Path $StateRoot 'config.before-dream-skin.toml'
$operationLock = $null
$updateEntryGate = $null
$startFailureCategory = 'internal-start-failure'
$script:rollbackClosePending = $false
$startupPending = $false
$signInPending = $false
$appearanceTransaction = $null
$appearanceRecovery = 'not-needed'
try {
  $startupTimer = [Diagnostics.Stopwatch]::StartNew()
  try { $updateEntryGate=[IO.File]::Open((Join-Path $StateRoot '.update-gate'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::ReadWrite) }
  catch { throw (New-DreamSkinStartException -Category 'update-busy' -Message 'CodexPage 正在更新，请等待安装完成后重试。' -InnerException $_.Exception) }
  if ($AutomaticConnection -and (!$ConnectionOnly -or !$ResultToken -or $PromptRestart -or $RestartExisting -or $LaunchGuard)) {
    throw 'Automatic connection cannot restart an existing Codex session.'
  }
  if ($FromShortcut -and ($RestartExisting -or $PromptRestart -or $ResultToken -or $LaunchGuard)) {
    throw 'A plain shortcut cannot authorize a restart or request a manager operation.'
  }
  if ($WindowOpened -and !$FromShortcut) { throw 'Only the shortcut launcher can report an opened window.' }
  # Old recovery helpers must exit without presenting a prompt.
  if($UpdateRecoveryKey){exit 0}
  # A codex:// link that started the replaced instance is handed to the
  # connected instance. --single-argument must stay the final argument.
  $forwardArguments = @()
  if ($ForwardUrl) { $forwardArguments = @('--single-argument', $ForwardUrl) }
  $operationLock = Enter-DreamSkinOperationLock `
    -TimeoutMilliseconds $OperationLockTimeoutMilliseconds
  # Under the lock: another operation may just be writing this theme.
  if(Test-DreamSkinExternalSourceMissing -StateRoot $StateRoot){
    # The drive may have disappeared after the manager's initial check.
    # Automatic discovery must not turn that into a permanent user pause.
    if($AutomaticConnection){
      Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category superseded -AppearanceRecovery retained
      exit 0
    }
    if($FromManager){Enter-DreamSkinManagerCommit}
    Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot|Out-Null
    if($WindowOpened){Write-Host 'Wallpaper source is unavailable; the open window keeps its original appearance.';exit 0}
    $nativeCodex=Get-DreamSkinCodexInstall
    $null=Start-DreamSkinCodex -Codex $nativeCodex
    if($ResultToken){Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome success -Category none -AppearanceRecovery restored}
    Write-Host 'Steam wallpaper is unavailable; opening Codex with its original appearance.'
    exit 0
  }
  Assert-DreamSkinPort -Port $Port
  if ($ProfilePath) { $ProfilePath = [System.IO.Path]::GetFullPath($ProfilePath) }
  Write-Host 'Opening Codex Dream Skin...'
  if ($ResultToken -and -not $ConnectionOnly) { Write-Host '@apply:session' }
  $currentCodex = Get-DreamSkinCodexInstall
  $codex = $currentCodex
  $openingProfile = Join-Path $StateRoot 'cdp-profile'
  if ($AutomaticConnection -and (Test-DreamSkinPaused -StateRoot $StateRoot)) {
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category superseded -AppearanceRecovery retained
    exit 0
  }
  Write-DreamSkinEntryReceipt -StateRoot $StateRoot -Codex $currentCodex
  $openingProcesses = @(Get-DreamSkinCodexProcesses -Codex $currentCodex)
  # The port in the command line of a running Codex is the real one. The saved
  # port may belong to an earlier session.
  $openingManaged = @(if (-not $PortExplicit -and -not $ProfilePathExplicit) { Get-DreamSkinManagedMain -StateRoot $StateRoot -Processes $openingProcesses })
  if ($WindowOpened -and $openingManaged.Count -ne 1) {
    Write-Host 'The opened window was closed again. Nothing to attach.'
    exit 0
  }
  if ($AutomaticConnection -and (Test-DreamSkinOrdinarySession -Processes $openingProcesses)) {
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category restart-required -AppearanceRecovery retained
    exit 0
  }
  if ($FromShortcut) {
    $shortcutPaused = Test-DreamSkinPaused -StateRoot $StateRoot
    if (Open-DreamSkinNativeShortcut -Codex $currentCodex -Processes $openingProcesses -Paused $shortcutPaused) {
      Write-Host 'Native Codex activation requested. Wallpaper settings preserved.'
      exit 0
    }
    if ($shortcutPaused) {
      # Paused or not, the icon stands for this window.
      if ($openingManaged.Count -eq 1 -and -not $WindowOpened) {
        Show-DreamSkinWallpaperWindow $StateRoot $currentCodex $openingManaged[0].Port $openingProfile $forwardArguments
      }
      Write-Host 'Wallpaper paused. Existing profile preserved.'
      exit 0
    }
  }
  $openingState = Read-DreamSkinState -Path (Join-Path $StateRoot 'state.json')
  $openingPort = if ($openingManaged.Count -eq 1) { $openingManaged[0].Port }
    elseif ($null -ne $openingState -and $openingState.port) { [int]$openingState.port } else { $Port }
  $openingInstances = Get-DreamSkinCodexInstanceStatus `
    -Processes $openingProcesses -Port $openingPort -ProfilePath $openingProfile
  $coexistingProfiles = @($openingInstances.Managed).Count -gt 0 -and -not $openingInstances.IsExclusive
  $fastState = $null
  if (-not $PortExplicit -and -not $ProfilePathExplicit -and -not $ForegroundInjector -and
      -not $RestartExisting -and -not $coexistingProfiles) {
    # Manager requests never launch a profile in this branch, so verified
    # attached sessions can reuse their watcher too. Plain opens stay conservative.
    $fastState = Get-DreamSkinFastResumeCandidate -StateRoot $StateRoot -Codex $currentCodex -AllowAttachedExisting:([bool]$ResultToken)
  }
  if ($null -ne $fastState) {
    if(-not $ResultToken -and -not $WindowOpened){Show-DreamSkinWallpaperWindow $StateRoot $currentCodex $fastState.port $fastState.profilePath $forwardArguments}
    Write-Host ('Existing window opened after {0:N2} seconds; checking playback...' -f $startupTimer.Elapsed.TotalSeconds)
  } elseif (-not $PortExplicit -and -not $ProfilePathExplicit -and -not $ForegroundInjector -and
            -not $RestartExisting -and -not $ResultToken -and -not $WindowOpened -and -not $coexistingProfiles) {
    $backgroundApp = @(Get-DreamSkinCodexProcesses -Codex $currentCodex | Where-Object {
      Test-DreamSkinBackgroundWindowProcess -Process $_ -Port $openingPort -ProfilePath $openingProfile
    })
    if ($backgroundApp.Count -eq 1) {
      Show-DreamSkinWallpaperWindow $StateRoot $currentCodex $openingPort $openingProfile $forwardArguments
      Write-Host ('Existing window opened after {0:N2} seconds; preparing its background...' -f $startupTimer.Elapsed.TotalSeconds)
    }
  }
  $node = Get-DreamSkinNodeRuntime
  if ($null -ne $fastState) {
    $fastIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $fastState.port -Codex $currentCodex
    if ($null -ne $fastIdentity -and $fastIdentity.BrowserId -ceq $fastState.browserId) {
      # A fast video candidate already has a watcher serving the exact digest.
      # A second installer would invalidate its in-flight upload token.
      $fastMode=if($ResultToken -and -not $ConnectionOnly -and -not $fastState.videoPid){'--once'}else{'--verify'}
      $fastArguments=@($Injector,$fastMode,'--port',"$($fastState.port)",'--browser-id',$fastState.browserId,
        '--theme-dir',$fastState.themeDir,'--timeout-ms','3000')
      if($fastState.videoPid){$fastArguments += @('--video-state',$fastState.videoReadyPath)}
      if($ResultToken){$fastArguments += '--silent-ui'}
      if($FromManager -and $fastMode -eq '--once'){Enter-DreamSkinManagerCommit}
      $fastVerify = Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList $fastArguments
      $stillRunning=Get-DreamSkinFastResumeCandidate -StateRoot $StateRoot -Codex $currentCodex -AllowAttachedExisting:([bool]$ResultToken)
      # Nobody can sign in in a window that is out of sight. The full checks bring it forward.
      $fastSignIn = (Test-DreamSkinSignInVerificationOutput -Output $fastVerify.Output) -and -not (Test-DreamSkinHiddenVerificationOutput -Output $fastVerify.Output)
      $fastPending = $fastSignIn -or ($ConnectionOnly -and (Test-DreamSkinPendingVerificationOutput -Output $fastVerify.Output))
      if (($fastVerify.ExitCode -eq 0 -or $fastPending) -and $null -ne $stillRunning -and
          $stillRunning.browserId -ceq $fastState.browserId) {
        if($FromManager){Enter-DreamSkinManagerCommit;Assert-DreamSkinManagerDeadline}
        Write-DreamSkinVerifyLog -Path (Join-Path $StateRoot 'verify.log') -Output $fastVerify.Output
        if ($fastPending -or $fastState.renderingPending) {
          $fastState | Add-Member -NotePropertyName renderingPending -NotePropertyValue ([bool]$fastPending) -Force
          Write-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -State $fastState
        }
        $fastOutcome = if($fastPending){'pending'}else{'success'}
        Write-Host ('Existing connection check: ' + $fastOutcome + '. Existing services were preserved.')
        $fastCategory = if($fastSignIn){'sign-in-required'}else{'none'}
        if($ResultToken){Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome $fastOutcome -Category $fastCategory -AppearanceRecovery retained}
        Write-DreamSkinRecoveryIntent -StateRoot $StateRoot -State $fastState
        Start-DreamSkinInstanceMonitor -StateRoot $StateRoot
        exit 0
      }
    }
    Write-Host 'Existing session needs recovery; running the full startup checks...'
  }
  $language = Resolve-DreamSkinLanguage -StateRoot $StateRoot
  $themePaths = Get-DreamSkinThemePaths -StateRoot $StateRoot
  Ensure-DreamSkinManagedDirectory -Path $themePaths.Root -Root $themePaths.Root
  if (-not $ProfilePathExplicit) {
    # Chromium 136+ ignores remote-debugging switches for its default data
    # directory. Keep Dream Skin on a separate persistent profile so current
    # Codex builds can expose CDP without weakening or modifying the official
    # profile. A caller-provided path remains an explicit advanced override.
    $ProfilePath = [System.IO.Path]::GetFullPath((Join-Path $StateRoot 'cdp-profile'))
    Ensure-DreamSkinManagedDirectory -Path $ProfilePath -Root $StateRoot
  }
  $StatePath = Join-Path $StateRoot 'state.json'
  $StdoutPath = Join-Path $StateRoot 'injector.log'
  $StderrPath = Join-Path $StateRoot 'injector-error.log'
  $VerifyPath = Join-Path $StateRoot 'verify.log'
  $videoPaths = Get-DreamSkinVideoPaths -StateRoot $StateRoot
  if(!$FromManager){$themePaths = Initialize-DreamSkinThemeStore -SkillRoot (Split-Path -Parent $PSScriptRoot) -StateRoot $StateRoot}
  $pauseWasSet = Test-DreamSkinPaused -StateRoot $StateRoot
  if ($RequireUnpaused -and $pauseWasSet) {
    $startFailureCategory = 'superseded'
    throw 'A newer pause request superseded this theme apply before renderer verification.'
  }

  $previousState = Read-DreamSkinState -Path $StatePath
  if (-not $PortExplicit -and $null -ne $previousState -and $previousState.port) {
    $savedPort = [int]$previousState.port
    Assert-DreamSkinPort -Port $savedPort
    $Port = $savedPort
  }
  if ($openingManaged.Count -eq 1) { $Port = $openingManaged[0].Port }
  $savedPathCandidate = Get-DreamSkinCodexStatePathCandidate -State $previousState
  $savedCodex = Get-DreamSkinCodexInstallFromState -State $previousState -PreferredInstall $currentCodex
  $candidateMatchesCurrent = [bool]($null -ne $savedPathCandidate -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.PackageRoot -Right $currentCodex.PackageRoot) -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.Executable -Right $currentCodex.Executable))
  if ($null -ne $savedPathCandidate -and $null -eq $savedCodex -and -not $candidateMatchesCurrent) {
    $unverifiedSavedRunning = @(Get-DreamSkinCodexProcesses -Codex $savedPathCandidate).Count -gt 0
    $unverifiedSavedOwnsPort = Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedPathCandidate
    if ($unverifiedSavedRunning -or $unverifiedSavedOwnsPort) {
      throw (New-DreamSkinStartException -Category 'codex-close-failed' -Message 'The saved Codex path is still active but no longer matches a registered OpenAI.Codex package. Close it manually; state was preserved.')
    }
  }

  # CIM returns a scalar with a null .Count for one process in PowerShell 5.1.
  $currentProcesses = @(Get-DreamSkinCodexProcesses -Codex $currentCodex)
  $currentInstances = Get-DreamSkinCodexInstanceStatus `
    -Processes $currentProcesses -Port $Port -ProfilePath $ProfilePath
  $attachExisting=$false
  # The connection is that of the wallpaper profile. An ordinary Codex can be open beside it.
  $attachOwn=$false
  $existingEndpoint=$null
  $applyConnection=$null
  if(-not $RestartExisting){
    # Codex shows its first page 8 s or more after it started. A window opened a
    # moment ago gets that time instead of the offer to restart it. An older one
    # without an endpoint does not.
    $born = if ($openingManaged.Count -eq 1) { $openingManaged[0].Process.CreationDate }
    $starting = $born -is [datetime] -and ((Get-Date) - $born).TotalSeconds -lt 60
    $endpointWait = if ($WindowOpened -or $LaunchGuard -or $starting) { 45000 } else { 4000 }
    $existingEndpoint=Wait-DreamSkinExistingEndpoint -Codex $currentCodex -Processes $currentProcesses -PreferredPort $Port -RequirePreferred:$PortExplicit -WaitMilliseconds $endpointWait
    if($null -ne $existingEndpoint){
      $attachOwn=@($currentInstances.Managed).Count -eq 1 -and $existingEndpoint.Port -eq $Port
      # Applying a wallpaper must not reopen a window the user just closed.
      if ($attachOwn -and $ResultToken -and !$ConnectionOnly) {
        $applyConnection = @{
          Codex = $currentCodex; Port = $Port
          ProcessId = $currentInstances.Managed[0].ProcessId; BrowserId = $existingEndpoint.Identity.BrowserId
        }
      }
      $Port=$existingEndpoint.Port
      $attachExisting= -not ($currentInstances.IsExclusive -and $currentInstances.Managed.Count -eq 1)
      Write-Host "Verified existing Codex connection on port $Port; preserving its process and profile."
    }
  }
  $closedExistingCodex = $false
  if ($AutomaticConnection -and !$attachExisting -and !$currentInstances.IsExclusive -and @($currentInstances.Managed).Count) {
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category restart-required -AppearanceRecovery retained
    exit 0
  }
  $coexistenceAction = if($attachExisting){'continue'}else{ Resolve-DreamSkinCodexCoexistenceAction `
    -Status $currentInstances -RestartExisting:$RestartExisting -PromptRestart:$PromptRestart `
    -Message (Get-DreamSkinText -Key 'MultipleInstancesPrompt' -Language $language)
  }
  if ($coexistenceAction -ceq 'cancel') {
    Write-Host (Get-DreamSkinText -Key 'LaunchCancelled' -Language $language)
    if ($ResultToken) {
      Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category cancelled -AppearanceRecovery retained
    }
    exit 0
  }
  if ($coexistenceAction -ceq 'restart') {
    Stop-DreamSkinCodexForRestart -Target $currentCodex -Processes @($currentProcesses)
    $currentProcesses = @()
    $closedExistingCodex = $true
  }
  $codexToStop = $currentCodex
  $cdpIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $currentCodex
  # A free port cannot belong to an older Store registration. The final
  # pre-launch port and identity checks still run immediately before use.
  if ($null -eq $cdpIdentity -and -not (Test-DreamSkinPortAvailable -Port $Port)) {
    # After a Store auto-update the running (older) package still owns the
    # verified endpoint while Get-DreamSkinCodexInstall already resolves to
    # the new one.  Adopt the running install instead of restarting it.
    $runningRegistered = Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $Port
    if ($null -ne $runningRegistered) {
      $cdpIdentity = $runningRegistered.Identity
      $codex = $runningRegistered.Codex
      $codexToStop = $runningRegistered.Codex
    }
  }
  $savedIsDifferent = [bool]($null -ne $savedCodex -and
    -not (Test-DreamSkinPathEqual -Left $savedCodex.Executable -Right $currentCodex.Executable))
  if ($savedIsDifferent) {
    $savedProcesses = @(Get-DreamSkinCodexProcesses -Codex $savedCodex)
    $savedOwnsPort = Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedCodex
    if ($currentProcesses.Count -gt 0 -and ($savedProcesses.Count -gt 0 -or $savedOwnsPort)) {
      throw (New-DreamSkinStartException -Category 'codex-close-failed' -Message 'Multiple registered Codex package versions are active. Close them manually before starting Dream Skin.')
    }
    if ($savedProcesses.Count -gt 0 -or $savedOwnsPort) {
      if ($savedOwnsPort -and $savedProcesses.Count -eq 0) {
        throw (New-DreamSkinStartException -Category 'codex-close-failed' -Message 'The saved Codex listener is active but its process cannot be managed safely; state was preserved.')
      }
      $savedIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $savedCodex
      if ($null -ne $savedIdentity) {
        $codex = $savedCodex
        $codexToStop = $savedCodex
        $cdpIdentity = $savedIdentity
        Write-Warning 'Reapplying Dream Skin to the still-running registered Codex version; the current Store version will be used after that app exits.'
      } else {
        $codexToStop = $savedCodex
        $currentProcesses = $savedProcesses
      }
    }
  }
  $pendingAppearanceTransaction = Test-DreamSkinPendingAppearanceTransaction `
    -BackupPath $BackupPath
  if ($pendingAppearanceTransaction -and $attachExisting){throw '有待恢复的外观事务，已保留第三方启动的 Codex，请先恢复外观后重试。'}
  if ($pendingAppearanceTransaction) {
    # A previous process ended before it could commit or recover appearance.
    # Do not reuse its live session: the locked restart path closes Codex first,
    # then the pending appearance transaction is recovered before relaunch.
    $appearanceRecovery = 'blocked'
    $applyConnection = $null
    $cdpIdentity = $null
  }
  # A managed process can exist before its first page exposes CDP. Give that
  # startup a bounded chance to finish before offering a disruptive restart.
  if($null -eq $cdpIdentity -and -not $pendingAppearanceTransaction -and
     @($currentInstances.Managed).Count -gt 0 -and $currentInstances.IsExclusive){
    $endpointDeadline=[datetime]::UtcNow.AddSeconds(4)
    do {
      Start-Sleep -Milliseconds 200
      $cdpIdentity=Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
    } while($null -eq $cdpIdentity -and [datetime]::UtcNow -lt $endpointDeadline)
  }
  $debugReady = $null -ne $cdpIdentity
  if ($debugReady -and $existingEndpoint -and $existingEndpoint.Identity.BrowserId -cne $cdpIdentity.BrowserId) {
    throw (New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message 'Codex 刚刚重新打开过，已保留窗口；请重试。')
  }
  $codexProcesses = @(if (Test-DreamSkinPathEqual -Left $codexToStop.Executable -Right $currentCodex.Executable) {
    $currentProcesses
  } else {
    Get-DreamSkinCodexProcesses -Codex $codexToStop
  })
  if($attachExisting -and -not $debugReady){
    throw (New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message '现有 Codex 连接暂时不可用，已保留窗口；请稍后重试。')
  }
  if (-not $debugReady -and $codexProcesses.Count -gt 0) {
    Write-Host ('Restart check: ' + ([pscustomobject]@{
      time = (Get-Date).ToString('o'); port = $Port; pendingAppearance = $pendingAppearanceTransaction
      mainProcessCount = @(Get-DreamSkinCodexMainProcesses -Processes $codexProcesses).Count
    } | ConvertTo-Json -Depth 4 -Compress))
    if ($AutomaticConnection) {
      # The user opened the library. Leave a live session where it is. Clicking
      # Connect or Apply later gets a fresh identity check and explicit consent.
      Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category restart-required -AppearanceRecovery retained
      exit 0
    }
    $restartAuthorized = [bool]$RestartExisting
    if (-not $restartAuthorized -and $PromptRestart) {
      $restartAuthorized = Confirm-DreamSkinRestart -Message `
        (Get-DreamSkinText -Key 'RestartPrompt' -Language $language)
      if (-not $restartAuthorized) {
        Write-Host (Get-DreamSkinText -Key 'LaunchCancelled' -Language $language)
        if ($ResultToken) {
          Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category cancelled -AppearanceRecovery retained
        }
        exit 0
      }
    }
    if (-not $restartAuthorized) {
      throw 'Codex is open without a verified Dream Skin CDP endpoint. Close it first or explicitly use -RestartExisting.'
    }
    Stop-DreamSkinCodexForRestart -Target $codexToStop -Processes @($codexProcesses)
    $closedExistingCodex = $true
    $codex = $currentCodex
  }

  $launchedWithCdp = $false
  if($FromManager){
    Initialize-DreamSkinManagerSession
    Write-Host '@apply:connect'
  }
  $debugLaunchAttempted = $false
  $debugLaunch = $null
  $debugLaunchBaselineProcessIds = @()
  # Set by the verify loop when the renderer reports a visible, structurally
  # complete skin even though verification did not pass overall.
  $skinLooksRendered = $false
  try {
    if ($pendingAppearanceTransaction) {
      $startFailureCategory = 'state-reconciliation-failed'
      try {
        $pendingRecovery = Resolve-DreamSkinPendingAppearanceTransaction `
          -ConfigPath $ConfigPath -BackupPath $BackupPath
        if ($null -ne $pendingRecovery -and
          ($pendingRecovery.ConflictedKeys.Count -gt 0 -or
            "$($pendingRecovery.MarkerStatus)" -ceq 'conflict-preserved')) {
          Write-Warning 'Interrupted appearance recovery preserved newer user changes.'
        }
        $pendingAppearanceTransaction = $false
      } catch {
        $appearanceRecovery = 'blocked'
        throw 'Interrupted startup appearance could not be recovered safely; config was preserved.'
      }
    }
    if ($null -eq (Wait-DreamSkinKnownEndpoint -Port $Port -Codex $codex -BrowserId "$($cdpIdentity.BrowserId)" -WaitMilliseconds $(if ($debugReady) { 4000 } else { 0 }))) {
      # A busy, previously verified browser may still own this port. Starting again can open the ordinary profile.
      if($attachExisting -or $WindowOpened -or ($debugReady -and !(Test-DreamSkinPortAvailable -Port $Port))){
        throw (New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message '现有 Codex 连接已关闭，已保留窗口；请稍后重试。')
      }
      # Backgrounds are session-only; never rewrite the user's global theme,
      # fonts, model, account or plugin configuration during startup.
      $startFailureCategory = 'port-unavailable'
      # Each new connected instance gets an unpredictable free loopback port
      # instead of the well-known 9345 (fewer conflicts, harder to guess).
      if (-not $PortExplicit) { $Port = Select-DreamSkinRandomPort }
      elseif (-not (Test-DreamSkinPortAvailable -Port $Port)) {
        throw "Port $Port is already occupied by an unverified listener. Choose another port."
      }
      $arguments = @('--remote-debugging-address=127.0.0.1', "--remote-debugging-port=$Port")
      if ($ProfilePathExplicit) {
        New-Item -ItemType Directory -Force -Path $ProfilePath | Out-Null
      }
      $arguments += "--user-data-dir=$ProfilePath"
      $arguments += $forwardArguments
      if($FromManager){Assert-DreamSkinManagerDeadline}
      $debugLaunchAttempted = $true
      $debugLaunchBaselineProcessIds = @(
        Get-DreamSkinCodexProcesses -Codex $codex | ForEach-Object { [int]$_.ProcessId }
      )
      $startFailureCategory = 'cdp-launch-failed'
      $debugLaunch = Start-DreamSkinCodexForDebugging -Codex $codex -Arguments $arguments `
        -Port $Port -PreserveProcessIds $debugLaunchBaselineProcessIds -InteractiveRetry:(!$LaunchGuard -and !$AutomaticConnection)
      $launchedWithCdp = $true
      Write-DreamSkinActivationNote -StateRoot $StateRoot -Launch $debugLaunch -Executable $codex.Executable
      if ($debugLaunch.Strategy -eq 'direct-store-executable') {
        Write-Warning 'Codex package activation did not preserve the CDP arguments; using the validated Store executable fallback for this session.'
      }
    } elseif((-not $attachExisting -or ($attachOwn -and $FromShortcut)) -and -not $WindowOpened -and -not $AutomaticConnection) {
      # Opening the manager must not bring Codex in front of it.
      # Closing the window can leave the verified CDP process alive. Reuse its
      # profile so the main window is shown again. Whoever clicked the icon
      # means this window, whatever else is open.
      Write-Host 'Opening the existing Earth background window...'
      # A click is about nothing but the window. A wallpaper can also be applied when it is on the screen already.
      try { Show-DreamSkinWallpaperWindow $StateRoot $codex $Port $ProfilePath $forwardArguments }
      catch { if ($FromShortcut) { throw }; Write-Warning "Codex did not take the request for its window: $($_.Exception.Message)" }
    }

    $startFailureCategory = 'cdp-endpoint-unavailable'
    $reusedBrowserId = if (!$launchedWithCdp) { $cdpIdentity.BrowserId }
    $deadline = (Get-Date).AddSeconds(45)
    $cdpIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
    while ($null -eq $cdpIdentity) {
      if($FromManager){Assert-DreamSkinManagerDeadline}
      $argumentStatus = Get-DreamSkinCodexDebugArgumentStatus `
        -Processes @(Get-DreamSkinCodexProcesses -Codex $codex) -Port $Port
      if ($argumentStatus -eq 'protocol-redirected') {
        throw "Codex $($codex.Version) converted the CDP argument into a codex:// navigation path instead of opening a debugging endpoint."
      }
      if ((Get-Date) -ge $deadline) {
        if ($null -ne $debugLaunch -and $debugLaunch.Strategy -eq 'direct-store-executable') {
          throw "The validated direct Store executable fallback did not expose a verified loopback CDP endpoint on port $Port within 45 seconds. Codex $($codex.Version) may disable CDP in this production runtime; no protected app files or permissions were changed."
        }
        throw "Codex did not expose a verified loopback CDP endpoint on port $Port within 45 seconds."
      }
      Start-Sleep -Milliseconds 400
      $cdpIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
    }
    if ($reusedBrowserId -and $reusedBrowserId -cne $cdpIdentity.BrowserId) {
      throw (New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message 'Codex 刚刚重新打开过，已保留窗口；请重试。')
    }
  } catch {
    $launchError = $_
    $failedLaunchClosed = $true
    if ($launchError.Exception.Data['DreamSkinKeepWindow']) {
      $failedLaunchClosed = @(Get-DreamSkinCodexProcesses -Codex $codex).Count -eq 0
    } elseif ($debugLaunchAttempted) {
      try {
        Request-DreamSkinRollbackClose -Preserve $debugLaunchBaselineProcessIds
      } catch {
        $failedLaunchClosed = $false
        Write-Warning 'Launch rollback could not fully close the failed CDP session.'
      }
    }
    if ($null -ne $appearanceTransaction) {
      if ($failedLaunchClosed) {
        $appearanceRecovery = Invoke-DreamSkinStartupAppearanceRecovery `
          -Transaction $appearanceTransaction -ConfigPath $ConfigPath -BackupPath $BackupPath
      } else {
        $appearanceRecovery = 'blocked'
        Write-Warning 'Startup appearance recovery was blocked because the failed Codex process could not be confirmed closed.'
      }
    }
    if (($closedExistingCodex -or $debugLaunchAttempted) -and $failedLaunchClosed) {
      if ($debugLaunchAttempted) {
        Write-Warning 'Dream Skin launch failed; reopening Codex without a debugging port.'
      }
      try { $null = Start-DreamSkinCodex -Codex $codex } catch {
        Write-Warning 'Launch rollback could not reopen Codex automatically.'
      }
    }
    throw $launchError
  }

  Write-Host 'Preparing the background and checking playback...'
  if ($ResultToken -and -not $ConnectionOnly) { Write-Host '@apply:prepare' }
  $startFailureCategory = 'state-reconciliation-failed'
  $pauseCleared = $false
  try {
    # After an upgrade the monitor can own this endpoint instead of state.json's
    # dead primary. It cannot reconcile while we hold the operation lock.
    Remove-DreamSkinOrphanWatchers -StateRoot $StateRoot -TargetPort $Port -TargetBrowserId $cdpIdentity.BrowserId
    $recordedBrowserChanged = $null -ne $previousState -and $previousState.browserId -and
      $null -ne $cdpIdentity -and "$($previousState.browserId)" -cne "$($cdpIdentity.BrowserId)"
    if ($recordedBrowserChanged) {
      $staleStatePath = Archive-DreamSkinStateFile -Path $StatePath
      Write-Warning "Archived state from a closed Codex browser at $staleStatePath"
      if ((Get-DreamSkinProcessStartedAt -ProcessId ([int]$previousState.injectorPid)) -ceq "$($previousState.injectorStartedAt)") {
        $null = Stop-DreamSkinRecordedInjector -State $previousState
      }
      if ($previousState.videoPid -and
        (Get-DreamSkinProcessStartedAt -ProcessId ([int]$previousState.videoPid)) -ceq "$($previousState.videoStartedAt)") {
        $null = Stop-DreamSkinRecordedVideo -State $previousState
      }
    } else {
      $recordedInjectorStopped = Stop-DreamSkinRecordedInjector -State $previousState
      if (-not $recordedInjectorStopped) {
        $staleStatePath = Archive-DreamSkinStateFile -Path $StatePath
        Write-Warning "Archived stale Dream Skin state at $staleStatePath"
      }
      $null = Stop-DreamSkinRecordedVideo -State $previousState
    }
    # Keep a paused, already-running watcher paused until all state checks and
    # restart consent have succeeded. A cancelled prompt stays side-effect free.
    Set-DreamSkinPaused -Paused $false -StateRoot $StateRoot | Out-Null
    $pauseCleared = $true
  } catch {
    if ($launchedWithCdp) {
      $stateRollbackClosed = $false
      try {
        Request-DreamSkinRollbackClose
        $stateRollbackClosed = $true
      } catch {
        $stateRollbackClosed = $false
      }
      if ($stateRollbackClosed) {
        $appearanceRecovery = Invoke-DreamSkinStartupAppearanceRecovery `
          -Transaction $appearanceTransaction -ConfigPath $ConfigPath -BackupPath $BackupPath
        try { $null = Start-DreamSkinCodex -Codex $codex } catch {
          Write-Warning 'State validation rollback could not reopen Codex automatically.'
        }
      } else {
        if ($null -ne $appearanceTransaction) { $appearanceRecovery = 'blocked' }
        Write-Warning 'State validation rollback could not fully close Codex; close Codex to ensure its CDP port is closed.'
      }
    }
    if ($pauseWasSet) {
      try { Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot | Out-Null } catch {
        Write-Warning 'State validation rollback could not restore the existing paused state.'
      }
    }
    throw
  }

  if ($ForegroundInjector -and (Test-Path -LiteralPath $videoPaths.Config -PathType Leaf)) {
    throw 'Dynamic video does not support the diagnostic foreground injector mode.'
  }

  if ($ForegroundInjector) {
    $startFailureCategory = 'injector-start-failed'
    $foregroundStopwatch = $null
    $foregroundSuperseded = $true
    $foregroundLockReleased = $false
    $foregroundBaselinePause = $null
    $foregroundBaselineFingerprint = $null
    try {
      Remove-Item -LiteralPath $StatePath -Force -ErrorAction SilentlyContinue
      $foregroundBaselinePause = [bool](Test-DreamSkinPaused -StateRoot $StateRoot)
      $foregroundBaselineFingerprint = Get-DreamSkinThemeRuntimeContentFingerprint `
        -ThemeDirectory $themePaths.Active
      if ($null -ne $appearanceTransaction) {
        Complete-DreamSkinAppearanceTransaction `
          -BackupPath $BackupPath -Transaction $appearanceTransaction
      }
      Exit-DreamSkinOperationLock -Mutex $operationLock
      $operationLock = $null
      $foregroundLockReleased = $true
      $foregroundStopwatch = [System.Diagnostics.Stopwatch]::StartNew()
      & $node.Path $Injector --watch --port $Port --browser-id $cdpIdentity.BrowserId `
        --theme-dir $themePaths.Active --pause-file $themePaths.PauseFile
      $foregroundExitCode = $LASTEXITCODE
      if ($foregroundExitCode -ne 0) {
        throw "The foreground injector exited during startup (exit code $foregroundExitCode)."
      }
      if ($ResultToken) {
        Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken `
          -Outcome 'success' -Category 'none' -AppearanceRecovery $appearanceRecovery
      }
      exit 0
    } catch {
      $foregroundError = $_
      $foregroundImmediateFailure = $null -eq $foregroundStopwatch -or
        $foregroundStopwatch.Elapsed.TotalSeconds -lt 10
      if (-not $foregroundImmediateFailure) {
        Write-Warning 'The foreground injector ended after its startup window; current Codex and appearance state were preserved.'
        throw $foregroundError
      }
      if ($null -eq $operationLock) {
        try {
          $operationLock = Enter-DreamSkinOperationLock `
            -TimeoutMilliseconds $OperationLockTimeoutMilliseconds
        } catch {
          if ($null -ne $appearanceTransaction) { $appearanceRecovery = 'blocked' }
          Write-Warning 'Foreground startup recovery could not reacquire the operation lock.'
        }
      }
      if ($null -ne $operationLock) {
        if (-not $foregroundLockReleased) {
          $foregroundSuperseded = $false
        } else {
          try {
            $foregroundCurrentPause = [bool](Test-DreamSkinPaused -StateRoot $StateRoot)
            $foregroundCurrentFingerprint = Get-DreamSkinThemeRuntimeContentFingerprint `
              -ThemeDirectory $themePaths.Active
            $foregroundSuperseded = $null -ne (Read-DreamSkinState -Path $StatePath) -or
              $foregroundCurrentPause -ne $foregroundBaselinePause -or
              "$foregroundCurrentFingerprint" -cne "$foregroundBaselineFingerprint"
          } catch {
            $foregroundSuperseded = $true
          }
        }
      }
      if ($launchedWithCdp -and $null -ne $operationLock) {
        $foregroundClosed = $false
        try {
          if (-not $foregroundSuperseded) {
            $foregroundProcesses = @(Get-DreamSkinCodexProcesses -Codex $codex)
            if ($foregroundProcesses.Count -eq 0) {
              $foregroundClosed = $true
            } else {
              $foregroundIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
              if ($null -ne $foregroundIdentity -and
                "$($foregroundIdentity.BrowserId)" -ceq "$($cdpIdentity.BrowserId)") {
                Request-DreamSkinRollbackClose
                $foregroundClosed = $true
              }
            }
          }
        } catch {
          $foregroundClosed = $false
        }
        if ($foregroundClosed) {
          $appearanceRecovery = Invoke-DreamSkinStartupAppearanceRecovery `
            -Transaction $appearanceTransaction -ConfigPath $ConfigPath -BackupPath $BackupPath
          try { $null = Start-DreamSkinCodex -Codex $codex } catch {
            Write-Warning 'Foreground startup recovery could not reopen Codex automatically.'
          }
        } else {
          if ($null -ne $appearanceTransaction) { $appearanceRecovery = 'blocked' }
          if ($foregroundSuperseded) {
            Write-Warning 'Foreground startup recovery was superseded by a newer managed session.'
          } else {
            Write-Warning 'Foreground startup recovery could not confirm that its Codex session was closed.'
          }
        }
      }
      if ($pauseWasSet -and $null -ne $operationLock -and -not $foregroundSuperseded) {
        try { Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot | Out-Null } catch {
          Write-Warning 'Foreground startup rollback could not restore the existing paused state.'
        }
      }
      throw $foregroundError
    }
  }

  $state = $null
  $daemon = $null
  $videoServer = $null
  $startFailureCategory = 'injector-start-failed'
  try {
    $injectorVideoArgs = @()
    if (Test-Path -LiteralPath $videoPaths.Config -PathType Leaf) {
      if ($ResultToken -and -not $ConnectionOnly) { Write-Host '@apply:video' }
      $videoStartArgs = @{
        NodePath = $node.Path
        ServerScript = $videoPaths.Server
        ConfigPath = $videoPaths.Config
        ReadyPath = $videoPaths.Ready
        StdoutPath = $videoPaths.Stdout
        StderrPath = $videoPaths.Stderr
      }
      $videoServer = Start-DreamSkinVideoServer @videoStartArgs
      $injectorVideoArgs = @(
        '--video-state', (ConvertTo-DreamSkinProcessArgument -Value $videoPaths.Ready)
      )
    }
    $injectorArgs = @((ConvertTo-DreamSkinProcessArgument -Value $Injector), '--watch', '--port', "$Port",
      '--browser-id', $cdpIdentity.BrowserId, '--theme-dir',
      (ConvertTo-DreamSkinProcessArgument -Value $themePaths.Active), '--pause-file',
      (ConvertTo-DreamSkinProcessArgument -Value $themePaths.PauseFile))
    $injectorArgs += $injectorVideoArgs
    $daemon = Start-Process -FilePath $node.Path -ArgumentList $injectorArgs -WindowStyle Hidden -PassThru `
      -RedirectStandardOutput $StdoutPath -RedirectStandardError $StderrPath
    Start-Sleep -Milliseconds 500
    if ($daemon.HasExited) { throw "The injector exited during startup. See $StderrPath" }

    if ($ResultToken -and -not $ConnectionOnly) {
      if ($videoServer) { Write-Host "@apply:watch:$($daemon.Id)" }
      else { Write-Host '@apply:verify' }
    }
    $sessionVideo = if ($null -ne $videoServer) {
      [pscustomobject]@{ videoPid = $videoServer.Process.Id; videoStartedAt = $videoServer.StartedAt
        videoScript = $videoServer.ServerScript; videoReadyPath = $videoPaths.Ready }
    }
    $state = New-DreamSkinSessionState -StateRoot $StateRoot -Codex $codex -Port $Port -BrowserId $cdpIdentity.BrowserId `
      -InjectorId $daemon.Id -InjectorPath $Injector -NodePath $node.Path -NodeVersion $node.Version `
      -ProfilePath $ProfilePath -ThemeDirectory $themePaths.Active -PauseFile $themePaths.PauseFile `
      -AttachedExisting ([bool]$attachExisting) -Video $sessionVideo
    Write-DreamSkinState -Path $StatePath -State $state

    $startFailureCategory = 'renderer-verification-failed'
    # The one-shot verify races Codex's first paint: on a slow machine the
    # shell markers are not rendered yet when the daemon has barely started,
    # and a single early miss used to tear the whole startup down.  The
    # watcher keeps applying in the background, so retry until a deadline.
    $verifyDeadline = (Get-Date).AddSeconds(90)
    $videoLimit = $verifyDeadline.AddSeconds(90)
    $lastTransfer = 0
    $verifyDelayMs = 500
    $forceInjectedAfterVerifyFailure = $false
    while ($true) {
      if($FromManager){Assert-DreamSkinManagerDeadline}
      $probeMs = 30000
      if ($verifyDeadline) {
        $probeMs = [int][Math]::Max(250.0, [Math]::Min(30000.0, ($verifyDeadline - (Get-Date)).TotalMilliseconds))
      }
      $verifyArguments = @(
        $Injector, '--verify', '--port', "$Port",
        '--browser-id', $cdpIdentity.BrowserId, '--theme-dir', $themePaths.Active,
        '--timeout-ms', "$probeMs"
      )
      $verifyArguments += $injectorVideoArgs
      $verify = Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList $verifyArguments
      Write-DreamSkinVerifyLog -Path $VerifyPath -Output $verify.Output
      if ($daemon.HasExited) { throw "The injector exited during startup. See $StderrPath" }
      if ($verify.ExitCode -eq 0) { break }
      if ((-not $ResultToken -or $ConnectionOnly) -and (Test-DreamSkinPendingVerificationOutput -Output $verify.Output)) {
        $startupPending = $true
        Write-Host 'Wallpaper prepared in a hidden window; keeping recovery active until the window becomes visible.'
        break
      }
      if (-not $ResultToken -and (Test-DreamSkinOverlayPendingVerificationOutput -Output $verify.Output)) {
        $startupPending = $true
        Write-Host 'Wallpaper installed under a Codex dialog; keeping the session until the dialog closes.'
        break
      }
      Write-Host ('Verification failed at ' + (Get-Date).ToString('o') + ': ' + ($verify.Output -join "`r`n"))
      # A verify can fail while the theme is demonstrably on screen: the
      # renderer reports the document visible, the viewport sized and the shell
      # structure present, and only the native-window probe -- which some Codex
      # builds never resolve -- comes back false.  Killing Codex in that state
      # destroys a working skin the user is looking at, so remember it and let
      # the rollback below leave the app alone (#267).
      if (Test-DreamSkinRenderedVerificationOutput -Output $verify.Output) {
        # Latch positive evidence. A later transient or malformed probe must not
        # erase proof that a complete skin was already visible on screen.
        $skinLooksRendered = $true
      }
      $signInPending = Test-DreamSkinSignInVerificationOutput -Output $verify.Output
      if (-not $forceInjectedAfterVerifyFailure) {
        $forceInjectedAfterVerifyFailure = $true
        # Never pull a window forward that opened by itself a while ago.
        if (-not $WindowOpened -and -not $LaunchGuard -and -not $AutomaticConnection -and
            (!$applyConnection -or (Test-DreamSkinWindowConnection @applyConnection))) {
          $cameForward = $false
          try { $cameForward = Invoke-DreamSkinCodexWindowActivation -Codex $codex -Port $Port } catch {}
          # Activation may show a pet or fail as Codex exits. Only a click should reopen it.
          if ($attachOwn -and (-not $cameForward -or (Test-DreamSkinHiddenVerificationOutput -Output $verify.Output)) -and
              (!$applyConnection -or (Test-DreamSkinWindowConnection @applyConnection))) {
            try { Show-DreamSkinWallpaperWindow $StateRoot $codex $Port $ProfilePath } catch {}
          }
        }
        # The video watcher retries failed transfers itself. A concurrent
        # --once replaces the live renderer and discards all received chunks.
        if (-not $injectorVideoArgs -and -not $signInPending) {
          $onceArguments = @(
            $Injector, '--once', '--port', "$Port",
            '--browser-id', $cdpIdentity.BrowserId, '--theme-dir', $themePaths.Active,
            '--timeout-ms', '15000', '--silent-ui'
          )
          $once = Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList $onceArguments
          Write-DreamSkinVerifyLog -Path $VerifyPath -Output ($verify.Output + $once.Output)
          if ($daemon.HasExited) { throw "The injector exited during startup. See $StderrPath" }
          if (Test-DreamSkinRenderedVerificationOutput -Output $once.Output) {
            $skinLooksRendered = $true
          }
          if ($once.ExitCode -eq 0) { break }
        }
      }
      if ($daemon.HasExited) { throw "The injector exited during startup. See $StderrPath" }
      if ($signInPending) {
        # Signing in takes as long as it takes, and closing this window would interrupt it. The watcher
        # stays and shows the wallpaper in the main window that follows.
        $startupPending = $true
        Write-Host 'Codex waits for somebody to sign in; the wallpaper follows in its main window.'
        break
      }
      # Keep a progressing transfer alive, never a frozen one. A progress
      # report can extend the wait but can never replace playback verification.
      if ($videoServer -and $verifyDeadline -lt $videoLimit) {
        $sample = Read-DreamSkinVideoProgress $StdoutPath $daemon.Id
        if ($sample -and $sample.Phase -ne 'attached') {
          $transfer = $sample.Percent
          if ($sample.Phase -eq 'upload') { $transfer += 100 }
          if ($transfer -gt $lastTransfer) {
            $lastTransfer = $transfer
            $grace = (Get-Date).AddSeconds(45)
            if ($grace -gt $videoLimit) { $grace = $videoLimit }
            if ($grace -gt $verifyDeadline) { $verifyDeadline = $grace }
          }
        }
      }
      if ((Get-Date) -ge $verifyDeadline) { throw "Dream Skin verification failed. See $VerifyPath" }
      $remainingVerifyMs = [Math]::Max(0,[Math]::Floor(($verifyDeadline-(Get-Date)).TotalMilliseconds))
      $waitVerifyMs = [int][Math]::Min($remainingVerifyMs,$verifyDelayMs)
      if($waitVerifyMs -gt 0){Start-Sleep -Milliseconds $waitVerifyMs}
      if((Get-Date) -ge $verifyDeadline){throw "Dream Skin verification failed. See $VerifyPath"}
      $verifyDelayMs = [Math]::Min(3000,$verifyDelayMs*2)
    }
    if ($null -ne $appearanceTransaction) {
      Complete-DreamSkinAppearanceTransaction `
        -BackupPath $BackupPath -Transaction $appearanceTransaction
    }
  } catch {
    $startupError = $_
    if ($null -ne $videoServer -and -not $videoServer.Process.HasExited) {
      Stop-Process -InputObject $videoServer.Process -Force -ErrorAction SilentlyContinue
      [void]$videoServer.Process.WaitForExit(15000)
      Remove-Item -LiteralPath $videoPaths.Ready -Force -ErrorAction SilentlyContinue
    }
    # We own the daemon Process object, so stop it directly: the object is
    # immune to PID reuse, and identity re-validation cannot spuriously
    # refuse.  Slow machines also need more than a moment for teardown; a
    # premature "did not stop" here is what used to leave duelling watchers.
    $injectorStopped = $true
    if ($null -ne $daemon) {
      if (-not $daemon.HasExited) {
        try {
          Stop-Process -InputObject $daemon -Force -ErrorAction Stop
        } catch {
          Write-Warning 'The newly created injector could not be signalled during startup rollback.'
        }
      }
      [void]$daemon.WaitForExit(15000)
      $injectorStopped = $daemon.HasExited
      if (-not $injectorStopped) {
        Write-Warning "The rollback injector has not exited yet: PID $($daemon.Id). State was preserved so the next start can reconcile it."
      }
    }
    if ($injectorStopped -and -not $launchedWithCdp -and -not $skinLooksRendered) {
      try {
        $rollbackIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
        if ($null -ne $rollbackIdentity -and $rollbackIdentity.BrowserId -ceq $cdpIdentity.BrowserId) {
          $removal = Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList @(
            $Injector, '--remove', '--port', "$Port",
            '--browser-id', $cdpIdentity.BrowserId, '--timeout-ms', '5000') -DiscardStderr
          if ($removal.ExitCode -ne 0) { throw 'Injector removal returned a failure status.' }
        }
      } catch {
        Write-Warning 'Startup rollback could not remove the partially applied live skin; reload or close Codex to clear it.'
      }
    }
    if ($injectorStopped) { Remove-Item -LiteralPath $StatePath -Force -ErrorAction SilentlyContinue }
    # A start requested by the launch guard replaced a window the user may be
    # using by now; never close it on a failed check. The monitor keeps
    # maintaining the wallpaper through the recovery intent.
    if ($LaunchGuard -or $WindowOpened) { $skinLooksRendered = $true }
    if ($launchedWithCdp -and -not $skinLooksRendered) {
      $rendererRollbackClosed = $false
      try {
        Request-DreamSkinRollbackClose
        $rendererRollbackClosed = $true
      } catch {
        $rendererRollbackClosed = $false
      }
      if ($rendererRollbackClosed) {
        $appearanceRecovery = Invoke-DreamSkinStartupAppearanceRecovery `
          -Transaction $appearanceTransaction -ConfigPath $ConfigPath -BackupPath $BackupPath
        try { $null = Start-DreamSkinCodex -Codex $codex } catch {
          Write-Warning 'Startup rollback could not reopen Codex automatically.'
        }
      } else {
        if ($null -ne $appearanceTransaction) { $appearanceRecovery = 'blocked' }
        Write-Warning 'Startup rollback could not fully close Codex; close Codex to ensure its CDP port is closed.'
      }
    } elseif ($skinLooksRendered -and $ResultToken -and $launchedWithCdp -and
      $null -ne $appearanceTransaction) {
      # One-click apply has a parent theme-file transaction. Leaving the new
      # appearance/session alive would make any parent file rollback produce a
      # mixed theme. Close only the still-matching CDP session, recover this
      # appearance transaction, and reopen ordinary Codex before reporting.
      $renderedRollbackClosed = $false
      try {
        $renderedProcesses = @(Get-DreamSkinCodexProcesses -Codex $codex)
        if ($renderedProcesses.Count -eq 0) {
          $renderedRollbackClosed = $true
        } else {
          $renderedIdentity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $codex
          if ($null -ne $renderedIdentity -and
            "$($renderedIdentity.BrowserId)" -ceq "$($cdpIdentity.BrowserId)") {
            Request-DreamSkinRollbackClose
            $renderedRollbackClosed = $true
          }
        }
      } catch {
        $renderedRollbackClosed = $false
      }
      if ($renderedRollbackClosed) {
        $appearanceRecovery = Invoke-DreamSkinStartupAppearanceRecovery `
          -Transaction $appearanceTransaction -ConfigPath $ConfigPath -BackupPath $BackupPath
        try { $null = Start-DreamSkinCodex -Codex $codex } catch {
          Write-Warning 'Rendered-session rollback could not reopen Codex automatically.'
        }
      } else {
        $appearanceRecovery = 'blocked'
        Write-Warning 'Rendered-session rollback could not confirm the exact Codex session was closed.'
      }
    } elseif ($skinLooksRendered) {
      # The skin is on screen and only an inconclusive probe failed. Force-
      # restarting Codex here would take a working window away from the user
      # and leave them with the stock appearance, which is worse than the
      # unverified state we are in. The injector is already stopped and the
      # state file removed, so nothing claims this session is verified; Codex
      # keeps running with its debug port until the user closes it (#267).
      if ($null -ne $appearanceTransaction) {
        try {
          Complete-DreamSkinAppearanceTransaction `
            -BackupPath $BackupPath -Transaction $appearanceTransaction
          $appearanceRecovery = 'preserved-rendered'
        } catch {
          $appearanceRecovery = 'blocked'
          Write-Warning 'Rendered appearance ownership could not be committed; the pending recovery record was retained.'
        }
      }
      Write-Warning 'Dream Skin could not verify this session, but the theme is rendered. Codex was left running; close and reopen it to return to the stock appearance.'
    }
    if ($pauseWasSet -and $pauseCleared) {
      try {
        Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot | Out-Null
      } catch {
        Write-Warning 'Startup rollback could not restore the existing paused state.'
      }
    }
    throw $startupError
  }

  if ($startupPending) {
    $state | Add-Member -NotePropertyName renderingPending -NotePropertyValue $true -Force
    Write-DreamSkinState -Path $StatePath -State $state
  }
  Write-DreamSkinRecoveryIntent -StateRoot $StateRoot -State $state
  Start-DreamSkinInstanceMonitor -StateRoot $StateRoot
  if ($signInPending) { Write-Host 'Wallpaper is waiting for the main window; rendering has not yet been verified.' }
  elseif ($startupPending) { Write-Host 'Wallpaper is waiting for window visibility; rendering has not yet been verified.' }
  else { Write-Host "Codex Dream Skin is active on verified loopback port $Port." }
  if ($ResultToken) {
    $outcome = if($startupPending){'pending'}else{'success'}
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken `
      -Outcome $outcome -Category $(if($signInPending){'sign-in-required'}else{'none'}) -AppearanceRecovery $appearanceRecovery
  }
} catch {
  $startError = $_
  # A failed new session must not strand a previously enabled wallpaper.
  # The monitor only attaches to freshly verified endpoints; it never relaunches Codex.
  try {
    if (Read-DreamSkinRecoveryIntent -StateRoot $StateRoot) {
      Start-DreamSkinInstanceMonitor -StateRoot $StateRoot
    }
  } catch { Write-Warning 'Recovery monitor could not be started; the saved recovery intent was retained.' }
  if ($ResultToken) {
    try {
      $reportedCategory = Get-DreamSkinStartFailureCategory `
        -Exception $startError.Exception -FallbackCategory $startFailureCategory
      if ($script:rollbackClosePending) { $reportedCategory = 'codex-close-failed' }
      Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken `
        -Outcome 'failure' -Category $reportedCategory -AppearanceRecovery $appearanceRecovery
    } catch {
      Write-Warning 'Dream Skin could not write its bounded child-start result.'
    }
  }
  throw $startError
} finally {
  if ($script:DreamSkinDeadlineSignal) { $script:DreamSkinDeadlineSignal.Dispose() }
  if ($updateEntryGate) { $updateEntryGate.Dispose() }
  if ($null -ne $operationLock) { Exit-DreamSkinOperationLock -Mutex $operationLock }
}

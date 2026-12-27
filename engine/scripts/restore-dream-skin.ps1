[CmdletBinding()]
param(
  [int]$Port = 9345,
  [switch]$RestoreBaseTheme,
  [switch]$RecoverConfigBackup,
  [switch]$PromptRestart,
  [switch]$FromManager,
  [switch]$ForceRestart,
  [switch]$NoRelaunch,
  [ValidatePattern('^[a-f0-9]{32}$')][string]$ResultToken
)

$ErrorActionPreference = 'Stop'
$PortExplicit = $PSBoundParameters.ContainsKey('Port')
. (Join-Path $PSScriptRoot 'common-windows.ps1')
. (Join-Path $PSScriptRoot 'theme-windows.ps1')
. (Join-Path $PSScriptRoot 'localization-windows.ps1')
. (Join-Path $PSScriptRoot 'video-windows.ps1')
. (Join-Path $PSScriptRoot 'multi-instance.ps1')

function Test-DreamSkinNativeReopen {
  param($Codex,[int]$Port,[int[]]$Preserve)
  # Package activation can throw even though Windows is still creating the app.
  # Only accept one identifiable, ordinary main process from the registered package.
  for($check=0;$check -lt 4;$check++){
    if($check){Start-Sleep -Milliseconds 200}
    $live=@(Get-DreamSkinCodexProcessesExcept -Codex $Codex -PreserveProcessIds $Preserve)
    if(-not $live.Count){continue}
    $main=@(Get-DreamSkinCodexMainProcesses -Processes $live)
    if($main.Count -eq 1 -and -not [string]::IsNullOrWhiteSpace($main[0].CommandLine) -and
      $main[0].CommandLine -notmatch '(?i)--(?:type|remote-debugging-[\w-]+)(?:[=\s"]|$)' -and
      -not (Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex -PreserveProcessIds $Preserve)){return $true}
    throw 'A Codex process appeared during activation but an ordinary session could not be verified.'
  }
  return $false
}

$StateRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$operationLock = $null
$restoreCategory = 'restore-busy'
$appearance = 'retained'
try {
  $operationLock = Enter-DreamSkinOperationLock
  $restoreCategory = 'restore-inspection-failed'
  if($FromManager){Write-Host '@apply:session'}
  if ($RestoreBaseTheme -and $RecoverConfigBackup) {
    throw 'Choose either -RestoreBaseTheme or -RecoverConfigBackup, not both.'
  }
  Assert-DreamSkinPort -Port $Port

  $language = Resolve-DreamSkinLanguage -StateRoot $StateRoot
  $themePaths = Get-DreamSkinThemePaths -StateRoot $StateRoot
  Ensure-DreamSkinManagedDirectory -Path $themePaths.Root -Root $themePaths.Root
  $StatePath = Join-Path $StateRoot 'state.json'
  $state = Read-DreamSkinState -Path $StatePath
  if(-not $state){$state=Read-DreamSkinRecoveryIntent -StateRoot $StateRoot}
  if (-not $PortExplicit -and $null -ne $state -and $state.port) {
    $Port = [int]$state.port
    Assert-DreamSkinPort -Port $Port
  }

  $currentCodex = $null
  try { $currentCodex = Get-DreamSkinCodexInstall } catch { Write-Warning $_.Exception.Message }
  $savedPathCandidate = Get-DreamSkinCodexStatePathCandidate -State $state
  $savedCodex = Get-DreamSkinCodexInstallFromState -State $state -PreferredInstall $currentCodex
  # Use the same owner table for package checks, process selection and browser verification.
  $listeners = @(if ($null -ne $currentCodex -or $null -ne $state) { Get-DreamSkinWallpaperPortListeners -Port $Port })
  $candidateMatchesCurrent = [bool]($null -ne $savedPathCandidate -and $null -ne $currentCodex -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.PackageRoot -Right $currentCodex.PackageRoot) -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.Executable -Right $currentCodex.Executable))
  if ($null -ne $savedPathCandidate -and $null -eq $savedCodex -and -not $candidateMatchesCurrent) {
    $unverifiedSavedRunning = @(Get-DreamSkinCodexProcesses -Codex $savedPathCandidate).Count -gt 0
    $unverifiedSavedOwnsPort = Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedPathCandidate -Listeners $listeners
    if ($unverifiedSavedRunning -or $unverifiedSavedOwnsPort) {
      throw 'The saved Codex path is still active but no longer matches a registered OpenAI.Codex package. Close it manually; state and configuration were preserved.'
    }
  }
  $savedIsDifferent = [bool]($null -ne $savedCodex -and $null -ne $currentCodex -and
    -not (Test-DreamSkinPathEqual -Left $savedCodex.Executable -Right $currentCodex.Executable))
  $currentRunning = $null -ne $currentCodex -and @(Get-DreamSkinCodexProcesses -Codex $currentCodex).Count -gt 0
  $savedRunning = $null -ne $savedCodex -and @(Get-DreamSkinCodexProcesses -Codex $savedCodex).Count -gt 0
  $savedOwnsPort = $null -ne $savedCodex -and (Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedCodex -Listeners $listeners)
  if ($savedIsDifferent -and $currentRunning -and ($savedRunning -or $savedOwnsPort)) {
    throw 'Multiple Codex package versions are active. Close them manually before restore; state and configuration were preserved.'
  }

  $codex = $currentCodex
  if ($savedRunning -or $savedOwnsPort -or $null -eq $currentCodex) {
    $codex = $savedCodex
    if ($null -ne $codex -and $savedIsDifferent) {
      Write-Warning 'Using the saved Codex package identity to close its older active CDP session.'
    } elseif ($null -ne $codex -and $null -eq $currentCodex) {
      Write-Warning 'Using the saved Codex identity after revalidating it against the registered Store package.'
    }
  }
  $relaunchCodex = if ($null -ne $currentCodex) { $currentCodex } else { $codex }
  $allProcesses = @(if ($null -ne $codex) { Get-DreamSkinCodexProcesses -Codex $codex })
  $sessionPort = if ($PortExplicit -or ($null -ne $state -and $state.port)) { $Port } else { 0 }
  # A stale record can outlive the wallpaper window. Another tool's port is no evidence for this session.
  $ownsRecordedPort = $null -ne $codex -and $state.port -and $sessionPort -eq $state.port -and
    (Test-DreamSkinCodexPortOwner -Port $sessionPort -Codex $codex -Listeners $listeners)
  $restoreProcesses = @(Select-DreamSkinWallpaperProcesses -Processes $allProcesses -StateRoot $StateRoot -SessionPort $sessionPort `
    -Listeners $listeners -AllowSingle:$ownsRecordedPort -AllowUnreadableSingle:($null -ne $state))
  # Only the installed program and the recorded one were looked at so far. No other Codex may be closed in place of
  # the one with the wallpaper, and as long as that is open, nothing is restored.
  $found = @($restoreProcesses | ForEach-Object { [int]$_.ProcessId })
  $wallpaper = @(Get-DreamSkinWallpaperCodex -StateRoot $StateRoot)
  if (@($wallpaper | Where-Object { $found -notcontains [int]$_.ProcessId }).Count) {
    throw 'The Codex with the wallpaper runs from another folder than the installed one. Close it manually; state and configuration were preserved.'
  }
  # The other Codex keeps running. It is not closed, not waited for and not taken for the reopened one.
  $keptIds = @($allProcesses | Where-Object { $restoreProcesses -notcontains $_ } | ForEach-Object { [int]$_.ProcessId })
  $codexRunning = $restoreProcesses.Count -gt 0
  $portOwnedByCodex = $null -ne $codex -and (Test-DreamSkinCodexPortOwner -Port $Port -Codex $codex -PreserveProcessIds $keptIds -Listeners $listeners)
  # Another tool can reuse a saved port after the original browser exits.
  if ($portOwnedByCodex -and !$wallpaper.Count -and $state.browserId -and $sessionPort -eq $state.port) {
    $browser = Get-DreamSkinCdpBrowserIdentity -Port $Port
    if (!$browser -or $browser.BrowserId -cne $state.browserId) {
      throw 'The saved port no longer identifies the original Codex. Close it manually; state was preserved.'
    }
  }
  if ($portOwnedByCodex -and -not $codexRunning) {
    throw 'A Codex-owned listener exists without a manageable Codex process; state was preserved.'
  }
  if ($null -ne $state -and $null -eq $codex -and $listeners.Count) {
    throw "Port $Port is still active, but Codex ownership cannot be verified. State and configuration were preserved."
  }

  $shouldCloseCodex = $codexRunning
  if ($shouldCloseCodex -and $PromptRestart) {
    $restartMessage = if ($keptIds.Count) {
      Get-DreamSkinText -Key 'RestoreCloseBeside' -Language $language
    } elseif ($NoRelaunch) {
      Get-DreamSkinText -Key 'RestoreCloseNoRelaunch' -Language $language
    } else {
      Get-DreamSkinText -Key 'RestoreClose' -Language $language
    }
    if (-not (Confirm-DreamSkinRestart -Message $restartMessage -Purpose $(if($NoRelaunch -or $keptIds.Count){'Close'}else{'Restore'}))) {
      Write-Host (Get-DreamSkinText -Key 'RestoreCancelled' -Language $language)
      if ($ResultToken) {
        Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category cancelled -AppearanceRecovery retained
      }
      exit 0
    }
  }

  $backup = Join-Path $StateRoot 'config.before-dream-skin.toml'
  $config = Join-Path $HOME '.codex\config.toml'
  if ($RecoverConfigBackup) {
    if (-not (Test-Path -LiteralPath $backup)) { throw 'No pre-install config backup is available.' }
    $null = Read-DreamSkinUtf8File -Path $backup
  } elseif ($RestoreBaseTheme) {
    if (-not (Test-Path -LiteralPath $backup)) { throw 'No pre-install config backup is available.' }
    $null = Read-DreamSkinUtf8File -Path $backup
    $null = Read-DreamSkinUtf8File -Path $config
  }

  if($FromManager){Enter-DreamSkinManagerCommit;Write-Host '@apply:restore'}
  try {
    if ($shouldCloseCodex) {
      $restoreCategory = 'restore-close-failed'
      # The prompt was accepted if there was one. It does not end a window that stays open, -ForceRestart does.
      Stop-DreamSkinCodex -Codex $codex -PreserveProcessIds $keptIds -ExpectedProcesses $restoreProcesses `
        -AllowForce:$ForceRestart -AllowForceWhenHidden:$PromptRestart
      if ($portOwnedByCodex -and -not (Wait-DreamSkinPortAvailable -Port $Port -TimeoutSeconds 5)) {
        throw "Port $Port is still listening after Codex closed; state was preserved for inspection."
      }
    }

    if($FromManager){Assert-DreamSkinManagerDeadline}
    $restoreCategory = 'restore-cleanup-failed'
    $appearance = 'blocked'
    Resolve-DreamSkinArchivedHelpers -StateRoot $StateRoot
    $recordedInjectorStopped = Stop-DreamSkinRecordedInjector -State $state
    if (-not $recordedInjectorStopped) {
      $staleStatePath = Archive-DreamSkinStateFile -Path $StatePath
      Write-Warning "Archived stale Dream Skin state at $staleStatePath"
    }
    $null = Stop-DreamSkinRecordedVideo -State $state

    if ($RecoverConfigBackup) {
      $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss-fff') + '-' + [guid]::NewGuid().ToString('N')
      $recoveryBackup = Join-Path $StateRoot "config.before-recovery-$stamp.toml"
      Restore-DreamSkinConfigBackup -ConfigPath $config -BackupPath $backup -RecoveryBackupPath $recoveryBackup
      Write-Host "Recovered the exact pre-install config; previous current config saved at $recoveryBackup"
    } elseif ($RestoreBaseTheme) {
      Restore-DreamSkinBaseTheme -ConfigPath $config -BackupPath $backup
    }
    if ($RecoverConfigBackup -or $RestoreBaseTheme) {
      $archiveStamp = (Get-Date).ToString('yyyyMMdd-HHmmss-fff') + '-' + [guid]::NewGuid().ToString('N')
      $archivePath = Join-Path $StateRoot "config.restored-$archiveStamp.toml"
      Archive-DreamSkinConfigBackup -BackupPath $backup -ArchivePath $archivePath
      Write-Host "Archived the completed pre-install backup at $archivePath"
    }

    # A manager or interactive shortcut restore must keep retained themes
    # inactive even when Windows cannot reopen the app. Commit under the lock.
    if ($ResultToken -or $PromptRestart) {
      $null = Set-DreamSkinPaused -StateRoot $StateRoot -Paused $true
    } else {
      Remove-Item -LiteralPath (Join-Path $StateRoot 'paused') -Force -ErrorAction SilentlyContinue
    }
    for($attempt=0;;$attempt++){
      try{
        Clear-DreamSkinRecoveryIntent -StateRoot $StateRoot
        if(Test-Path -LiteralPath $StatePath){
          Assert-DreamSkinNoReparseComponents -Path $StatePath
          Remove-Item -LiteralPath $StatePath -Force -ErrorAction Stop
        }
        break
      }catch{
        if($attempt -ge 2){throw}
        Start-Sleep -Milliseconds 150
      }
    }
  } catch {
    # Best-effort return of the user's window cannot undo a real cleanup error.
    $restoreError = $_
    if ($shouldCloseCodex -and -not $NoRelaunch -and $null -ne $relaunchCodex) {
      try {
        # When Skydive has opened an ordinary Codex already, this only brings it forward.
        if (-not (Test-DreamSkinCodexStillOpen -Codex $codex -Processes $restoreProcesses) -and
          (Test-Path -LiteralPath $relaunchCodex.Executable -PathType Leaf)) {
          $null = Start-DreamSkinCodex -Codex $relaunchCodex
        }
      } catch { Write-Warning 'Restore failed and Codex could not be reopened automatically.' }
    }
    throw $restoreError
  }

  $appearance = 'restored'
  if ($shouldCloseCodex -and -not $NoRelaunch) {
    $restoreCategory = 'restore-relaunch-failed'
    if ($null -eq $relaunchCodex -or -not (Test-Path -LiteralPath $relaunchCodex.Executable -PathType Leaf)) {
      throw 'Codex cannot be reopened because its current executable is unavailable.'
    }
    # Retry only native activation. Never replay the prompt, close or cleanup.
    for($attempt=1;$attempt -le 2;$attempt++){
      try {
        $null = Start-DreamSkinCodex -Codex $relaunchCodex
        break
      } catch {
        $activationError = $_
        $restoreCategory = 'restore-session-uncertain'
        if(Test-DreamSkinNativeReopen -Codex $relaunchCodex -Port $Port -Preserve $keptIds){break}
        $restoreCategory = 'restore-relaunch-failed'
        if($attempt -eq 2){throw $activationError}
      }
    }
  }

  Write-Host 'Dream Skin restore actions completed; any saved CDP session was closed.'
  if ($ResultToken) {
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome success -Category none -AppearanceRecovery restored
  }
} catch {
  if ($ResultToken) {
    Write-DreamSkinStartResult -StateRoot $StateRoot -Token $ResultToken -Outcome failure -Category $restoreCategory -AppearanceRecovery $appearance
  }
  throw
} finally {
  if ($script:DreamSkinDeadlineSignal) { $script:DreamSkinDeadlineSignal.Dispose() }
  if ($null -ne $operationLock) { Exit-DreamSkinOperationLock -Mutex $operationLock }
}

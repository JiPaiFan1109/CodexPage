[CmdletBinding()]
param(
  [int]$Port = 9345,
  [switch]$RestoreBaseTheme,
  [switch]$RecoverConfigBackup,
  [switch]$PromptRestart,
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

function Test-DreamSkinNativeReopen {
  param($Codex,[int]$Port)
  # Package activation can throw even though Windows is still creating the app.
  # Only accept one identifiable, ordinary main process from the registered package.
  for($check=0;$check -lt 4;$check++){
    if($check){Start-Sleep -Milliseconds 200}
    $live=@(Get-DreamSkinCodexProcesses -Codex $Codex)
    if(-not $live.Count){continue}
    $main=@(Get-DreamSkinCodexMainProcesses -Processes $live)
    if($main.Count -eq 1 -and -not [string]::IsNullOrWhiteSpace($main[0].CommandLine) -and
      $main[0].CommandLine -notmatch '(?i)--(?:type|remote-debugging-[\w-]+)(?:[=\s"]|$)' -and
      -not (Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex)){return $true}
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
  $candidateMatchesCurrent = [bool]($null -ne $savedPathCandidate -and $null -ne $currentCodex -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.PackageRoot -Right $currentCodex.PackageRoot) -and
    (Test-DreamSkinPathEqual -Left $savedPathCandidate.Executable -Right $currentCodex.Executable))
  if ($null -ne $savedPathCandidate -and $null -eq $savedCodex -and -not $candidateMatchesCurrent) {
    $unverifiedSavedRunning = @(Get-DreamSkinCodexProcesses -Codex $savedPathCandidate).Count -gt 0
    $unverifiedSavedOwnsPort = Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedPathCandidate
    if ($unverifiedSavedRunning -or $unverifiedSavedOwnsPort) {
      throw 'The saved Codex path is still active but no longer matches a registered OpenAI.Codex package. Close it manually; state and configuration were preserved.'
    }
  }
  $savedIsDifferent = [bool]($null -ne $savedCodex -and $null -ne $currentCodex -and
    -not (Test-DreamSkinPathEqual -Left $savedCodex.Executable -Right $currentCodex.Executable))
  $currentRunning = $null -ne $currentCodex -and @(Get-DreamSkinCodexProcesses -Codex $currentCodex).Count -gt 0
  $savedRunning = $null -ne $savedCodex -and @(Get-DreamSkinCodexProcesses -Codex $savedCodex).Count -gt 0
  $savedOwnsPort = $null -ne $savedCodex -and (Test-DreamSkinCodexPortOwner -Port $Port -Codex $savedCodex)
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
  $restoreProcesses = @(if ($null -ne $codex) { Get-DreamSkinCodexProcesses -Codex $codex })
  $codexRunning = $restoreProcesses.Count -gt 0
  $portOwnedByCodex = $null -ne $codex -and (Test-DreamSkinCodexPortOwner -Port $Port -Codex $codex)
  if ($portOwnedByCodex -and -not $codexRunning) {
    throw 'A Codex-owned listener exists without a manageable Codex process; state was preserved.'
  }
  if ($null -ne $state -and $null -eq $codex -and -not (Test-DreamSkinPortAvailable -Port $Port)) {
    throw "Port $Port is still active, but Codex ownership cannot be verified. State and configuration were preserved."
  }

  $shouldCloseCodex = $codexRunning
  $forceAuthorized = [bool]$ForceRestart
  if ($shouldCloseCodex -and $PromptRestart) {
    $restartMessage = if ($NoRelaunch) {
      Get-DreamSkinText -Key 'RestoreCloseNoRelaunch' -Language $language
    } else {
      Get-DreamSkinText -Key 'RestoreClose' -Language $language
    }
    $forceAuthorized = Confirm-DreamSkinRestart -Message $restartMessage -Purpose $(if($NoRelaunch){'Close'}else{'Restore'})
    if (-not $forceAuthorized) {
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

  try {
    if ($shouldCloseCodex) {
      $restoreCategory = 'restore-close-failed'
      Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses $restoreProcesses -AllowForce:$forceAuthorized
      if ($portOwnedByCodex -and -not (Wait-DreamSkinPortAvailable -Port $Port -TimeoutSeconds 5)) {
        throw "Port $Port is still listening after Codex closed; state was preserved for inspection."
      }
    }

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
        if (@(Get-DreamSkinCodexProcesses -Codex $codex).Count -eq 0 -and
          (-not $savedIsDifferent -or @(Get-DreamSkinCodexProcesses -Codex $relaunchCodex).Count -eq 0) -and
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
        if(Test-DreamSkinNativeReopen -Codex $relaunchCodex -Port $Port){break}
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
  if ($null -ne $operationLock) { Exit-DreamSkinOperationLock -Mutex $operationLock }
}

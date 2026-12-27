$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')

# Drive the real loop and launch decisions with a virtual clock and no real processes.
function Assert($Value,$Message){if(!$Value){throw $Message}}
$base=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-retry-'+[guid]::NewGuid().ToString('N'))
$install=[pscustomobject]@{Executable='C:\fixture\ChatGPT.exe';PackageFamilyName='OpenAI.Codex_fixture'}
$helper=[pscustomobject]@{ProcessId=101;ParentProcessId=99;ExecutablePath=$install.Executable;CommandLine='ChatGPT.exe --type=renderer';CreationDate=[datetime]::Now.AddMinutes(-1)}
function Initialize-DreamSkinLaunchGuardProbe {}
function Initialize-DreamSkinPackageLauncher {}
function Initialize-DreamSkinCodexQuery {}
function Initialize-DreamSkinLaunchGuard {}
function Get-DreamSkinSignInUtc {}
function Get-DreamSkinPortListeners {}
function Get-DreamSkinRegisteredCodexInstalls {
  if($script:scenario -in 'registration','reuse','bad-key' -and $script:round -eq 1 -and $script:queried){throw 'Store refresh failed'}
  return $install
}
function Enter-DreamSkinOperationLock {
  $script:round++
  $script:starts+=@($script:elapsed)
  $script:locked=$true
  'fixture'
}
function Exit-DreamSkinOperationLock {$script:locked=$false}
function Test-DreamSkinMediaChangeInProgress {$false}
function Remove-DreamSkinOrphanWatchers {}
function Resolve-DreamSkinArchivedHelpers {}
function Invoke-DreamSkinStateCleanup {}
function Read-DreamSkinRecoveryIntent {}
function Read-DreamSkinState {
  if($script:scenario -eq 'state' -and $script:round -eq 1){throw 'read failed'}
  if(![IO.File]::Exists($record)){return}
  [pscustomobject]@{port=12345;browserId='fixture';codexPackageFamilyName=$install.PackageFamilyName}
}
function Get-DreamSkinCodexSnapshot {
  $script:queried=$true
  if($script:scenario -in 'registration','reuse','bad-key'){
    if($script:round -eq 2 -and $script:scenario -eq 'bad-key'){
      [pscustomobject]@{ProcessId=777;CreationDate=[datetime]::MinValue}
      return
    }
    if($script:round -eq 1){
      [pscustomobject]@{ProcessId=404;ParentProcessId=1;ExecutablePath=$install.Executable;CommandLine='ChatGPT.exe';CreationDate=$null}
      [pscustomobject]@{ProcessId=611;ParentProcessId=1;ExecutablePath='C:\other\ChatGPT.exe';CommandLine='ChatGPT.exe';CreationDate=$script:created}
      return
    }
    if($script:round -eq 2 -and $script:scenario -eq 'reuse'){return}
  }
  if($script:scenario -eq 'paused-fault'){return}
  if($script:scenario -eq 'query' -and $script:round -eq 1){throw 'query failed'}
  if($script:scenario -eq 'repeated' -and $script:round -notin 1,7){throw 'query failed'}
  if($script:scenario -eq 'late'){$helper}
  if($script:scenario -ne 'repeated' -and $script:elapsed -ge $script:launchAt){
    [pscustomobject]@{ProcessId=404;ParentProcessId=1;ExecutablePath=$install.Executable;CommandLine='ChatGPT.exe';CreationDate=$script:created}
  }
}
function Get-DreamSkinInstanceEndpoints {
  if($script:scenario -eq 'paused-fault'){throw 'failed while paused'}
  if($script:round -eq 1 -and $script:scenario -in 'late','during','visible','pause','restore'){throw 'endpoint read failed'}
}
function Write-DreamSkinEntryReceipt {}
function Repair-DreamSkinActiveTheme {}
function Start-DreamSkinMonitorNodeCheck {}
function Write-DreamSkinInstanceStatus {
  param($Status,$Workers,$StateRoot)
  $script:lastStatus=$Status
  # Finish the paused fixture without entering the real pause polling loop.
  if($script:scenario -eq 'pause' -and $script:round -ge 2){[IO.File]::Delete($pause)}
}
function Test-DreamSkinSignInLaunch {$false}
function Test-DreamSkinProcessHasVisibleWindow {$script:scenario -eq 'visible'}
function Test-DreamSkinProcessOwnsWindow {$false}
function Test-DreamSkinUpdateGateBusy {$false}
function Test-DreamSkinActivationDropsArguments {$false}
function Test-DreamSkinWallpaperSourceMissing {$false}
function Stop-DreamSkinUnconnectedCodex {
  param($Process,$Processes,[switch]$MainOnly)
  $script:attempts+=@($Process.ProcessId)
  return $false # Observe eligibility only. Never stop or launch anything.
}
function Start-Process {throw 'Unexpected launch'}
function Stop-Process {throw 'Unexpected stop'}
function Start-Sleep {
  param([int]$Milliseconds,[int]$Seconds)
  if($script:locked){$script:held=$true}
  $script:elapsed+=$Milliseconds+1000*$Seconds
  if($script:round -eq 1 -and $script:scenario -in 'pause','restore'){
    [IO.File]::WriteAllText($pause,'')
    if($script:scenario -eq 'restore'){[IO.File]::Delete($record)}
  }
}
function Wait-DreamSkinCodexLaunch {
  param([int[]]$KnownProcessIds,[int]$TimeoutMilliseconds,$Known,[switch]$Urgent)
  if($script:locked){$script:held=$true}
  $script:waits+=@($script:round)
  if($script:round -ne 1){return $false}
  $script:baseline=@($KnownProcessIds)
  $script:keys=@($Known)
  if($script:scenario -notin 'late','during','visible'){return $false}
  $script:watchAt=$script:elapsed
  $script:elapsed+=[Math]::Min($TimeoutMilliseconds,[Math]::Max(0,$script:launchAt-$script:elapsed))
  return $script:elapsed -ge $script:launchAt
}

try{
  foreach($script:scenario in 'state','query','late','during','visible','pause','restore','repeated','registration','reuse','bad-key','paused-fault'){
    $root=Join-Path $base $script:scenario
    [void][IO.Directory]::CreateDirectory($root)
    $record=Join-Path $root 'state.json'
    $pause=Join-Path $root 'paused'
    [IO.File]::WriteAllText($record,'{}')
    $script:created=[datetime]::Now.AddMilliseconds(-100)
    $script:round=$script:elapsed=$script:watchAt=0
    $script:locked=$script:held=$script:queried=$false
    if($script:scenario -eq 'paused-fault'){[IO.File]::WriteAllText($pause,'')}
    $script:starts=@();$script:attempts=@();$script:waits=@();$script:lastStatus=$null
    $script:launchAt=if($script:scenario -eq 'during'){1750}else{500}
    $rounds=if($script:scenario -eq 'repeated'){9}elseif($script:scenario -eq 'paused-fault'){5}elseif($script:scenario -in 'pause','restore'){2}else{3}
    Invoke-DreamSkinInstanceMonitor $root -MaxCycles $rounds
    $log=@(Get-Content -LiteralPath (Join-Path $root 'logs/multi-instance/monitor-error.log'))
    Assert (!$script:held -and !$script:locked) "$script:scenario held the operation lock during a wait"
    if($script:scenario -eq 'repeated'){
      Assert (($script:starts -join ',') -ceq '0,0,1000,3000,6000,9000,12000,12000,13000') "Wrong query backoff: $script:starts"
      Assert (($script:waits -join ',') -ceq '1,7' -and !$script:attempts.Count) 'Failed process lookup reused an earlier snapshot'
      Assert ($log.Count -eq 2) 'Duplicate faults must be logged once per failing stretch'
      continue
    }
    if($script:scenario -eq 'bad-key'){
      Assert ($log.Count -eq 2 -and !$script:attempts.Count -and $script:waits -notcontains 2) 'Invalid snapshot prematurely released the unknown-age guard'
      continue
    }
    Assert ($log.Count -eq 1) "$script:scenario unexpected faults: $log"
    Assert ($script:starts[1] -ge 1000 -and $script:starts[1] -le 3000) "$script:scenario missed a start for $($script:starts[1]) ms"
    if($script:scenario -eq 'paused-fault'){
      Assert (($script:starts -join ',') -ceq '0,1000,3000,6000,9000' -and !$script:waits.Count) "Wrong backoff while paused: $script:starts"
      continue
    }
    if($script:scenario -eq 'registration'){
      Assert (!$script:attempts.Count) 'Lost unknown age protection after Store refresh failed'
      continue
    }
    if($script:scenario -in 'state','query'){Assert ($script:waits -notcontains 1) 'Waited on an unknown baseline'}
    if($script:scenario -in 'late','during'){
      Assert ($script:watchAt -ge 1000 -and $script:watchAt -le 1500) 'Did not watch after the short delay'
      if($script:scenario -eq 'late'){
        Assert (($script:baseline -join ',') -ceq '101' -and ($script:keys -join ',') -ceq (Get-DreamSkinProcessKey $helper)) 'Lost the same-round baseline'
      }else{Assert ($script:starts[1] -eq 1750 -and !$script:baseline.Count) 'Missed a launch during the wait with a valid empty baseline'}
    }
    if($script:scenario -in 'visible','pause','restore'){
      Assert (!$script:attempts.Count) "Interfered with $script:scenario"
      if($script:scenario -eq 'restore'){Assert ($script:lastStatus.IdleAfterRestore) 'Restore ignored'}
      else{
        $expected=if($script:scenario -eq 'visible'){'in-use'}else{'paused'}
        Assert ($script:lastStatus.LaunchGuard.Decision -eq $expected) "Missing guard decision $expected"
      }
    }else{Assert (($script:attempts -join ',') -ceq '404') "$script:scenario expected one attempt for 404, got [$script:attempts], decision $($script:lastStatus.LaunchGuard.Decision)"}
  }
  'PASS monitor failures before and after a snapshot, backoff, deduplication, lock release, pause, restore and visible window protection'
}finally{
  if(Test-Path -LiteralPath $base){
    $resolved=(Resolve-Path -LiteralPath $base).ProviderPath
    if((Split-Path $resolved -Parent) -ine ([IO.Path]::GetTempPath().TrimEnd('\')) -or (Split-Path $resolved -Leaf) -cnotmatch '^codexpage-retry-[a-f0-9]{32}$'){throw 'Invalid fixture path'}
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}

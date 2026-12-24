$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $repo 'scripts/uninstall-app.ps1')
function Initialize-DynamicMedia {}
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
$root=Join-Path $temp ('cp-restore-'+[guid]::NewGuid().ToString('N'))
$oldLocal=$env:LOCALAPPDATA
try{
  $env:LOCALAPPDATA=$root
  # beside: an ordinary Codex (51) is open next to the one with the wallpaper (41).
  # skydive: Codex opens an ordinary one (61) again as soon as it was closed.
  foreach($mode in @('retry','late','single','closed','cancel','blocked','cleanup','locked','busy','inspection','ambiguous','multiple','reopen','forced',
      'beside','besidetool','besideonly','besideunknown','besidecleanup','besidereopen','besideport','skydive','skydivecleanup')){
    $state=Join-Path $root $mode
    $script:DynamicInstallRoot=$state
    $scripts=Join-Path $state 'engine/scripts'
    $null=[IO.Directory]::CreateDirectory($scripts)
    foreach($name in @('common-windows.ps1','config-utf8.ps1','loopback-http.ps1','multi-instance.ps1','restore-dream-skin.ps1')){
      Copy-Item -LiteralPath (Join-Path $repo "engine/scripts/$name") -Destination $scripts
    }
    $null=[IO.Directory]::CreateDirectory((Join-Path $state 'active-theme'))
    $session=Join-Path $state 'state.json'
    if($mode -ne 'besideport'){[IO.File]::WriteAllText($session,'{"port":9345}')}
    [IO.File]::WriteAllText((Join-Path $state 'fake.txt'),'No executable')
    [IO.File]::WriteAllText((Join-Path $scripts 'localization-windows.ps1'),'function Resolve-DreamSkinLanguage {"en"}; function Get-DreamSkinText {param($Key,$Language);$Key}')
    [IO.File]::WriteAllText((Join-Path $scripts 'video-windows.ps1'),'# See theme fixture.')
    Copy-Item -LiteralPath (Join-Path $repo 'engine/scripts/theme-windows.ps1') -Destination (Join-Path $scripts 'theme-real.ps1')
    # Run the real restore and message protocol. Only process, prompt and installation boundaries are fake.
    [IO.File]::WriteAllText((Join-Path $scripts 'theme-windows.ps1'),@'
$script:fixture=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$script:mode=Split-Path $script:fixture -Leaf
$script:beside=$script:mode -like 'beside*'
$script:closed=$script:mode -eq 'closed'
$script:launches=0;$script:polls=0
function Record($action){[IO.File]::AppendAllText((Join-Path $script:fixture 'events'),$action)}
function Enter-DreamSkinOperationLock {if($script:mode -eq 'busy'){throw 'busy'};return $true}
function Exit-DreamSkinOperationLock {param($Mutex)}
. (Join-Path $PSScriptRoot 'theme-real.ps1')
function Read-DreamSkinState {param($Path);if([IO.File]::Exists($Path)){return [IO.File]::ReadAllText($Path)|ConvertFrom-Json}}
function Get-DreamSkinCodexInstall {return @{Executable=(Join-Path $script:fixture 'fake.txt');PackageRoot=$script:fixture}}
function Get-DreamSkinCodexStatePathCandidate {param($State);return $null}
function Get-DreamSkinCodexInstallFromState {param($State,$PreferredInstall);return $null}
function Get-DreamSkinCodexProcesses {
  param($Codex)
  if($script:mode -eq 'inspection'){throw 'WMI unavailable'}
  $since=[datetime]'2026-01-01'
  $main=[pscustomobject]@{ProcessId=41;ParentProcessId=0;ExecutablePath=$Codex.Executable;CreationDate=$since;CommandLine='"fake.txt"'}
  if($script:beside){
    # Its parent has ended, and a helper of the other one has got that number.
    $other=[pscustomobject]@{ProcessId=51;ParentProcessId=42;ExecutablePath=$Codex.Executable;CreationDate=$since;CommandLine='"fake.txt"'}
    if($script:mode -eq 'besideunknown'){$other.CommandLine=$null;$other.ParentProcessId=0}
    # Another tool uses the port that a session without a record would have.
    if($script:mode -eq 'besideport'){$other.CommandLine+=' --remote-debugging-port=9345'}
    $other
    [pscustomobject]@{ProcessId=52;ParentProcessId=51;CreationDate=$since;CommandLine='fake.txt --type=renderer'}
    $main.CommandLine+=switch($script:mode){
      # The wallpaper was attached to a Codex that somebody had opened with a connection.
      'besidetool' {' --remote-debugging-port=9345 --user-data-dir=C:\tool'}
      'besideonly' {' --user-data-dir=C:\second'}
      default {' --remote-debugging-address=127.0.0.1 --remote-debugging-port=23456 --user-data-dir="'+(Join-Path $script:fixture 'cdp-profile')+'"'}
    }
  }
  if($script:closed -and $script:mode -like 'skydive*'){
    [pscustomobject]@{ProcessId=61;ParentProcessId=1;ExecutablePath=$Codex.Executable;CreationDate=$since.AddMinutes(1);CommandLine='"fake.txt"'}
  }
  if(-not $script:closed){
    $main
    if($script:mode -ne 'single'){[pscustomobject]@{ProcessId=42;ParentProcessId=41;CreationDate=$since;CommandLine='fake.txt --type=renderer'}}
  }elseif($script:launches -gt 0 -and $script:mode -in @('late','ambiguous','multiple')){
    $script:polls++
    if($script:mode -eq 'multiple'){
      $main
      [pscustomobject]@{ProcessId=44;ParentProcessId=1;ExecutablePath=$Codex.Executable;CommandLine='fake.txt --user-data-dir=x'}
    }elseif($script:mode -eq 'ambiguous'){$main.CommandLine+=' --remote-debugging-port=9345';$main}
    elseif($script:polls -gt 1){$main}
  }
}
function Test-DreamSkinCodexPortOwner {
  param($Port,$Codex,[int[]]$PreserveProcessIds)
  if($script:mode -eq 'besideport'){return $PreserveProcessIds -notcontains 51}
  return (-not $script:closed) -and $PreserveProcessIds -notcontains 41
}
function Test-DreamSkinPortAvailable {param($Port);return $script:closed}
function Wait-DreamSkinPortAvailable {param($Port,$TimeoutSeconds);return ($script:closed -and $script:mode -ne 'besideport')}
function Confirm-DreamSkinRestart {param($Message,$Purpose);Record $(if($Message -ceq $(if($script:beside){'RestoreCloseBeside'}else{'RestoreClose'})){'Q'}else{'q'});return $script:mode -ne 'cancel'}
# F: ends Codex whatever it shows. C: only when its window is hidden.
function Stop-DreamSkinCodex {
  param($Codex,[int[]]$PreserveProcessIds,$ExpectedProcesses,[switch]$AllowForce,[switch]$AllowForceWhenHidden)
  Record $(if($AllowForce){'F'}elseif($AllowForceWhenHidden){'C'}else{'c'})
  [IO.File]::WriteAllText((Join-Path $script:fixture 'closing'),(@($ExpectedProcesses.ProcessId) -join ',')+' without '+($PreserveProcessIds -join ','))
  if($script:mode -eq 'blocked'){throw 'not closed'}
  $script:closed=$true
}
function Stop-DreamSkinRecordedInjector {param($State);Record 'I';if($script:mode -like '*cleanup'){throw 'helper unavailable'};return $true}
function Stop-DreamSkinRecordedVideo {param($State);Record 'V';return $true}
function Start-DreamSkinCodex {
  param($Codex,$Arguments)
  if($Arguments -or -not $script:closed -or $Codex.PackageRoot -ne $script:fixture){throw 'unexpected launch'}
  Record 'R';$script:launches++
  if($script:mode -in @('late','ambiguous','multiple','reopen','besidereopen') -or ($script:mode -eq 'retry' -and $script:launches -eq 1)){throw 'simulated activation failure'}
  return 88
}
'@,[Text.UTF8Encoding]::new($true))
    $lock=$null
    if($mode -eq 'locked'){$lock=[IO.File]::Open($session,'Open','Read','Read')}
    $failure=$null;$restored=$null;$summary=@{}
    try{
      if($mode -eq 'forced'){
        & (Join-Path $PSHOME 'powershell.exe') -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $scripts 'restore-dream-skin.ps1') -ForceRestart -ResultToken ('a'*32)|Out-Null
        $restored=$LASTEXITCODE -eq 0
      }
      elseif($mode -eq 'besidetool'){$restored=Invoke-DynamicUninstallRestore -InstallRoot $state}
      else{$restored=Restore-DynamicWallpaperAppearance $state {Invoke-DynamicEngine -StateRoot $state -Restore -RestoreStatus $summary}}
    }catch{$failure=Get-DynamicUserFailure $_ Restore}finally{if($lock){$lock.Dispose()}}
    $trace=Join-Path $state 'events'
    $events=if(Test-Path -LiteralPath $trace){[IO.File]::ReadAllText($trace)}else{''}
    $want=@{retry='QCIVRR';late='QCIVR';single='QCIVR';closed='IV';cancel='Q';blocked='QC';cleanup='QCIR';locked='QCIVR';busy='';inspection='';ambiguous='QCIVR';multiple='QCIVR';reopen='QCIVRR';forced='FIVR'
      beside='QCIVR';besidetool='QCIVR';besideonly='IV';besideunknown='';besidecleanup='QCIR';besidereopen='QCIVRR';besideport='QCIVR'
      skydive='QCIVR';skydivecleanup='QCIR'}
    if($events -cne $want[$mode]){throw "$mode wrong sequence $events (expected $($want[$mode])) $($failure.Code)"}
    $closing=Join-Path $state 'closing'
    if(Test-Path -LiteralPath $closing){
      $closed=[IO.File]::ReadAllText($closing)
      if($closed -cne $(if($mode -like 'beside*'){'41,42 without 51,52'}elseif($mode -eq 'single'){'41 without '}else{'41,42 without '})){throw "$mode closes $closed"}
    }
    $codes=@{busy='R01';inspection='R02';blocked='R03';cleanup='R04';locked='R04';besideunknown='R02';besidecleanup='R04';skydivecleanup='R04'}
    if($codes.ContainsKey($mode)){
      if(-not $failure -or $failure.Code -ne $codes[$mode] -or $failure.Message -match '确认 Codex 已打开'){throw "$mode wrong diagnostic $($failure.Code)"}
      if(-not (Test-Path -LiteralPath $session)){throw "$mode lost recovery state"}
    }elseif($mode -eq 'cancel'){
      if($failure -or $restored -ne $false -or -not (Test-Path -LiteralPath $session) -or (Test-DreamSkinPaused $state)){throw 'Cancel must retain the original session'}
    }else{
      if($failure -or $restored -ne $true){throw "$mode rejected a completed restore $($failure.Code) $($failure.Message)"}
      if((Test-Path -LiteralPath $session) -or -not (Test-DreamSkinPaused $state)){throw "$mode inactive state missing"}
      if([bool]$summary.ReopenFailed -ne ($mode -like '*reopen')){throw "$mode wrong reopen warning"}
      if([bool]$summary.SessionUncertain -ne ($mode -in @('ambiguous','multiple'))){throw "$mode wrong session warning"}
      $null=Restore-DynamicWallpaperAppearance $state {throw 'Repeat click would restart a restored session'}
    }
    "PASS $mode $events"
  }
}finally{
  $env:LOCALAPPDATA=$oldLocal
  if(-not [IO.Path]::GetFullPath($root).StartsWith($temp,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe test directory'}
  if(Test-Path -LiteralPath $root){Remove-Item -LiteralPath $root -Force -Recurse}
}

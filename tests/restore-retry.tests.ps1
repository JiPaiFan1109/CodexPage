$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
$root=Join-Path $temp ('cp-restore-'+[guid]::NewGuid().ToString('N'))
$oldLocal=$env:LOCALAPPDATA
try{
  $env:LOCALAPPDATA=$root
  foreach($mode in @('retry','late','single','closed','cancel','blocked','cleanup','locked','busy','inspection','ambiguous','multiple','reopen')){
    $state=Join-Path $root $mode
    $script:DynamicInstallRoot=$state
    $scripts=Join-Path $state 'engine/scripts'
    $null=[IO.Directory]::CreateDirectory($scripts)
    foreach($name in @('common-windows.ps1','config-utf8.ps1','loopback-http.ps1','restore-dream-skin.ps1')){
      Copy-Item -LiteralPath (Join-Path $repo "engine/scripts/$name") -Destination $scripts
    }
    $null=[IO.Directory]::CreateDirectory((Join-Path $state 'active-theme'))
    $session=Join-Path $state 'state.json'
    [IO.File]::WriteAllText($session,'{"port":9345}')
    [IO.File]::WriteAllText((Join-Path $state 'fake.txt'),'No executable')
    [IO.File]::WriteAllText((Join-Path $scripts 'localization-windows.ps1'),'function Resolve-DreamSkinLanguage {"en"}; function Get-DreamSkinText {param($Key,$Language);$Key}')
    [IO.File]::WriteAllText((Join-Path $scripts 'video-windows.ps1'),'# See theme fixture.')
    Copy-Item -LiteralPath (Join-Path $repo 'engine/scripts/theme-windows.ps1') -Destination (Join-Path $scripts 'theme-real.ps1')
    # Run the real restore and message protocol. Only process, prompt and installation boundaries are fake.
    [IO.File]::WriteAllText((Join-Path $scripts 'theme-windows.ps1'),@'
$script:fixture=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$script:mode=Split-Path $script:fixture -Leaf
$script:closed=$script:mode -eq 'closed'
$script:launches=0;$script:polls=0
function Record($action){[IO.File]::AppendAllText((Join-Path $script:fixture 'events'),$action)}
function Enter-DreamSkinOperationLock {if($script:mode -eq 'busy'){throw 'busy'};return $true}
function Exit-DreamSkinOperationLock {param($Mutex)}
. (Join-Path $PSScriptRoot 'theme-real.ps1')
function Read-DreamSkinState {param($Path);return [IO.File]::ReadAllText($Path)|ConvertFrom-Json}
function Get-DreamSkinCodexInstall {return @{Executable=(Join-Path $script:fixture 'fake.txt');PackageRoot=$script:fixture}}
function Get-DreamSkinCodexStatePathCandidate {param($State);return $null}
function Get-DreamSkinCodexInstallFromState {param($State,$PreferredInstall);return $null}
function Get-DreamSkinCodexProcesses {
  param($Codex)
  if($script:mode -eq 'inspection'){throw 'WMI unavailable'}
  $main=[pscustomobject]@{ProcessId=41;ParentProcessId=0;ExecutablePath=$Codex.Executable;CommandLine='"fake.txt"'}
  if(-not $script:closed){
    $main
    if($script:mode -ne 'single'){[pscustomobject]@{ProcessId=42;ParentProcessId=41;CommandLine='fake.txt --type=renderer'}}
  }elseif($script:launches -gt 0 -and $script:mode -in @('late','ambiguous','multiple')){
    $script:polls++
    if($script:mode -eq 'multiple'){
      $main
      [pscustomobject]@{ProcessId=44;ParentProcessId=1;ExecutablePath=$Codex.Executable;CommandLine='fake.txt --user-data-dir=x'}
    }elseif($script:mode -eq 'ambiguous'){$main.CommandLine+=' --remote-debugging-port=9345';$main}
    elseif($script:polls -gt 1){$main}
  }
}
function Test-DreamSkinCodexPortOwner {param($Port,$Codex);return (-not $script:closed)}
function Test-DreamSkinPortAvailable {param($Port);return $script:closed}
function Wait-DreamSkinPortAvailable {param($Port,$TimeoutSeconds);return $script:closed}
function Confirm-DreamSkinRestart {param($Message,$Purpose);Record 'Q';return $script:mode -ne 'cancel'}
function Stop-DreamSkinCodex {param($Codex,$ExpectedProcesses,[switch]$AllowForce);Record 'C';if(!$ExpectedProcesses -or -not $AllowForce -or $script:mode -eq 'blocked'){throw 'not closed'};$script:closed=$true}
function Stop-DreamSkinRecordedInjector {param($State);Record 'I';if($script:mode -eq 'cleanup'){throw 'helper unavailable'};return $true}
function Stop-DreamSkinRecordedVideo {param($State);Record 'V';return $true}
function Start-DreamSkinCodex {
  param($Codex,$Arguments)
  if($Arguments -or -not $script:closed -or $Codex.PackageRoot -ne $script:fixture){throw 'unexpected launch'}
  Record 'R';$script:launches++
  if($script:mode -in @('late','ambiguous','multiple','reopen') -or ($script:mode -eq 'retry' -and $script:launches -eq 1)){throw 'simulated activation failure'}
  return 88
}
'@,[Text.UTF8Encoding]::new($true))
    $lock=$null
    if($mode -eq 'locked'){$lock=[IO.File]::Open($session,'Open','Read','Read')}
    $failure=$null;$restored=$null;$summary=@{}
    try{
      $restored=Restore-DynamicWallpaperAppearance $state {Invoke-DynamicEngine -StateRoot $state -Restore -RestoreStatus $summary}
    }catch{$failure=Get-DynamicUserFailure $_ Restore}finally{if($lock){$lock.Dispose()}}
    $trace=Join-Path $state 'events'
    $events=if(Test-Path -LiteralPath $trace){[IO.File]::ReadAllText($trace)}else{''}
    $want=@{retry='QCIVRR';late='QCIVR';single='QCIVR';closed='IV';cancel='Q';blocked='QC';cleanup='QCIR';locked='QCIVR';busy='';inspection='';ambiguous='QCIVR';multiple='QCIVR';reopen='QCIVRR'}
    if($events -cne $want[$mode]){throw "$mode wrong sequence $events (expected $($want[$mode])) $($failure.Code)"}
    $codes=@{busy='R01';inspection='R02';blocked='R03';cleanup='R04';locked='R04'}
    if($codes.ContainsKey($mode)){
      if(-not $failure -or $failure.Code -ne $codes[$mode] -or $failure.Message -match '确认 Codex 已打开'){throw "$mode wrong diagnostic $($failure.Code)"}
      if(-not (Test-Path -LiteralPath $session)){throw "$mode lost recovery state"}
    }elseif($mode -eq 'cancel'){
      if($failure -or $restored -ne $false -or -not (Test-Path -LiteralPath $session) -or (Test-DreamSkinPaused $state)){throw 'Cancel must retain the original session'}
    }else{
      if($failure -or $restored -ne $true){throw "$mode rejected a completed restore $($failure.Code) $($failure.Message)"}
      if((Test-Path -LiteralPath $session) -or -not (Test-DreamSkinPaused $state)){throw "$mode inactive state missing"}
      if([bool]$summary.ReopenFailed -ne ($mode -eq 'reopen')){throw "$mode wrong reopen warning"}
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

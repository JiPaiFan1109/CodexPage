$ErrorActionPreference='Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/common-windows.ps1')
$target=[pscustomobject]@{Executable=Join-Path $env:TEMP 'test-only-app.exe'}
function Start-DreamSkinCodex {
  $script:born=[datetime]::UtcNow
  $script:fixtureInput=if($script:mode -eq 'input'){$script:born.AddMilliseconds(1)}else{$script:born.AddMinutes(-1)}
  return 100
}
function Get-DreamSkinCodexProcessesExcept {
  param($Codex,$PreserveProcessIds)
  if($PreserveProcessIds -notcontains 77){throw 'Lost process exclusions'}
  if($script:mode -eq 'empty' -or ($script:stopped -and $script:mode -ne 'changed')){return}
  $n=if($script:mode -eq 'other' -or $script:stopped){101}else{100}
  $t=if($script:mode -eq 'stale'){$script:born.AddMinutes(-1)}else{$script:born}
  [pscustomobject]@{ProcessId=$n;ParentProcessId=1;CreationDate=$t;ExecutablePath=$Codex.Executable}
}
function Test-DreamSkinProcessHasVisibleWindow { return $script:mode -in @('visible','accept','blocked') }
function Get-DreamSkinLastInputUtc {return $script:fixtureInput}
function Wait-DreamSkinCodexDebugArgumentStatus {if($script:direct){return $script:directStatus};return $script:status}
function Stop-DreamSkinUnconnectedCodex {
  param($Process,$Processes)
  if($Process.ProcessId -ne 100 -or $Processes.Count -ne 1){throw 'Wrong process'}
  $script:invisibleChecks++
  if($script:mode -eq 'uncertain'){return $false}
  $script:stopped=$true
  return $true
}
function Confirm-DreamSkinRestart {
  $script:prompts++
  return $script:mode -in @('accept','blocked')
}
function Stop-DreamSkinCodex {
  param($Codex,$PreserveProcessIds,$ExpectedProcesses,[switch]$AllowForce)
  if($AllowForce){$script:forced++;throw 'Forced restart'}
  if($PreserveProcessIds -notcontains 77 -or $ExpectedProcesses.Count -ne 1 -or $ExpectedProcesses[0].ProcessId -ne 100){throw 'Missing prompt snapshot'}
  $script:graceful++
  if($script:mode -eq 'blocked'){throw 'Process still open'}
  $script:stopped=$true
}
function Start-DreamSkinCodexDirect {$script:direct=$true;return 101}
function Invoke-LaunchFixture($ModeName,$StatusName='not-forwarded',[bool]$Interactive=$true,$AfterDirect='forwarded'){
  $script:mode=$ModeName
  $script:status=$StatusName
  $script:directStatus=$AfterDirect
  $script:direct=$false
  $script:stopped=$false
  $script:prompts=$script:forced=$script:graceful=$script:invisibleChecks=0
  try{
    $null=Start-DreamSkinCodexForDebugging -Codex $target -Arguments @('--remote-debugging-port=9345') -Port 9345 -PreserveProcessIds @(77) -InteractiveRetry:$Interactive
    'ok'
  }catch{
    if(!$_.Exception.Data['DreamSkinKeepWindow'] -or $script:forced){throw}
    Get-DreamSkinStartFailureCategory $_.Exception
  }
}
foreach($statusName in @('protocol-redirected','not-forwarded','forwarded')){
  $result=Invoke-LaunchFixture 'hidden' $statusName
  if($result -ne 'ok' -or ($statusName -eq 'forwarded') -eq $script:direct -or $prompts -or $forced -or $graceful){throw 'Wrong launch strategy'}
  if([bool]$invisibleChecks -ne $direct){throw 'No hidden-session check before retry'}
}
foreach($scenario in @('visible','input','uncertain')){
  $result=Invoke-LaunchFixture $scenario
  if($result -ne 'cancelled' -or $direct -or $stopped -or $prompts -ne 1 -or ($scenario -ne 'uncertain' -and $invisibleChecks)){throw "$scenario ignored cancellation"}
  $result=Invoke-LaunchFixture $scenario 'not-forwarded' $false
  if($result -ne 'restart-required' -or $direct -or $stopped -or $prompts){throw "$scenario prompted from the background"}
}
foreach($scenario in @('other','stale','changed')){
  $result=Invoke-LaunchFixture $scenario
  if($result -ne 'cdp-launch-failed' -or $direct -or $prompts -or $graceful){throw "$scenario should retain the session"}
}
if((Invoke-LaunchFixture 'accept') -ne 'ok' -or !$direct -or $graceful -ne 1 -or $prompts -ne 1){throw 'Confirmed retry failed'}
if((Invoke-LaunchFixture 'blocked') -ne 'cdp-launch-failed' -or $direct -or $graceful -ne 1 -or $prompts -ne 1){throw 'Failed close was retried'}
if((Invoke-LaunchFixture 'empty') -ne 'ok' -or !$direct -or $prompts -or $graceful){throw 'Expired activation did not retry cleanly'}
$result=Invoke-LaunchFixture 'hidden' 'protocol-redirected' $true 'not-forwarded'
if($result -ne 'cdp-endpoint-unavailable' -or !$direct -or $prompts -or $graceful -or $forced){throw 'Second failure tried to close a native window'}
$start=[IO.File]::ReadAllText((Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'))
if(!$start.Contains("!"+'$launchError.Exception.Data['+"'DreamSkinKeepWindow']")){throw 'Outer catch could prompt twice'}
'PASS discarded activation arguments, identity, input, visibility, direct launch, approval, cancellation and no background prompt'

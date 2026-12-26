$ErrorActionPreference='Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/common-windows.ps1')
$target=[pscustomobject]@{Executable=Join-Path $env:TEMP 'test-only-app.exe'}
function Start-DreamSkinCodex {
  $script:born=[datetime]::UtcNow
  $script:fixtureInput=if($script:mode -eq 'input'){$script:born.AddMilliseconds(1)}else{$script:born.AddMinutes(-1)}
  return 100
}
# Another Codex (111) can open meanwhile: instead of this one (100) in the mode 'other', beside it or after it.
# Both have the helpers of a real one. The second crash handler is a child of the first, not of the main process.
# In the mode 'successor', the first one has started the Codex that follows it.
function Get-DreamSkinCodexProcessesExcept {
  param($Codex,$PreserveProcessIds)
  if($PreserveProcessIds -notcontains 77){throw 'Lost process exclusions'}
  $t=if($script:mode -eq 'stale'){$script:born.AddMinutes(-1)}else{$script:born}
  foreach($n in @(if(!$script:stopped -and $script:mode -notin 'empty','other'){100})+@(if($script:mode -in 'other','beside' -or ($script:stopped -and $script:mode -eq 'changed')){111})){
    foreach($row in @($n,1,''),@(($n+1),$n,'--type=crashpad-handler'),@(($n+2),($n+1),'--type=crashpad-handler'),@(($n+3),$n,'--type=renderer')){
      if($PreserveProcessIds -notcontains $row[0]){[pscustomobject]@{ProcessId=$row[0];ParentProcessId=$row[1];CreationDate=$t;ExecutablePath=$Codex.Executable;CommandLine='fixture.exe '+$row[2]}}
    }
  }
  if($script:mode -eq 'successor'){[pscustomobject]@{ProcessId=120;ParentProcessId=100;CreationDate=$t;ExecutablePath=$Codex.Executable;CommandLine='fixture.exe'}}
}
function Test-DreamSkinProcessHasVisibleWindow { return $script:mode -in @('visible','accept','blocked') }
function Get-DreamSkinLastInputUtc {return $script:fixtureInput}
function Wait-DreamSkinCodexDebugArgumentStatus {if($script:direct){return $script:directStatus};return $script:status}
function Stop-DreamSkinUnconnectedCodex {
  param($Process,$Processes)
  # It decides about every child of the process, so it has to know all of them.
  $children=@($Processes|Where-Object ParentProcessId -eq 100)
  if($Process.ProcessId -ne 100 -or ($children.ProcessId -join ',') -ne $(if($script:mode -eq 'successor'){'101,103,120'}else{'101,103'})){throw 'Wrong process'}
  $script:invisibleChecks++
  if($script:mode -in 'uncertain','successor'){return $false}
  $script:stopped=$true
  return $true
}
function Confirm-DreamSkinRestart {
  $script:prompts++
  return $script:mode -in @('accept','blocked')
}
function Stop-DreamSkinCodex {
  param($Codex,$PreserveProcessIds,$ExpectedProcesses,[switch]$AllowForce,[switch]$AllowForceWhenHidden)
  # Codex 26.1215 stays in the tray when it is closed, so an approved close must be able to end it there.
  if(!$AllowForceWhenHidden){throw 'The approved restart cannot finish'}
  if($AllowForce){$script:forced++;throw 'Forced restart'}
  if($PreserveProcessIds -notcontains 77 -or ($ExpectedProcesses.ProcessId -join ',') -notmatch '^100,101,(102,)?103$'){throw 'Missing prompt snapshot'}
  $script:graceful++
  if($script:mode -eq 'blocked'){throw 'Process still open'}
  $script:stopped=$true
}
$startDirect=${function:Start-DreamSkinCodexDirect}
function Start-DreamSkinCodexDirect {$script:direct=$true;return 121}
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
foreach($scenario in @('visible','input','uncertain','successor')){
  $result=Invoke-LaunchFixture $scenario
  if($result -ne 'cancelled' -or $direct -or $stopped -or $prompts -ne 1 -or ($scenario -notin 'uncertain','successor' -and $invisibleChecks)){throw "$scenario ignored cancellation"}
  $result=Invoke-LaunchFixture $scenario 'not-forwarded' $false
  if($result -ne 'restart-required' -or $direct -or $stopped -or $prompts){throw "$scenario prompted from the background"}
}
$result=Invoke-LaunchFixture 'stale'
if($result -ne 'cdp-launch-failed' -or $direct -or $prompts -or $graceful){throw 'A reused process ID should retain the session'}
# Skydive opens an ordinary Codex a second or two after a restart. It stays open, and the connected one opens beside it.
foreach($scenario in @('other','beside','changed')){
  $result=Invoke-LaunchFixture $scenario
  if($result -ne 'ok' -or !$direct -or $prompts -or $graceful -or [bool]$invisibleChecks -ne ($scenario -ne 'other')){throw "$scenario stopped the retry: $result"}
}
if((Invoke-LaunchFixture 'accept') -ne 'ok' -or !$direct -or $graceful -ne 1 -or $prompts -ne 1){throw 'Confirmed retry failed'}
if((Invoke-LaunchFixture 'blocked') -ne 'cdp-launch-failed' -or $direct -or $graceful -ne 1 -or $prompts -ne 1){throw 'Failed close was retried'}
if((Invoke-LaunchFixture 'empty') -ne 'ok' -or !$direct -or $prompts -or $graceful){throw 'Expired activation did not retry cleanly'}
$result=Invoke-LaunchFixture 'hidden' 'protocol-redirected' $true 'not-forwarded'
if($result -ne 'cdp-endpoint-unavailable' -or !$direct -or $prompts -or $graceful -or $forced){throw 'Second failure tried to close a native window'}
# Windows 10 does not let a program of the Store start from outside. The message has to say that it was Windows.
${function:Start-DreamSkinCodexDirect}=$startDirect
function Assert-DreamSkinCodexDirectLaunchTarget {}
$target=[pscustomobject]@{Version='fixture';Executable=Join-Path $env:TEMP ('locked-'+[guid]::NewGuid().ToString('N')+'.exe')}
[IO.File]::Copy((Join-Path $env:SystemRoot 'System32/where.exe'),$target.Executable)
try{
  $access=[IO.File]::GetAccessControl($target.Executable)
  $access.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.WindowsIdentity]::GetCurrent().User,'ExecuteFile','Deny'))
  [IO.File]::SetAccessControl($target.Executable,$access)
  $result=try{Invoke-LaunchFixture 'empty'}catch{Get-DreamSkinStartFailureCategory $_.Exception}
  if($result -ne 'cdp-direct-access-denied'){throw "Nobody learns that Windows refused to open Codex: $result"}
}finally{[IO.File]::Delete($target.Executable)}
'PASS discarded activation arguments, identity, input, visibility, another Codex, direct launch, refused launch, approval, cancellation and no background prompt'

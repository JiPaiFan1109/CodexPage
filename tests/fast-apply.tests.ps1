$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
if($errors){throw 'Startup parse failed'}
$branch=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq '$null -ne $fastState' -and $n.Extent.Text -match 'fastVerify'},$true))
if($branch.Count -ne 1){throw 'Expected one fast apply branch'}
function Get-DreamSkinVerifiedCdpIdentity { [pscustomobject]@{BrowserId='test-browser'} }
function Get-DreamSkinFastResumeCandidate {if(-not $script:watcherStopped){return $fastState}}
function Invoke-DreamSkinNative {param($FilePath,$ArgumentList);$script:observed=@($ArgumentList);[pscustomobject]@{ExitCode=0;Output=@('{}')} }
function Write-DreamSkinUtf8FileAtomically {}
function Write-DreamSkinState {param($Path,$State);$script:pendingState=$State.renderingPending}
function Write-DreamSkinRecoveryIntent {param($StateRoot,$State);if($State.browserId -ne 'test-browser'){throw 'Wrong recovery identity'};$script:intentWrites++}
function Start-DreamSkinInstanceMonitor {param($StateRoot);$script:monitorStarts++}
function Write-DreamSkinStartResult {param($StateRoot,$Token,$Outcome,$Category,$AppearanceRecovery);$script:result=$Outcome}
$fastState=[pscustomobject]@{port=9345;browserId='test-browser';themeDir='C:\Skin\active-theme';videoPid=$null;videoReadyPath=$null}
$node=[pscustomobject]@{Path='node.exe'};$Injector='injector.mjs';$StateRoot='C:\Skin';$currentCodex=@{};$startupTimer=[Diagnostics.Stopwatch]::StartNew()
$script:monitorStarts=0
$script:intentWrites=0
foreach($apply in @($false,$true)){
  $ResultToken=if($apply){'123'}else{$null};$script:result=$null
  & ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return')))
  if($script:observed -contains '--video-state'){throw 'Static fast path passed an empty video state'}
  if($apply -and ($script:observed -notcontains '--once' -or $script:result -ne 'success')){throw 'Fast apply must install the revision and report success'}
  if(-not $apply -and $script:observed -notcontains '--verify'){throw 'Open must verify the current revision'}
}
if($script:monitorStarts -ne 2){throw 'Successful fast paths must start the instance monitor'}
function Write-DreamSkinUtf8FileAtomically {throw 'verify.log is busy'}
$ResultToken='123';$script:result=$null
& ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return'))) 3>$null
if($script:result -ne 'success'){throw 'A busy log failed a verified wallpaper'}
function Write-DreamSkinUtf8FileAtomically {}
$script:monitorStarts=$script:intentWrites=2
$script:watcherStopped=$true;$ResultToken='123';$script:result=$null
& ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return')))
if($script:result -eq 'success'){throw 'Exited watcher must fall back instead of reporting success'}
if($script:monitorStarts -ne 2){throw 'Failed fast path must not start another monitor'}
if($script:intentWrites -ne 2){throw 'Only successful fast paths must retain recovery intent'}
$script:watcherStopped=$false
$fastState.videoPid=700;$fastState.videoReadyPath='fixture-ready.json'
& ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return')))
if($script:observed -notcontains '--verify' -or $script:observed -notcontains '--video-state' -or $script:observed -contains '--once'){
  throw 'A matching live video watcher must verify without a competing upload'
}
$fastState.videoPid=$null;$fastState.videoReadyPath=$null
$script:watcherStopped=$false;$ConnectionOnly=$true;$script:result=$null
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  $script:observed=@($ArgumentList)
  $r=@{installed=$true;stylePresent=$true;version='1';expectedVersion='1';themeId='custom';expectedThemeId='custom';revision='abc';expectedRevision='abc';documentVisibility='hidden';documentHidden=$true;businessClassPollution=0;readiness=@{structurePass=$true;viewportPass=$true}}
  [pscustomobject]@{ExitCode=2;Output=@((@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8))}
}
& ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return')))
if($script:result -ne 'pending' -or $script:observed -notcontains '--verify' -or $script:observed -contains '--once' -or -not $script:pendingState){throw 'Hidden fast connection must preserve services and return pending with read-only verification'}
# Nobody is signed in. What was chosen stays, and the running session shows it after that. Only a window that is
# out of sight needs the full checks, because they bring it forward.
function Write-DreamSkinStartResult {param($StateRoot,$Token,$Outcome,$Category,$AppearanceRecovery);$script:result="$Outcome $Category"}
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  $script:observed=@($ArgumentList)
  [pscustomobject]@{ExitCode=2;Output=@((@{signIn=$true;targets=@(@{targetId='page';result=@{documentHidden=$hidden}})}|ConvertTo-Json -Depth 4))}
}
foreach($hidden in $false,$true){
  foreach($ConnectionOnly in $false,$true){
    $script:result=$script:pendingState=$null;$script:monitorStarts=0
    & ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return'))) 6>$null
    if($hidden){if($script:result -or $script:monitorStarts){throw 'A hidden page for signing in was left hidden'};continue}
    if($script:result -ne 'pending sign-in-required' -or -not $script:pendingState -or $script:monitorStarts -ne 1){throw "Signing in ended the running session: $($script:result)"}
    if(($script:observed -contains '--once') -eq $ConnectionOnly){throw 'The way of checking changed'}
  }
}
'PASS actual fast apply installs and reports success; static open verifies without a video argument; signing in keeps the session'

$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
$r=@{installed=$true;stylePresent=$true;version='1';expectedVersion='1';themeId='custom';expectedThemeId='custom';revision='abc';expectedRevision='abc';documentVisibility='hidden';documentHidden=$true;businessClassPollution=0;readiness=@{structurePass=$true;viewportPass=$true};video=@{playing=$false}}
function Check($want){$json=@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8;if((Test-DreamSkinPendingVerificationOutput @($json)) -ne $want){throw "Unexpected pending classification: $json"}}
Check $true
$r.documentHidden=$false;$r.documentVisibility='visible';Check $false
$r.documentHidden=$true;$r.documentVisibility='hidden';$r.revision='wrong';Check $false
$r.revision='abc';$r.installed=$false;Check $false
$r.installed=$true;$r.readiness.structurePass=$false;Check $false
if(Test-DreamSkinPendingVerificationOutput @('invalid json')){throw 'Malformed probe accepted'}
$r.readiness.structurePass=$true
$script:probe=@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8
$loop=$ast.Find({param($n) $n -is [Management.Automation.Language.WhileStatementAst] -and $n.Extent.Text.Contains('$verify = Invoke-DreamSkinNative')},$true)
function Invoke-DreamSkinNative {param($FilePath,$ArgumentList);if($ArgumentList -contains '--once'){throw 'Hidden ordinary startup should not force reapply'};[pscustomobject]@{ExitCode=2;Output=@($script:probe)}}
function Write-DreamSkinUtf8FileAtomically {}
$daemon=[pscustomobject]@{HasExited=$false};$node=@{Path='fixture-node'};$Injector='fixture';$Port=9345
$cdpIdentity=@{BrowserId='fixture'};$themePaths=@{Active='fixture'};$injectorVideoArgs=@();$VerifyPath='fixture'
$ResultToken=$null;$startupPending=$false
. ([scriptblock]::Create($loop.Extent.Text))
if(-not $startupPending){throw 'Actual startup loop did not retain hidden window'}
$ResultToken='a'*32;$ConnectionOnly=$true;$startupPending=$false
. ([scriptblock]::Create($loop.Extent.Text))
if(-not $startupPending){throw 'Manager connection must retain the hidden payload as pending'}
# The log only helps to find faults. A program that keeps it busy must not undo the wallpaper.
function Write-DreamSkinUtf8FileAtomically {throw 'verify.log is busy'}
$startupPending=$false
. ([scriptblock]::Create($loop.Extent.Text)) 3>$null
if(-not $startupPending){throw 'A busy log failed a finished start'}
function Write-DreamSkinUtf8FileAtomically {}
# Apply must still reject hidden rendering and reach its bounded failure path.
function Test-DreamSkinRenderedVerificationOutput {return $false}
$ConnectionOnly=$false;$startupPending=$false;$forceInjectedAfterVerifyFailure=$true;$verifyDeadline=(Get-Date).AddSeconds(-1)
$failure=$null
try{. ([scriptblock]::Create($loop.Extent.Text))}catch{$failure=$_.Exception.Message}
if($startupPending -or $failure -notlike 'Dream Skin verification failed*'){throw 'Hidden apply bypassed visible verification'}
# Nobody is signed in. Signing in takes as long as it takes: the window comes forward once, the wallpaper is not sent
# into it, and the session stays for the main window that follows.
$signIn='{"mode":"verify","signIn":true,"targets":[{"targetId":"page","result":{"documentHidden":HIDDEN}}]}'
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  $script:calls+=@($ArgumentList|Where-Object {$_ -in '--verify','--once'})
  if($script:answers.Count){return $script:answers.Dequeue()}
  [pscustomobject]@{ExitCode=2;Output=@($signIn.Replace('HIDDEN',$(if($case -eq 'hidden'){'true'}else{'false'})) -split '(?<=,)')}
}
function Invoke-DreamSkinCodexWindowActivation {param($Codex,$Port);$script:forward++;return $true}
function Show-DreamSkinWallpaperWindow {$script:shown++}
$attachOwn=$true
. ([scriptblock]::Create($ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-DreamSkinOverlayPendingVerificationOutput'},$true).Extent.Text))
# The end of the start tells the manager, and leaves the next check to it.
$ending=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.IfStatementAst] -and $n.Extent.Text -match '^if \(\$startupPending\)|^if \(\$ResultToken\) \{\s+\$outcome'},$true))
if($ending.Count -ne 2){throw "The end of the start script has changed: $($ending.Count)"}
function Write-DreamSkinState {param($Path,$State);$script:written=$State.renderingPending}
function Write-DreamSkinStartResult {param($StateRoot,$Token,$Outcome,$Category,$AppearanceRecovery);$script:told="$Outcome $Category"}
function Test-Ending([string]$Told,$Pending){
  $state=[pscustomobject]@{port=9345};$script:written=$null;$script:told=''
  foreach($part in $ending){. ([scriptblock]::Create($part.Extent.Text)) 6>$null}
  if($script:told -cne $Told -or $script:written -ne $Pending){throw "The start ended with '$($script:told)', pending '$($script:written)' instead of '$Told', '$Pending'"}
}
foreach($case in 'apply','connect','shortcut','automatic','hidden','starting first'){
  $ResultToken=if($case -ne 'shortcut'){'a'*32};$ConnectionOnly=$case -in 'connect','automatic';$AutomaticConnection=$case -eq 'automatic'
  $startupPending=$signInPending=$forceInjectedAfterVerifyFailure=$false;$verifyDeadline=(Get-Date).AddSeconds(90);$verifyDelayMs=1
  $script:forward=$script:shown=0;$script:calls=@();$script:answers=[Collections.Queue]::new()
  if($case -eq 'starting first'){1..2|ForEach-Object{$script:answers.Enqueue([pscustomobject]@{ExitCode=1;Output=@('No verified Codex renderer on 127.0.0.1:9345')})}}
  . ([scriptblock]::Create($loop.Extent.Text)) 6>$null
  if(-not ($startupPending -and $signInPending)){throw "The page for signing in ended the start: $case"}
  $expected=if($case -eq 'starting first'){'--verify --once --verify'}else{'--verify'}
  if(($script:calls -join ' ') -ne $expected){throw "Wrong checks for ${case}: $($script:calls)"}
  if($script:forward -ne [int]($case -ne 'automatic') -or $script:shown -ne [int]($case -eq 'hidden')){throw "Wrong window handling for ${case}: $($script:forward) $($script:shown)"}
  Test-Ending $(if($ResultToken){'pending sign-in-required'}else{''}) $true
}
$ResultToken='a'*32;$signInPending=$false;Test-Ending 'pending none' $true
$startupPending=$false;Test-Ending 'success none' $null
'PASS: hidden valid payload remains pending; visible failure, wrong revision, missing runtime and invalid probe are rejected; signing in keeps the session'

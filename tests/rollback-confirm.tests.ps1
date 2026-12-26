$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
$file=Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'
$ast=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$null,[ref]$null)
foreach($name in 'Request-DreamSkinRollbackClose','Stop-DreamSkinCodexForRestart'){
  $fn=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
  . ([scriptblock]::Create($fn.Extent.Text))
}
$StateRoot='C:\fixture';$Port=9345;$codex='older'
$since=[datetime]'2026-01-01'
function New-Fixture($Id,$ParentId,$Line){[pscustomobject]@{ProcessId=$Id;ParentProcessId=$ParentId;CreationDate=$since.AddSeconds($Id);CommandLine=$Line}}
# An ordinary Codex (5) is open beside the one with the connection (1).
# Codex starts another helper while the prompt is open. Stop-DreamSkinCodex decides about it.
$ordinary=@((New-Fixture 5 0 'x'),(New-Fixture 6 5 'x --type=renderer'))
$connected=@(New-Fixture 1 0 'x --remote-debugging-port=9345 --user-data-dir=C:\tool')
function Get-DreamSkinPortListeners {param($Port) if($Port -eq 9345){[pscustomobject]@{OwningProcess=[uint32]1}}}
function Get-DreamSkinCodexProcessesExcept {
  param($Codex,$PreserveProcessIds)
  @($script:connected)+$script:ordinary+$(if($script:prompts){New-Fixture 7 1 'x --type=renderer'})|Where-Object {$_ -and $PreserveProcessIds -notcontains $_.ProcessId}
}
function Confirm-DreamSkinRestart { $script:prompts++;return $script:consent }
function Stop-DreamSkinCodex {param($Codex,$PreserveProcessIds,$ExpectedProcesses,[switch]$AllowForce,[switch]$AllowForceWhenHidden) if(!$ExpectedProcesses -or $AllowForce -or !$AllowForceWhenHidden){throw 'force'};$script:closed++;$script:request=($ExpectedProcesses.ProcessId -join ',')+' without '+($PreserveProcessIds -join ',')}
$prompts=0;$closed=0;$consent=$false
$report=$ast.Find({param($n) $n -is [Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if ($ResultToken) {') -and $n.Extent.Text.Contains('$reportedCategory')},$true)
function Write-DreamSkinStartResult {param($StateRoot,$Token,$Outcome,$Category,$AppearanceRecovery) $script:reported=$Category}
function Test-Report($Expected){
  $ResultToken='a'*32;$startFailureCategory='renderer-verification-failed';$script:reported=$null
  $startError=@{Exception=[Exception]::new('verification failed')}
  . ([scriptblock]::Create($report.Extent.Text))
  if($script:reported -cne $Expected){throw "Rollback reported $script:reported instead of $Expected"}
}
try{Request-DreamSkinRollbackClose}catch{}
Test-Report 'codex-close-failed'
$consent=$true;$LaunchGuard=$true
$script:rollbackClosePending=$false
try{Request-DreamSkinRollbackClose}catch{}
Test-Report 'renderer-verification-failed'
if($closed -or $prompts -ne 1){throw 'Guard or cancellation closed the app'}
$LaunchGuard=$false
$AutomaticConnection=$true
$script:rollbackClosePending=$false
try{Request-DreamSkinRollbackClose}catch{}
Test-Report 'renderer-verification-failed'
if($closed -or $prompts -ne 1){throw 'Automatic connection interrupted the session'}
$AutomaticConnection=$false
# Both claim the port, but only 1 listens. Leave 5 and its renderer alone.
$ordinary[0].CommandLine+=' --remote-debugging-port=9345'
Request-DreamSkinRollbackClose
Test-Report 'renderer-verification-failed'
if($closed -ne 1 -or $prompts -ne 2 -or $request -ne '1,7 without 5,6'){throw "Confirmation required, closed $request"}
$ordinary=@(New-Fixture 5 0 'x')
Request-DreamSkinRollbackClose -Preserve 5
if($closed -ne 2 -or $prompts -ne 3 -or $request -ne '1,7 without 5'){throw "Closed $request after a failed launch"}
& {
  function Stop-DreamSkinCodex {throw 'Window still open'}
  try{Request-DreamSkinRollbackClose}catch{}
  Test-Report 'codex-close-failed'
}
& {
  function Get-DreamSkinPortListeners {param($Port)}
  Request-DreamSkinRollbackClose
  if($closed -ne 2 -or $prompts -ne 4){throw 'A stale port caused a rollback prompt or close'}
  function Get-DreamSkinPortListeners {param($Port) throw 'TCP table unavailable'}
  $failure=$null
  try{Request-DreamSkinRollbackClose}catch{$failure="$_"}
  if($closed -ne 2 -or $prompts -ne 4 -or $failure -notmatch 'does not tell'){throw 'An unreadable TCP table must stop rollback'}
}
$connected=@();$prompts=0
Request-DreamSkinRollbackClose
if($closed -ne 2 -or $prompts){throw 'An ordinary Codex has no connection that must be closed'}
$ordinary=@(New-Fixture 5 0 $null);$failure=$null
try{Request-DreamSkinRollbackClose}catch{$failure="$_"}
if($closed -ne 2 -or $prompts -or $failure -notmatch 'does not tell'){throw 'Without its command line, nobody knows which Codex this is'}
# The approved restart failed. Open Codex again only when it is really gone.
# Somebody who agreed to the prompt can still keep a window. Only -RestartExisting ends that one, too.
function Stop-DreamSkinCodex {param($Codex,$ExpectedProcesses,[switch]$AllowForce,[switch]$AllowForceWhenHidden) if([bool]$AllowForce -ne [bool]$script:RestartExisting -or !$AllowForceWhenHidden -or $ExpectedProcesses.Count -ne 1){throw 'Wrong request'};$script:closes++;if($script:closeFails){throw 'close failed'}}
function Get-DreamSkinCodexProcesses {param($Codex) $script:left}
function Start-DreamSkinCodex {param($Codex) if($Codex -ne $script:currentCodex){throw 'Wrong version'};$script:opened++}
$currentCodex='current';$closes=0
$main=New-Fixture 1 0 'x';$helper=New-Fixture 2 1 'x --type=renderer'
foreach($case in @(
  @{Fails=$false;Left=@();Opened=0},
  @{Fails=$false;Left=@();Opened=0;Explicit=$true},
  @{Fails=$true;Left=@();Opened=1},
  @{Fails=$true;Left=@($helper);Opened=1},
  # Skydive has opened an ordinary one meanwhile, or another process has got the number.
  @{Fails=$true;Left=@($helper,(New-Fixture 5 0 'x'));Opened=1},
  @{Fails=$true;Left=@([pscustomobject]@{ProcessId=1;ParentProcessId=0;CreationDate=$since.AddMinutes(1);CommandLine='x'});Opened=1},
  @{Fails=$true;Left=@($main,$helper);Opened=0},
  @{Fails=$true;Left=@(New-Fixture 1 0 $null);Opened=0})){
  $closeFails=$case.Fails;$left=$case.Left;$opened=0;$failure=$null;$RestartExisting=[switch][bool]$case.Explicit
  try{Stop-DreamSkinCodexForRestart -Target 'older' -Processes @($main)}catch{$failure="$_"}
  if($opened -ne $case.Opened -or $failure -ne $(if($case.Fails){'close failed'})){throw "Wrong recovery after a failed close: $opened, $failure"}
}
if($closes -ne 8){throw 'Closing was repeated'}
# Whatever fails after the connected Codex was opened: once that one is closed, the user gets an
# ordinary one back. One that Skydive has opened already comes forward then.
function Invoke-DreamSkinStartupAppearanceRecovery {param($Transaction,$ConfigPath,$BackupPath)}
function Request-DreamSkinRollbackClose {param([int[]]$Preserve) $script:requests++;if($script:closeFails){throw 'kept'}}
$branches=@{}
foreach($node in $ast.FindAll({param($n) $n -is [Management.Automation.Language.CatchClauseAst] -or $n -is [Management.Automation.Language.IfStatementAst]},$true)){
  $text=$node.Extent.Text
  $name=if($text -match '^catch \{\s+\$launchError = \$_'){$text='try { throw $reason } '+$text;'launch'}
    elseif($text.StartsWith('if ($launchedWithCdp) {')){'state'}
    elseif($text.StartsWith('if ($launchedWithCdp -and -not $skinLooksRendered) {')){'renderer'}
  if($name){$branches.Add($name,[scriptblock]::Create($text))}
}
$currentCodex=$codex;$launchedWithCdp=$true;$skinLooksRendered=$false;$appearanceTransaction=$null
$debugLaunchBaselineProcessIds=@()
foreach($case in @(
  @{Branch='launch';Attempted=$true;Requests=1;Opened=1},
  @{Branch='launch';Attempted=$true;Fails=$true;Requests=1;Opened=0},
  # The user kept a window, or it could not be closed. There is no second prompt.
  @{Branch='launch';Attempted=$true;Kept=$true;Requests=0;Opened=0},
  # It failed before the connected one was opened, but the ordinary one was closed for it.
  @{Branch='launch';Closed=$true;Requests=0;Opened=1},
  @{Branch='launch';Requests=0;Opened=0},
  @{Branch='state';Requests=1;Opened=1},
  @{Branch='state';Fails=$true;Requests=1;Opened=0},
  @{Branch='renderer';Requests=1;Opened=1},
  @{Branch='renderer';Fails=$true;Requests=1;Opened=0})){
  $left=@(New-Fixture 5 0 'x');$requests=0;$opened=0
  $closeFails=[bool]$case.Fails;$debugLaunchAttempted=[bool]$case.Attempted;$closedExistingCodex=[bool]$case.Closed
  $reason=New-Object InvalidOperationException 'startup failed'
  if($case.Kept){$reason.Data['DreamSkinKeepWindow']=$true}
  try{. $branches[$case.Branch] 3>$null}catch{if($_.Exception -ne $reason -and $_.Exception.InnerException -ne $reason){throw}}
  if($requests -ne $case.Requests -or $opened -ne $case.Opened){throw "Wrong recovery of $($case.Branch): $requests, $opened"}
}
'PASS consent, helpers during the prompt, only the connected Codex and one reopened Codex after a failure'

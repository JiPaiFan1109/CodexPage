$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'
$ast=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$null,[ref]$null)
$fn=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Request-DreamSkinRollbackClose'},$true)
. ([scriptblock]::Create($fn.Extent.Text))
function Get-DreamSkinCodexProcessesExcept { @{ProcessId=1;CreationDate=1} }
function Confirm-DreamSkinRestart { $script:prompts++;return $script:consent }
function Stop-DreamSkinCodex {param($Codex,$PreserveProcessIds,$ExpectedProcesses,[switch]$AllowForce) if(!$ExpectedProcesses -or $AllowForce){throw 'force'};$script:closed++}
$prompts=0;$closed=0;$consent=$false
try{Request-DreamSkinRollbackClose}catch{}
$consent=$true;$LaunchGuard=$true
try{Request-DreamSkinRollbackClose}catch{}
if($closed -or $prompts -ne 1){throw 'Guard or cancellation closed the app'}
$LaunchGuard=$false
$AutomaticConnection=$true
try{Request-DreamSkinRollbackClose}catch{}
if($closed -or $prompts -ne 1){throw 'Automatic connection interrupted the session'}
$AutomaticConnection=$false
Request-DreamSkinRollbackClose
if($closed -ne 1 -or $prompts -ne 2){throw 'Confirmation required'}

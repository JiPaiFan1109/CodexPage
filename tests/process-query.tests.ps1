$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
$codex = [pscustomobject]@{ Executable = Join-Path $env:TEMP 'fake/ChatGPT.exe' }
function Get-CimInstance {
  [CmdletBinding()]param([string]$ClassName,[string]$Filter)
  if ($script:offline) { Write-Error 'fixture offline' }
}
$offline=$true
foreach ($action in @({Get-DreamSkinCodexProcesses -Codex $codex}, {Stop-DreamSkinCodex -Codex $codex})) {
  $seen=$false
  try { & $action } catch { if ($_.Exception.Message -ne 'fixture offline') {throw}; $seen=$true }
  if (-not $seen) {throw 'An unavailable process list must abort attempts to close or relaunch.'}
}
$offline=$false
if (@(Get-DreamSkinCodexProcesses -Codex $codex).Count) {throw 'An empty query result should remain empty.'}

function Test-DreamSkinPortAvailable { param([int]$Port) return $true }
$defaultMaximum=[scriptblock]::Create((Get-Command Select-DreamSkinRandomPort).Definition).Ast.ParamBlock.Parameters[1].DefaultValue.Value
if ($defaultMaximum -ne 49151) {throw 'Unexpected random port ceiling'}
1..20 | ForEach-Object {
  $candidate=Select-DreamSkinRandomPort
  if ($candidate -lt 20000 -or $candidate -gt 49151) {throw 'Dynamic range selected'}
}
if ((Select-DreamSkinPort -PreferredPort 55300) -ne 55300) {throw 'Explicit port was changed'}

$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'engine/scripts/video-windows.ps1')
# No real PID is read or stopped. A helper may exit on its own while Codex is closing.
$script:stamp=[datetime]::UtcNow
$started=$script:stamp.ToString('o')
$state=[pscustomobject]@{injectorPid=713;injectorStartedAt=$started;injectorPath='C:\fixture\injector.mjs'
  videoPid=713;videoStartedAt=$started;videoScript='C:\fixture\server.mjs';nodePath='C:\fixture\node.exe';port=9345}
function Get-Process {param($Id);return $script:handle}
function Get-CimInstance {
  param($ClassName,$Filter)
  if($script:stage -eq 'inspect'){$script:handle.HasExited=$true;return}
  [pscustomobject]@{ProcessId=713;ExecutablePath=$state.nodePath;CommandLine='node C:\fixture\injector.mjs --watch --port=9345 C:\fixture\server.mjs --config a --ready b'}
}
function Stop-Process {
  param($InputObject,[switch]$Force)
  $script:stops++
  if($script:stage -eq 'stop'){$script:handle.HasExited=$true}
  throw 'Process unavailable'
}
foreach($stage in @('inspect','stop','denied')){
  foreach($role in @('Injector','Video')){
    $script:handle=[pscustomobject]@{Id=713;ProcessName='node';StartTime=$script:stamp;HasExited=$false}
    $script:stops=0
    $result=$null;$errorMessage=$null
    try{$result=& ('Stop-DreamSkinRecorded'+$role) $state}catch{$errorMessage=$_.Exception.Message}
    if($stage -eq 'denied'){
      if(-not $errorMessage -or $result -or $script:stops -ne 1){throw "$role stop failure of a live process was ignored"}
    }elseif($errorMessage -or $result -ne $true -or $script:stops -ne [int]($stage -eq 'stop')){
      throw "$role helper exit during $stage blocked restore or was stopped twice. $errorMessage"
    }
  }
}
'PASS: 自然退出与停进程冲突时按原句柄确认，仍存活的进程阻止恢复。'

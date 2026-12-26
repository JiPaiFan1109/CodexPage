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

# Two folders that only a rule of some language takes for one. Windows tells them apart.
foreach ($pair in @(('C:\Users\stra' + [char]0xDF + 'e'), 'C:\Users\strasse'), @(('E:\caf' + [char]0xE9), ('E:\cafe' + [char]0x301))) {
  if (Test-DreamSkinPathEqual $pair[0] $pair[1]) {throw 'Two folders were taken for one'}
}
if (-not (Test-DreamSkinPathEqual 'C:\Program Files\X\' 'c:\program files\Y\..\x')) {throw 'One folder was taken for two'}

# Only the processes of this sign-in session count, also for the monitor when it has no native query.
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
function Initialize-DreamSkinCodexQuery {throw 'fixture'}
function Get-CimInstance {[CmdletBinding()]param([string]$ClassName,[string]$Filter) $script:asked="$ClassName $Filter"; [pscustomobject]@{ProcessId=7}}
foreach ($ask in @({Get-DreamSkinCodexSnapshot}, {Get-DreamSkinCodexProcesses -Codex $codex; [pscustomobject]@{ProcessId=7}})) {
  $asked=''
  if (@(& $ask)[0].ProcessId -ne 7 -or $asked -cne "Win32_Process Name = 'ChatGPT.exe' AND SessionId = $((Get-Process -Id $PID).SessionId)") {throw "Another query was sent: $asked"}
}

# A start without a record can still have an open profile, even if Windows withholds the command line.
& {
  $root=Join-Path ([IO.Path]::GetTempPath()) ('query-'+[guid]::NewGuid().ToString('N'))
  $profile=Join-Path $root 'cdp-profile'
  $null=[IO.Directory]::CreateDirectory($profile)
  try {
    $sessionId=[Diagnostics.Process]::GetCurrentProcess().SessionId
    function Get-Process {param($Name) if($stillOpen){[pscustomobject]@{SessionId=$sessionId;Path=$path}}}
    function Get-CimInstance {
      param($ClassName,$Filter)
      if($unavailable){throw 'No provider'}
      if($Filter -ceq "Name = 'ChatGPT.exe'"){$foreign}
      if($stillOpen){[pscustomobject]@{ProcessId=8;SessionId=$sessionId;ParentProcessId=1;CommandLine=$null;ExecutablePath=$path}}
    }
    function Assert-InspectionBlocked {
      $failure=$null
      try{$null=Test-DreamSkinWallpaperCodexOpen $root}catch{$failure="$_"}
      if($failure -notmatch 'restore-inspection-failed'){throw "Expected blocked inspection: $failure"}
    }
    $stillOpen=$true
    foreach($unavailable in $false,$true){
      foreach($path in $null,'C:\WindowsApps\OpenAI.Codex_1\app\ChatGPT.exe'){Assert-InspectionBlocked}
      $path='C:\WindowsApps\OpenAI.ChatGPT_1\app\ChatGPT.exe'
      if(Test-DreamSkinWallpaperCodexOpen $root){throw 'Standalone ChatGPT blocked uninstall'}
    }
    $stillOpen=$false
    if(Test-DreamSkinWallpaperCodexOpen $root){throw 'An empty session blocked uninstall'}
    $unavailable=$false
    $foreign=[pscustomobject]@{ProcessId=9;SessionId=($sessionId+1);CommandLine=$null}
    foreach($line in $null,'ChatGPT.exe --remote-debugging-port=9345',('ChatGPT.exe "--user-data-dir='+$profile+' backup"')){
      $foreign.CommandLine=$line
      if(Test-DreamSkinWallpaperCodexOpen $root){throw 'An unrelated sign-in blocked uninstall'}
    }
    $foreign.CommandLine='ChatGPT.exe --type=renderer "--user-data-dir='+$profile+'"'
    Assert-InspectionBlocked

    . (Join-Path $PSScriptRoot '../scripts/uninstall-app.ps1')
    function Initialize-DynamicMedia {}
    function Invoke-DynamicEngine {throw 'Uninstall must stop before requesting a restart'}
    # Silent uninstall skips the restore engine. It still needs the same diagnosis.
    $record=Join-Path $root 'state.json'
    try {
      foreach($active in $false,$true){
        if($active){[IO.File]::WriteAllText($record,'{}')}
        $failure=$null
        try{$null=Invoke-DynamicUninstallRestore $root -Silent}catch{$failure="$_"}
        if($failure -notmatch 'restore-inspection-failed'){throw "Wrong silent uninstall result (active=$active): $failure"}
      }
    } finally { [IO.File]::Delete($record) }
  } finally { [IO.Directory]::Delete($profile); [IO.Directory]::Delete($root) }
}

function Test-DreamSkinPortAvailable { param([int]$Port) return $true }
$defaultMaximum=[scriptblock]::Create((Get-Command Select-DreamSkinRandomPort).Definition).Ast.ParamBlock.Parameters[1].DefaultValue.Value
if ($defaultMaximum -ne 49151) {throw 'Unexpected random port ceiling'}
1..20 | ForEach-Object {
  $candidate=Select-DreamSkinRandomPort
  if ($candidate -lt 20000 -or $candidate -gt 49151) {throw 'Dynamic range selected'}
}
if ((Select-DreamSkinPort -PreferredPort 55300) -ne 55300) {throw 'Explicit port was changed'}

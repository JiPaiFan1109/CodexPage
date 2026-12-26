$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
# The fixture processes below stand in for the native process query.
function Get-DreamSkinCodexSnapshot { return @(Get-CimInstance Win32_Process) }
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-monitor-intent-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
$script:starts=0;$script:ordinary=$false
$install=[pscustomobject]@{Executable='C:\fixture\ChatGPT.exe'}
function Enter-DreamSkinOperationLock {return 'fixture-lock'}
function Exit-DreamSkinOperationLock {param($Mutex)}
function Get-DreamSkinRegisteredCodexInstalls {return $install}
function Get-CimInstance {param($ClassName,$Filter)
  $command=if($script:ordinary){'ChatGPT.exe'}else{'ChatGPT.exe --remote-debugging-port=9345'}
  [pscustomobject]@{ProcessId=222;ParentProcessId=1;ExecutablePath=$install.Executable;CommandLine=$command;CreationDate='new-start'}
}
function Get-DreamSkinVerifiedCdpIdentity {param($Port,$Codex);[pscustomobject]@{BrowserId='new-browser'}}
function Get-Process {param($Id);return $null}
function Get-DreamSkinProcessStartedAt {param($ProcessId);'2026-10-02T01:02:03.0000000Z'}
function Start-Process {param($FilePath,$ArgumentList,$WindowStyle,[switch]$PassThru,$RedirectStandardOutput,$RedirectStandardError)
  if($ArgumentList -notcontains 'new-browser'){throw 'Stale identity was reused'}
  $script:starts++;[pscustomobject]@{HasExited=$false;Id=333}
}
function Stop-DreamSkinInstanceWorker {param($Worker,[switch]$Remove)}
try {
  Write-DreamSkinRecoveryIntent $root ([pscustomobject]@{schemaVersion=1;port=9345;injectorPid=123;browserId='old-browser'})
  Invoke-DreamSkinInstanceMonitor $root -MaxCycles 2 -PollMilliseconds 0
  if($script:starts -ne 1){throw 'Missing state must recover exactly one worker using a freshly verified browser'}
  $script:starts=0
  [IO.File]::WriteAllText((Join-Path $root 'state.json'),'{"port":9')
  [IO.File]::WriteAllText((Join-Path $root 'multi-instance-status.json'),'{"Workers":[')
  Invoke-DreamSkinInstanceMonitor $root -MaxCycles 2 -PollMilliseconds 0
  if(@(Get-ChildItem -LiteralPath $root -Filter '*.corrupt-*.json').Count -ne 2){throw 'Monitor did not archive both corrupt inputs'}
  if($script:starts -ne 1){throw 'Corrupt state must recover exactly one worker using a freshly verified browser'}
  $script:ordinary=$true
  Invoke-DreamSkinInstanceMonitor $root -MaxCycles 1 -PollMilliseconds 0
  $status=Get-Content (Join-Path $root 'multi-instance-status.json') -Raw -Encoding UTF8|ConvertFrom-Json
  if($status.RecoveryState -ne 'connection-required' -or $script:starts -ne 1){throw 'Ordinary launch must be reported without restarting it'}
  Clear-DreamSkinRecoveryIntent $root
  Invoke-DreamSkinInstanceMonitor $root -MaxCycles 1 -PollMilliseconds 0
  $status=Get-Content (Join-Path $root 'multi-instance-status.json') -Raw -Encoding UTF8|ConvertFrom-Json
  if($status.Enabled -or $script:starts -ne 1){throw 'Explicit restore was undone'}
  $errorLog=Join-Path $root 'logs/multi-instance/monitor-error.log'
  if(Test-Path $errorLog){throw (Get-Content $errorLog -Raw)}
  # A new opt-in can arrive between status publication and the monitor wait.
  # The old implementation still scanned the process table with no session,
  # then sampled a second baseline that lost programs started meanwhile.
  $script:probes=0
  $script:waits=0
  $script:observedIds=@()
  function Get-DreamSkinCodexProcessIds { $script:probes++;return @(222,333) }
  function Wait-DreamSkinCodexLaunch {
    param([int[]]$KnownProcessIds,[int]$TimeoutMilliseconds,$Known,[switch]$Urgent)
    $script:waits++
    $script:observedIds=@($KnownProcessIds)
  }
  foreach($file in 'state.json','recovery-intent.json'){
    $script:waits=0
    $script:observedIds=@()
    function Write-DreamSkinInstanceStatus {
      param($Status,$Workers,$StateRoot)
      if(!$Status.Enabled){
        Write-DreamSkinState (Join-Path $StateRoot $file) ([pscustomobject]@{schemaVersion=1;port=9345;injectorPid=123;browserId='old-browser'})
      }
    }
    Invoke-DreamSkinInstanceMonitor $root -MaxCycles 2 -PollMilliseconds 1
    if($script:waits -ne 1 -or $script:probes -ne 0 -or ($script:observedIds -join ',') -cne '222'){
      throw 'Restored monitor used process scans or an unverified baseline'
    }
    [IO.File]::Delete((Join-Path $root $file))
  }
  if(Test-Path -LiteralPath $errorLog){throw 'Unexpected monitor failure'}
  $watch=[Diagnostics.Stopwatch]::StartNew()
  [CodexPage.LaunchGuardProbe]::WaitForSession($root,320)
  if($watch.ElapsedMilliseconds -lt 300){throw 'Missing state spun without waiting'}
  'PASS: lost session recovers once with fresh identity; ordinary launch is reported; restore stays disabled'
} finally {
  $resolved=[IO.Path]::GetFullPath($root)
  if(-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  Remove-Item -LiteralPath $resolved -Recurse -Force
}

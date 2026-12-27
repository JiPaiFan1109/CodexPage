$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'engine/scripts/theme-windows.ps1')
. (Join-Path $repo 'scripts/manager/connection.ps1')
function Assert($Value,$Message){if(!$Value){throw $Message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-health-'+[guid]::NewGuid().ToString('N'))
$stale=[datetime]::UtcNow.AddMinutes(-8)
$record=Join-Path $root 'state.json'
$intent=Join-Path $root 'recovery-intent.json'
$notice=Join-Path $root 'multi-instance-status.json'
$pause=Join-Path $root 'paused'
# Check the real lock probe with an isolated name and an actual other thread.
$lockName='Local\CodexPage.Test.'+[guid]::NewGuid().ToString('N')
Assert (!(Test-DynamicMonitorMutexHeld $lockName)) 'Nonexistent monitor reported busy'
$mutex=[Threading.Mutex]::new($false,$lockName)
$worker=[powershell]::Create()
$held=$false
try{
  Assert (!(Test-DynamicMonitorMutexHeld $lockName)) 'Idle mutex reported busy'
  $null=$worker.AddScript('param($name);$m=[Threading.Mutex]::OpenExisting($name);try{if(!$m.WaitOne(0)){throw "Unexpected owner"}; try{Start-Sleep -Seconds 5}finally{$m.ReleaseMutex()}}finally{$m.Dispose()}').AddArgument($lockName)
  $async=$worker.BeginInvoke()
  $timer=[Diagnostics.Stopwatch]::StartNew()
  while($timer.Elapsed.TotalSeconds -lt 4 -and !($held=Test-DynamicMonitorMutexHeld $lockName)){Start-Sleep -Milliseconds 25}
  Assert $held 'Did not detect a different owner'
  Assert (!$async.IsCompleted) 'Mutex check waited for the holder'
  $null=$worker.EndInvoke($async)
  Assert (!(Test-DynamicMonitorMutexHeld $lockName)) 'Released mutex stayed busy'
}finally{$worker.Dispose();$mutex.Dispose()}

# The scheduler, OS locks and installed files below are all fixtures.
# Do not touch even an existing CodexPage task on the test machine.
function Start-Process {throw 'unexpected launch'}
function Stop-Process {throw 'unexpected stop'}
function Test-DynamicMonitorMutexHeld {
  param($Name)
  if($Name -like '*.Operation'){return $script:mode -eq 'busy' -or ($script:mode -eq 'busy-later' -and $script:queried)}
  if($Name -like '*.MediaManager'){return $script:mode -eq 'media'}
  if($Name -like '*.InstanceMonitor.*'){return $script:mode -eq 'held' -or ($script:mode -eq 'held-later' -and $script:queried)}
  throw 'unexpected lock name'
}
function Get-DynamicExistingMonitorTask {
  param($Name)
  $script:queried++
  $spec=Get-DreamSkinBackgroundTaskSpec $root
  if($Name -cne $spec.Name){throw 'wrong task'}
  $actions=[pscustomobject]@{Count=1;Only=[pscustomobject]@{Type=0;Path=$spec.Executable;Arguments=$spec.Arguments;WorkingDirectory=$root}}
  $actions|Add-Member ScriptMethod Item {param($Index);if($Index -ne 1){throw 'wrong index'};$this.Only}
  $definition=[pscustomobject]@{
    RegistrationInfo=@{Source='CodexPage/background-monitor/1'}
    Principal=@{UserId=$spec.Sid;LogonType=3;RunLevel=0}
    Settings=@{AllowDemandStart=$true;MultipleInstances=2}
    Actions=$actions
  }
  $task=[pscustomobject]@{State=3;Enabled=$true;Definition=$definition;Log=$script:log}
  $task|Add-Member ScriptMethod Run {param($unused);$this.Log.Runs++}
  switch($script:mode){
    'denied'{throw 'scheduler unavailable'}
    'missing'{return}
    'disabled'{$task.Enabled=$false}
    'running'{$task.State=4}
    'queued'{$task.State=2}
    'owner'{$definition.Principal.UserId='S-1-5-21-9999-8765-5690-12345'}
    'admin'{$definition.Principal.RunLevel=1}
    'action'{$actions.Only.Arguments='--different'}
    'another'{$actions.Only.Path='C:\fixture\other.exe'}
    'folder'{$actions.Only.WorkingDirectory='C:\fixture'}
    'source'{$definition.RegistrationInfo.Source='other'}
    'parallel'{$definition.Settings.MultipleInstances=0}
    'demand'{$definition.Settings.AllowDemandStart=$false}
    'cancel'{$script:token.Active=$false}
    'slow'{$script:token.Clock=@{Elapsed=[timespan]::FromSeconds(31)}}
    'paused-later'{[IO.File]::WriteAllText($pause,'')}
    'restored-later'{[IO.File]::Delete($record)}
    'heartbeat-later'{[IO.File]::SetLastWriteTimeUtc($notice,[datetime]::UtcNow)}
    'record-later'{[IO.File]::SetLastWriteTimeUtc($record,[datetime]::UtcNow)}
  }
  return $task
}
try{
  foreach($sub in 'engine/scripts','engine/launcher'){[void][IO.Directory]::CreateDirectory((Join-Path $root $sub))}
  foreach($file in 'engine/scripts/background-task.ps1','engine/scripts/multi-instance.ps1'){
    Copy-Item -LiteralPath (Join-Path $repo $file) -Destination (Join-Path $root $file)
  }
  foreach($file in 'engine/launcher/CodexDynamicSkinLauncher.exe','installed-files.json','.update-gate'){
    [IO.File]::WriteAllText((Join-Path $root $file),'fixture')
  }
  $log=@{Runs=0}
  foreach($script:mode in 'ready','intent','busy','media','held','paused','no-opt-in','new-record','fresh','disabled','running','queued',
    'denied','missing','owner','admin','action','another','folder','source','parallel','demand','cancel','slow','paused-later','restored-later',
    'heartbeat-later','record-later','busy-later','held-later','invalid','invalid-intent','string-port','array-port','boolean-port','missing-browser','boolean-browser','numeric-browser','array-browser','different-root','installing'){
    foreach($file in $record,$intent,$pause,$notice){[IO.File]::Delete($file)}
    $active=if($script:mode -in 'intent','invalid-intent'){$intent}else{$record}
    if($script:mode -ne 'no-opt-in'){
      $text=if($script:mode -like 'invalid*'){'{"invalid"'}else{'{"port":9345,"browserId":"fixture"}'}
      switch($script:mode){
        'string-port'{$text='{"port":"9345","browserId":"fixture"}'}
        'array-port'{$text='{"port":[9345],"browserId":"fixture"}'}
        'boolean-port'{$text='{"port":true,"browserId":"fixture"}'}
        'missing-browser'{$text='{"port":9345}'}
        'boolean-browser'{$text='{"port":9345,"browserId":true}'}
        'numeric-browser'{$text='{"port":9345,"browserId":42}'}
        'array-browser'{$text='{"port":9345,"browserId":["fixture"]}'}
      }
      [IO.File]::WriteAllText($active,$text)
      if($script:mode -ne 'new-record'){[IO.File]::SetLastWriteTimeUtc($active,$stale)}
    }
    [IO.File]::WriteAllText($notice,'{}')
    if($script:mode -ne 'fresh'){[IO.File]::SetLastWriteTimeUtc($notice,$stale)}
    if($script:mode -eq 'paused'){[IO.File]::WriteAllText($pause,'')}
    $script:queried=$log.Runs=0
    $signal=Get-DynamicConnectionSignal $root
    $script:token=[hashtable]::Synchronized(@{Active=$true;Files=$signal.Files})
    $install=if($script:mode -eq 'different-root'){$repo}else{$root}
    $lock=$null
    try{
      if($script:mode -eq 'installing'){$lock=[IO.File]::Open((Join-Path $root '.update-gate'),'Open','ReadWrite','None')}
      $result=Invoke-DynamicMonitorHealth $install $root $signal $script:token
    }finally{if($lock){$lock.Dispose()}}
    $expected=[int]($script:mode -in 'ready','intent','string-port')
    Assert ($log.Runs -eq $expected -and ($result -eq 'requested') -eq [bool]$expected) "Mode $script:mode gave $result runs=$($log.Runs) queries=$script:queried"
    if($script:mode -eq 'held'){Assert ($result -eq 'late' -and !$script:queried) 'A monitor with the lock must be left alone'}
    if($script:mode -in 'busy','media','paused','no-opt-in','new-record','fresh','different-root'){Assert (!$script:queried) "Unnecessary scheduler lookup for $script:mode"}
    if($script:mode -like 'invalid*' -or $script:mode -like '*-browser' -or $script:mode -in 'array-port','boolean-port'){Assert ([IO.File]::ReadAllText($active) -ceq $text) 'A health check changed a damaged record'}
  }
  'PASS existing task only, lock checks, launch ownership, pause/restore, stale records, policy, update, cancellation and races'
}finally{
  if([IO.Directory]::Exists($root)){
    $resolved=(Resolve-Path -LiteralPath $root).ProviderPath
    if((Split-Path $resolved -Parent) -ine [IO.Path]::GetTempPath().TrimEnd('\') -or
        (Split-Path $resolved -Leaf) -cnotmatch '^codexpage-health-[a-f0-9]{32}$'){throw 'Invalid test path'}
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}

function Get-DynamicPendingRenderingState {
  param([string]$StateRoot,$State)
  # Only probe the verified browser, using trusted local runtime and fixed paths.
  # Never inject, activate a window or treat endpoint availability as playback.
  $node=Get-DreamSkinNodeRuntime
  $arguments=@((Join-Path $StateRoot 'engine/scripts/injector.mjs'),'--verify','--port',"$($State.port)",
    '--browser-id',$State.browserId,'--theme-dir',(Join-Path $StateRoot 'active-theme'),'--timeout-ms','2500','--poll-ms','150')
  if($State.videoPid){$arguments+=@('--video-state',(Join-Path $StateRoot 'video-ready.json'))}
  $probe=Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList $arguments
  $verdict=if($probe.ExitCode -eq 0){'connected'}
    elseif(Test-DreamSkinPendingVerificationOutput -Output $probe.Output){'waiting-visible'}
    elseif(Test-DreamSkinSignInVerificationOutput -Output $probe.Output){'waiting-sign-in'}
    else{'rendering-unverified'}

  try{
    $output=$probe.Output -join "`n"
    $encoding=[Text.UTF8Encoding]::new($false)
    $errorKinds=@('timeout','target-closed','evaluate-failed','other')
    $record=[ordered]@{
      timestamp=[datetime]::UtcNow.ToString('o')
      exitCode=$probe.ExitCode
      verdict=$verdict
      outputStatus='empty'
      outputLines=($probe.Output | Measure-Object).Count
      outputBytes=$encoding.GetByteCount($output)
      targets=@()
    }
    if(-not [string]::IsNullOrWhiteSpace($output)){
      $record.outputStatus='invalid-json'
      try{
        $payload=$output | ConvertFrom-Json -ErrorAction Stop
        $record.outputStatus='parsed'
        $record.targets=@(foreach($target in $payload.targets){
          $result=$target.result
          [ordered]@{
            hasError=[bool]$target.error
            errorKind=$(if($null -ne $target.errorKind){
              if($target.errorKind -is [string] -and $target.errorKind -cin $errorKinds){$target.errorKind}else{'other'}
            })
            verifySamples=$(if(($result.verifySamples -is [int] -or $result.verifySamples -is [long]) -and $result.verifySamples -ge 0){$result.verifySamples})
            verifyElapsedMs=$(if(($result.verifyElapsedMs -is [int] -or $result.verifyElapsedMs -is [long]) -and $result.verifyElapsedMs -ge 0){$result.verifyElapsedMs})
            lastSampleErrorKind=$(if($null -ne $result.lastSampleErrorKind){
              if($result.lastSampleErrorKind -is [string] -and $result.lastSampleErrorKind -cin $errorKinds){$result.lastSampleErrorKind}else{'other'}
            })
            failedChecks=$result.failedChecks
            documentVisibility=$result.documentVisibility
            scope=$result.scope
            viewport=$result.viewport
            video=$result.video
          }
        })
      }catch{}
    }
    # Keep only diagnostic fields. The full result may include visible page text.
    $line=($record | ConvertTo-Json -Depth 6 -Compress -ErrorAction Stop)+[Environment]::NewLine
    $path=Join-Path $StateRoot 'verify-probe.log'
    $checkPath=Get-Command Assert-DreamSkinNoReparseComponents -ErrorAction SilentlyContinue
    if($checkPath){Assert-DreamSkinNoReparseComponents -Path $path}
    if((Test-Path -LiteralPath $path -PathType Leaf -ErrorAction Stop) -and
      ((Get-Item -LiteralPath $path -Force -ErrorAction Stop).Length+$encoding.GetByteCount($line) -gt 256KB)){
      $previous=$path+'.previous'
      if($checkPath){Assert-DreamSkinNoReparseComponents -Path $previous}
      [IO.File]::Copy($path,$previous,$true)
      [IO.File]::WriteAllText($path,$line,$encoding)
    }else{
      [IO.File]::AppendAllText($path,$line,$encoding)
    }
  }catch{}
  return $verdict
}

# The timer only compares local timestamps. The probe worker verifies
# the actual session and reads any advisory status away from the UI thread.
function Get-DynamicConnectionSignal {
  param([string]$StateRoot)
  try{
    $record=[IO.File]::GetLastWriteTimeUtc((Join-Path $StateRoot 'state.json')).ToFileTimeUtc()
    $intent=[IO.File]::GetLastWriteTimeUtc((Join-Path $StateRoot 'recovery-intent.json')).ToFileTimeUtc()
    $paused=[IO.File]::Exists((Join-Path $StateRoot 'paused'))
    $enabled=($record -or $intent) -and !$paused
    $monitor=0
    $late=$false
    if($enabled){
      $written=[IO.File]::GetLastWriteTimeUtc((Join-Path $StateRoot 'multi-instance-status.json'))
      $age=([datetime]::UtcNow-$written).TotalSeconds
      if($age -ge 0 -and $age -le 90){$monitor=$written.Ticks}
      $late=$age -ge 180 -and [Math]::Max($record,$intent) -le [datetime]::UtcNow.AddMinutes(-3).ToFileTimeUtc()
    }
    return [pscustomobject]@{Files="$record|$intent|$paused";Monitor=$monitor;Late=$late;Enabled=$enabled;Summary=$null;LaunchIssue=$null;Mixed=$null;HintUntil=$null;Checked=[datetime]::UtcNow}
  }catch{return $null}
}

function Test-DynamicMonitorMutexHeld {
  param([string]$Name)
  $mutex=$null
  if(![Threading.Mutex]::TryOpenExisting($Name,[ref]$mutex)){return $false}
  $owned=$false
  try{
    try{$owned=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$owned=$true}
    return !$owned
  }finally{
    if($owned){$mutex.ReleaseMutex()}
    $mutex.Dispose()
  }
}

function Get-DynamicExistingMonitorTask {
  param([string]$Name)
  $service=New-Object -ComObject 'Schedule.Service'
  $service.Connect()
  return $service.GetFolder('\').GetTask($Name)
}

# Only a separate, rate-limited health check can wake the existing task.
# Never register, migrate, enable, stop or replace anything here. Ordinary
# probes (including a manual recheck) always remain read-only.
function Invoke-DynamicMonitorHealth {
  param([string]$InstallRoot,[string]$StateRoot,$Signal,$Request)
  if(!$Request.Active -or !$Signal.Enabled -or !$Signal.Late -or $Signal.Files -cne $Request.Files){return}
  $gate=$null
  try{
    if(!(Test-DreamSkinPathEqual $InstallRoot $StateRoot)){return}
    foreach($file in 'installed-files.json','engine/scripts/background-task.ps1','engine/scripts/multi-instance.ps1',
        'engine/launcher/CodexDynamicSkinLauncher.exe','.update-gate'){
      $path=Join-Path $InstallRoot $file
      if(![IO.File]::Exists($path)){return}
      Assert-DreamSkinNoReparseComponents $path
    }
    foreach($file in 'state.json','recovery-intent.json','paused','multi-instance-status.json'){
      Assert-DreamSkinNoReparseComponents (Join-Path $StateRoot $file)
    }
    . (Join-Path $InstallRoot 'engine/scripts/background-task.ps1')
    . (Join-Path $InstallRoot 'engine/scripts/multi-instance.ps1') -StateRoot $StateRoot
    $spec=Get-DreamSkinBackgroundTaskSpec $StateRoot
    $operation="Local\CodexDynamicSkin.$($spec.Sid).Operation"
    $media=Get-DreamSkinMediaManagerMutexName
    $monitor=Get-DreamSkinInstanceMonitorMutexName $StateRoot
    if((Test-DynamicMonitorMutexHeld $operation) -or (Test-DynamicMonitorMutexHeld $media)){return}
    $state=Read-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -ReadOnly
    if(!$state){$state=Read-DreamSkinRecoveryIntent -StateRoot $StateRoot -ReadOnly}
    if(!$state -or $state.browserId -isnot [string] -or !(Test-DreamSkinBrowserId $state.browserId) -or
       ($state.port -isnot [int] -and $state.port -isnot [long] -and
        !($state.port -is [string] -and $state.port -cmatch '^[0-9]{4,5}$'))){return}
    Assert-DreamSkinPort $state.port
    if(Test-DynamicMonitorMutexHeld $monitor){return 'late'}
    $task=Get-DynamicExistingMonitorTask $spec.Name
    if(!$task -or !$task.Enabled -or $task.State -ne 3 -or !(Test-DreamSkinOwnedBackgroundTask $task $spec)){return 'late'}
    $definition=$task.Definition
    $monitorAction=$definition.Actions.Item(1)
    if($monitorAction.Type -ne 0 -or !(Test-DreamSkinPathEqual $monitorAction.WorkingDirectory $spec.Root) -or
       !$definition.Settings.AllowDemandStart -or $definition.Settings.MultipleInstances -ne 2){return 'late'}
    if(!$task.Enabled -or $task.State -ne 3 -or !$Request.Active){return}
    # Recheck after potentially slow Task Scheduler queries. Never wait for
    # a user operation or keep a mutex while talking to the scheduler.
    $gate=[IO.File]::Open((Join-Path $StateRoot '.update-gate'),'Open','Read','ReadWrite')
    $now=Get-DynamicConnectionSignal $StateRoot
    if(!$now.Enabled -or !$now.Late -or $now.Files -cne $Request.Files -or
       (Test-DynamicMonitorMutexHeld $operation) -or (Test-DynamicMonitorMutexHeld $media) -or
       (Test-DynamicMonitorMutexHeld $monitor) -or !$Request.Active){return}
    # The launcher's own update gate and mutex arbitrate a last-moment
    # race. Never hold a file open while a scheduler call is in progress.
    $gate.Dispose()
    $gate=$null
    if(!$Request.Active -or ($Request.Clock -and $Request.Clock.Elapsed.TotalSeconds -gt 30)){return}
    $null=$task.Run($null)
    return 'requested'
  }catch{
    # No evidence of a safe recovery. Keep the live connection result.
    return
  }finally{if($gate){$gate.Dispose()}}
}

function Get-DynamicCodexProcessStart {
  param([int]$ProcessId)
  $current=$process=$null
  try{
    $process=[Diagnostics.Process]::GetProcessById($ProcessId)
    $current=[Diagnostics.Process]::GetCurrentProcess()
    if($process.ProcessName -ieq 'ChatGPT' -and $process.SessionId -eq $current.SessionId){
      return $process.StartTime.ToUniversalTime()
    }
  }catch{}finally{
    if($process){$process.Dispose()}
    if($current){$current.Dispose()}
  }
}

function Get-DynamicLaunchIssue {
  param($Notice,[datetime]$Updated,$Signal)
  # A fresh heartbeat can carry an old decision. Check both timestamps,
  # and reject ambiguous windows, exited processes and recycled IDs.
  $guard=$Notice.LaunchGuard
  $ids=$Notice.ProcessesWithoutConnection
  if($guard.Decision -isnot [string] -or $guard.Decision -cnotin 'updating','throttled','source-missing','other-profile' -or
     $ids -isnot [array] -or $ids.Count -ne 1){return}
  foreach($number in @($guard.ProcessId,$ids[0])){
    if(($number -isnot [int] -and $number -isnot [long]) -or $number -lt 1 -or $number -gt [int]::MaxValue){return}
  }
  if($ids[0] -ne $guard.ProcessId){return}
  try{
    $at=if($guard.At -is [datetime]){$guard.At}else{
      [datetime]::Parse($guard.At,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind)
    }
    $at=$at.ToUniversalTime()
    if($at -gt $Updated -or $at -lt [datetime]::UtcNow.AddSeconds(-90)){return}
    $start=Get-DynamicCodexProcessStart $guard.ProcessId
    if($start -and $start -le $at){
      $Signal.HintUntil=$at.AddSeconds(90)
      return $guard.Decision
    }
  }catch{}
}

function Get-DynamicConnectionHint {
  param([string]$StateRoot,$Signal)
  # This can explain a missing connection, never authorize a launch or prove success.
  if(!$Signal.Monitor){return}
  try{
    $path=Join-Path $StateRoot 'multi-instance-status.json'
    $file=[IO.FileInfo]::new($path)
    if($file.Length -gt 64KB -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){return}
    $notice=[IO.File]::ReadAllText($path) | ConvertFrom-Json -ErrorAction Stop
    if($notice.Enabled -isnot [bool] -or !$notice.Enabled -or $notice.RecoveryState -isnot [string] -or $notice.RecoveryState -cnotin @('monitoring','reconnecting','waiting-for-codex','connection-required')){return}
    $stamp=if($notice.UpdatedAt -is [datetime]){$notice.UpdatedAt}else{
      [datetime]::Parse($notice.UpdatedAt,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind)
    }
    $age=([datetime]::UtcNow-$stamp.ToUniversalTime()).TotalSeconds
    if($age -lt 0 -or $age -gt 90){return}
    $Signal.HintUntil=$stamp.ToUniversalTime().AddSeconds(90)
    if($notice.RecoveryState -ceq 'connection-required'){
      $Signal.LaunchIssue=Get-DynamicLaunchIssue $notice $stamp.ToUniversalTime() $Signal
      if($notice.Ports -is [array] -and $notice.Ports.Count -and
         $notice.ProcessesWithoutConnection -is [array] -and $notice.ProcessesWithoutConnection.Count){
        $Signal.Mixed=[pscustomobject]@{Updated=$stamp.ToUniversalTime();Notice=$notice;Files=$Signal.Files;Monitor=$Signal.Monitor}
      }
    }
    $Signal.Summary=@($notice.Monitor.Id,$notice.RecoveryState,($notice.Ports -join ','),($notice.ProcessesWithoutConnection -join ','),
      ($notice.Workers.Id -join ','),$notice.VideoFallback,$Signal.LaunchIssue) -join '|'
    if($notice.RecoveryState -ne 'monitoring'){return $notice.RecoveryState}
  }catch{}
}

function Test-DynamicLiveWallpaperWorker {
  param([string]$StateRoot,$Worker)
  $process=$self=$null
  try{
    if(($Worker.Id -isnot [int] -and $Worker.Id -isnot [long]) -or $Worker.Id -lt 1 -or $Worker.Id -gt [int]::MaxValue -or
       $Worker.BrowserId -isnot [string] -or !(Test-DreamSkinBrowserId $Worker.BrowserId)){return $false}
    $started=ConvertTo-DreamSkinHelperStartTime $Worker.StartedAt
    $process=Get-Process -Id $Worker.Id -ErrorAction Stop
    $self=[Diagnostics.Process]::GetCurrentProcess()
    return $process.SessionId -eq $self.SessionId -and $process.StartTime.ToUniversalTime().ToString('o') -ceq $started -and
      (Test-DreamSkinPathEqual $process.Path (Join-Path $StateRoot 'engine/runtime/node/node.exe'))
  }catch{return $false}finally{
    if($process){$process.Dispose()}
    if($self){$self.Dispose()}
  }
}

# A monitor can be displaying wallpaper in a secondary instance while the
# saved session is absent. This result describes the badge only. It never
# promotes a worker to the primary session or authorizes a wallpaper change.
function Test-DynamicPartialCodexConnection {
  param([string]$StateRoot,$Candidate,$Codex,$State,[bool]$Connected)
  try{
    if(!$State -and !(Read-DreamSkinRecoveryIntent -StateRoot $StateRoot -ReadOnly)){return $false}
    $notice=$Candidate.Notice
    if(($notice.VerifiedConnections -isnot [int] -and $notice.VerifiedConnections -isnot [long]) -or
       $notice.VerifiedConnections -ne $notice.Ports.Count -or $notice.VerifiedConnections -lt 1){return $false}
    $ids=@($notice.ProcessesWithoutConnection | Where-Object {($_ -is [int] -or $_ -is [long]) -and $_ -gt 0 -and $_ -le [int]::MaxValue})
    if(!$ids.Count){return $false}
    # Use only the registered application and this installation's live
    # profile. Never discover a destination from a status file.
    $rows=@(Get-DreamSkinCodexProcesses -Codex $Codex)
    $ordinary=@(Get-DreamSkinCodexMainProcesses $rows | Where-Object {
      $ids -contains [int]$_.ProcessId -and $_.CreationDate -is [datetime] -and $_.CreationDate.ToUniversalTime() -le $Candidate.Updated -and
      ![string]::IsNullOrWhiteSpace($_.CommandLine) -and $_.CommandLine -notmatch '--remote-debugging-port' -and
      !(Test-DreamSkinHelperCommandLine $_.CommandLine)
    })
    if(!$ordinary.Count){return $false}
    $managed=@(Get-DreamSkinManagedMain -StateRoot $StateRoot -Processes $rows | Where-Object {
      $_.Process.CreationDate -is [datetime] -and $_.Process.CreationDate.ToUniversalTime() -le $Candidate.Updated -and
      $notice.Ports -contains $_.Port -and (!$Connected -or $_.Port -eq $State.port)
    })
    if($managed.Count -ne 1){return $false}
    $target=$managed[0]
    $signal=Get-DynamicConnectionSignal $StateRoot
    if(!$signal.Enabled -or $signal.Files -cne $Candidate.Files -or $signal.Monitor -ne $Candidate.Monitor){return $false}
    if(!$Connected){
      $workers=@($notice.Workers | Where-Object {($_.Port -is [int] -or $_.Port -is [long]) -and $_.Port -eq $target.Port})
      if($workers.Count -ne 1 -or !(Test-DynamicLiveWallpaperWorker $StateRoot $workers[0])){return $false}
      $identity=Get-DreamSkinVerifiedCdpIdentity -Port $target.Port -Codex $Codex -ExpectedProcess $target.Process
      if(!$identity -or $identity.BrowserId -cne $workers[0].BrowserId -or !(Test-DynamicLiveWallpaperWorker $StateRoot $workers[0])){return $false}
    }elseif(!(Test-DreamSkinCodexPortOwner -Port $target.Port -Codex $Codex -ExpectedProcess $target.Process)){return $false}
    $signal=Get-DynamicConnectionSignal $StateRoot
    return $signal.Enabled -and $signal.Files -ceq $Candidate.Files -and $signal.Monitor -eq $Candidate.Monitor -and
      $Candidate.Updated -ge [datetime]::UtcNow.AddSeconds(-90)
  }catch{return $false}
}

function Get-DynamicCodexConnection {
  param([string]$StateRoot=(Join-Path $env:LOCALAPPDATA 'CodexDynamicSkin'),$ObservePrevious)
  $signal=Get-DynamicConnectionSignal $StateRoot
  $notice=Get-DynamicConnectionHint $StateRoot $signal
  $mixed=$signal.Mixed
  if($mixed){$signal.Mixed=$null}
  # A stable one-minute heartbeat does not need Store discovery or a rendering
  # check. Reuse only a badge, for at most five minutes. All actions verify live.
  if($ObservePrevious -and !$mixed -and !$ObservePrevious.Partial -and $signal.Summary -and $signal.Files -ceq $ObservePrevious.Signal.Files -and
      $signal.Summary -ceq $ObservePrevious.Signal.Summary -and
      ($ObservePrevious.Reason -eq 'connected' -or $ObservePrevious.Automatic -in 'waiting-for-codex','connection-required') -and
      $ObservePrevious.Signal.Checked -gt [datetime]::UtcNow.AddMinutes(-5) -and $ObservePrevious.Signal.Checked -le [datetime]::UtcNow){
    $badge=$ObservePrevious.PSObject.Copy()
    $signal.Checked=$ObservePrevious.Signal.Checked
    $badge.Signal=$signal
    if($badge.PSObject.Properties['RenderingVerified']){$badge.RenderingVerified=$false}
    return $badge
  }
  try {
    $codex=Get-DreamSkinCodexInstall
    $connected=$false
    $version=$codex.Version
    $process=$errorDetail=$state=$null
    $renderingVerified=$false
    $reason='no-session'
    if(Get-Command Read-DreamSkinState -ErrorAction SilentlyContinue){
      try{
        $reason='state-unreadable'
        $state=Read-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -ReadOnly
        $reason='no-session'
        if($state -and $state.port){
          $reason='endpoint-unavailable'
          $verified=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $state.port -PreferredInstall $codex
          if($verified){
            $reason='session-changed'
            if($verified.Identity.BrowserId -ceq $state.browserId){
              $version=$verified.Codex.Version
              $reason='rendering-unverified'
              # Publish the rendering verdict only after both identity checks.
              # A blocked listener query or a lost session invalidates that sample.
              if($state.renderingPending -eq $true -and -not (Test-DreamSkinPaused -StateRoot $StateRoot)){
                $verdict=Get-DynamicPendingRenderingState -StateRoot $StateRoot -State $state
                $process=@(Get-DreamSkinPortListeners -Port $state.port)[0].OwningProcess
                $fresh=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $state.port -PreferredInstall $codex
                if(-not $fresh -or $fresh.Identity.BrowserId -cne $state.browserId){$reason='session-changed'}
                else{
                  $reason=$verdict
                  $connected=$true
                  $renderingVerified=$verdict -eq 'connected'
                }
              }else{
                # A healthy endpoint (including a pause) proves connectivity only.
                $connected=$true
                $reason='connected'
              }
            }
          }
        }
      }catch{$errorDetail=$_.Exception.Message}
    }else{
      $reason='detection-unavailable'
      $errorDetail='连接检测组件不可用，请重新安装壁纸软件。'
    }
    $message='已安装 Codex '+$version+'，点击左下角 Codex 图标即可连接。'
    if($reason -eq 'endpoint-unavailable'){$message='已安装 Codex '+$version+'，与 Codex 的连接已断开，请点击左下角 Codex 图标重新连接。'}
    if($reason -eq 'session-changed'){$message='已安装 Codex '+$version+'，与 Codex 的连接已断开，请点击左下角 Codex 图标重新连接。'}
    if($errorDetail){$message=Get-DynamicUserErrorMessage $errorDetail Open}
    if($connected){$message='连接成功 · Codex '+$version}
    if($reason -eq 'waiting-visible'){$message='Codex 窗口当前未显示。请切换到 Codex，显示后会自动检查壁纸；也可点击左下角 Codex 图标重新检查。'}
    if($reason -eq 'waiting-sign-in'){$message='Codex 停在登录或欢迎页面。完成登录并进入主界面后，壁纸会自动显示。'}
    if($reason -eq 'rendering-unverified'){$message='已连接 Codex，暂时无法确认壁纸已显示。请切换到 Codex，再点击左下角 Codex 图标重新检查。'
    if($errorDetail){$message=Get-DynamicUserErrorMessage $errorDetail Open}}
    $hint=if(!$connected -and !$errorDetail){$notice}
    $detail=$null
    switch($hint){
      'reconnecting' {$message='正在尝试连接新打开的 Codex。可以继续使用当前窗口。'}
      'waiting-for-codex' {$message='下次打开 Codex 时，CodexPage 会尝试自动连接壁纸。'}
      'connection-required' {
        $detail='完全退出后再打开'
        $message='当前窗口可以继续使用。请先完成正在进行的任务。'
        switch($signal.LaunchIssue){
          'updating' {$detail='更新完成后再试';$message='启动时正在更新。请等更新和当前任务完成后再试。'}
          'throttled' {$detail='请稍后再试';$message='短时间内已多次尝试连接。请等当前任务完成，稍后再试。'}
          'source-missing' {$detail='请重新选择壁纸';$message='找不到原壁纸文件。请恢复文件或重新选择壁纸，等当前任务完成后再连接。'}
          'other-profile' {$detail='请用默认方式打开';$message='这次启动使用了其他配置或特殊参数。请先完成当前任务。'}
        }
        $message+="`n"+'如需自动重连，请右键单击任务栏右下角的 Codex 图标，'+
          "`n"+'完全退出 Codex，再从常用入口打开。'+
          "`n"+'只关闭窗口时，Codex 可能仍在后台运行。'
      }
    }
    $partial=$false
    if($mixed -and !$errorDetail -and $reason -in 'connected','no-session','endpoint-unavailable','session-changed'){
      $hostInstall=if($connected){$verified.Codex}else{$codex}
      $partial=Test-DynamicPartialCodexConnection $StateRoot $mixed $hostInstall $state $connected
      if($partial){
        $message='部分 Codex 窗口已连接。未连接的窗口仍可继续使用。'
        $message+="`n"+'如需连接其他窗口，请先完成正在进行的任务，再完全退出 Codex 后重新打开。'
      }
    }
    [pscustomobject]@{Available=$true
    Signal=$signal
    Partial=$partial
    Automatic=$hint
    AutomaticDetail=$detail
    Connected=$connected
    RenderingVerified=$renderingVerified
    Version=$version
    Message=$message
    Executable=$codex.Executable
    Error=$errorDetail
    Process=$process
    Reason=$reason}
  }catch{
    [pscustomobject]@{Available=$false
    Signal=$signal
    Connected=$false
    Version=$null
    Message=(Get-DynamicUserErrorMessage $_.Exception Locate)
    Executable=$null
    Error=$_.Exception.Message
    Reason='install-unavailable'}
  }
}

function Start-DynamicManagerStartup {
  $ui=$script:SkinManager
  if($ui.StartupStarted -or $ui.Busy){return}
  # ContentRendered can fire again. Never repeat a cancelled connection prompt.
  $ui.StartupStarted=$true
  $ui.StartupConnectionPending=$true
  # Show the saved collection before host discovery or a restart confirmation.
  Start-DynamicManagerWork LibraryLoad
}

function Start-DynamicCodexConnectionWork {
  $ui=$script:SkinManager
  if($ui.Busy){return}
  if(-not $ui.Connection.Available -and -not $ui.PrepareOnly){
    try { Show-DynamicCodexLocateDialog }
    catch { Show-DynamicManagerFailure $_.Exception Locate }
    return
  }
  if(-not $ui.PrepareOnly -and ($ui.Connection.Automatic -eq 'reconnecting' -or $ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified','connection-unverified'))){Start-DynamicManagerWork ConnectionProbe Manual
  return}
  if($ui.PrepareOnly -or $ui.Connection.Connected){Start-DynamicManagerWork Refresh
  return}
  Start-DynamicManagerWork Open
}

function Show-DynamicCodexLocateDialog {
  Show-DynamicManagerConfirmation -Title '选择 Codex' -Message '请选择平时用来打开 Codex 的快捷方式。也可选择 Codex 安装文件夹中的 ChatGPT.exe。' -AcceptText '选择文件' -Action {Select-DynamicCodexFile}
}

function Select-DynamicCodexFile {
  $ui=$script:SkinManager
  Add-Type -AssemblyName PresentationFramework
  $dialog=New-Object Microsoft.Win32.OpenFileDialog
  $dialog.Title='选择 Codex'
  $dialog.Filter='Codex 快捷方式或程序|*.lnk;*.exe|快捷方式|*.lnk|程序文件|ChatGPT.exe'
  $dialog.Multiselect=$false
  $dialog.CheckFileExists=$true
  $dialog.DereferenceLinks=$false
  $dialog.InitialDirectory=[Environment]::GetFolderPath('StartMenu')
  $dialogInstruction='请选择平时用来打开 Codex 的快捷方式。也可选择 Codex 安装文件夹中的 ChatGPT.exe。'
  try {
    if(!(Show-DynamicManagerDialog $dialog -FilePicker) -or !(Test-DynamicDialogReady)){return}
    try {
      $install=Resolve-DreamSkinCodexManualSelection -Path $dialog.FileName
      Write-DreamSkinManualCodexSelection -StateRoot $ui.StateRoot -Install $install | Out-Null
      $ui.Connection=[pscustomobject]@{Available=$true
      Connected=$false
      Version=$install.Version
      Message='已定位 Codex，点击左下角 Codex 图标即可连接。'
      Executable=$install.Executable
      Error=$null
      Reason='manual-selection'}
      Update-DynamicManagerConnectionBadge
      Start-DynamicManagerWork Open
    } catch {
      Show-DynamicManagerFailure $_.Exception Locate
    }
  } finally { $dialog=$null }
}

function Connect-DynamicCodex {
  param([Parameter(Mandatory)][string]$StateRoot,[switch]$Automatic,[scriptblock]$Report)
  # Recheck in the worker: the icon's last result may already be stale.
  $connection=Get-DynamicCodexConnection -StateRoot $StateRoot
  $missingSource=$connection.Available -and (Test-DreamSkinExternalSourceMissing -StateRoot $StateRoot)
  if($script:DynamicManagerRequest){Enter-DynamicManagerAction}
  if($missingSource){
    # A temporarily unavailable drive is not a request to pause future launches.
    if($Automatic){
      $connection.Message='暂时找不到外部壁纸，已保留当前窗口和设置。请接回原磁盘，或选择本机壁纸。'
      return [pscustomobject]@{Connection=$connection;Cancelled=$false;Missing=$true;Error=$null}
    }
    Invoke-DynamicEngine -StateRoot $StateRoot -Report $Report
    $connection.Message='找不到正在使用的外部壁纸，已打开 Codex 的原始外观。请重新连接原磁盘，或改用本机图片和视频。'
    return [pscustomobject]@{Connection=$connection
    Cancelled=$false
    Missing=$true
    Error=$null}
  }
  $cancelled=$false
  $failure=$null
  if(-not $connection.Available){$failure=$connection.Message}
  elseif(-not $connection.Connected -and $connection.Reason -ne 'rendering-unverified'){
    $deferred=$false
    try{
      if($Automatic){
        $outcome=Invoke-DynamicEngine -StateRoot $StateRoot -ConnectionOnly -AutomaticConnection -Report $Report
        $deferred=($outcome -is [bool] -and !$outcome)
      }else{Invoke-DynamicEngine -StateRoot $StateRoot -ConnectionOnly -Report $Report}
    }
    catch{
      if(Test-DynamicOperationCancelled $_.Exception){$cancelled=$true}
      else{$failure=$_.Exception}
    }
    if($script:DynamicManagerRequest){Start-DynamicResultCheck}
    $connection=Get-DynamicCodexConnection -StateRoot $StateRoot
    if(-not $deferred -and -not $cancelled -and -not $failure -and -not $connection.Connected){$failure=[Exception]::new('应用失败：cdp-endpoint-unavailable')}
  }
  if($failure){$connection.Message=Get-DynamicUserErrorMessage $failure Open}
  [pscustomobject]@{Connection=$connection
  Cancelled=$cancelled
  Error=$failure}
}

function Show-DynamicConnectionWaiting {
  $ui=$script:SkinManager
  $title='暂时无法确认壁纸已显示'
  $text='请先切换到 Codex 查看壁纸，再返回这里点击“重新检查”。'
  if($ui.Connection.Reason -eq 'waiting-visible'){$title='请先显示 Codex 窗口'
  $text='Codex 窗口当前未显示，暂时无法检查壁纸。请切换到 Codex，再返回这里点击“重新检查”。'}
  if($ui.Connection.Reason -eq 'waiting-sign-in'){$title='请先进入 Codex 主界面'
  $text='Codex 停在登录或欢迎页面。请切换到 Codex 登录，并完成欢迎步骤；进入主界面后壁纸会自动显示，不用重新应用。'}
  Show-DynamicManagerConfirmation -Title $title -Message $text -AcceptText '重新检查' -Action {Start-DynamicManagerWork ConnectionProbe Manual}
  $ui.Controls.ConfirmCancelButton.Content='稍后处理'
}

# Use the icon belonging to the already detected installation. No additional
# package discovery, process scan, download or private cache at window startup.
function Set-DynamicConnectionIcon {
  param($Manager)
  $image=$Manager.Controls.CodexIcon
  if(!$image -or $image.Source -or !$Manager.Connection.Available){return}
  try{
    $exe=[string]$Manager.Connection.Executable
    if($exe -notmatch '^[a-z]:[\\/]' -or [IO.Path]::GetExtension($exe) -ine '.exe'){return}
    $icon=Join-Path ([IO.Path]::GetDirectoryName($exe)) 'resources/chatgpt-app-light.ico'
    $file=[IO.FileInfo]::new($icon)
    if(!$file.Exists -or $file.Length -gt 2MB){return}
    $bitmap=Read-DynamicManagerBitmap $file.FullName
    if($bitmap){
      $image.Source=$bitmap
      $Manager.Controls.CodexIconFallback.Visibility='Collapsed'
    }
  }catch{
    # Manual selection and the status badge must still work without the icon.
  }
}

function Update-DynamicManagerConnectionBadge {
  $ui=$script:SkinManager
  if(-not $ui.Controls.ConnectionBadge){return}
  Set-DynamicConnectionIcon $ui
  $ui.Controls.ConnectionBadge.Visibility='Visible'
  $ui.Controls.ConnectionBadgeText.Text=[string][char]0x00d7
  $color='#E25563'
  if($ui.Connection.Connected){$color='#2CC17C'
  $ui.Controls.ConnectionBadgeText.Text=[string][char]0x2713}
  if($ui.Connection.Partial -or $ui.Connection.Automatic -or $ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified','connection-unverified')){$color='#2B4F8E'
  $ui.Controls.ConnectionBadgeText.Text='…'}
  $ui.Controls.ConnectionBadge.Background=[Windows.Media.BrushConverter]::new().ConvertFromString($color)
  if($ui.Controls.ConnectionLabel){
    $ui.Controls.ConnectionLabel.Text="未找到 Codex`n请点击图标"
    $ui.Controls.ConnectionDetail.Text='手动指定 Codex'
    if($ui.Connection.Available){$ui.Controls.ConnectionLabel.Text='已找到 Codex'
    $ui.Controls.ConnectionDetail.Text='连接未建立'}
    switch($ui.Connection.Automatic){
      'waiting-for-codex' {$ui.Controls.ConnectionLabel.Text='等待 Codex 启动';$ui.Controls.ConnectionDetail.Text='将尝试自动连接'}
      'reconnecting' {$ui.Controls.ConnectionLabel.Text='正在连接 Codex';$ui.Controls.ConnectionDetail.Text='可继续使用'}
      'connection-required' {
        $ui.Controls.ConnectionLabel.Text='当前窗口未连接'
        $ui.Controls.ConnectionDetail.Text=if($ui.Connection.AutomaticDetail){$ui.Connection.AutomaticDetail}else{'完全退出后再打开'}
      }
    }
    if($ui.Connection.Connected){$ui.Controls.ConnectionLabel.Text='连接成功'
    $ui.Controls.ConnectionDetail.Text='Codex '+$ui.Connection.Version}
    if($ui.Connection.Reason -eq 'connection-unverified'){$ui.Controls.ConnectionLabel.Text='暂时无法确认连接'
    $ui.Controls.ConnectionDetail.Text='点击图标重新检查'}
    if($ui.Connection.MonitorLate){$ui.Controls.ConnectionDetail.Text='后台状态未更新'}
    if($ui.Connection.Partial){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='另有窗口未连接'}
    if($ui.Connection.Reason -eq 'waiting-visible'){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='等待窗口显示'}
    if($ui.Connection.Reason -eq 'waiting-sign-in'){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='等待进入主界面'}
    if($ui.Connection.Reason -eq 'rendering-unverified'){
      $ui.Controls.ConnectionLabel.Text=if($ui.Connection.Connected){'已连接 Codex'}else{'等待确认连接'}
      $ui.Controls.ConnectionDetail.Text=if($ui.Connection.Connected){'请检查壁纸显示'}else{'点击图标重新检查'}
    }
  }
  $action='点击左下角 Codex 图标重新检查'
  if(-not $ui.Connection.Available -and -not $ui.PrepareOnly){$action='点击左下角 Codex 图标选择 Codex 的快捷方式。'}
  if($ui.Connection.Available -and -not $ui.Connection.Connected -and -not $ui.PrepareOnly){$action='点击图标建立连接。需要重启时会先征求确认。'}
  if($ui.Connection.Automatic -eq 'reconnecting' -or $ui.Connection.Reason -eq 'connection-unverified'){$action='点击图标重新检查连接。'}
  if($ui.Connection.Reason -in @('waiting-visible','rendering-unverified')){$action='请显示 Codex 窗口，然后点击图标复查。'}
  if($ui.Connection.Reason -eq 'waiting-sign-in'){$action='进入主界面后会自动检查；也可点击图标复查。'}
  $ui.Controls.OpenButton.ToolTip=$ui.Connection.Message+"`n"+$action
}

# Both the foreground refresh and the quiet observer must retire an
# unconfirmed positive verdict. Leave cancellation and missing installs alone.
function Reset-DynamicUnverifiedConnection {
  $ui=$script:SkinManager
  $old=$ui.Connection
  if(!$old.Available -or !($old.Connected -or $old.Partial -or $old.Automatic)){return}
  $ui.Connection=[pscustomobject]@{Available=$old.Available;Executable=$old.Executable;Version=$old.Version
    Signal=$old.Signal;Connected=$false;RenderingVerified=$false;Reason='connection-unverified'
    Message='暂时无法确认与 Codex 的连接。当前窗口可以继续使用。'}
  Update-DynamicManagerConnectionBadge
}

function Set-DynamicConnectionChecking {
  param([bool]$Checking,[switch]$Manual)
  $ui=$script:SkinManager
  $c=$ui.Controls
  if(-not $c.ConnectionLoading){return}
  $ring=$Checking -and $Manual
  if($c.ConnectionSpinner){
    # Stop the old clock first, including on cancellation and repeated clicks.
    $c.ConnectionSpinner.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty,$null)
    $c.ConnectionRing.Visibility=if($ring){'Visible'}else{'Collapsed'}
    $c.ConnectionProgressPanel.Visibility=if($ring){'Collapsed'}else{'Visible'}
    if($ring -and (Test-DynamicManagerMotionEnabled)){
      $turn=[Windows.Media.Animation.DoubleAnimation]::new(0,360,[Windows.Duration]::new([timespan]::FromSeconds(0.85)))
      $turn.RepeatBehavior=[Windows.Media.Animation.RepeatBehavior]::Forever
      $c.ConnectionSpinner.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty,$turn)
    }
  }
  if($Checking){
    $ui.Controls.ConnectionProgress.Value=0
    $ui.Controls.ConnectionLoading.Visibility='Visible'
    $ui.Controls.ConnectionBadge.Visibility='Collapsed'
    $checkingText='正在检测…'
    if($ui.PendingOperation -eq 'Open' -and !$ui.ProbeFeedback){$checkingText='正在连接…'}
    $ui.Controls.OpenButton.ToolTip=$checkingText
    $c.ConnectionLoading.ToolTip=$checkingText
    if($ring -and $c.ConnectionRing){[Windows.Automation.AutomationProperties]::SetName($c.ConnectionRing,$checkingText)}
    if($ui.Controls.ConnectionLabel){$ui.Controls.ConnectionLabel.Text=$checkingText
    $ui.Controls.ConnectionDetail.Text=if($ring){'请稍候'}else{''}}
  }else{
    $ui.Controls.ConnectionLoading.Visibility='Collapsed'
    Update-DynamicManagerConnectionBadge
  }
}

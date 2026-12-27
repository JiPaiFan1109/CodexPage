function Request-DynamicMediaDownloadCancel {
  param([switch]$Close)
  $ui=$script:SkinManager
  $transfer=$ui.MediaDownload
  if(!$transfer -or !$ui.Busy -or $ui.PendingOperation -ne 'Import'){return $false}
  # Serialize the click with the worker disabling cancellation before the cache swap.
  [Threading.Monitor]::Enter($transfer.SyncRoot)
  try{
    if(!$transfer.CanCancel -and !$transfer.Cancel){return $false}
    $transfer.Cancel=$true
    if($Close){$transfer.Close=$true}
    $request=$transfer.Request
  }finally{[Threading.Monitor]::Exit($transfer.SyncRoot)}
  $ui.Controls.CancelMediaDownloadButton.IsEnabled=$false
  $ui.Controls.StatusText.Text='正在取消下载…'
  if($request){try{$request.Abort()}catch{}}
  return $true
}

function Show-DynamicImportStop {
  # Several files can stop at any time and keep the finished ones. A single file can stop
  # while it is read, checked and converted, which takes minutes for a long video. Most files
  # are through in a moment, and the button must not flash up for that. While the converter
  # downloads, the same button cancels that transfer instead.
  $ui=$script:SkinManager
  $button=$ui.Controls.CancelMediaDownloadButton
  if(!$button){return}
  $batch=[bool]$ui.MediaDownload.Batch
  $shown=$batch -or $ui.MediaDownload.Converting.ElapsedMilliseconds -ge 600
  $button.Content=if($batch){'停止导入'}else{'取消导入'}
  [Windows.Automation.AutomationProperties]::SetName($button,$(if($batch){'停止导入其余文件'}else{'取消导入'}))
  $button.IsEnabled=[bool]($shown -and !$ui.MediaDownload.Stop)
  $button.Visibility=if($shown){'Visible'}else{'Collapsed'}
  $ui.Controls.WorkOverlay.IsHitTestVisible=[bool]$shown
}

function Request-DynamicImportStop {
  param([switch]$Close)
  $ui=$script:SkinManager
  $transfer=$ui.MediaDownload
  if(!$transfer -or !$ui.Busy -or $ui.PendingOperation -ne 'Import'){return $false}
  # Serialize the click with the worker, which refuses it once it writes to the library.
  [Threading.Monitor]::Enter($transfer.SyncRoot)
  try{
    if(!$transfer.Batch -and !$transfer.Converting){return $false}
    if($Close){$transfer.Close=$true}
    $transfer.Stop=$true
    $request=$transfer.Request
  }finally{[Threading.Monitor]::Exit($transfer.SyncRoot)}
  # The converter can have started to download at this very moment.
  if($request){try{$request.Abort()}catch{}}
  Show-DynamicImportStop
  $ui.Controls.StatusText.Text=if($transfer.Batch){'正在停止导入…'}else{'正在取消导入…'}
  return $true
}

function Show-DynamicWorkTransfer {
  # A transfer with the cloud can hang for minutes. The same button stops it.
  param([string]$Caption)
  $ui=$script:SkinManager
  $ui.WorkTransfer=@{Cancel=$false;Close=$false;CanCancel=$true;Confirming=$null}
  $button=$ui.Controls.CancelMediaDownloadButton
  if(!$button){return}
  $button.Content=$Caption
  [Windows.Automation.AutomationProperties]::SetName($button,$Caption)
  $button.IsEnabled=$true
  $button.Visibility='Visible'
  $ui.Controls.WorkOverlay.IsHitTestVisible=$true
}

function Set-DynamicWorkConfirming {
  # The cloud has every file and still has to confirm the share, which can take minutes on a bad
  # line. Nothing is saved here meanwhile, so it can be stopped, but the share may exist by then.
  $ui=$script:SkinManager
  if(!$ui.WorkTransfer){return}
  $ui.WorkTransfer.Confirming=[Diagnostics.Stopwatch]::StartNew()
  if($ui.WorkTransfer.Cancel){return}
  Set-DynamicManagerProgress 99 '正在等待云端确认…'
  $button=$ui.Controls.CancelMediaDownloadButton
  if(!$button){return}
  $button.Content='停止等待'
  [Windows.Automation.AutomationProperties]::SetName($button,'停止等待')
}

function Complete-DynamicWorkTransfer {
  # Everything has arrived. What follows is short and must not be interrupted.
  $ui=$script:SkinManager
  if(!$ui.WorkTransfer){return}
  $ui.WorkTransfer.CanCancel=$false
  if(!$ui.Controls.CancelMediaDownloadButton){return}
  $ui.Controls.CancelMediaDownloadButton.Visibility='Collapsed'
  $ui.Controls.WorkOverlay.IsHitTestVisible=$false
}

function Request-DynamicWorkTransferCancel {
  param([switch]$Close)
  $ui=$script:SkinManager
  $transfer=$ui.WorkTransfer
  if(!$transfer.CanCancel -or !$ui.Busy){return $false}
  if($Close){$transfer.Close=$true}
  $transfer.Cancel=$true
  $ui.Controls.CancelMediaDownloadButton.IsEnabled=$false
  $ui.Controls.StatusText.Text=if($transfer.Confirming){'正在停止…'}else{'正在取消…'}
  return $true
}

function Update-DynamicEngineCancel {
  $ui=$script:SkinManager
  $request=$ui.EngineRequest
  if(!$request){return}
  $c=$ui.Controls
  $connection=$ui.PendingOperation -in 'Open','Refresh'
  $button=if($connection){$c.CancelConnectionButton}else{$c.CancelApplyButton}
  if($button){
    $button.Visibility=if($request.CanCancel -and !$request.Cancel){'Visible'}else{'Collapsed'}
    if(!$connection -and $c.WorkOverlay){$c.WorkOverlay.IsHitTestVisible=$button.Visibility -eq 'Visible'}
  }
  if($request.Cancel){$c.StatusText.Text='正在取消操作…'}
  # Keep the percentage tied to completed work. A separate clock shows
  # that a slow native operation is still being watched.
  $elapsed=$request.Clock.Elapsed
  if($elapsed.TotalSeconds -ge 10){
    $time='已用 '+$elapsed.ToString('mm\:ss')
    if($connection -and $c.ConnectionDetail){$c.ConnectionDetail.Text=$time}
    elseif($c.EngineWaitHint){
      $c.EngineWaitHint.Text=$time
      $c.EngineWaitHint.Visibility='Visible'
    }
  }
  if($connection -and $c.ConnectionLoading.Visibility -eq 'Visible'){
    $caption=$c.StatusText.Text
    $c.ConnectionLabel.Text=if($request.Cancel){'正在取消…'}
      elseif($caption -like '等待确认*'){'等待确认…'}
      elseif($caption -like '正在重启*'){'正在重启…'}
      elseif($caption -like '正在检查*'){'正在检查…'}
      elseif($caption -like '等待超时*'){'正在结束…'}
      else{'正在连接…'}
    $c.ConnectionLoading.ToolTip=$caption
    $indicator=if($c.ConnectionRing.Visibility -eq 'Visible'){$c.ConnectionRing}else{$c.ConnectionProgress}
    if($indicator){[Windows.Automation.AutomationProperties]::SetName($indicator,$caption)}
  }
}

function Request-DynamicEngineCancel {
  param([switch]$Close)
  $ui=$script:SkinManager
  $r=$ui.EngineRequest
  if(!$ui.Busy -or !$r){return $false}
  [Threading.Monitor]::Enter($r.SyncRoot)
  try {
    if(!$r.Cancel -and !$r.CanCancel){return $false}
    # Only a successful claim may stop the child. An old button can still
    # be on screen for one timer tick after the engine has taken the ticket.
    if(!$r.Cancel -and $r.Gate -and !$r.Gate.WaitOne(0)){
      $r.CanCancel=$false
    }else{
      $r.Cancel=$true
      $r.CanCancel=$false
      if($Close){$r.Close=$true}
    }
  } finally {[Threading.Monitor]::Exit($r.SyncRoot)}
  Update-DynamicEngineCancel
  return $r.Cancel
}

# Some local actions complete without starting the engine at all.
function Complete-DynamicEngineInspection {
  $r=$script:DynamicManagerRequest
  if(!$r){return}
  [Threading.Monitor]::Enter($r.SyncRoot)
  try {
    $r.CanCancel=$false
    if($r.Cancel){throw [OperationCanceledException]::new('已取消操作。')}
  }finally{[Threading.Monitor]::Exit($r.SyncRoot)}
}

# A system query can be blocked before there is an engine process to stop.
# Only retire a worker while it is reading. The switch to a writing operation
# must win the same lock, so a late response can never start a second apply.
function Enter-DynamicManagerAction {
  $r=$script:DynamicManagerRequest
  if(!$r){return}
  [Threading.Monitor]::Enter($r.SyncRoot)
  try {
    if($r.Detached -or $r.Cancel){throw [OperationCanceledException]::new('已取消操作。')}
    if($r.ReadPhase -eq 'check' -and $r.Clock.Elapsed.TotalSeconds -ge 90){throw (New-DynamicEngineTimeout 'B15-check')}
    $r.ReadPhase=$null
  }finally{[Threading.Monitor]::Exit($r.SyncRoot)}
}

function Start-DynamicResultCheck {
  $r=$script:DynamicManagerRequest
  if(!$r){return}
  [Threading.Monitor]::Enter($r.SyncRoot)
  try {
    $r.CanCancel=$false
    $r.ReadStarted=$r.Clock.Elapsed.TotalSeconds
    $r.ReadPhase='refresh'
  }finally{[Threading.Monitor]::Exit($r.SyncRoot)}
}

function Stop-DynamicStalledInspection {
  $ui=$script:SkinManager
  $r=$ui.EngineRequest
  if(!$r -or !$r.ReadPhase){return}
  [Threading.Monitor]::Enter($r.SyncRoot)
  try {
    if(!$r.ReadPhase -or $ui.Async.IsCompleted){return}
    $seconds=$r.Clock.Elapsed.TotalSeconds
    if($r.ReadPhase -eq 'check' -and $r.Cancel){$reason='cancel'}
    elseif($seconds -ge 600 -or ($seconds-$r.ReadStarted) -ge 90){$reason='B15-'+$r.ReadPhase}
    else{return}
    $r.Detached=$true
    $r.CanCancel=$false
  }finally{[Threading.Monitor]::Exit($r.SyncRoot)}
  Stop-DynamicReadWorker $ui.Worker $ui.Runspace $ui.Async
  return $reason
}

function Stop-DynamicReadWorker {
  param($retired,$space,$async)
  # Stop/Dispose may wait on the very native call being abandoned. Reap it
  # only once both the invocation and the asynchronous stop have returned.
  $ui=$script:SkinManager
  $stopping=$null
  try{$stopping=$retired.BeginStop($null,$null)}catch{}
  $ui.ExitAfterWorkerStop=$true
  $cleanup=[Windows.Threading.DispatcherTimer]::new()
  $cleanup.Interval=[timespan]::FromSeconds(1)
  $cleanup.Add_Tick({
    if(!$async.IsCompleted -or ($stopping -and !$stopping.IsCompleted)){return}
    $cleanup.Stop()
    if($stopping){try{$retired.EndStop($stopping)}catch{}}
    try{$null=$retired.EndInvoke($async)}catch{}
    $retired.Dispose()
    $space.Dispose()
  }.GetNewClosure())
  $cleanup.Start()
}

function Register-DynamicManagerClosingGuard {
  param([Windows.Window]$Window)
  foreach($id in 'CancelApplyButton','CancelConnectionButton'){
    $button=$Window.FindName($id)
    if($button){$button.Add_Click({$null=Request-DynamicEngineCancel})}
  }
  $cancel=$Window.FindName('CancelMediaDownloadButton')
  if($cancel){$cancel.Add_Click({if(!(Request-DynamicWorkTransferCancel) -and !(Request-DynamicMediaDownloadCancel)){$null=Request-DynamicImportStop}})}
  $Window.Add_Closing({
    param($sender,$eventArgs)
    $ui=$script:SkinManager
    if($ui.UpdateHandoff -and !$ui.UpdateClosing){
      $eventArgs.Cancel=$true
      $ui.Controls.UpdateDialogHint.Text='安装尚未开始。如需退出，请先取消等待。'
      return
    }
    if($ui.Busy -and -not $ui.UpdateClosing -and $ui.PendingOperation -notin @('LibraryLoad','LibrarySync','Refresh','ConnectionProbe')){
      $eventArgs.Cancel=$true
      if(Request-DynamicEngineCancel -Close){return}
      if((Request-DynamicMediaDownloadCancel -Close) -or (Request-DynamicImportStop -Close) -or (Request-DynamicWorkTransferCancel -Close)){return}
      if($ui.PendingOperation -eq 'Open'){
        Show-DynamicManagerToast '正在连接 Codex，请等连接结束后再关闭。你可以先最小化窗口。' Info
      }elseif($ui.WorkTransfer){
        $ui.Controls.StatusText.Text='正在完成最后一步，请稍候再关闭。你可以先最小化窗口。'
      }else{
        $ui.Controls.StatusText.Text='正在保存或应用更改，请完成后再关闭。你可以先最小化窗口。'
      }
      return
    }
    if(-not (Test-DynamicManagerDraftSaved)){
      $ui.UpdateClosing=$false
      $eventArgs.Cancel=$true
      Update-DynamicManagerButtons
      Show-DynamicManagerConfirmation -Title '调整尚未保存' -Message '背景强度尚未保存。返回后可再次尝试保存；放弃后，本次调整不会保留，原有壁纸和已保存设置会保留。' -AcceptText '放弃调整并关闭' -Action {
        $script:SkinManager.PendingOpacity=$null
        $script:SkinManager.Window.Close()
      }
      $ui.Controls.ConfirmCancelButton.Content='返回重试'
    }
  })
}

function Stop-DynamicManagerWorkers {
  $ui=$script:SkinManager
  if($ui.MonitorRequest){$ui.MonitorRequest.Active=$false}
  if($ui.ProgressDismiss){$ui.ProgressDismiss.Stop()}
  if(Get-Command Stop-DynamicCloudWork -ErrorAction SilentlyContinue){Stop-DynamicCloudWork}
  if($ui.UpdateCancellation){
    $ui.UpdateCancellation.Cancel=$true
    if($ui.UpdateCancellation.Request){try{$ui.UpdateCancellation.Request.Abort()}catch{}}
  }
  if($ui.ProbeTimer){$ui.ProbeTimer.Stop()}
  foreach($names in @(@('ProbeWorker','ProbeRunspace','ProbeAsync'),@('UpdateWorker','UpdateRunspace','UpdateAsync'),@('Worker','Runspace','Async'))){
    $worker=$ui[$names[0]]
    $space=$ui[$names[1]]
    $async=$ui[$names[2]]
    if($worker){
      if($async -and -not $async.IsCompleted){
        # Stop on the worker thread. Synchronous Stop/Dispose can freeze Closing.
        try{$null=$worker.BeginStop($null,$null)}catch{}
        $ui.ExitAfterWorkerStop=$true
      }else{$worker.Dispose()
      if($space){$space.Dispose()}}
    }elseif($space){$space.Dispose()}
    $ui[$names[0]]=$null
    $ui[$names[1]]=$null
    $ui[$names[2]]=$null
  }
}

function Show-DynamicManagerProgress {
  param([string]$Caption,[switch]$Connection,[switch]$ManualConnection)
  $ui=$script:SkinManager
  $c=$ui.Controls
  if($ui.ProgressDismiss){$ui.ProgressDismiss.Stop()}
  $c.StatusText.Text=$Caption
  $c.StatusText.Visibility='Collapsed'
  $c.WorkProgress.Value=0
  if(!$c.WorkOverlay){return}
  if($ui.ProbeFeedback){$ui.ProbeFeedback=$false;Set-DynamicConnectionChecking $false}
  $c.WorkOverlay.Visibility=if($Connection){'Collapsed'}else{'Visible'}
  if($Connection){Set-DynamicConnectionChecking $true -Manual:$ManualConnection}
}

function Set-DynamicManagerProgress {
  param([int]$Percent,[string]$Caption)
  $c=$script:SkinManager.Controls
  if($Caption){$c.StatusText.Text=$Caption}
  $target=if($c.ConnectionLoading.Visibility -eq 'Visible'){$c.ConnectionProgress}else{$c.WorkProgress}
  if($target){$target.Value=[Math]::Max([int]$target.Value,[Math]::Min(99,$Percent))}
}

function Close-DynamicManagerProgress {
  param([bool]$Success)
  $ui=$script:SkinManager
  $c=$ui.Controls
  if($c.EngineWaitHint){$c.EngineWaitHint.Visibility='Collapsed'}
  if($c.CancelApplyButton){$c.CancelApplyButton.Visibility='Collapsed'}
  if($c.CancelConnectionButton){$c.CancelConnectionButton.Visibility='Collapsed'}
  if($c.CancelMediaDownloadButton){
    $c.CancelMediaDownloadButton.Visibility='Collapsed'
    $c.WorkOverlay.IsHitTestVisible=$false
  }
  if($c.ConnectionLoading.Visibility -eq 'Visible'){
    if($Success){$c.ConnectionProgress.Value=100}
    Set-DynamicConnectionChecking $false
  }
  if(!$c.WorkOverlay -or $c.WorkOverlay.Visibility -ne 'Visible'){return}
  if(!$Success){$c.WorkOverlay.Visibility='Collapsed';return}
  $c.WorkProgress.Value=100
  # Leave the final frame visible briefly without holding the worker or the input lock.
  if(!$ui.ProgressDismiss){
    $dismiss=[Windows.Threading.DispatcherTimer]::new()
    $dismiss.Interval=[TimeSpan]::FromMilliseconds(240)
    $overlay=$c.WorkOverlay
    $dismiss.Add_Tick({$dismiss.Stop();$overlay.Visibility='Collapsed'}.GetNewClosure())
    $ui.ProgressDismiss=$dismiss
  }
  $ui.ProgressDismiss.Start()
}

function Show-DynamicProbeFeedback {
  $ui=$script:SkinManager
  if($ui.Busy -or $ui.ProbeFeedback -or $ui.ProbeGeneration -ne $ui.WorkGeneration){return}
  $ui.ProbeFeedback=$true
  Set-DynamicConnectionChecking $true -Manual
  $ui.Controls.ConnectionProgress.Value=50
}

function Test-DynamicManagerBrowsable {
  # A connection never touches the library or the works, and it can take minutes.
  # Looking around stays possible meanwhile. Whatever changes something waits for Busy.
  $ui=$script:SkinManager
  if(!$ui.Busy){return $true}
  return ($ui.PendingOperation -in 'Open','Refresh' -and !$ui.UpdateHandoff -and !$ui.UpdateClosing)
}

function Show-DynamicConnectingNotice {
  # Explains an action that has to wait for the connection. Returns whether it has to.
  if(!$script:SkinManager.Busy -or !(Test-DynamicManagerBrowsable)){return $false}
  Show-DynamicManagerToast '正在连接 Codex，连接完成后再试。' Info
  return $true
}

function Start-DynamicManagerWork {
  param([string]$Operation,[string]$Argument,[string]$Name,[string[]]$Files)
  $ui=$script:SkinManager
  $health=$Operation -eq 'MonitorHealth'
  if($health -and ($ui.PrepareOnly -or $Argument -ne 'Observe' -or $ui.UpdateClosing)){return}
  $probe=$Operation -eq 'ConnectionProbe' -or $health
  if($probe -and $ui.ProbeWorker){
    # Join only a poll of the same operation. A previous application can
    # leave a slow read behind, but it must not swallow a new button click.
    if($Argument -ne 'Manual' -or $ui.Busy){return}
    if($ui.MonitorRequest){$ui.MonitorRequest.Active=$false}
    if($ui.ProbeGeneration -eq $ui.WorkGeneration){Show-DynamicProbeFeedback;return}
    $ui.ProbeTimer.Stop()
    Stop-DynamicReadWorker $ui.ProbeWorker $ui.ProbeRunspace $ui.ProbeAsync
    $ui.ProbeWorker=$ui.ProbeRunspace=$ui.ProbeAsync=$ui.ProbeClock=$null
    $ui.ProbeObserving=$ui.ProbeFeedback=$false
  }
  if($ui.Busy){
    if($Operation -eq 'LibrarySync'){$ui.SyncPending=$true;$ui.CloudSyncId=$Argument}
    # A confirmed user action must not vanish silently while a background check or sync is running.
    if($Operation -in @('Apply','ApplyWork','ClearWork','Pause','Resume','Delete','Rename','Restore','Import')){
      Show-DynamicManagerToast '正在处理上一项操作，请稍后再试一次。' Info
    }
    return
  }
  if(!$probe -and -not (Test-DynamicManagerDraftSaved)){return}
  if(!$probe -and $Operation -notin 'Refresh','LibraryLoad','LibrarySync','Open'){Stop-DynamicManagerPreview}
  if(-not $probe){
  if($ui.MonitorRequest){$ui.MonitorRequest.Active=$false}
  $ui.WorkGeneration=[int]$ui.WorkGeneration+1
  # The gallery is disabled while work runs, which would drop the keyboard focus.
  $ui.ListHadFocus=[bool]$ui.Controls.WallpaperList.IsKeyboardFocusWithin
  $ui.Busy=$true
  $ui.PendingOperation=$Operation
  $connecting=$Operation -in 'Refresh','Open'
  Show-DynamicManagerProgress ('正在'+(Get-DynamicOperationLabel $Operation)+'…') -Connection:$connecting -ManualConnection:($connecting -and $Argument -cne 'Startup')
  if($Operation -eq 'LibraryLoad'){
    # ContentRendered is one-shot. Only an explicit retry starts another LibraryLoad.
    if($ui.StartupStarted){$ui.StartupConnectionPending=$true}
    if($ui.Controls.EmptyActionButton){$ui.Controls.EmptyActionButton.Visibility='Collapsed'}
    $ui.Controls.EmptyState.Visibility='Collapsed'
  }
  Update-DynamicManagerButtons
  }
  $request=$null
  if($health){$request=[hashtable]::Synchronized(@{Active=$true;Files=$ui.Connection.Signal.Files;Clock=[Diagnostics.Stopwatch]::StartNew()})}
  if($Operation -in 'Apply','ApplyWork','Resume','Restore','Open','Refresh'){
    # A healthy or paused session uses Refresh, which still waits for Windows.
    # Give it the same read deadline without giving it a launch path.
    $manual=!$connecting -or $Argument -cne 'Startup'
    $request=[hashtable]::Synchronized(@{
      Clock=[Diagnostics.Stopwatch]::StartNew();CanCancel=($manual -and $Operation -ne 'Restore')
      Cancel=$false;Close=$false;Gate=$null;PromptStatus=$null;Started=$false;ExitUncertain=$false
      ReadPhase='check';ReadStarted=0;Detached=$false
    })
    $ui.EngineRequest=$request
    if($ui.Controls.CancelApplyButton){
      $ui.Controls.CancelApplyButton.Content=if($Operation -eq 'Resume'){'取消继续显示'}elseif($Operation -eq 'Restore'){'取消恢复'}else{'取消应用'}
    }
    Update-DynamicEngineCancel
  }
  $body={
    param($InstallRoot,$StateRoot,$ModuleRoot,$Operation,$Argument,$Name,$PrepareOnly,$Queue,$PreviousConnection,$Transfer,$Files,$Request)
    $script:DynamicMediaDownload=$Transfer
    $healthRequest=if($Operation -eq 'MonitorHealth'){$Request}
    if($healthRequest){$Request=$null}
    # Engine prompts belong to this window, including manual connect and restore.
    $script:DynamicManagerRequest=$Request
    $ErrorActionPreference='Stop'
    . (Join-Path $ModuleRoot 'media.ps1')
    Initialize-DynamicMedia -InstallRoot $InstallRoot
    . (Join-Path $ModuleRoot 'wallpaper-library.ps1')
    $cloudModule=Join-Path $ModuleRoot 'cloud-catalog.ps1'
    if(Test-Path -LiteralPath $cloudModule){. $cloudModule}
    . (Join-Path $ModuleRoot 'skin-manager.ps1')
    $report={param($message)$Queue.Enqueue([string]$message)}
    # Report completed stages, never elapsed time.
    $Queue.Enqueue('@stage:20')
    if($Request){$Queue.Enqueue('正在检查 Codex 窗口…')}
    if($Operation -in 'ConnectionProbe','MonitorHealth'){
      $observe=if($Argument -eq 'Observe'){$PreviousConnection}
      $connection=Get-DynamicCodexConnection -StateRoot $StateRoot -ObservePrevious $observe
      $paused=Test-DreamSkinPaused -StateRoot $StateRoot
      if($healthRequest -and !$PrepareOnly -and !$paused -and $connection.Available -and !$connection.Error -and
          $connection.Reason -in 'connected','no-session','endpoint-unavailable','session-changed'){
        $health=Invoke-DynamicMonitorHealth $InstallRoot $StateRoot $connection.Signal $healthRequest
        if($health -eq 'late'){
          $connection | Add-Member -NotePropertyName MonitorLate -NotePropertyValue $true
          $connection.Message+="`n"+'后台状态已超过 3 分钟未更新，自动连接可能延迟。'
        }
      }
      return [pscustomobject]@{Connection=$connection;Paused=$paused}
    }
    if($PrepareOnly -and $Operation -in @('Apply','ApplyWork','ClearWork','Pause','Resume','Open','Restore')){throw '预览模式不能更改真实 Codex。'}
    # Detection is read-only, including in preview mode. Apply/open/restore remain blocked there.
    $connection=$PreviousConnection
    if($Operation -notin @('LibraryLoad','Restore') -and (-not $connection -or $Operation -in @('Refresh','Apply','ApplyWork','Resume'))){$connection=Get-DynamicCodexConnection -StateRoot $StateRoot}

    $Queue.Enqueue('@stage:40')
    $selected=$null
    $message='壁纸库已加载。'
    $cancelled=$false
    $connectionError=$null
    $missing=$false
    $import=$null
    try {
      if($Request -and $Operation -ne 'Open'){Enter-DynamicManagerAction}
      if($Operation -in @('Apply','ApplyWork','Resume') -and !$connection.Available){throw $connection.Message}
      switch($Operation){
      'Import' {
        $sources=if($Files){$Files}else{@($Argument)}
        try{$import=Import-DynamicWallpaperBatch $sources $StateRoot $report $Transfer}
        finally{if($Name -ceq 'temporary'){Remove-DynamicPastedFile $sources}}
        if($import.Cancelled -and !$import.FirstId){throw [OperationCanceledException]::new()}
        $selected=$import.FirstId
        $message=Get-DynamicImportMessage $import ([int]$Transfer.Ignored)
        if($import.Cancelled){$message='已取消下载转换工具。'+$message}
      }
      'Swap' {Switch-DynamicWallpaperOrder $StateRoot $Argument $Name
      $selected=$Argument
      $message='壁纸位置已交换。'}
      'Apply' {
        $Queue.Enqueue('正在校验壁纸…')
        $applyAttempt=@{Started=$false}
        Use-DynamicWallpaper $StateRoot $Argument {
          if($applyAttempt.Started){
            $Queue.Enqueue('正在恢复原壁纸…')
            # The failed selection already restored the previous work. Reapply
            # that selection without clearing it a second time.
            Invoke-DynamicEngine -StateRoot $StateRoot -Report $report
          }else{
            Invoke-DynamicSelectionChange $StateRoot '' {
              $applyAttempt.Started=$true
              $Queue.Enqueue('@stage:48')
              $Queue.Enqueue('正在连接 Codex…')
              Invoke-DynamicEngine -StateRoot $StateRoot -Report $report
            }
          }
        } -Report $report |Out-Null
        $selected=$Argument
        $message='壁纸已应用。'
      }
      'ApplyWork' {
        $needsConnection=(!$connection.Connected -or (Test-DreamSkinPaused -StateRoot $StateRoot))
        if(!$needsConnection){Complete-DynamicEngineInspection}
        Invoke-DynamicWorkActivation $StateRoot $Argument {
          if($needsConnection){
            Invoke-DynamicEngine -StateRoot $StateRoot -Report $report
          }
        }|Out-Null
        $selected='work:'+$Argument
        $message='已选择作品，Codex 将在几秒内刷新。'
      }
      'ClearWork' {
        Invoke-DynamicWallpaperLock $StateRoot {Clear-MineCodexActiveWork $StateRoot}
        $message='已取消应用作品，原壁纸保持不变。'
      }
      'Pause' {
        $lock=Enter-DreamSkinOperationLock
        try{Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot|Out-Null}
        finally{Exit-DreamSkinOperationLock $lock}
        $message='已暂停壁纸。'
      }
      'Resume' {
        Invoke-DynamicEngine -StateRoot $StateRoot -Report $report|Out-Null
        $message='已继续显示壁纸。'
      }
      'Rename' {Rename-DynamicWallpaper $StateRoot $Argument $Name|Out-Null
      $selected=$Argument
      $message='名称已保存。'}
      'Delete' {Remove-DynamicWallpaper $StateRoot $Argument
      $message='壁纸已从库中删除。'}
      'SaveCurrent' {$result=Save-DynamicCurrentWallpaper $StateRoot $report
      $selected=$result.Item.Id
      Set-DynamicCurrentImportPromptDismissed $StateRoot
      $message='当前壁纸已保存到壁纸库。'}
      'DismissPrompt' {Set-DynamicCurrentImportPromptDismissed $StateRoot}
      'Open' {
        $attempt=Connect-DynamicCodex -StateRoot $StateRoot -Automatic:($Argument -ceq 'Startup') -Report $report
        if(!$Request.Started){Complete-DynamicEngineInspection}
        $connection=$attempt.Connection
        $cancelled=$attempt.Cancelled
        $connectionError=$attempt.Error
        $missing=$attempt.Missing
        $message=$connection.Message
        if($cancelled){$message='已取消连接。'}
      }
      'Restore' {
        $restoreStatus=@{}
        $restored=Restore-DynamicWallpaperAppearance $StateRoot {
          if($Request){$Request.CanCancel=$true}
          Invoke-DynamicEngine -StateRoot $StateRoot -Restore -RestoreStatus $restoreStatus -Report $report
        }
        $message='已恢复原始外观，壁纸库已保留。'
        if($restoreStatus.ReopenFailed){$message='原始外观已恢复，壁纸库已保留。若 Codex 没有自动重新打开，请手动打开。'}
        if($restoreStatus.SessionUncertain){$message='原始外观已恢复，壁纸库已保留。请检查 Codex 窗口，无需再次恢复。'}
        if($restored -eq $false){$message='已取消恢复。'
        $cancelled=$true}
      }
      'Refresh' {Complete-DynamicEngineInspection
        $message=$connection.Message}
      'LibraryLoad' { Initialize-DynamicDefaultWallpapers -StateRoot $StateRoot -InstallRoot $InstallRoot; Remove-DynamicUnfinishedImports $StateRoot }
      'LibrarySync' { if($Argument -cmatch '^[0-9a-f]{32}$'){$selected=$Argument} }
      default {throw '未知管理操作。'}
    }}catch{
      if(-not (Test-DynamicOperationCancelled $_.Exception)){throw}
      if($Operation -eq 'Import' -and $Transfer.Cancel){
        return [pscustomobject]@{Cancelled=$true;Message='已取消下载转换工具，未导入壁纸。'}
      }
      if($Operation -eq 'Import' -and $Transfer.Stop){
        return [pscustomobject]@{Cancelled=$true;Message='已取消导入。'}
      }
      $selected=if($Operation -eq 'ApplyWork'){'work:'+$Argument}else{$Argument}
      $message=if($Operation -eq 'Apply'){'已取消应用壁纸。'}else{'已取消操作。'}
      $cancelled=$true
    }
    if($cancelled){
      switch($script:DynamicManagerRequest.PromptStatus){
        'timeout'     {$message='等待确认超时，已取消本次操作。'}
        'unavailable' {$message='无法显示确认窗口，已取消本次操作。请返回 CodexPage 重试。'}
        'busy'        {$message='已有一项操作在等待确认。请先处理之前的确认窗口。'}
      }
    }
    if($Request){Start-DynamicResultCheck}
    if($Operation -eq 'Apply'){
      if($cancelled){$Queue.Enqueue($message)}
      else{
        $Queue.Enqueue('@stage:95')
        $Queue.Enqueue('正在刷新壁纸库…')
      }
    }else{$Queue.Enqueue('@stage:60')}
    $items=@(Get-DynamicWallpaperItems $StateRoot)
    $status=Get-DynamicWallpaperStatus $StateRoot -Items $items
    # Without the file of the wallpaper, the engine keeps the pause and opens Codex as it is.
    if($Operation -eq 'Resume' -and !$cancelled -and $status.Paused){$message='找不到正在使用的外部壁纸，已打开 Codex 的原始外观。请重新连接原磁盘，或改用本机图片和视频。'}
    if($Operation -ne 'Apply'){$Queue.Enqueue('@stage:80')}
    elseif(!$cancelled){$Queue.Enqueue('@stage:98')}
    # A pause ends the wait for a window or for somebody who signs in.
    if($Operation -in @('Apply','ApplyWork','Restore','Resume') -or
      ($Operation -eq 'Pause' -and $connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified'))){$connection=Get-DynamicCodexConnection -StateRoot $StateRoot}
    if($Operation -in @('Apply','ApplyWork','Resume') -and !$cancelled -and $connection.Reason -eq 'waiting-sign-in'){$message=$connection.Message}
    if($status.Error){$message=Get-DynamicUserErrorMessage ('读取当前背景失败：'+$status.Error) LibraryLoad}
    if($PrepareOnly){$message='预览模式 · '+$message}
    $cloudEntries=$null
    # Test-Path on the function drive writes no error records (the worker treats any as a failure).
    if($Operation -in @('LibraryLoad','LibrarySync') -and (Test-Path function:Get-DynamicCloudEntries) -and (Test-Path function:Ensure-DreamSkinManagedDirectory)){
      try{$cloudEntries=@(Get-DynamicCloudEntries -StateRoot $StateRoot -InstallRoot $InstallRoot)}catch{$cloudEntries=$null}
    }
    [pscustomobject]@{Items=$items
    Status=$status
    Connection=$connection
    SelectedId=$selected
    Message=$message
    Cancelled=$cancelled
    ConnectionError=$connectionError
    Missing=$missing
    CloudEntries=$cloudEntries
    Import=$import}
  }
  $worker=$runspace=$null
  try{
    $queue=New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
    $worker=[PowerShell]::Create()
    $runspace=[RunspaceFactory]::CreateRunspace()
    $runspace.ApartmentState='STA'
    $runspace.ThreadOptions='ReuseThread'
    $runspace.Open()
    $worker.Runspace=$runspace
    $transfer=if($Operation -eq 'Import'){[hashtable]::Synchronized(@{CanCancel=$false;Cancel=$false;Close=$false;Request=$null
      Batch=($Files.Count -gt 1);Converting=$null;Stop=$false;Ignored=[int]$ui.ImportIgnored})}
    $null=$worker.AddScript($body.ToString()).AddArgument($ui.InstallRoot).AddArgument($ui.StateRoot).AddArgument($ui.ModuleRoot).AddArgument($Operation).AddArgument($Argument).AddArgument($Name).AddArgument($ui.PrepareOnly).AddArgument($queue).AddArgument($ui.Connection).AddArgument($transfer).AddArgument($Files).AddArgument($request)
    $async=$worker.BeginInvoke()
  }catch{
    if($worker){$worker.Dispose()}
    if($runspace){$runspace.Dispose()}
    if(!$probe){
      Close-DynamicManagerProgress $false
      $ui.EngineRequest=$null
      $ui.Busy=$false
      if($ui.Controls.PreviewOverlay.Visibility -eq 'Visible'){Start-DynamicManagerVideoPreview}
      if($Operation -eq 'LibraryLoad'){$ui.StartupConnectionPending=$false}
      Update-DynamicManagerButtons
    }
    if(!$probe -or $Argument -eq 'Manual'){Show-DynamicManagerFailure $_.Exception $Operation}
    return
  }
  if($probe){
    $ui.MonitorRequest=if($health){$request}
    $ui.ProbeRetryGeneration=$null
    $ui.ProbeGeneration=$ui.WorkGeneration
    $ui.ProbeObserving=($Argument -eq 'Observe')
    $ui.ProbeWorker=$worker
    $ui.ProbeRunspace=$runspace
    if(-not $ui.ProbeTimer){
      $ui.ProbeTimer=New-Object Windows.Threading.DispatcherTimer
      $ui.ProbeTimer.Interval=[timespan]::FromMilliseconds(150)
      $ui.ProbeTimer.Add_Tick({Complete-DynamicConnectionProbe})
    }
    $ui.ProbeAsync=$async
    $ui.ProbeClock=[Diagnostics.Stopwatch]::StartNew()
    if($Argument -eq 'Manual'){Show-DynamicProbeFeedback}
    $ui.ProbeTimer.Start()
    return
  }
  $ui.MediaDownload=$transfer
  if($transfer.Batch){Show-DynamicImportStop}
  $ui.Worker=$worker
  $ui.Runspace=$runspace
  $ui.Queue=$queue
  $ui.Async=$async
  $ui.Timer.Start()
}

function Complete-DynamicManagerWork {
  $ui=$script:SkinManager
  $message=$null
  while($ui.Queue.TryDequeue([ref]$message)){
    if($message -match '^@stage:(\d{1,2})$'){Set-DynamicManagerProgress ([int]$Matches[1])}
    elseif($ui.MediaDownload -and $message -match '^@tool:(\d{1,2}|end)$'){
      $c=$ui.Controls
      $active=$Matches[1] -ne 'end'
      $c.WorkOverlay.IsHitTestVisible=$active
      $c.CancelMediaDownloadButton.Content='取消下载'
      [Windows.Automation.AutomationProperties]::SetName($c.CancelMediaDownloadButton,'取消下载转换工具')
      $c.CancelMediaDownloadButton.Visibility=if($active){'Visible'}else{'Collapsed'}
      $c.CancelMediaDownloadButton.IsEnabled=($active -and $ui.MediaDownload.CanCancel -and !$ui.MediaDownload.Cancel)
      if(!$active -and $ui.MediaDownload.Batch){Show-DynamicImportStop}
      if($active){
        # Show bytes received, independently of the surrounding import stages.
        $c.WorkProgress.Value=[int]$Matches[1]
        if(!$ui.MediaDownload.Cancel){$c.StatusText.Text='正在下载转换工具…'}
      }else{$c.WorkProgress.Value=40}
    }elseif(!$ui.MediaDownload.Cancel -and !$ui.MediaDownload.Stop){$ui.Controls.StatusText.Text=$message}
  }
  if($ui.EngineRequest){Update-DynamicEngineCancel}
  # A cache swap cannot be cancelled. The last byte notification can precede
  # this transition by several seconds while the verified archive is unpacked.
  if($ui.MediaDownload -and !$ui.MediaDownload.Batch -and !$ui.MediaDownload.CanCancel -and !$ui.MediaDownload.Cancel -and
     ($ui.MediaDownload.Converting -or $ui.Controls.CancelMediaDownloadButton.IsVisible)){Show-DynamicImportStop}
  $retiredReason=$null
  if(-not $ui.Async.IsCompleted){
    $retiredReason=Stop-DynamicStalledInspection
    if(!$retiredReason){return}
  }
  $ui.Timer.Stop()
  $connectionFailure=$null
  $cancelledImport=$false
  $importIssues=$null
  $workFailure=$null
  $result=$null
  $startupNext=$null
  $showWaiting=$false
  # A gallery refresh reuses the last connection. It must not postpone a due check or restart the five minutes.
  $newCheck=$ui.PendingOperation -in @('Open','Refresh','Apply','ApplyWork','Resume','Restore') -or !$ui.ConnectionProbeAfter
  try {
    if($retiredReason -eq 'cancel'){throw [OperationCanceledException]::new('已取消操作。')}
    if($retiredReason){throw (New-DynamicEngineTimeout $retiredReason)}
    $results=$ui.Worker.EndInvoke($ui.Async)
    $result=$results|Select-Object -Last 1
    # Windows PowerShell can keep HadErrors set after a caught cancellation
    # with an empty error stream. Throwing the missing record yields ScriptHalted.
    if($ui.Worker.Streams.Error.Count){throw $ui.Worker.Streams.Error[0].Exception}
    if($ui.Worker.HadErrors -and $result.Cancelled -ne $true){throw '后台操作未能完成。'}
    if(-not $result){throw '后台操作未返回结果。'}
    if($result.Cancelled -and ($ui.MediaDownload.Cancel -or $ui.MediaDownload.Stop)){
      $cancelledImport=$true
      $ui.Controls.StatusText.Text=$result.Message
      return
    }
    $ui.Items=@($result.Items)
    $ui.Status=$result.Status
    $ui.Controls.StatusText.Text=$result.Message
    # A catalog that arrived meanwhile is newer than the one this worker read from disk.
    if($null -ne $result.CloudEntries -and !$ui.CloudListPending){$ui.CloudEntries=@($result.CloudEntries)}
    $ui.Connection=$result.Connection
    # A wallpaper that cannot be confirmed yet is looked for again, but not for ever.
    if($newCheck){$ui.LookUntil=[datetime]::UtcNow.AddMinutes(5)}
    # The first library read has not looked for Codex yet. Do not report it as missing.
    if($ui.PendingOperation -ne 'LibraryLoad' -or !$ui.StartupConnectionPending){Update-DynamicManagerConnectionBadge}
    if($ui.PendingOperation -in @('Import','SaveCurrent')){Reset-DynamicStudioLocation Themes}
    if($ui.Workspace){
      if($ui.PendingOperation -eq 'LibraryLoad'){Import-DynamicWorkCatalog -SkipView}
      else{$ui.ActiveWork=Get-MineCodexActiveWorkId $ui.StateRoot}
    }
    if($ui.Controls.EmptyActionButton){$ui.Controls.EmptyActionButton.Visibility='Visible'}
    Update-DynamicManagerList $result.SelectedId
    if($result.Cancelled){Show-DynamicManagerToast $result.Message Info}
    elseif($result.Import.Failed.Count){$importIssues=$result.Import}
    elseif($result.Import.Skipped){Show-DynamicManagerToast $result.Message Info}
    elseif($ui.PendingOperation -eq 'Open'){
      if($result.ConnectionError){$connectionFailure=$result.ConnectionError}
      elseif($result.Missing){Show-DynamicManagerToast $result.Message Info}
      elseif($ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')){$showWaiting=$true}
      elseif($ui.Connection.Partial){Show-DynamicManagerToast '部分 Codex 窗口已连接' Info}
      elseif($ui.Connection.Connected){Show-DynamicManagerToast ('连接成功 · Codex '+$ui.Connection.Version) Success}
    }
    # The engine does not wait until somebody has signed in: there is no wallpaper yet, or it is on its way.
    elseif($ui.PendingOperation -in @('Apply','Resume') -and $ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified') -and -not $result.Status.Error){$showWaiting=$true}
    elseif($ui.PendingOperation -eq 'ApplyWork' -and $ui.Connection.Reason -eq 'waiting-sign-in' -and -not $result.Status.Error){$showWaiting=$true}
    elseif($ui.PendingOperation -eq 'Restore' -and -not $result.Status.Error){Show-DynamicManagerToast $result.Message Info}
    elseif($ui.PendingOperation -eq 'Resume' -and $result.Status.Paused){Show-DynamicManagerToast $result.Message Info}
    elseif($ui.PendingOperation -in @('ApplyWork','ClearWork','Pause','Resume','Import','Delete','Rename') -and -not $result.Status.Error){Show-DynamicManagerToast $result.Message Success}
    elseif($ui.PendingOperation -eq 'Apply' -and -not $result.Status.Error){Show-DynamicManagerToast '壁纸已应用' Success}
    elseif($ui.PendingOperation -eq 'LibrarySync' -and $ui.ManualSync -and -not $result.Status.Error){Show-DynamicManagerToast '壁纸库已刷新' Success}
    if($ui.PendingOperation -eq 'Refresh' -and !$result.Cancelled -and $ui.HasCheckedConnection){
      if($ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')){Show-DynamicManagerToast $ui.Connection.Message Info}
      elseif($ui.Connection.Partial){Show-DynamicManagerToast '部分 Codex 窗口已连接' Info}
      elseif($ui.Connection.Connected){Show-DynamicManagerToast ('连接成功 · Codex '+$ui.Connection.Version) Success}else{Show-DynamicManagerToast '连接失败，请重试' Error}
    }
    if($ui.PendingOperation -eq 'Refresh'){$ui.HasCheckedConnection=$true}
    if($ui.PendingOperation -eq 'LibraryLoad' -and $ui.StartupConnectionPending){
      $ui.StartupConnectionPending=$false
      # A deliberate pause/restore survives reopening the library. Only an
      # explicit connection, apply or resume may start a new session there.
      $startupNext=if($ui.PrepareOnly -or $ui.Status.Paused -or $ui.Status.Error){'Refresh'}else{'Open'}
    }
  }catch{
    if($ui.PendingOperation -eq 'LibraryLoad'){
      $ui.StartupConnectionPending=$false
      $count=$ui.Window.FindName('GalleryCount')
      if($count){$count.Text='未加载'}
      $ui.Controls.EmptyState.Visibility='Visible'
      $ui.Controls.EmptyTitle.Text='暂时无法读取壁纸库'
      $hint=$ui.Window.FindName('EmptyHint')
      if($hint){$hint.Text='请检查壁纸库的读取权限后重试。'}
      if($ui.Controls.EmptyActionButton){
        $ui.Controls.EmptyActionButton.Content='重新读取壁纸库'
        $ui.Controls.EmptyActionButton.Visibility='Visible'
      }
    }
    if($retiredReason -eq 'cancel'){
      $result=@{Cancelled=$true;Message='已取消操作。'}
      $ui.Controls.StatusText.Text=$result.Message
      if(!$ui.EngineRequest.Close){Show-DynamicManagerToast $result.Message Info}
    }else{
      $workFailure=$_.Exception
      # EndInvoke can report the same deadline between dispatcher ticks.
      # Keep retiredReason separate so a completed worker is disposed below.
      for($cause=$workFailure;$cause;$cause=$cause.InnerException){
        if($cause.Data['UserMessageCode'] -in 'B15-check','B15-refresh'){
          Reset-DynamicUnverifiedConnection
          break
        }
      }
    }
  }finally{
    if($newCheck){
      $ui.ProbePause=15
      $ui.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(15)
    }
    $catalogFailed=($ui.PendingOperation -eq 'LibraryLoad' -and $ui.WorkError)
    $success=(!$workFailure -and !$catalogFailed -and !$connectionFailure -and !$showWaiting -and !$result.Cancelled -and !$result.Status.Error)
    $closeAfterCancel=$ui.EngineRequest.Close -and $result.Cancelled -and !$workFailure -and !$result.Status.Error
    Close-DynamicManagerProgress $success
    $ui.EngineRequest=$null
    if(!$retiredReason){
      $ui.Worker.Dispose()
      $ui.Runspace.Dispose()
    }
    $ui.Worker=$null
    $ui.Runspace=$null
    $ui.Async=$null
    $ui.Busy=$false
    if($ui.PendingOperation -eq 'LibrarySync'){$ui.ManualSync=$false}
    if($ui.Controls.StudioNavigation){$ui.Controls.StatusText.Visibility='Collapsed'}
    Update-DynamicManagerButtons
    if($ui.ListHadFocus){
      $ui.ListHadFocus=$false
      # The disabled gallery hands the keyboard to the window. Leave it alone when
      # the user moved on, for example into the search box.
      $focused=[Windows.Input.Keyboard]::FocusedElement
      if(!$focused -or $focused -is [Windows.Window]){Set-DynamicListFocus}
    }
    $transfer=$ui.MediaDownload
    $ui.MediaDownload=$null
    # Close only after the worker released the file handles and removed staging.
    if($transfer.Close -or $closeAfterCancel){$ui.Window.Close()}
    elseif($cancelledImport){Show-DynamicManagerToast $result.Message Info;Invoke-DynamicManagerPending}
  }
  if($transfer.Close -or $closeAfterCancel){return}
  if($connectionFailure){Show-DynamicManagerFailure $connectionFailure Open}
  elseif($workFailure){
    if($ui.Controls.PreviewOverlay.Visibility -eq 'Visible'){Start-DynamicManagerVideoPreview}
    Show-DynamicManagerFailure $workFailure $ui.PendingOperation
  }
  elseif($importIssues){Show-DynamicImportIssues $importIssues $result.Message}
  elseif($showWaiting){Show-DynamicConnectionWaiting}
  # Preview mode (tests, isolated previews) reaches the cloud only through an explicit local override.
  $cloudAllowed=(-not $ui.PrepareOnly) -or (Test-Path -LiteralPath (Join-Path $ui.StateRoot 'cloud-service.override.json') -PathType Leaf)
  if($ui.PendingOperation -eq 'LibraryLoad' -and -not $workFailure -and -not $ui.CloudRefreshed -and $ui.CloudTimer -and $cloudAllowed){
    $ui.CloudRefreshed=$true
    Start-DynamicCloudJob Refresh
  }
  if($startupNext){Start-DynamicManagerWork $startupNext -Argument Startup}
  else{Invoke-DynamicManagerPending}
}

function Complete-DynamicConnectionProbe {
  $ui=$script:SkinManager
  if(!$ui.ProbeAsync){return}
  $expired=!$ui.ProbeAsync.IsCompleted -and $ui.ProbeClock -and $ui.ProbeClock.Elapsed.TotalSeconds -ge 90
  if(!$expired -and !$ui.ProbeAsync.IsCompleted){return}
  $ui.ProbeTimer.Stop()
  $stale=$false
  try{
    if($expired){
      if($ui.MonitorRequest){$ui.MonitorRequest.Active=$false}
      Stop-DynamicReadWorker $ui.ProbeWorker $ui.ProbeRunspace $ui.ProbeAsync
      throw (New-DynamicEngineTimeout 'B15-check')
    }
    $result=$ui.ProbeWorker.EndInvoke($ui.ProbeAsync) | Select-Object -Last 1
    if($ui.ProbeWorker.HadErrors){throw $ui.ProbeWorker.Streams.Error[0].Exception}
    if(-not $result.Connection){throw '未收到连接状态。'}
    if(-not $ui.Busy -and $ui.ProbeGeneration -eq $ui.WorkGeneration){
      if($result.Connection.Signal){
        $latest=Get-DynamicConnectionSignal $ui.StateRoot
        if(!$latest -or $latest.Files -cne $result.Connection.Signal.Files){
          # A pause or a replacement can land between reading and dispatch,
          # including while a user is joining a previously silent check.
          $stale=$true
          if($ui.ProbeFeedback){Show-DynamicManagerToast '壁纸状态已变化，正在重新检查。' Info}
          return
        }
      }
      # After somebody signed in or showed the window, the wallpaper needs a moment to appear.
      if($ui.ProbeFeedback -or $ui.Connection.Reason -ne 'rendering-unverified'){$ui.LookUntil=[datetime]::UtcNow.AddMinutes(5)}
      # A failed search for updates offers a button with the same words. That prompt stays.
      $asked=$ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -and "$($ui.ConfirmationAction)" -match 'ConnectionProbe'
      $changed=$ui.Connection.Reason -ne $result.Connection.Reason
      $waiting=$ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')
      $ui.Connection=$result.Connection
      if($ui.ProbeObserving -and !$ui.ProbeFeedback -and !$asked -and !$waiting){
        # A launch or heartbeat updates the badge without interrupting the last
        # library action or claiming that a wallpaper was seen on screen.
        Update-DynamicManagerConnectionBadge
        return
      }
      if($ui.ProbeFeedback -and $ui.Connection.Connected){$ui.Controls.ConnectionProgress.Value=100}
      $ui.Controls.StatusText.Text=$ui.Connection.Message
      Update-DynamicManagerConnectionBadge
      if($ui.Connection.Reason -notin @('waiting-visible','waiting-sign-in','rendering-unverified')){
        if($asked){Complete-DynamicManagerConfirmation $false}
        if($waiting -and $ui.Connection.Connected -and $ui.Connection.RenderingVerified -and !$result.Paused){Show-DynamicManagerToast '已确认壁纸显示' Success}
        elseif($ui.ProbeFeedback -and !$result.Paused){Show-DynamicManagerToast $ui.Connection.Message Info}
      }elseif($asked){if($changed){Show-DynamicConnectionWaiting}}
      elseif($ui.ProbeFeedback){Show-DynamicManagerToast $ui.Connection.Message Info}
      return
    }
  }catch{
    if($ui.ProbeGeneration -eq $ui.WorkGeneration){
      if(!$ui.Busy -and ($expired -or ($ui.ProbeObserving -and $ui.Connection.Signal.Enabled))){
        Reset-DynamicUnverifiedConnection
      }
      if(!$ui.ProbeFeedback){$ui.ObserveAfter=[datetime]::UtcNow.AddSeconds(15)}
      else{Show-DynamicManagerFailure $_.Exception ConnectionProbe}
    }
  }finally{
    # A discarded result cannot postpone the next check of a newer selection.
    if($ui.ProbeGeneration -eq $ui.WorkGeneration){
      $ui.ProbePause=if($stale){0}elseif($ui.ProbeFeedback){15}else{[Math]::Min(120,[Math]::Max(15,2*$ui.ProbePause))}
      if($stale){$ui.ProbeRetryGeneration=$ui.WorkGeneration}
      $ui.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds($ui.ProbePause)
      if($ui.ProbeFeedback){Set-DynamicConnectionChecking $false}
    }
    $ui.ProbeFeedback=$false
    $ui.ProbeObserving=$false
    $ui.MonitorRequest=$null
    if(!$expired){
      $ui.ProbeWorker.Dispose()
      $ui.ProbeRunspace.Dispose()
    }
    $ui.ProbeWorker=$ui.ProbeRunspace=$ui.ProbeAsync=$ui.ProbeClock=$null
  }
}

function Invoke-DynamicManagerPending {
  $ui=$script:SkinManager
  if($ui.Busy -or $ui.UpdateClosing -or $ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){return}
  if($ui.PendingFailures.Count){
    $notice=$ui.PendingFailures.Dequeue()
    Show-DynamicManagerFailure $notice.ErrorObject $notice.Operation
    return
  }
  if($ui.PendingHandoff -and -not $ui.UpdateWorker){
    $stage=$ui.PendingHandoff
    $ui.PendingHandoff=$null
    if($ui.ReadyUpdateStage -eq $stage){Start-DynamicUpdateHandoff $stage;return}
  }
  if($ui.PendingUpdateNotice -and !$ui.UpdateWorker){
    $ui.PendingUpdateNotice=$false
    if($ui.AvailableUpdate -and !$ui.ReadyUpdateStage){Show-DynamicUpdateNotice;return}
  }
  if($ui.CloudListPending -and -not $ui.PendingOpacity){Update-DynamicManagerList $ui.Selected.Id}
  if(($ui.CloudSyncId -or $ui.SyncPending) -and -not $ui.PendingOpacity){
    $id=$ui.CloudSyncId
    $ui.CloudSyncId=$null
    $ui.SyncPending=$false
    Start-DynamicManagerWork LibrarySync $id
  }
}

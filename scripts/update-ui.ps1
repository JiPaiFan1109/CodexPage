. (Join-Path $PSScriptRoot 'app-update.ps1')

function Set-DynamicUpdateDialog {
  param([ValidateSet('Notice','Progress','Message')][string]$Mode,[string]$Heading,[string]$Detail)
  $ui=$script:SkinManager;$c=$ui.Controls
  $changed=($ui.UpdateDialogMode -ne $Mode -or $c.UpdateBanner.Visibility -ne 'Visible')
  $ui.UpdateDialogMode=$Mode
  if($c.UpdateBanner.Visibility -ne 'Visible'){$ui.UpdatePreviousFocus=[Windows.Input.Keyboard]::FocusedElement}
  $ui.Window.FindName('SettingsPanel').Visibility='Collapsed'
  $c.UpdateBanner.Visibility='Visible';$c.UpdateDialogHeading.Text=$Heading
  $c.UpdateNoticeContent.Visibility=if($Mode -eq 'Notice'){'Visible'}else{'Collapsed'}
  $c.UpdateProgressContent.Visibility=if($Mode -eq 'Progress'){'Visible'}else{'Collapsed'}
  $c.SkipUpdateButton.Visibility=if($Mode -eq 'Notice'){'Visible'}else{'Collapsed'}
  $c.InstallUpdateButton.Visibility=if($Mode -eq 'Message'){'Collapsed'}else{'Visible'}
  $c.LaterUpdateButton.Visibility=if($Mode -eq 'Message'){'Visible'}else{'Collapsed'}
  $c.UpdateDialogHint.Text=$Detail
  if($changed -and [Windows.SystemParameters]::ClientAreaAnimation){
    $card=$ui.Window.FindName('UpdateDialogCard')
    $card.BeginAnimation([Windows.UIElement]::OpacityProperty,[Windows.Media.Animation.DoubleAnimation]::new(0.65,1,[Windows.Duration]::new([timespan]::FromMilliseconds(140))))
  }
  if($Mode -eq 'Notice'){$c.InstallUpdateButton.Content='下载并更新'}
  if($changed -and $c.ConfirmationOverlay.Visibility -ne 'Visible'){if($Mode -eq 'Message'){$c.LaterUpdateButton.Focus()|Out-Null}else{$c.InstallUpdateButton.Focus()|Out-Null}}
}

function Close-DynamicUpdateDialog {
  $ui=$script:SkinManager
  $ui.Controls.UpdateBanner.Visibility='Collapsed'
  if($ui.UpdatePreviousFocus -and $ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible'){[Windows.Input.Keyboard]::Focus($ui.UpdatePreviousFocus)|Out-Null}
  $ui.UpdatePreviousFocus=$null
}

function Set-DynamicUpdateProgress {
  param([string]$Message,[int]$Stage=0,[switch]$Automatic)
  $ui=$script:SkinManager
  if($Automatic){
    # Only the settings tile reflects a scheduled check. Never open a modal just for a poll.
    $ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion
    $ui.Controls.AutomaticCheckProgress.Value=$Stage
    $ui.Controls.AutomaticCheckProgress.Visibility='Visible'
    $ui.Controls.CheckUpdateGraphic.Visibility='Collapsed'
    return
  }
  $heading=($Message -replace '[…\.\s]*\d{1,3}%','').TrimEnd([char[]]'… ')
  $ui.Controls.UpdateText.Text=$heading
  $hint=if($ui.UpdateOperation -eq 'Check'){'本次只检查版本，不会自动下载或安装。'}else{'校验通过后将自动安装，壁纸库和设置会保留。'}
  Set-DynamicUpdateDialog Progress $heading $hint
  $bar=$ui.Controls.UpdateProgress
  $bar.Visibility='Visible'
  $match=[regex]::Match($Message,'(\d{1,3})%')
  if($match.Success){$Stage=[int]$match.Groups[1].Value}
  # A transferred payload still requires verification and a successful handoff.
  $bar.Value=[Math]::Max(0,[Math]::Min(99,$Stage))
  $ui.Controls.UpdateStageDetail.Text=''
}

function Show-DynamicUpdateNotice {
  $ui=$script:SkinManager
  if(-not $ui.AvailableUpdate){return}
  if($ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -or ($ui.Busy -and !$ui.UpdateManual)){
    $ui.PendingUpdateNotice=$true
    return
  }
  $ui.PendingUpdateNotice=$false
  $ui.Controls.UpdateText.Text='新版本 '+$ui.AvailableUpdate.version+'    当前版本：'+$ui.AppVersion
  $ui.Controls.UpdateNotes.Text=$ui.AvailableUpdate.notes
  $ui.Controls.UpdateVersionText.Text=('新版本 {0}    ·    当前版本 {1}' -f $ui.AvailableUpdate.version,$ui.AppVersion)
  $notes=[string]$ui.AvailableUpdate.notes
  if($notes.StartsWith('【升级方式】')){
    $lines=$notes -split "`n",2
    $warning=[Windows.Documents.Run]::new($lines[0])
    $warning.SetResourceReference([Windows.Documents.TextElement]::ForegroundProperty,'ThemeDanger')
    $warning.FontWeight=[Windows.FontWeights]::SemiBold
    $ui.Controls.UpdateNotes.Inlines.Clear()
    $ui.Controls.UpdateNotes.Inlines.Add($warning)
    if($lines.Count -gt 1){$ui.Controls.UpdateNotes.Inlines.Add([Windows.Documents.Run]::new("`n"+$lines[1]))}
  }
  Set-DynamicUpdateDialog Notice '发现新版本' '下载后将自动安装，完成后重新打开 CodexPage。更新会保留壁纸库和设置。'
}

function Start-DynamicUpdateWork {
  param([ValidateSet('Check','Download')][string]$Operation='Check',[switch]$Manual)
  $ui=$script:SkinManager
  if($ui.UpdateWorker -or $ui.PrepareOnly -or $ui.Busy){return}
  if($Operation -eq 'Download' -and -not $ui.AvailableUpdate){return}
  $ui.UpdateCancellation=[hashtable]::Synchronized(@{Cancel=$false;Request=$null})
  if($Operation -eq 'Download'){
    Save-DynamicManagerOpacity
    if($ui.PendingOpacity){Close-DynamicUpdateDialog;Show-DynamicManagerToast '背景强度尚未保存。请先返回预览并重试保存，再更新。' Error;return}
    $ui.Controls.InstallUpdateButton.Content='取消下载'
  }
  $ui.UpdateOperation=$Operation;$ui.UpdateManual=[bool]$Manual
  if($Operation -eq 'Check'){
    Set-DynamicUpdateProgress '正在检查更新…' -Automatic:(!$Manual)
    if($Manual){$ui.Controls.InstallUpdateButton.Content='取消检查'}
  }
  if($Operation -eq 'Download'){Set-DynamicUpdateProgress '正在准备下载…'}
  $body={
    param($ModuleRoot,$InstallRoot,$StateRoot,$Operation,$Manual,$Manifest,$Queue,$Cancellation)
    $ErrorActionPreference='Stop'
    . (Join-Path $ModuleRoot 'app-update.ps1')
    $script:DynamicUpdateCancellation=$Cancellation
    if($Operation -eq 'Check'){
      $update=Get-DynamicAppUpdate $InstallRoot $StateRoot -Manual:$Manual -OnProgress {
        param($stage)
        $Queue.Enqueue('@stage:'+$stage+':正在检查更新…')
      }
      return [pscustomobject]@{Manifest=$update;Stage=$null}
    }
    $stage=Save-DynamicAppUpdate $InstallRoot $Manifest {
      param($message,$percent)
      if($null -ne $percent){$Queue.Enqueue('@stage:'+$percent+':'+$message)}
      else{$Queue.Enqueue([string]$message)}
    } $Cancellation
    return [pscustomobject]@{Manifest=$Manifest;Stage=$stage}
  }
  $worker=$runspace=$null
  try{
    $queue=New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
    $worker=[PowerShell]::Create();$runspace=[RunspaceFactory]::CreateRunspace();$runspace.Open();$worker.Runspace=$runspace
    $null=$worker.AddScript($body.ToString()).AddArgument($ui.ModuleRoot).AddArgument($ui.InstallRoot).AddArgument($ui.StateRoot).AddArgument($Operation).AddArgument([bool]$Manual).AddArgument($ui.AvailableUpdate).AddArgument($queue).AddArgument($ui.UpdateCancellation)
    $ui.UpdateAsync=$worker.BeginInvoke()
  }catch{
    if($worker){$worker.Dispose()}
    if($runspace){$runspace.Dispose()}
    $ui.UpdateCancellation=$null
    Reset-DynamicAutomaticCheckProgress
    $ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion+' · 暂时无法更新，请稍后重试。'
    $ui.Controls.InstallUpdateButton.Content='下载并更新'
    if($Manual -or $Operation -eq 'Download'){Close-DynamicUpdateDialog;Show-DynamicManagerFailure $_.Exception $Operation}
    return
  }
  $ui.UpdateWorker=$worker;$ui.UpdateRunspace=$runspace;$ui.UpdateQueue=$queue
  Update-DynamicManagerButtons;$ui.UpdateTimer.Start()
}

function Reset-DynamicAutomaticCheckProgress {
  $c=$script:SkinManager.Controls
  if($c.AutomaticCheckProgress){
    $c.AutomaticCheckProgress.Visibility='Collapsed'
    $c.CheckUpdateGraphic.Visibility='Visible'
  }
}

function Complete-DynamicUpdateWork {
  $ui=$script:SkinManager;$message=$null
  if($ui.UpdateHandoff){Complete-DynamicUpdateHandoff;return}
  if(!$ui.UpdateWorker){return}
  while($ui.UpdateQueue.TryDequeue([ref]$message)){
    if($ui.UpdateCancellation.Cancel){continue}
    if($message -match '^@stage:(\d+):(.+)$'){
      Set-DynamicUpdateProgress $Matches[2] ([int]$Matches[1]) -Automatic:($ui.UpdateOperation -eq 'Check' -and !$ui.UpdateManual)
    }
    else{Set-DynamicUpdateProgress $message}
  }
  if(-not $ui.UpdateAsync.IsCompleted){return}
  $ui.UpdateTimer.Stop();$stage=$null
  try{
    $results=$ui.UpdateWorker.EndInvoke($ui.UpdateAsync)
    if($ui.UpdateWorker.HadErrors){throw $ui.UpdateWorker.Streams.Error[0].Exception}
    $result=$results|Select-Object -Last 1
    if(-not $result){throw '更新检查未返回结果。'}
    if($ui.UpdateOperation -eq 'Download'){if(-not $ui.UpdateCancellation -or -not $ui.UpdateCancellation.Cancel){$stage=$result.Stage}}
    else{
      if(!$ui.UpdateCancellation.Cancel){
        if($ui.UpdateManual){$ui.Controls.UpdateProgress.Value=100}
        elseif($ui.Controls.AutomaticCheckProgress){$ui.Controls.AutomaticCheckProgress.Value=100}
      }
      if($result.Manifest){if($ui.AvailableUpdate -and $ui.AvailableUpdate.version -ne $result.Manifest.version){$ui.ReadyUpdateStage=$null;$ui.Controls.InstallUpdateButton.Content='下载更新'};$ui.AvailableUpdate=$result.Manifest}
      elseif($ui.UpdateManual){$ui.AvailableUpdate=$null;$ui.ReadyUpdateStage=$null}
      if($ui.AvailableUpdate){
        Show-DynamicUpdateNotice
      }elseif($ui.UpdateManual){$ui.Controls.UpdateText.Text='当前已是最新版本（'+$ui.AppVersion+'）。';Set-DynamicUpdateDialog Message '已是最新版本' $ui.Controls.UpdateText.Text}
      else{$ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion}
    }
  }catch{
    if(($ui.UpdateManual -or $ui.UpdateOperation -eq 'Download') -and -not $ui.UpdateCancellation.Cancel){
      $ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion
      Close-DynamicUpdateDialog
      Show-DynamicManagerFailure $_.Exception $ui.UpdateOperation
    }
    else{$ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion+' · 暂时无法检查更新，可稍后手动重试。'}
  }finally{
    Reset-DynamicAutomaticCheckProgress
    $ui.UpdateWorker.Dispose();$ui.UpdateRunspace.Dispose();$ui.UpdateWorker=$null;$ui.UpdateRunspace=$null;$ui.UpdateAsync=$null
    if($ui.UpdateCancellation.Cancel){
      $stage=$null
      $title=if($ui.UpdateOperation -eq 'Download'){'已取消下载'}else{'已取消检查'}
      $ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion
      Set-DynamicUpdateDialog Message $title '此次更新未安装，可随时重新检查更新。'
    }
    $ui.UpdateCancellation=$null;$ui.Controls.InstallUpdateButton.Content='下载并更新'
    Update-DynamicManagerButtons
    if($ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible' -and $ui.Controls.UpdateBanner.Visibility -eq 'Visible' -and -not $ui.Controls.UpdateBanner.IsKeyboardFocusWithin){
      if($ui.UpdateDialogMode -eq 'Message'){$ui.Controls.LaterUpdateButton.Focus()|Out-Null}
      else{$ui.Controls.InstallUpdateButton.Focus()|Out-Null}
    }
  }
  if($stage){
    $ui.ReadyUpdateStage=$stage
    Start-DynamicUpdateHandoff $stage
  }
}

function Reset-DynamicUpdateHandoff {
  # The manager stays open on failure/cancellation. A new attempt verifies the
  # signed manifest again and can reuse the verified installer cache.
  $ui=$script:SkinManager
  $pending=$ui.UpdateHandoff
  $ui.UpdateTimer.Stop()
  $ui.UpdateHandoff=$null
  $ui.PendingHandoff=$null
  $ui.ReadyUpdateStage=$null
  $ui.UpdateClosing=$false
  $ui.Busy=$false
  if($pending.Process){$pending.Process.Dispose()}
  $ui.Controls.InstallUpdateButton.Content='下载并更新'
  Update-DynamicManagerButtons
  if($pending.Failure){
    Close-DynamicUpdateDialog
    Show-DynamicManagerFailure $pending.Failure Update
  }else{
    $ui.Controls.UpdateText.Text='已取消更新'
    Set-DynamicUpdateDialog Message '已取消更新' '安装尚未开始。再次更新时会重新校验已下载的文件。'
  }
}

function Stop-DynamicUpdateHandoff {
  param([Exception]$Failure)
  $ui=$script:SkinManager
  $pending=$ui.UpdateHandoff
  if(!$pending -or $ui.UpdateClosing -or $pending.Stopping){return}
  $pending.Stopping=$true
  $pending.Failure=$Failure
  $ui.Controls.InstallUpdateButton.IsEnabled=$false
  # Only our own pre-install helper may be stopped. Setup cannot run while
  # this manager is alive. Never use a PID lookup or terminate Codex.
  if($pending.Process -and !$pending.Process.HasExited){
    try{$pending.Process.Kill()}
    catch{
      if(!$pending.Process.HasExited){
        $pending.Stopping=$false
        $pending.StopFailed=$true
        $ui.Controls.InstallUpdateButton.IsEnabled=$true
        $ui.Controls.UpdateStageDetail.Text='未能停止等待，请再试一次'
        $ui.Controls.UpdateDialogHint.Text='安装尚未开始。管理器将保持打开，直到更新助手退出。'
        $ui.UpdateTimer.Start()
        return
      }
    }
    if(!$pending.Process.HasExited){
      $ui.Controls.UpdateStageDetail.Text='正在停止更新助手…'
      $ui.UpdateTimer.Start()
      return
    }
  }
  Reset-DynamicUpdateHandoff
}

function Assert-DynamicUpdateHelperRunning {
  param($Pending)
  if(!$Pending.Process.HasExited){return}
  $code=$Pending.Process.ExitCode
  $reason=if($null -eq $code){'无法读取退出码'}else{'退出码 '+$code}
  throw ('安装窗口已退出，'+$reason+'，已等待 '+[long]$Pending.Watch.Elapsed.TotalMilliseconds+' ms。')
}

function Complete-DynamicUpdateHandoff {
  $ui=$script:SkinManager
  $pending=$ui.UpdateHandoff
  if(!$pending -or $ui.UpdateClosing){return}
  if($pending.Stopping -or $pending.StopFailed){
    if($pending.Process.HasExited){Reset-DynamicUpdateHandoff}
    return
  }
  try{
    Assert-DynamicUpdateHelperRunning $pending
    if(![IO.File]::Exists($pending.ReadyPath)){
      $seconds=[int][Math]::Floor($pending.Watch.Elapsed.TotalSeconds)
      if($seconds -ge 15 -and $pending.LastSecond -ne $seconds){
        $pending.LastSecond=$seconds
        $ui.Controls.UpdateStageDetail.Text='已等待 '+$seconds+' 秒'
        $ui.Controls.UpdateDialogHint.Text=if($seconds -ge 60){'安装尚未开始。可继续等待，或取消后重试。如反复卡住，请退出 CodexPage 后运行 GitHub 发布页的安装包。'}
          else{'更新窗口仍在启动。你可以继续等待，也可以取消。取消不会影响当前版本。'}
      }
      return
    }
    # ContentRendered created this attempt's marker. Stop polling before Close,
    # which runs the normal unsaved-changes guard synchronously.
    $ui.UpdateTimer.Stop()
    Assert-DynamicUpdateHelperRunning $pending
    $ui.Controls.UpdateProgress.Value=100
    $ui.UpdateClosing=$true
    $ui.Window.Close()
    if(!$ui.UpdateClosing){throw '管理器尚有未保存的调整，请保存后重试。'}
  }catch{
    $ui.UpdateClosing=$false
    Update-DynamicManagerButtons
    Stop-DynamicUpdateHandoff -Failure $_.Exception
    return
  }
  $ui.UpdateHandoff=$null
  $pending.Process.Dispose()
}

function Start-DynamicUpdateHandoff {
  param([string]$Stage)
  $ui=$script:SkinManager
  if(!$Stage -or $ui.UpdateHandoff -or $ui.UpdateClosing){return}
  # A queued handoff also supersedes a slow background task lookup.
  if($ui.MonitorRequest){$ui.MonitorRequest.Active=$false}
  if($ui.Busy -or $ui.UpdateWorker -or $ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){
    $ui.PendingHandoff=$Stage
    if($ui.Controls.UpdateBanner.Visibility -eq 'Visible'){Close-DynamicUpdateDialog}
    return
  }
  $ui.PendingHandoff=$null
  Save-DynamicManagerOpacity
  if($ui.PendingOpacity){Close-DynamicUpdateDialog;Show-DynamicManagerToast '背景强度尚未保存。请先返回预览并重试保存，再安装。' Error;return}
  Stop-DynamicManagerPreview
  $ui.UpdateHandoff=@{Process=$null;ReadyPath=$null;Watch=[Diagnostics.Stopwatch]::StartNew();LastSecond=-1;Stopping=$false;StopFailed=$false;Failure=$null}
  $ui.Busy=$true
  try{
    Update-DynamicManagerButtons
    Set-DynamicUpdateProgress '正在打开更新窗口…' 99
    $ui.Controls.UpdateStageDetail.Text='安装文件已校验'
    $ui.Controls.UpdateDialogHint.Text='窗口打开后将自动安装。现在可以取消等待，壁纸库和设置会保留。'
    $ui.Controls.InstallUpdateButton.Content='取消等待'
    $ui.Controls.InstallUpdateButton.IsEnabled=$true
    $helper=Join-Path $Stage 'finish-update.ps1'
    $ready=Join-Path $Stage 'ui-ready'
    $ui.UpdateHandoff.ReadyPath=$ready
    if(Test-Path -LiteralPath $ready){Remove-Item -LiteralPath $ready -Force -ErrorAction Stop}
    $arguments=@('-NoProfile','-STA','-WindowStyle','Hidden','-ExecutionPolicy','RemoteSigned','-File',('"'+$helper+'"'),'-InstallRoot',('"'+$ui.InstallRoot+'"'),'-Version',$ui.AvailableUpdate.version,'-ManagerProcessId',$PID,'-ReadyPath',('"'+$ready+'"'))
    if($ui.Window.Resources['ManagerThemeController'].IsNight){$arguments+='-Night'}
    $ui.UpdateHandoff.Process=Start-Process -FilePath (Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe') -ArgumentList $arguments -WorkingDirectory $Stage -NoNewWindow -PassThru -ErrorAction Stop
    if(!$ui.UpdateHandoff.Process){throw '安装窗口未能启动。'}
    # On Windows PowerShell 5.1 the exit code can be lost if the first
    # handle access happens after the helper has already exited.
    $null=$ui.UpdateHandoff.Process.Handle
    $ui.UpdateTimer.Start()
  }catch{
    Stop-DynamicUpdateHandoff -Failure ([InvalidOperationException]::new('安装窗口未能启动。',$_.Exception))
    return
  }
  Complete-DynamicUpdateHandoff
}

function Initialize-DynamicUpdateUI {
  $ui=$script:SkinManager
  foreach($name in @('CheckUpdateButton','CheckUpdateGraphic','AutomaticCheckProgress','UpdateText','UpdateProgress','UpdateBanner','UpdateNotes','InstallUpdateButton','LaterUpdateButton','SkipUpdateButton')){$ui.Controls[$name]=$ui.Window.FindName($name)}
  foreach($name in @('UpdateDialogHeading','UpdateDialogWordmark','UpdateNoticeContent','UpdateProgressContent','UpdateVersionText','UpdateStageDetail','UpdateDialogHint')){$ui.Controls[$name]=$ui.Window.FindName($name)}
  $ui.Controls.UpdateDialogWordmark.Source=$ui.Window.FindName('BrandWordmark').Source
  $ui.Window.Add_PreviewKeyDown({param($sender,$e)
    $ui=$script:SkinManager
    if($ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible' -and $ui.Controls.UpdateBanner.Visibility -eq 'Visible' -and $e.Key -eq 'Escape'){
      if($ui.UpdateHandoff){Stop-DynamicUpdateHandoff}
      elseif(-not $ui.UpdateWorker -and -not $ui.Busy){Close-DynamicUpdateDialog}
      $e.Handled=$true
    }
  })
  $ui.AppVersion=[IO.File]::ReadAllText((Join-Path $ui.InstallRoot 'VERSION')).Trim()
  $ui.Controls.UpdateText.Text='版本 '+$ui.AppVersion
  $ui.AvailableUpdate=$null;$ui.UpdateWorker=$null;$ui.UpdateRunspace=$null;$ui.UpdateAsync=$null
  $timer=New-Object Windows.Threading.DispatcherTimer;$timer.Interval=[timespan]::FromMilliseconds(150);$timer.Add_Tick({Complete-DynamicUpdateWork});$ui.UpdateTimer=$timer
  $ui.Controls.CheckUpdateButton.Add_Click({Start-DynamicUpdateWork Check -Manual})
  $ui.Controls.LaterUpdateButton.Add_Click({Close-DynamicUpdateDialog})
  $ui.Controls.SkipUpdateButton.Add_Click({
    try{
      $ui=$script:SkinManager;$state=Read-DynamicUpdateState $ui.StateRoot;$state.SkippedVersion=$ui.AvailableUpdate.version
      Save-DynamicUpdateState $ui.StateRoot $state;$ui.AvailableUpdate=$null;$ui.ReadyUpdateStage=$null;$ui.Controls.InstallUpdateButton.Content='下载并更新';Close-DynamicUpdateDialog;$ui.Controls.UpdateText.Text='已跳过此版本，你仍可在“管理与更新”中手动检查更新。'
    }catch{$script:SkinManager.Controls.UpdateDialogHint.Text='未能保存“跳过此版本”的选择，请再试一次。'}
  })
  $ui.Controls.InstallUpdateButton.Add_Click({
    $ui=$script:SkinManager
    if($ui.UpdateHandoff){Stop-DynamicUpdateHandoff;return}
    if($ui.UpdateWorker -and $ui.UpdateOperation -in @('Check','Download')){
      $ui.UpdateCancellation.Cancel=$true
      $request=$ui.UpdateCancellation.Request
      if($request){$request.Abort()}
      $title=if($ui.UpdateOperation -eq 'Download'){'正在取消下载'}else{'正在取消检查'}
      $ui.Controls.InstallUpdateButton.IsEnabled=$false;$ui.Controls.UpdateText.Text=$title;$ui.Controls.UpdateDialogHeading.Text=$title
    }elseif($ui.ReadyUpdateStage){Start-DynamicUpdateHandoff $ui.ReadyUpdateStage}
    else{Start-DynamicUpdateWork Download}
  })
  # Wait for the initial library refresh; automatic checking has its own worker and does not block editing.
  $startup=New-Object Windows.Threading.DispatcherTimer;$startup.Interval=[timespan]::FromSeconds(1)
  $startup.Add_Tick({
    $ui=$script:SkinManager
    if($ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){return}
    $ui.UpdateStartupTimer.Interval=[timespan]::FromMinutes(1)
    if(-not $ui.Busy -and -not $ui.UpdateWorker -and -not $ui.ReadyUpdateStage){
      $ui.UpdateStartupTimer.Stop()
      if(Test-DynamicUpdateDue (Read-DynamicUpdateState $ui.StateRoot)){Start-DynamicUpdateWork Check}
    }
  })
  $ui.UpdateStartupTimer=$startup
  if(-not $ui.PrepareOnly){$startup.Start();Remove-DynamicStaleUpdateStages $ui.InstallRoot}
  $resultPath=Join-Path $ui.InstallRoot 'update-result.json'
  if(Test-Path -LiteralPath $resultPath){
    try{
      if((Get-Item $resultPath).Length -lt 16KB){$result=[IO.File]::ReadAllText($resultPath)|ConvertFrom-Json;$ui.Controls.UpdateText.Text=if($result.Success){'更新安装已完成。'}else{Get-DynamicUserErrorMessage ([string]$result.Message) Update}}
      Remove-Item -LiteralPath $resultPath -Force
      # Keep the installation result visible for this launch; manual checks are still available.
      $startup.Interval=[timespan]::FromMinutes(5)
    }catch{}
  }
}

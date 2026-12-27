$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
# Isolate unrelated gallery rendering while exercising the real asynchronous worker and completion.
function Stop-DynamicManagerPreview {}
function Update-DynamicManagerList {if($script:SkinManager.PendingOperation -eq 'LibraryLoad'){$script:labelWhileListing=$script:SkinManager.Controls.ConnectionLabel.Text}}
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('codex-connect-worker-'+[guid]::NewGuid().ToString('N'))
$window=$null
try{
  [void][IO.Directory]::CreateDirectory($fixture)
  $media=@'
. '__COMMON__'
function Initialize-DynamicMedia {param($InstallRoot);$script:fixtureRoot=$InstallRoot}
function Test-DreamSkinExternalSourceMissing {param($StateRoot);return [IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -eq 'open-gone'}
function Test-DreamSkinPaused {param($StateRoot);return [IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -match 'missing|paused'}
function Set-DreamSkinPaused {param([bool]$Paused,$StateRoot);if(!$Paused){throw 'Pausing cleared the pause'};[IO.File]::WriteAllText((Join-Path $StateRoot 'mode'),'paused-sign-in')}
function Enter-DreamSkinOperationLock {return 'fixture'}
function Exit-DreamSkinOperationLock {param($Lock)}
function Get-DreamSkinCodexInstall {
  if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -eq 'cancel-before-finish'){
    $script:DynamicManagerRequest.FixtureReading=$true
    $deadline=[datetime]::UtcNow.AddSeconds(15)
    while(!$script:DynamicManagerRequest.Cancel -and [datetime]::UtcNow -lt $deadline){Start-Sleep -Milliseconds 20}
  }
  if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -eq 'worker-check'){
    $script:DynamicManagerRequest.Clock=@{Elapsed=[timespan]::FromMilliseconds(90003)}
  }
  if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -like 'inspect-*'){
    $script:DynamicManagerRequest.FixtureReading=$true
    Start-Sleep -Seconds 45
  }
  [pscustomobject]@{Version='26.1013.4894.0';Executable='C:\fixture\ChatGPT.exe'}}
function Read-DreamSkinState {param($Path);if(Test-Path (Join-Path (Split-Path $Path -Parent) 'connected')){[pscustomobject]@{port=9345;browserId='fixture-id';renderingPending=([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -match '^pending|sign-in|unverified')}}}
function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {param($Port);[pscustomobject]@{Identity=[pscustomobject]@{BrowserId='fixture-id'};Codex=[pscustomobject]@{Version='26.1013.4894.0'}}}
function Get-DreamSkinNodeRuntime {[pscustomobject]@{Path='fixture-node'}}
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  if($ArgumentList -notcontains '--verify'){throw 'Pending refresh must be read-only'}
  $r=@{installed=$true;stylePresent=$true;version='1';expectedVersion='1';themeId='custom';expectedThemeId='custom';revision='abc';expectedRevision='abc';documentVisibility='hidden';documentHidden=$true;businessClassPollution=0;readiness=@{structurePass=$true;viewportPass=$true}}
  if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -like '*sign-in'){return [pscustomobject]@{ExitCode=2;Output=@('{"signIn":true,"targets":[{"targetId":"page","result":{"documentHidden":false}}]}')}}
  # Between the pages for signing in and the main screen, Codex shows one that is neither.
  if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -like '*unverified'){return [pscustomobject]@{ExitCode=1;Output=@()}}
  $code=if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -eq 'pending-visible'){0}else{2}
  [pscustomobject]@{ExitCode=$code;Output=@((@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8))}
}
function Invoke-DynamicEngine {
  param($StateRoot,[switch]$ConnectionOnly,[switch]$AutomaticConnection,[scriptblock]$Report,[switch]$Restore,$RestoreStatus)
  $mode=[IO.File]::ReadAllText((Join-Path $StateRoot 'mode'))
  if($mode -eq 'report-prompt'){
    if(!$Report){throw 'No report callback'}
    & $Report '@stage:52'
    & $Report '等待确认是否重启 Codex…'
    $script:DynamicManagerRequest.FixtureReport=$true
    $until=[datetime]::UtcNow.AddSeconds(15)
    while(!$script:DynamicManagerRequest.FixtureReady -and [datetime]::UtcNow -lt $until){Start-Sleep -Milliseconds 25}
    $script:DynamicManagerRequest.PromptStatus='timeout'
    throw [OperationCanceledException]::new('Cancelled')
  }
  if($mode -eq 'refresh-timeout'){return}
  if($mode -like 'inspect-*'){$script:DynamicManagerRequest.UnsafeApply=$true;throw 'Unsafe apply'}
  if($mode -in @('healthy','preview','restored')){throw 'Healthy/preview startup must never invoke engine'}
  if($mode -eq 'deferred'){
    if(!$AutomaticConnection -or !$ConnectionOnly){throw 'Missing automatic connection flag'}
    return $false
  }
  if($mode -match '^prompt-(timeout|unavailable|busy|cancel)$'){
    if(!$script:DynamicManagerRequest){throw 'Missing interactive request'}
    if($Matches[1] -ne 'cancel'){$script:DynamicManagerRequest.PromptStatus=$Matches[1]}
    throw [OperationCanceledException]::new('No restart requested')
  }
  if($mode -match '^(resume|apply)'){return}
  if($mode -eq 'open-gone'){[IO.File]::WriteAllText((Join-Path $StateRoot 'mode'),'missing');return}
  if($mode -eq 'cancel'){throw [OperationCanceledException]::new('cancelled')}
  if($mode -eq 'failure'){throw '应用失败：cdp-endpoint-unavailable'}
  if($mode -eq 'pending' -and -not $ConnectionOnly){throw 'Connect did not forward connection-only mode'}
  [IO.File]::WriteAllText((Join-Path $StateRoot 'connected'),'true')
}
'@
  $media=$media.Replace('__COMMON__',(Join-Path $repo 'engine/scripts/common-windows.ps1').Replace("'","''"))
  $media+=[Environment]::NewLine+'function New-DynamicEngineTimeout {'+(Get-Command New-DynamicEngineTimeout).Definition+'}'
  [IO.File]::WriteAllText((Join-Path $fixture 'media.ps1'),$media,[Text.UTF8Encoding]::new($true))
  $manager=". '"+(Join-Path $repo 'scripts/skin-manager.ps1').Replace("'","''")+"'"
  $manager+=[Environment]::NewLine+@'
function Invoke-DynamicMonitorHealth {
  param($InstallRoot,$StateRoot,$Signal,$Request)
  if(!$Signal.Late -or !$Request.Active -or $Request.Files -cne $Signal.Files){throw 'unapproved monitor check'}
  [IO.File]::AppendAllText((Join-Path $StateRoot 'health-check'),'x')
  return 'late'
}
'@
  [IO.File]::WriteAllText((Join-Path $fixture 'skin-manager.ps1'),$manager,[Text.UTF8Encoding]::new($true))
  [IO.File]::WriteAllText((Join-Path $fixture 'wallpaper-library.ps1'),@'
function Initialize-DynamicDefaultWallpapers {param($StateRoot,$InstallRoot)}
function Remove-DynamicUnfinishedImports {param($StateRoot)}
function Get-DynamicWallpaperStatus {param($StateRoot);[pscustomobject]@{CurrentId=$null;Error=$null;Paused=([IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -match 'restored|missing|paused')}}
function Invoke-DynamicWallpaperLock {param($StateRoot,$Action);& $Action}
function Restore-DynamicWallpaperAppearance {param($StateRoot,$Restore);& $Restore}
function Get-DynamicWallpaperItems {param($StateRoot)
  switch([IO.File]::ReadAllText((Join-Path $StateRoot 'mode'))){
    'worker-refresh' {throw (New-DynamicEngineTimeout 'B15-refresh')}
    'worker-other'   {throw (New-DynamicEngineTimeout 'B15-media')}
  }
  if([IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -eq 'refresh-timeout'){
    $script:DynamicManagerRequest.FixtureReading=$true
    Start-Sleep -Seconds 45
  }
  if([IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -eq 'library-failure'){throw 'fixture library read denied'};return @([pscustomobject]@{Id='saved-wallpaper'})}
function Use-DynamicWallpaper {param($StateRoot,$Id,$Apply,$Report);& $Apply}
function Invoke-DynamicSelectionChange {param($StateRoot,$Id,$Change);& $Change}
function Test-DynamicOperationCancelled {param($Exception);while($Exception){if($Exception -is [OperationCanceledException]){return $true};$Exception=$Exception.InnerException};return $false}
'@)
  $window=New-DynamicSkinManagerWindow
  $controls=@{}
  foreach($match in [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')){$controls[$match.Groups[1].Value]=$window.FindName($match.Groups[1].Value)}
  foreach($mode in @('library-failure','restored','deferred','cancel','failure','success','healthy','preview','open-sign-in','pending')){
    if($mode -in 'open-sign-in','pending'){Remove-Item -LiteralPath (Join-Path $fixture 'connected')}
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    $script:SkinManager=@{Window=$window;Controls=$controls;ModuleRoot=$fixture;InstallRoot=$fixture;StateRoot=$fixture;Busy=$false;PrepareOnly=$false;Selected=$null;Status=[pscustomobject]@{Error=$null;CurrentId=$null};Connection=[pscustomobject]@{Available=$true;Connected=$false};Timer=[Windows.Threading.DispatcherTimer]::new()}
    $controls.ToastMessage.Text=''
    $controls.ConnectionLabel.Text='Codex';$script:labelWhileListing=$null
    $script:SkinManager.PrepareOnly=$mode -eq 'preview'
    Start-DynamicManagerStartup
    Assert ($script:SkinManager.PendingOperation -eq 'LibraryLoad') 'Startup must load the saved collection before connecting'
    $loadDeadline=[datetime]::UtcNow.AddSeconds(15)
    while(-not $script:SkinManager.Async.IsCompleted){if([datetime]::UtcNow -gt $loadDeadline){throw 'Library load timed out'};Start-Sleep -Milliseconds 30}
    Complete-DynamicManagerWork
    if($mode -ne 'library-failure'){Assert ($script:labelWhileListing -ceq 'Codex') ('A connection result was shown before the first check: '+$script:labelWhileListing)}
    if($mode -eq 'library-failure'){
      Assert (-not $script:SkinManager.Busy -and $null -eq $script:SkinManager.Worker -and $window.FindName('GalleryCount').Text -eq '未加载') 'Library failure must release work and must not report an empty collection'
      Assert ($controls.EmptyTitle.Text -ceq '暂时无法读取壁纸库') 'Library failure must retain a readable title'
      if($controls.EmptyHint){
        Assert ($controls.EmptyHint.Text -match '重试' -and $controls.EmptyActionButton.Content -eq '重新读取壁纸库' -and $controls.EmptyActionButton.Visibility -eq 'Visible') 'Library failure must leave a retry option without restarting'
      }
      Assert (-not $script:SkinManager.StartupConnectionPending) 'Library failure must stop automatic connection'
      Assert ($controls.ConfirmAcceptButton.Content -eq '重新读取') 'No explicit library retry'
      $script:SkinManager.Connection=@{Available=$false;Connected=$false}
      [IO.File]::WriteAllText((Join-Path $fixture 'mode'),'restored')
      Complete-DynamicManagerConfirmation $true
      Assert ($script:SkinManager.PendingOperation -eq 'LibraryLoad' -and $script:SkinManager.Busy) 'Retry did not read the library first'
      Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) 'Retry timed out'
      Complete-DynamicManagerWork
      Assert ($script:SkinManager.PendingOperation -eq 'Refresh' -and $script:SkinManager.Busy) 'Successful retry skipped Codex detection for paused users'
      Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) 'Retry detection timed out'
      Complete-DynamicManagerWork
      Assert ($script:SkinManager.Connection.Available -and !$script:SkinManager.Busy -and !$script:SkinManager.StartupConnectionPending) 'Codex was not rediscovered exactly once'
      Assert (!(Test-Path (Join-Path $fixture 'connected'))) 'Retry resumed a paused session'
      if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
      continue
    }
    Assert ($script:SkinManager.Items.Count -eq 1 -and $script:SkinManager.Items[0].Id -eq 'saved-wallpaper') 'Connection began before saved wallpapers were displayed'
    $expectedOperation=if($mode -in @('preview','restored')){'Refresh'}else{'Open'}
    Assert ($script:SkinManager.PendingOperation -eq $expectedOperation -and $script:SkinManager.Busy) 'Startup did not enter connection work'
    Assert (-not $controls.OpenButton.IsEnabled -and $controls.ConnectionLoading.Visibility -eq 'Visible') 'Connecting must disable duplicate clicks and show loading'
    Assert ($controls.ConnectionBadge.Visibility -eq 'Collapsed') 'Startup must not show a red cross while connecting'
    Assert ($controls.ConnectionRing.Visibility -eq 'Collapsed' -and $controls.ConnectionProgressPanel.Visibility -eq 'Visible') 'Automatic discovery inherited the manual retry ring'
    $firstWorker=$script:SkinManager.Worker
    Start-DynamicManagerStartup
    Assert ([object]::ReferenceEquals($firstWorker,$script:SkinManager.Worker)) 'Repeated startup created another worker'
    $deadline=[datetime]::UtcNow.AddSeconds(15)
    while(-not $script:SkinManager.Async.IsCompleted){if([datetime]::UtcNow -gt $deadline){throw 'Worker timed out'};Start-Sleep -Milliseconds 30}
    Complete-DynamicManagerWork
    Assert (-not $script:SkinManager.Busy) 'Worker did not release busy state'
    if($mode -ne 'preview'){Assert $controls.OpenButton.IsEnabled 'Worker did not restore click availability'}
    Assert ($controls.ConnectionLoading.Visibility -eq 'Collapsed') 'Spinner remained after connection finished'
    if($mode -eq 'restored'){
      Assert (!$script:SkinManager.Connection.Connected -and $controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Restored manager opened a restart prompt'
      Assert (!(Test-Path -LiteralPath (Join-Path $fixture 'connected'))) 'Manager reconnected after restore without consent'
      Assert ($script:SkinManager.HasCheckedConnection -and !$script:SkinManager.StartupConnectionPending) 'Restored manager should only detect the host once'
    }elseif($mode -eq 'deferred'){
      Assert (!$script:SkinManager.Connection.Connected -and $controls.ConfirmationOverlay.Visibility -eq 'Collapsed' -and $controls.OpenButton.IsEnabled) 'Automatic connection demanded restart or blocked an explicit reconnect'
    }elseif($mode -in @('success','healthy','preview')){
      Assert ($script:SkinManager.Connection.Connected -and $controls.ConnectionLabel.Text -eq '连接成功') 'Successful worker did not update connection badge'
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Healthy/preview startup unexpectedly invoked the engine'
    }elseif($mode -eq 'open-sign-in'){
      Assert ($script:SkinManager.Connection.Reason -eq 'waiting-sign-in' -and $controls.ConnectionLabel.Text -ceq '已连接 Codex' -and $controls.ConnectionDetail.Text -ceq '等待进入主界面') 'Opening the manager hides that nobody is signed in'
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmationTitle.Text -ceq '请先进入 Codex 主界面' -and !$controls.ToastMessage.Text) "Opening the manager said: $($controls.ConfirmationTitle.Text) $($controls.ToastMessage.Text)"
      Complete-DynamicManagerConfirmation $false
    }elseif($mode -eq 'pending'){
      Assert ($script:SkinManager.Connection.Connected -and $script:SkinManager.Connection.Reason -eq 'waiting-visible') 'Pending connection was lost in the worker'
      Assert ($controls.ConnectionDetail.Text -ceq '等待窗口显示') 'Hidden-ready connection needs a waiting status'
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmationTitle.Text -ceq '请先显示 Codex 窗口' -and $controls.ConfirmAcceptButton.Content -ceq '重新检查') 'Hidden-ready connection must offer a display check'
      Assert ($controls.ProblemExpander.Visibility -eq 'Collapsed') 'Waiting prompt must not display failure diagnostics'
      Assert ($controls.ToastMessage.Text -notlike '连接成功*') 'Pending worker emitted success toast'
      $savedItems=$script:SkinManager.Items
      [IO.File]::WriteAllText((Join-Path $fixture 'mode'),'pending-visible')
      Start-DynamicManagerWork ConnectionProbe
      $probe=$script:SkinManager.ProbeWorker
      Assert ($probe -and $script:SkinManager.ProbeAsync -and -not $script:SkinManager.Busy -and -not $script:SkinManager.Worker) 'Read-only probe must have its own worker and leave shared actions available'
      Start-DynamicManagerWork ConnectionProbe
      Assert ([object]::ReferenceEquals($probe,$script:SkinManager.ProbeWorker)) 'Duplicate probe replaced a pending check'
      Assert ($controls.ConnectionLoading.Visibility -eq 'Collapsed') 'An automatic probe unexpectedly interrupted browsing'
      Start-DynamicManagerWork ConnectionProbe Manual
      Assert ($controls.ConnectionRing.Visibility -eq 'Visible' -and $controls.ConnectionProgressPanel.Visibility -eq 'Collapsed') 'Manual recheck must show the classic ring'
      Assert ([object]::ReferenceEquals($probe,$script:SkinManager.ProbeWorker) -and $controls.ConnectionLoading.Visibility -eq 'Visible' -and $controls.ConnectionProgress.Value -eq 50) 'Manual recheck did not attach to the running probe'
      $deadline=[datetime]::UtcNow.AddSeconds(15)
      while(-not $script:SkinManager.ProbeAsync.IsCompleted){if([datetime]::UtcNow -gt $deadline){throw 'Pending probe timed out'};Start-Sleep -Milliseconds 30}
      Complete-DynamicConnectionProbe
      Assert ($controls.ConnectionLoading.Visibility -eq 'Collapsed') 'Manual probe meter did not clear'
      Assert (-not $script:SkinManager.ProbeWorker -and -not $script:SkinManager.ProbeAsync -and -not $script:SkinManager.ProbeRunspace -and -not $script:SkinManager.ProbeTimer.IsEnabled) 'Finished probe did not release resources'
      Assert ($script:SkinManager.Connection.Reason -eq 'connected' -and $controls.ConnectionLabel.Text -eq '连接成功') 'Pending worker did not recover after visible verification'
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Confirmed rendering must dismiss the waiting prompt'
      Assert ([object]::ReferenceEquals($savedItems,$script:SkinManager.Items)) 'Read-only connection probe replaced gallery items'
    }elseif($mode -eq 'failure'){
      Assert (-not $script:SkinManager.Connection.Connected -and $controls.ConnectionLabel.Text -eq '已找到 Codex') 'Failure reverted to misleading missing-install state'
      $expectedFailure='暂时无法连接 Codex。请确认 Codex 已打开，再点击左下角 Codex 图标重试。'
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmationTitle.Text -ceq '连接 Codex未完成') 'Connection failure details were not displayed'
      Assert ($controls.ConfirmationMessage.Text -ceq $expectedFailure -and $controls.ConfirmAcceptButton.Content -ceq '重新连接') 'Connection failure must explain how to retry'
      Assert ([string]$controls.OpenButton.ToolTip -like "$expectedFailure*") 'Connection failure reason was discarded'
      Complete-DynamicManagerConfirmation $false
    }else{
      Assert ($controls.StatusText.Text -eq '已取消连接。' -and $controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Cancellation was presented as a failure'
    }
    Start-DynamicManagerStartup
    Assert ($null -eq $script:SkinManager.Worker -and -not $script:SkinManager.Busy) 'Completed/cancelled startup was retried automatically'
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  # The engine opens Codex in its original look and keeps the pause when the file of the
  # wallpaper is gone. That start succeeds, but no wallpaper is shown.
  # Whoever is asked to sign in for it would wait in vain.
  foreach($mode in 'resume','resume-missing','resume-missing-sign-in','open-gone'){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    $operation=if($mode -eq 'open-gone'){'Open'}else{'Resume'}
    $controls.ToastMessage.Text=''
    Start-DynamicManagerWork $operation
    Assert ($script:SkinManager.PendingOperation -eq $operation -and $script:SkinManager.Busy) "$operation did not start"
    if($operation -eq 'Open'){Assert ($controls.ConnectionRing.Visibility -eq 'Visible' -and $controls.ConnectionProgressPanel.Visibility -eq 'Collapsed') 'Manual reconnect must show the classic ring'}
    Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) "$operation timed out"
    Complete-DynamicManagerWork
    $said=$controls.ToastMessage.Text;$sign=$controls.ToastIcon.Text
    if($mode -eq 'resume'){Assert ($said -eq '已继续显示壁纸。' -and $sign -ne 'i') "Resume was not confirmed: $said"}
    else{Assert ($said -match '^找不到正在使用的外部壁纸' -and $sign -eq 'i') "A missing wallpaper was reported as shown: $mode $said"}
    Assert ($controls.ConfirmationOverlay.Visibility -eq 'Collapsed') "$mode asked for something else: $($controls.ConfirmationTitle.Text)"
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  # A completed read may still have honored a cancellation before the UI tick.
  $ui=$script:SkinManager
  $ui.HasCheckedConnection=$true
  [IO.File]::WriteAllText((Join-Path $fixture 'mode'),'cancel-before-finish')
  Start-DynamicManagerWork Refresh
  $until=[datetime]::UtcNow.AddSeconds(20)
  while(!$ui.EngineRequest.FixtureReading -and !$ui.Async.IsCompleted -and [datetime]::UtcNow -lt $until){Start-Sleep -Milliseconds 25}
  Assert ($ui.EngineRequest.FixtureReading -and (Request-DynamicEngineCancel)) 'Manual refresh could not be cancelled'
  Assert ($ui.Async.AsyncWaitHandle.WaitOne(30000)) 'Cancelled refresh did not finish'
  Complete-DynamicManagerWork
  Assert (!$ui.Busy -and $controls.ToastMessage.Text -like '已取消*' -and $controls.ConnectionRing.Visibility -eq 'Collapsed') 'Refresh overwrote a cancellation with its connection result'
  if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  # The worker can hit the deadline between dispatcher ticks. Consume its
  # finished exception through EndInvoke instead of detaching a running read.
  foreach($mode in 'worker-check','worker-refresh','worker-other'){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    $ui.Connection=@{Available=$true;Connected=$true;Reason='connected'}
    Update-DynamicManagerConnectionBadge
    Start-DynamicCodexConnectionWork
    $r=$ui.EngineRequest
    Assert ($r -and $ui.PendingOperation -eq 'Refresh' -and $ui.Async.AsyncWaitHandle.WaitOne(30000)) "Worker failed to finish before dispatcher: $mode"
    Complete-DynamicManagerWork
    Assert (!$r.Detached -and !$ui.Busy -and !$ui.Worker -and !$ui.Runspace -and !$ui.EngineRequest -and $controls.ConnectionLoading.Visibility -eq 'Collapsed') "Worker cleanup failed: $mode"
    Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmAcceptButton.Content -ceq '重新检查') "Missing retry: $mode"
    if($mode -eq 'worker-other'){
      Assert ($ui.Connection.Connected -and $controls.ConnectionLabel.Text -ceq '连接成功') 'An unrelated timeout invalidated the connection'
    }else{
      $expected=if($mode -eq 'worker-refresh'){'操作后的状态检查超时'}else{'检查 Codex 窗口用时过长'}
      Assert ($controls.ConfirmationMessage.Text.Contains($expected)) "Incorrect worker failure: $mode"
      Assert (!$ui.Connection.Connected -and $ui.Connection.Reason -eq 'connection-unverified' -and $controls.ConnectionLabel.Text -ceq '暂时无法确认连接' -and
        $controls.ConnectionBadgeText.Text -ne [string][char]0x2713) "Completed worker timeout retained a green check: $mode"
    }
    Complete-DynamicManagerConfirmation $false
  }
  'PASS worker-first inspection and result deadlines, unrelated timeout and retry availability'
  # Native inspection and final state queries must never hold the gallery.
  # Use elapsed time injection, keeping the real timer callback and a stuck worker.
  foreach($mode in 'inspect-cancel','inspect-timeout','refresh-timeout','inspect-connected','inspect-startup'){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    $controls.ToastMessage.Text='';$controls.ConfirmationMessage.Text=''
    if($mode -eq 'inspect-connected'){
      $script:SkinManager.Connection=@{Available=$true;Connected=$true;Reason='connected'}
      Start-DynamicCodexConnectionWork
    }elseif($mode -eq 'inspect-startup'){Start-DynamicManagerWork Refresh Startup}
    else{Start-DynamicManagerWork Apply 'saved-wallpaper'}
    $ui=$script:SkinManager
    $r=$ui.EngineRequest
    $running=$ui.Async
    if($mode -in 'inspect-connected','inspect-startup'){
      Assert ($r -and $ui.PendingOperation -eq 'Refresh') "Missing read deadline: $mode"
      Assert (($controls.ConnectionRing.Visibility -eq 'Visible') -eq ($mode -eq 'inspect-connected')) "Wrong refresh indicator: $mode"
    }
    $until=[datetime]::UtcNow.AddSeconds(20)
    while(!$r.FixtureReading -and !$running.IsCompleted -and [datetime]::UtcNow -lt $until){Start-Sleep -Milliseconds 30}
    Assert $r.FixtureReading "Fixture failed to exercise $mode"
    if($mode -eq 'inspect-cancel'){
      Assert (Request-DynamicEngineCancel) 'Early cancel rejected'
    }else{
      $r.Clock=@{Elapsed=[timespan]::FromSeconds(91+$r.ReadStarted)}
    }
    Complete-DynamicManagerWork
    Assert (!$ui.Busy -and !$ui.Worker -and !$ui.EngineRequest -and $r.Detached -and $controls.WorkOverlay.Visibility -eq 'Collapsed') "Stuck after $mode"
    Assert ($running.AsyncWaitHandle.WaitOne(4000)) "Retired worker kept running after $mode"
    if($mode -eq 'inspect-cancel'){
      Assert ($controls.ToastMessage.Text -like '已取消*' -and $controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Preflight cancel became a failure'
    }else{
      $expected=if($mode -eq 'refresh-timeout'){'操作后的状态检查超时'}else{'检查 Codex 窗口用时过长'}
      Assert ($controls.ConfirmationMessage.Text.Contains($expected)) "Wrong reason for $mode, got $($controls.ConfirmationMessage.Text)"
      if($mode -in 'inspect-connected','inspect-startup'){
        if($mode -eq 'inspect-connected'){
          Assert (!$ui.Connection.Connected -and $ui.Connection.Reason -eq 'connection-unverified' -and $controls.ConnectionLabel.Text -ceq '暂时无法确认连接' -and
            $controls.ConnectionBadgeText.Text -ne [string][char]0x2713) 'Manual refresh timed out but retained a stale green badge'
        }
        Assert ($controls.ConfirmAcceptButton.Content -ceq '重新检查' -and !$controls.ConnectionSpinner.HasAnimatedProperties -and $controls.ConnectionLoading.Visibility -eq 'Collapsed') 'A stalled refresh must release the indicator and offer a read-only retry'
      }
      Complete-DynamicManagerConfirmation $false
    }
    Assert (!$r.UnsafeApply) 'Detached inspection started an engine'
    if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  }
  'PASS stuck inspection: explicit cancel, timeout, completed-action refresh timeout and next operation'

  # A prompt never leaves a disabled gallery or a success message behind.
  # Retry the same wallpaper immediately, including after a lost owner.
  foreach($case in @('timeout','等待确认超时'),@('unavailable','无法显示确认窗口'),@('busy','已有一项操作在等待确认'),@('cancel','已取消应用壁纸')){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),('prompt-'+$case[0]))
    $controls.ToastMessage.Text=''
    Start-DynamicManagerWork Apply 'saved-wallpaper'
    Assert ($script:SkinManager.Busy -and $script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) 'Prompt cancellation timed out'
    Complete-DynamicManagerWork
    Assert (!$script:SkinManager.Busy -and !$script:SkinManager.Worker -and $controls.WorkOverlay.Visibility -eq 'Collapsed') 'A dismissed prompt blocked the next action'
    Assert ($controls.ToastMessage.Text.StartsWith($case[1]) -and $controls.ToastIcon.Text -eq 'i') "Unexpected cancellation feedback: $($controls.ToastMessage.Text)"
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  'PASS prompt timeout, unavailable owner, busy prompt, decline and immediate retry'
  # Nobody is signed in: what was chosen is kept, and the manager says what to do instead of calling it done.
  # Somebody can sign in between the look of the engine and that of the manager. Then the wallpaper is on its way.
  $work='1'*32
  [void][IO.Directory]::CreateDirectory((Join-Path $fixture 'minecodex/works'));[IO.File]::WriteAllText((Join-Path $fixture "minecodex/works/$work.json"),'{}')
  # All interactive routes have to pass the live caption reporter.
  $connectedFile=Join-Path $fixture 'connected'
  if(Test-Path -LiteralPath $connectedFile){Remove-Item -LiteralPath $connectedFile}
  foreach($operation in 'ApplyWork','Open','Resume','Restore','Apply'){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),'report-prompt')
    $controls.ToastMessage.Text=''
    Start-DynamicManagerWork $operation $(if($operation -eq 'ApplyWork'){$work}else{'saved-wallpaper'})
    $ui=$script:SkinManager
    $until=[datetime]::UtcNow.AddSeconds(15)
    while(!$ui.EngineRequest.FixtureReport -and !$ui.Async.IsCompleted -and [datetime]::UtcNow -lt $until){Start-Sleep -Milliseconds 30}
    Assert $ui.EngineRequest.FixtureReport "$operation missed the report callback"
    Complete-DynamicManagerWork
    Assert ($ui.Busy -and $controls.StatusText.Text -like '等待确认*') "$operation failed to report the question"
    if($operation -eq 'Open'){Assert ($controls.ConnectionLabel.Text -like '等待确认*') 'Missing connection question'}
    $ui.EngineRequest.FixtureReady=$true
    Assert ($ui.Async.AsyncWaitHandle.WaitOne(15000)) "$operation did not release the prompt"
    Complete-DynamicManagerWork
    Assert (!$ui.Busy -and $controls.ToastMessage.Text -like '等待确认超时*') "Missing timeout after $operation"
    if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  }
  [IO.File]::WriteAllText($connectedFile,'true')
  'PASS live prompt caption and cancellation across wallpaper, work, resume, restore and manual connection'
  foreach($step in @('Apply','apply-sign-in'),@('Resume','resume-sign-in'),@('ApplyWork','apply-sign-in'),@('Pause','pause-sign-in'),@('Apply','apply-unverified'),@('Resume','resume-unverified'),@('ApplyWork','apply-unverified'),@('Apply','apply')){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$step[1])
    $controls.ToastMessage.Text='';$controls.ConfirmationTitle.Text='';$script:SkinManager.LookUntil=$null
    Start-DynamicManagerWork $step[0] $(if($step[0] -eq 'ApplyWork'){$work}else{'saved-wallpaper'})
    Assert ($script:SkinManager.PendingOperation -eq $step[0] -and $script:SkinManager.Busy) "$($step[0]) did not start"
    Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) "$($step[0]) timed out"
    Complete-DynamicManagerWork
    # A pause ends that wait: the wallpaper would not appear after signing in either. A work is chosen without the engine.
    $said=switch("$step"){'Apply apply'{'壁纸已应用'}'Pause pause-sign-in'{'已暂停壁纸。'}'ApplyWork apply-unverified'{'已选择作品，Codex 将在几秒内刷新。'}}
    if($said){
      Assert ($controls.ToastMessage.Text -ceq $said -and $controls.ConfirmationOverlay.Visibility -eq 'Collapsed') "$step was not confirmed: $($controls.ToastMessage.Text) $($controls.ConfirmationTitle.Text)"
      if($step[0] -eq 'Pause'){
        Assert ($script:SkinManager.Connection.Reason -eq 'connected' -and $controls.ConnectionLabel.Text -ceq '连接成功') "A paused wallpaper is still waited for: $($controls.ConnectionDetail.Text)"
        $controls.ToastMessage.Text=''
        Start-DynamicManagerWork ConnectionProbe Manual
        Assert ($script:SkinManager.ProbeAsync.AsyncWaitHandle.WaitOne(30000)) 'The check during a pause timed out'
        Complete-DynamicConnectionProbe
        Assert ($script:SkinManager.Connection.Reason -eq 'connected' -and !$controls.ToastMessage.Text) "A paused wallpaper was called shown: $($controls.ToastMessage.Text)"
      }
    }else{
      $title,$detail=if($step[1] -like '*sign-in'){'请先进入 Codex 主界面','等待进入主界面'}else{'暂时无法确认壁纸已显示','请检查壁纸显示'}
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmationTitle.Text -ceq $title -and !$controls.ToastMessage.Text) "$step said: $($controls.ConfirmationTitle.Text) $($controls.ToastMessage.Text)"
      Assert ($controls.ProblemExpander.Visibility -eq 'Collapsed' -and $controls.ConnectionDetail.Text -ceq $detail -and $controls.WorkOverlay.Visibility -ne 'Visible') 'Waiting looks like a fault'
      if($step[1] -like '*unverified'){Assert ($script:SkinManager.LookUntil -gt [datetime]::UtcNow.AddMinutes(4)) 'The manager does not look again by itself'}
      Complete-DynamicManagerConfirmation $false
    }
    if($step[1] -eq 'apply-unverified' -and $step[0] -eq 'Apply'){
      $until=$script:SkinManager.LookUntil=[datetime]::UtcNow.AddMinutes(-1)
      $due=$script:SkinManager.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(-1)
      Start-DynamicManagerWork LibrarySync
      Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) 'Gallery sync timed out'
      Complete-DynamicManagerWork
      Assert ($script:SkinManager.LookUntil -eq $until -and $script:SkinManager.ConnectionProbeAfter -eq $due) 'A gallery sync changed the check schedule'
    }
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  # The read-only check cannot block a later manual retry, even if the user
  # joins it halfway through. Exercise the real timer with an injected clock.
  foreach($manual in $false,$true){
    $ui=$script:SkinManager
    $controls.ToastMessage.Text=''
    $ui.ProbeGeneration=$ui.WorkGeneration
    $ui.Connection=[pscustomobject]@{Available=$true;Connected=$true;Reason='connected';Signal=@{Enabled=$true}}
    $ui.ProbeObserving=$true
    $ui.ProbeClock=@{Elapsed=[timespan]::FromSeconds(91)}
    $ui.ProbeWorker=[PowerShell]::Create().AddScript('Start-Sleep -Seconds 45')
    $ui.ProbeRunspace=$ui.ProbeWorker.Runspace
    $pending=$ui.ProbeAsync=$ui.ProbeWorker.BeginInvoke()
    if($manual){Start-DynamicManagerWork ConnectionProbe Manual}
    Assert (($controls.ConnectionRing.Visibility -eq 'Visible') -eq $manual) 'Incorrect loading indicator while joining a stuck probe'
    Complete-DynamicConnectionProbe
    Assert (!$ui.Connection.Connected -and $ui.Connection.Reason -eq 'connection-unverified' -and $controls.ConnectionLabel.Text -eq '暂时无法确认连接' -and $controls.OpenButton.ToolTip -match '重新检查连接') 'A timed-out worker retained a stale positive badge'
    Assert (!$ui.ProbeWorker -and !$ui.ProbeFeedback -and !$ui.Busy -and !$controls.ConnectionSpinner.HasAnimatedProperties -and $controls.ConnectionLoading.Visibility -eq 'Collapsed') 'The probe held the UI after timing out'
    Assert ($pending.AsyncWaitHandle.WaitOne(4000)) 'Expired probe was not retired'
    if($manual){
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $controls.ConfirmationMessage.Text.Contains('检查 Codex 窗口用时过长')) 'Manual probe timeout needs a retry path'
      Complete-DynamicManagerConfirmation $false
    }else{
      Assert ($controls.ConfirmationOverlay.Visibility -ne 'Visible' -and !$controls.ToastMessage.Text) 'A quiet timeout raised a prompt'
    }
  }

  # A later application owns the next click, even while the old query is blocked.
  [IO.File]::WriteAllText((Join-Path $fixture 'mode'),'pending-visible')
  [IO.File]::WriteAllText((Join-Path $fixture 'connected'),'yes')
  $ui.Connection=@{Available=$true;Connected=$true;Reason='waiting-sign-in'}
  $ui.ProbeGeneration=$ui.WorkGeneration-1
  $ui.ProbeWorker=[PowerShell]::Create().AddScript('Start-Sleep -Seconds 45')
  $ui.ProbeRunspace=$ui.ProbeWorker.Runspace
  $old=$ui.ProbeAsync=$ui.ProbeWorker.BeginInvoke()
  Start-DynamicCodexConnectionWork
  Assert ($ui.ProbeGeneration -eq $ui.WorkGeneration -and $ui.ProbeFeedback -and $controls.ConnectionRing.Visibility -eq 'Visible') 'An older probe swallowed a manual check'
  Assert ($old.AsyncWaitHandle.WaitOne(4000) -and $ui.ProbeAsync.AsyncWaitHandle.WaitOne(30000)) 'Old check held back its replacement'
  Complete-DynamicConnectionProbe
  Assert ($ui.Connection.RenderingVerified -and $controls.ToastMessage.Text -ceq '已确认壁纸显示') 'Fresh read did not confirm a visible wallpaper'

  # A pause can arrive after the read but before the dispatcher consumes it.
  $pause=Join-Path $fixture 'paused'
  foreach($kind in 'Manual','Observe','Automatic','Join'){
    $ui.Connection=@{Available=$true;Connected=$true;Reason='waiting-sign-in';Signal=(Get-DynamicConnectionSignal $fixture)}
    $controls.ToastMessage.Text=''
    $argument=if($kind -eq 'Join'){'Observe'}else{$kind}
    Start-DynamicManagerWork ConnectionProbe $argument
    if($kind -eq 'Join'){Start-DynamicManagerWork ConnectionProbe Manual}
    Assert ($ui.ProbeAsync.AsyncWaitHandle.WaitOne(30000)) 'Pause race timed out'
    [IO.File]::WriteAllText($pause,'paused')
    Complete-DynamicConnectionProbe
    Assert ($ui.Connection.Reason -eq 'waiting-sign-in' -and $controls.ToastMessage.Text -notlike '*已确认*' -and !$ui.ProbeWorker -and !$ui.ProbeFeedback -and $ui.ConnectionProbeAfter -lt [datetime]::UtcNow.AddSeconds(5)) "Late $kind check confirmed a paused wallpaper or blocked a retry"
    [IO.File]::Delete($pause)
  }
  if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  'PASS manual replacement and pause races for automatic, manual, passive and joined checks'
  # Paste a launch monitor's observations into this private library. The real
  # timer must only use ConnectionProbe, even if the previous state was healthy.
  $tokens=$null;$errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'scripts/skin-manager.ps1'),[ref]$tokens,[ref]$errors)
  $binding=$ast.Find({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Expression.Extent.Text -eq '$sourceTimer' -and $n.Member.Value -eq 'Add_Tick'},$true)
  $tick=$binding.Arguments[0].ScriptBlock.GetScriptBlock()
  $statusPath=Join-Path $fixture 'multi-instance-status.json'
  $recordPath=Join-Path $fixture 'state.json'
  $intentPath=Join-Path $fixture 'recovery-intent.json'
  $pausePath=Join-Path $fixture 'paused'
  $connectedPath=Join-Path $fixture 'connected'
  $modePath=Join-Path $fixture 'mode'
  # A replacement record can signal only a healthy connection, without any
  # proof of playback. Retry once and do not reuse the old wallpaper verdict.
  [IO.File]::WriteAllText($modePath,'healthy')
  [IO.File]::WriteAllText($recordPath,'{}')
  $controls.ToastMessage.Text=''
  & $tick
  Assert ($ui.ProbeObserving -and !$ui.ProbeFeedback -and $ui.ProbeAsync.AsyncWaitHandle.WaitOne(30000)) 'A stale result was not rechecked on the next tick'
  Complete-DynamicConnectionProbe
  Assert ($ui.Connection.Connected -and !$ui.Connection.RenderingVerified -and !$controls.ToastMessage.Text -and !$ui.ProbeRetryGeneration) 'Endpoint without rendering proof triggered a success toast'
  & $tick
  Assert (!$ui.ProbeWorker) 'A stale result scheduled more than one retry'
  [IO.File]::Delete($recordPath)
  [IO.File]::Delete($connectedPath)
  [IO.File]::WriteAllText($modePath,'open-gone')
  $ui=$script:SkinManager=@{Window=$window;Controls=$controls;ModuleRoot=$fixture;InstallRoot=$fixture;StateRoot=$fixture;Busy=$false;PrepareOnly=$false;Selected=$null;Status=[pscustomobject]@{Error=$null;CurrentId=$null};Connection=[pscustomobject]@{Available=$true;Connected=$false};Timer=[Windows.Threading.DispatcherTimer]::new()}
  Start-DynamicManagerWork Open Startup
  Assert ($ui.Async.AsyncWaitHandle.WaitOne(30000)) 'Offline source check timed out'
  Complete-DynamicManagerWork
  Assert ([IO.File]::ReadAllText($modePath) -eq 'open-gone' -and $controls.ToastMessage.Text -match '保留当前窗口') 'Offline media must not start a plain Codex or persist a pause on automatic startup'
  if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  $controls.ToastMessage.Text='';$controls.StatusText.Text='saved feedback'
  [IO.File]::WriteAllText($modePath,'healthy') # The launch boundary now throws if reached.
  function Send-Observation([string]$State,[int]$Age=0){
    $stamp=[datetime]::UtcNow.AddSeconds(-$Age)
    $notice=@{Enabled=$true;RecoveryState=$State;UpdatedAt=$stamp.ToString('o');VerifiedConnections=1;Workers=@()}
    [IO.File]::WriteAllText($statusPath,($notice|ConvertTo-Json))
    [IO.File]::SetLastWriteTimeUtc($statusPath,$stamp)
  }
  function Test-Observation([string]$Label,[bool]$Live=$false){
    $ui.ObserveAfter=$null
    & $tick
    Assert ($ui.ProbeWorker -and !$ui.Busy -and $ui.ProbeObserving) "Expected a quiet background probe: $Label"
    $first=$ui.ProbeWorker
    & $tick
    Assert ($first -eq $ui.ProbeWorker -and $ui.ProbeAsync.AsyncWaitHandle.WaitOne(30000)) 'Observation overlapped another check or stalled'
    Complete-DynamicConnectionProbe
    Assert (!$ui.ProbeWorker -and $controls.ConnectionLabel.Text -ceq $Label -and $ui.Connection.Connected -eq $Live) "Expected $Label, got $($controls.ConnectionLabel.Text) $($ui.Connection.Reason)"
    Assert (!$controls.ToastMessage.Text -and $controls.StatusText.Text -ceq 'saved feedback' -and $controls.ConfirmationOverlay.Visibility -ne 'Visible') "Passive check interrupted the UI: $Label"
    $ui.ObserveAfter=$null
    & $tick
    Assert (!$ui.ProbeWorker -and !$ui.Busy) "Unchanged records caused another probe: $Label"
  }
  Send-Observation 'reconnecting'
  & $tick
  Assert (!$ui.ProbeWorker -and !(Get-DynamicConnectionSignal $fixture).Enabled) 'A status file alone cannot opt in'
  [IO.File]::WriteAllText($intentPath,'{}')
  Send-Observation 'waiting-for-codex'
  Test-Observation '等待 Codex 启动'
  Send-Observation 'reconnecting'
  Test-Observation '正在连接 Codex'
  Send-Observation 'connection-required'
  Test-Observation '当前窗口未连接'
  Assert ($controls.ConnectionDetail.Text -eq '完全退出后再打开' -and $controls.OpenButton.ToolTip -match '完全退出 Codex' -and $controls.OpenButton.ToolTip -match '关闭窗口' -and $controls.OpenButton.ToolTip -notmatch '下次启动再试') 'No useful guidance for the ordinary window'
  $ui.Connection.Signal.HintUntil=[datetime]::UtcNow.AddSeconds(-1)
  Test-Observation '当前窗口未连接' # once, even without a new file timestamp
  Assert ($ui.Connection.Signal.HintUntil -gt [datetime]::UtcNow) 'Expired hint was not updated'
  Send-Observation 'reconnecting' 120
  Test-Observation '已找到 Codex'
  [IO.File]::WriteAllText($recordPath,'{}')
  Send-Observation 'monitoring'
  Test-Observation '已找到 Codex' # A heartbeat cannot prove a live browser.
  [IO.File]::WriteAllText($connectedPath,'true')
  [IO.File]::WriteAllText($recordPath,'{"replaced":true}')
  Test-Observation '连接成功' $true
  $checked=$ui.Connection.Signal.Checked
  Send-Observation 'monitoring'
  Test-Observation '连接成功' $true
  Assert ($ui.Connection.Signal.Checked -eq $checked) 'A stable heartbeat repeated full discovery'
  $ui.Connection.Signal.Checked=[datetime]::UtcNow.AddMinutes(-6)
  Send-Observation 'monitoring'
  Test-Observation '连接成功' $true
  Assert ($ui.Connection.Signal.Checked -gt $checked) 'A stable badge bypassed its five-minute recheck'
  # No file changes after a monitor stops. Recheck the real endpoint on
  # a separate slow cadence. A stale green badge must eventually disappear.
  Send-Observation 'monitoring' 240
  Test-Observation '连接成功' $true
  [IO.File]::Delete($connectedPath)
  $ui.Connection.Signal.Checked=[datetime]::UtcNow.AddSeconds(-160)
  & $tick
  Assert (!$ui.ProbeWorker) 'Polled an unchanged stale monitor too often'
  $ui.Connection.Signal.Checked=[datetime]::UtcNow.AddSeconds(-190)
  Test-Observation '已找到 Codex'
  [IO.File]::WriteAllText($connectedPath,'true')
  $ui.Connection.Signal.Checked=[datetime]::UtcNow.AddSeconds(-190)
  Test-Observation '连接成功' $true
  # Only the maintenance worker may look at the monitor, with a late
  # heartbeat, stable authorization and no other foreground operation.
  $healthPath=Join-Path $fixture 'health-check'
  Assert (![IO.File]::Exists($healthPath)) 'A read-only probe attempted monitor recovery'
  foreach($path in $recordPath,$intentPath){
    if([IO.File]::Exists($path)){[IO.File]::SetLastWriteTimeUtc($path,[datetime]::UtcNow.AddMinutes(-10))}
  }
  Test-Observation '连接成功' $true
  $ui.MonitorCheckAfter=[datetime]::UtcNow.AddMinutes(-1)
  foreach($flag in 'Busy','PrepareOnly','DialogOpen','UpdateClosing'){
    $ui[$flag]=$true
    & $tick
    $ui[$flag]=$false
    Assert (!$ui.ProbeWorker) "Started health job during $flag"
  }
  Test-Observation '连接成功' $true
  Assert ($controls.ConnectionDetail.Text -eq '后台状态未更新' -and $controls.OpenButton.ToolTip -match '3 分钟' -and
      [IO.File]::ReadAllText($healthPath) -ceq 'x' -and $ui.MonitorCheckAfter -gt [datetime]::UtcNow.AddMinutes(2)) 'Missing late monitor warning or throttle'
  Send-Observation 'monitoring'
  Test-Observation '连接成功' $true
  Assert ($controls.ConnectionDetail.Text -ne '后台状态未更新') 'Healthy monitor retained an expired warning'
  [IO.File]::Delete($connectedPath)
  Send-Observation 'waiting-for-codex'
  Test-Observation '等待 Codex 启动'
  [IO.File]::WriteAllText($pausePath,'')
  Test-Observation '已找到 Codex'
  Send-Observation 'reconnecting'
  & $tick
  Assert (!$ui.ProbeWorker -and !(Get-DynamicConnectionSignal $fixture).Enabled) 'A pause must stop following launch notifications'
  $ui.Connection.Signal.Checked=[datetime]::UtcNow.AddMinutes(-9)
  & $tick
  Assert (!$ui.ProbeWorker) 'A pause must also disable periodic rechecks'
  [IO.File]::Delete($recordPath);[IO.File]::Delete($intentPath)
  Test-Observation '已找到 Codex'
  'PASS automatic startup, gallery first, quiet launch observation, verified reconnection, stale/paused/absent records, offline drives and one-shot protection'
}finally{
  if($script:SkinManager.ProbeTimer){$script:SkinManager.ProbeTimer.Stop()}
  if($script:SkinManager.ProbeWorker){$script:SkinManager.ProbeWorker.Stop();$script:SkinManager.ProbeWorker.Dispose()}
  if($script:SkinManager.ProbeRunspace){$script:SkinManager.ProbeRunspace.Dispose()}
  if($script:SkinManager.Worker){$script:SkinManager.Worker.Stop();$script:SkinManager.Worker.Dispose()}
  if($script:SkinManager.Runspace){$script:SkinManager.Runspace.Dispose()}
  if($window){$window.Close()}
  $full=[IO.Path]::GetFullPath($fixture)
  if(-not $full.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)){throw 'Invalid fixture cleanup path'}
  if(Test-Path -LiteralPath $full){Remove-Item -LiteralPath $full -Recurse -Force}
}

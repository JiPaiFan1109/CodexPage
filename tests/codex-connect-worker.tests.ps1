$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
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
function Test-DreamSkinExternalSourceMissing {param($StateRoot);return $false}
function Get-DreamSkinCodexInstall {[pscustomobject]@{Version='26.1013.4894.0';Executable='C:\fixture\ChatGPT.exe'}}
function Read-DreamSkinState {param($Path);if(Test-Path (Join-Path (Split-Path $Path -Parent) 'connected')){[pscustomobject]@{port=9345;browserId='fixture-id';renderingPending=([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -like 'pending*')}}}
function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {param($Port);[pscustomobject]@{Identity=[pscustomobject]@{BrowserId='fixture-id'};Codex=[pscustomobject]@{Version='26.1013.4894.0'}}}
function Get-DreamSkinNodeRuntime {[pscustomobject]@{Path='fixture-node'}}
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  if($ArgumentList -notcontains '--verify'){throw 'Pending refresh must be read-only'}
  $r=@{installed=$true;stylePresent=$true;version='1';expectedVersion='1';themeId='custom';expectedThemeId='custom';revision='abc';expectedRevision='abc';documentVisibility='hidden';documentHidden=$true;businessClassPollution=0;readiness=@{structurePass=$true;viewportPass=$true}}
  $code=if([IO.File]::ReadAllText((Join-Path $script:fixtureRoot 'mode')) -eq 'pending-visible'){0}else{2}
  [pscustomobject]@{ExitCode=$code;Output=@((@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8))}
}
function Invoke-DynamicEngine {
  param($StateRoot,[switch]$ConnectionOnly,[switch]$AutomaticConnection)
  $mode=[IO.File]::ReadAllText((Join-Path $StateRoot 'mode'))
  if($mode -in @('healthy','preview','restored')){throw 'Healthy/preview startup must never invoke engine'}
  if($mode -eq 'deferred'){
    if(!$AutomaticConnection -or !$ConnectionOnly){throw 'Missing automatic connection flag'}
    return $false
  }
  if($mode -like 'resume*'){return}
  if($mode -eq 'cancel'){throw [OperationCanceledException]::new('cancelled')}
  if($mode -eq 'failure'){throw '应用失败：cdp-endpoint-unavailable'}
  if($mode -eq 'pending' -and -not $ConnectionOnly){throw 'Connect did not forward connection-only mode'}
  [IO.File]::WriteAllText((Join-Path $StateRoot 'connected'),'true')
}
'@
  $media=$media.Replace('__COMMON__',(Join-Path $repo 'engine/scripts/common-windows.ps1').Replace("'","''"))
  [IO.File]::WriteAllText((Join-Path $fixture 'media.ps1'),$media,[Text.UTF8Encoding]::new($true))
  [IO.File]::WriteAllText((Join-Path $fixture 'skin-manager.ps1'),(". '"+(Join-Path $repo 'scripts/skin-manager.ps1').Replace("'","''")+"'"),[Text.UTF8Encoding]::new($true))
  [IO.File]::WriteAllText((Join-Path $fixture 'wallpaper-library.ps1'),@'
function Initialize-DynamicDefaultWallpapers {param($StateRoot,$InstallRoot)}
function Remove-DynamicUnfinishedImports {param($StateRoot)}
function Get-DynamicWallpaperStatus {param($StateRoot);[pscustomobject]@{CurrentId=$null;Error=$null;Paused=([IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -in 'restored','resume-missing')}}
function Get-DynamicWallpaperItems {param($StateRoot);if([IO.File]::ReadAllText((Join-Path $StateRoot 'mode')) -eq 'library-failure'){throw 'fixture library read denied'};return @([pscustomobject]@{Id='saved-wallpaper'})}
function Test-DynamicOperationCancelled {param($Exception);while($Exception){if($Exception -is [OperationCanceledException]){return $true};$Exception=$Exception.InnerException};return $false}
'@)
  $window=New-DynamicSkinManagerWindow
  $controls=@{}
  foreach($match in [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')){$controls[$match.Groups[1].Value]=$window.FindName($match.Groups[1].Value)}
  foreach($mode in @('library-failure','restored','deferred','cancel','failure','success','healthy','preview','pending')){
    if($mode -eq 'pending'){Remove-Item -LiteralPath (Join-Path $fixture 'connected')}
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
  foreach($mode in 'resume','resume-missing'){
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    Start-DynamicManagerWork Resume
    Assert ($script:SkinManager.PendingOperation -eq 'Resume' -and $script:SkinManager.Busy) 'Resume did not start'
    Assert ($script:SkinManager.Async.AsyncWaitHandle.WaitOne(30000)) 'Resume timed out'
    Complete-DynamicManagerWork
    $said=$controls.ToastMessage.Text;$sign=$controls.ToastIcon.Text
    if($mode -eq 'resume'){Assert ($said -eq '已继续显示壁纸。' -and $sign -ne 'i') "Resume was not confirmed: $said"}
    else{Assert ($said -match '^找不到正在使用的外部壁纸' -and $sign -eq 'i') "A missing wallpaper was reported as shown: $said"}
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  'PASS automatic startup worker: gallery failure, cancellation, failure, verified success, healthy reuse, read-only preview, pending recovery, loading and one-shot protection'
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

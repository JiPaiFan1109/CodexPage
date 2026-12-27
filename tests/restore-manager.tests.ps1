$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
# Isolate unrelated gallery rendering while exercising the real asynchronous worker and completion.
function Stop-DynamicManagerPreview {}
function Update-DynamicManagerList {}
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('restore-worker-'+[guid]::NewGuid().ToString('N'))
$window=$null
try{
  [void][IO.Directory]::CreateDirectory($fixture)
  foreach($file in @('media','wallpaper-library')){
    $include=". '"+(Join-Path $repo "scripts/$file.ps1").Replace("'","''")+"'"
    [IO.File]::WriteAllText((Join-Path $fixture "$file.ps1"),$include,[Text.UTF8Encoding]::new($true))
  }
  # Only discovery, gallery and child activation are fake. Run the real job, locking,
  # result bridge, inactive marker and WPF completion without showing the window.
  $workHelpers=". '"+(Join-Path $repo 'scripts/manager/work.ps1').Replace("'","''")+"'"+[Environment]::NewLine
  [IO.File]::WriteAllText((Join-Path $fixture 'skin-manager.ps1'),$workHelpers+@'
function Get-DynamicCodexConnection {
  param($StateRoot)
  if(-not (Test-Path -LiteralPath (Join-Path $StateRoot 'called'))){throw 'Restore depended on a connection probe'}
  [pscustomobject]@{Available=$true;Connected=$false;Reason='no-session';Message='fixture'}
}
function Get-DynamicWallpaperItems {param($StateRoot)}
function Get-DynamicWallpaperStatus {param($StateRoot);[pscustomobject]@{Paused=(Test-DreamSkinPaused $StateRoot);Error=$null;CurrentId=$null}}
'@,[Text.UTF8Encoding]::new($true))
  $engine=Join-Path $fixture 'engine/scripts'
  $null=[IO.Directory]::CreateDirectory($engine)
  $null=[IO.Directory]::CreateDirectory((Join-Path $fixture 'active-theme'))
  foreach($name in @('common-windows','theme-windows','config-utf8','loopback-http')){
    Copy-Item -LiteralPath (Join-Path $repo "engine/scripts/$name.ps1") -Destination $engine
  }
  [IO.File]::WriteAllText((Join-Path $engine 'restore-dream-skin.ps1'),@'
param([switch]$PromptRestart,[string]$ResultToken)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'common-windows.ps1')
$state=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
[IO.File]::AppendAllText((Join-Path $state 'called'),'1')
$mode=[IO.File]::ReadAllText((Join-Path $state 'mode'))
if($mode -eq 'missing'){exit 7}
if($mode -eq 'cancel'){
  Write-DreamSkinStartResult $state $ResultToken failure cancelled retained
  exit 0
}
if($mode -eq 'failed'){
  Write-DreamSkinStartResult $state $ResultToken failure restore-cleanup-failed blocked
  exit 7
}
if($mode -ne 'stale'){Remove-Item -LiteralPath (Join-Path $state 'state.json')}
[IO.File]::WriteAllText((Join-Path $state 'paused'),'paused')
if($mode -in @('stale','uncertain')){
  Write-DreamSkinStartResult $state $ResultToken failure restore-session-uncertain restored
  exit 7
}
if($mode -eq 'reopen'){
  Write-DreamSkinStartResult $state $ResultToken failure restore-relaunch-failed restored
  exit 7
}
Write-DreamSkinStartResult $state $ResultToken success none restored
'@)
  $window=New-DynamicSkinManagerWindow -StateRoot $fixture
  $controls=@{}
  foreach($match in [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')){$controls[$match.Groups[1].Value]=$window.FindName($match.Groups[1].Value)}
  $marker=Join-Path $fixture 'called'
  foreach($mode in @('missing','failed','stale','cancel','uncertain','reopen','again','success')){
    if($mode -ne 'again'){
      if(Test-Path -LiteralPath $marker){[IO.File]::Delete($marker)}
      [IO.File]::Delete((Join-Path $fixture 'paused'))
      [IO.File]::WriteAllText((Join-Path $fixture 'state.json'),'{}')
    }
    [IO.File]::WriteAllText((Join-Path $fixture 'mode'),$mode)
    $script:SkinManager=@{Window=$window;Controls=$controls;ModuleRoot=$fixture;InstallRoot=$fixture;StateRoot=$fixture;Busy=$false;PrepareOnly=$false;Selected=$null;Status=[pscustomobject]@{Error=$null;CurrentId=$null};Connection=[pscustomobject]@{Available=$true;Connected=$false};Timer=[Windows.Threading.DispatcherTimer]::new()}
    $controls.ToastMessage.Text=''
    Start-DynamicManagerWork Restore
    if(-not $script:SkinManager.Async.AsyncWaitHandle.WaitOne(45000)){throw 'Restore worker timed out'}
    Complete-DynamicManagerWork
    Assert (-not $script:SkinManager.Busy -and -not $script:SkinManager.Worker) 'Restore worker still busy'
    Assert ([IO.File]::ReadAllText($marker) -ceq '1') 'Restore was skipped or repeated by manager'
    if($mode -in @('missing','failed','stale')){
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Visible') 'Failed restore was hidden'
      $expected=if($mode -eq 'missing'){'无法确认恢复结果'}elseif($mode -eq 'stale'){'无法确认新窗口'}else{'未能清理完'}
      Assert ($controls.ConfirmationMessage.Text -match $expected) ('Wrong error for '+$mode+' '+$controls.ConfirmationMessage.Text)
      Complete-DynamicManagerConfirmation $false
    }else{
      Assert ($controls.ConfirmationOverlay.Visibility -eq 'Collapsed') ('Unexpected error '+$mode+' '+$controls.ConfirmationMessage.Text)
      $expected=if($mode -eq 'cancel'){'已取消恢复'}elseif($mode -eq 'reopen'){'手动打开'}elseif($mode -eq 'uncertain'){'原始外观已恢复.*请检查 Codex 窗口'}else{'已恢复原始外观'}
      Assert ($controls.ToastMessage.Text -match $expected) ('Wrong toast for '+$mode+' '+$controls.ToastMessage.Text)
      Assert ($script:SkinManager.Status.Paused -eq ($mode -ne 'cancel')) 'Manager did not refresh the inactive state'
    }
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  }
  'PASS: 后台恢复任务与 WPF 提示，验证成功、重复、取消、重开失败、窗口状态不明和三类真实错误。'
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

$ErrorActionPreference='Stop'
# Connecting to Codex can take minutes. Looking around must work meanwhile, and nothing that
# changes the library, the works or Codex may start next to the running connection.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=40){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'scripts/update-ui.ps1')
function Test-DynamicManagerMotionEnabled {return $false}
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-browse-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000;$window.Width=1200;$window.Height=700
  $thumb=Join-Path $repo 'engine/assets/demo-background.png'
  $items=@(0..19|ForEach-Object{[pscustomobject]@{Id=('{0:x32}' -f ($_+1));Name="壁纸$_";Kind='Image';Sources=@('Local');IsAvailable=$true;Size=1000;PreviewLevel=50;ThumbnailPath=$thumb;MediaPath=$thumb;ImportedAtUtc=[datetime]::UtcNow.AddMinutes(-$_)}})
  $cloud=[pscustomobject]@{Id=('c'*32);Name='云端壁纸';Kind='Image';IsCloud=$true;IsAvailable=$false;Size=2048;ThumbnailPath=$thumb;MediaPath=$null;ImportedAtUtc=[datetime]::UtcNow}
  $works=@(
    [pscustomobject]@{Id='work:'+('a'*32);Work=[pscustomobject]@{Id='a'*32};Name='本机作品';Kind='Theme';PresetKey=$null;IsAvailable=$true;IsCloud=$false;Size=10;ThumbnailPath=$thumb;MediaPath=$null;ImportedAtUtc=[datetime]::UtcNow}
    [pscustomobject]@{Id='work:'+('b'*32);Work=[pscustomobject]@{Id='b'*32};Name='远程主题';Kind='Theme';PresetKey='aurora';IsAvailable=$false;IsCloud=$true;Size=10;ThumbnailPath=$thumb;MediaPath=$null;ImportedAtUtc=[datetime]::UtcNow})
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;InstallRoot=$repo;ModuleRoot=(Join-Path $repo 'scripts');Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$items[0].Id;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$false;WorkItems=$works;Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$true;Connected=$false}
    Workspace=[pscustomobject]@{State=@{}};CloudEntries=@();Timer=$timer}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls;Initialize-DynamicManagerDrag;Initialize-DynamicCloudUI
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $c.PreviewButton.Add_Click({Show-DynamicCodexPreview});$c.ClosePreviewButton.Add_Click({Close-DynamicCodexPreview})
  $window.Show();Update-DynamicManagerList $items[2].Id;Pump
  $click=[Windows.Controls.Button]::ClickEvent
  function Press($Name){Assert $c[$Name].IsEnabled ($Name+' is disabled');$c[$Name].RaiseEvent([Windows.RoutedEventArgs]::new($click))}

  $photo=$ui.Selected
  foreach($other in $photo,@{Kind='Video';IsAvailable=$true},$works[1],@{Kind='Theme';Work=@{};IsAvailable=$false},$null){
    $ui.Selected=$other;Update-DynamicManagerButtons
    Assert ($c.HeroShareButton.Visibility -eq 'Collapsed' -and $c.ContextShareButton.Visibility -eq 'Collapsed') 'An unshareable selection has a ticket'
  }
  $ui.Selected=$works[0]
  foreach($blocked in 'UpdateClosing','Busy'){
    $ui[$blocked]=$true;Update-DynamicManagerButtons
    foreach($name in 'ImportButton','HeaderImportCodeButton','ImportCodeButton','HeroShareButton','ContextShareButton'){
      Assert (!$c[$name].IsEnabled) ("$name enabled during $blocked")
    }
    $ui[$blocked]=$false
  }
  $ui.PrepareOnly=$true;Update-DynamicManagerButtons
  Assert ($c.HeroShareButton.IsEnabled -and $c.ContextShareButton.IsEnabled -and $c.ImportCodeButton.IsEnabled -and $c.HeaderImportCodeButton.IsEnabled) 'Tickets disabled in prepare-only mode'
  $ui.PrepareOnly=$false;$ui.Selected=$photo;Update-DynamicManagerButtons

  $look='MineNavButton','FavoriteNavButton','DownloadedNavButton','ThemesTab','CreationsTab','AllFilter','ThemeFilter','ImageFilter','VideoFilter','WallpaperList','SortButton','DensityButton','GallerySearch','NextPageButton','PreviousItemButton','NextItemButton','PreviewButton','ContextPreviewButton'
  $change='ApplyButton','ContextApplyButton','PreviewApplyButton','DeleteButton','RenameButton','ImportButton','HeaderImportCodeButton','ImportImageButton','ImportVideoButton','DropTile','NewWorkButton','ImportCodeButton','ContextCopyButton','RestoreButton','OpenButton','PauseButton','ClearWorkButton','WallpaperOpacitySlider'
  foreach($operation in 'Open','Refresh'){
    $ui.Busy=$true;$ui.PendingOperation=$operation;Update-DynamicManagerButtons
    foreach($name in $look){Assert $c[$name].IsEnabled ("$name is blocked during $operation")}
    foreach($name in $change){Assert (!$c[$name].IsEnabled) ("$name is offered during $operation")}
    Assert ($c.ApplyButton.ToolTip -match '正在连接 Codex' -and $c.ImportButton.ToolTip -match '正在连接 Codex' -and $c.HeaderImportCodeButton.ToolTip -eq $c.ImportButton.ToolTip) 'A disabled button does not say what it waits for'
  }
  # Every other operation, and an update that takes over with an old operation name, still locks the gallery.
  foreach($operation in 'Import','Apply','Delete','LibraryLoad','LibrarySync','StudioDownload'){
    $ui.PendingOperation=$operation;Update-DynamicManagerButtons
    foreach($name in $look){Assert (!$c[$name].IsEnabled) ("$name stayed enabled during $operation")}
  }
  $ui.PendingOperation='Open';$ui.UpdateHandoff=@{};Update-DynamicManagerButtons
  Assert (!$c.WallpaperList.IsEnabled -and !$c.GallerySearch.IsEnabled) 'An update hand-over left the gallery open'
  $ui.UpdateHandoff=$null;Update-DynamicManagerButtons

  # Pages, filters, search, sections and the preview react at once. A narrow screen has fewer cards on a page.
  Press 'NextPageButton';Assert ($ui.PageIndex -eq 1 -and $ui.Selected.Id -eq $items[$ui.PageSize].Id) 'The page did not turn while connecting'
  Press 'NextItemButton';Assert ($ui.Selected.Id -eq $items[$ui.PageSize+1].Id) 'The next item was not selected while connecting'
  $c.GallerySearch.Text='壁纸1';Pump 400
  Assert ($c.WallpaperList.Items.Count -eq $ui.PageSize -and $ui.VisibleItems.Count -eq 11) 'Searching did nothing while connecting'
  $c.GallerySearch.Clear();Pump 400
  Press 'CreationsTab';Assert ($ui.Section -eq 'Creations' -and $c.WallpaperList.Items.Count -eq 1) 'The section did not change while connecting'
  Assert ($c.HeroShareButton.IsVisible -and !$c.HeroShareButton.IsEnabled -and !$c.ContextShareButton.IsEnabled) 'Connecting left a share ticket active'
  Press 'ThemesTab';Assert ($ui.Section -eq 'Themes') 'Could not return to the themes while connecting'
  Update-DynamicManagerList $items[9].Id
  Press 'PreviewButton';Assert ($c.PreviewOverlay.IsVisible -and !$c.WallpaperOpacitySlider.IsEnabled) 'The preview did not open read-only while connecting'
  Assert (!$c.HeroShareButton.IsVisible -and $c.HeaderImportCodeButton.IsVisible -and !$c.HeaderImportCodeButton.IsEnabled) 'Preview bypassed the connection lock'
  Press 'ClosePreviewButton';Assert (!$c.PreviewOverlay.IsVisible -and $ui.Selected.Id -eq $items[9].Id) 'The preview could not be closed while connecting'

  # What has to wait says so instead of doing nothing.
  $script:started=@()
  $start=${function:Start-DynamicManagerWork};$action=${function:Invoke-DynamicWorkAction}
  function Start-DynamicManagerWork {param([string]$Operation)$script:started+=$Operation}
  function Invoke-DynamicWorkAction {param($Action,$Item)$script:started+="work $Action"}
  $c.ToastMessage.Text=''
  foreach($case in @('F2','None'),@('Delete','None'),@('F5','None'),@('V','Control')){
    Assert (Invoke-DynamicStudioShortcut $case[0] $case[1] $false $true) ('Key ignored: '+$case[0])
    Assert ($c.ToastMessage.Text -match '正在连接 Codex' -and !$c.ConfirmationOverlay.IsVisible) ('No explanation for '+$case[0]);$c.ToastMessage.Text=''
  }
  Update-DynamicManagerList ('work:'+('a'*32))
  $ui.Selected=$works[0];Open-DynamicStudioSelection
  Assert ($c.ToastMessage.Text -match '正在连接 Codex') 'Opening a work gave no explanation';$c.ToastMessage.Text=''
  Update-DynamicManagerList $works[1].Id
  Request-DynamicStudioDownload $c.WallpaperList.SelectedItem
  Assert ($c.ToastMessage.Text -match '正在连接 Codex') 'Downloading a theme gave no explanation'
  Invoke-DynamicManagerCardSwap $items[8].Id $items[9].Id
  Assert (!$script:started.Count) ('Something started next to the connection: '+($script:started -join ','))
  # Single wallpapers download in their own background job, as they do beside a running connection already.
  $script:queued=@();function Start-DynamicCloudJob {param($Kind)$script:queued+=$Kind}
  $ui.CloudEntries=@($cloud);Update-DynamicManagerList $cloud.Id
  Assert ($ui.Selected.Id -eq $cloud.Id -and $c.DownloadButton.IsEnabled) 'A wallpaper download is blocked while connecting'
  Request-DynamicStudioDownload $c.WallpaperList.SelectedItem
  Assert ($script:queued -join ',' -eq 'Download') 'The wallpaper download did not start'
  $ui.CloudQueue.Clear();$ui.CloudProgress.Clear();$ui.CloudEntries=@()
  ${function:Start-DynamicManagerWork}=$start;${function:Invoke-DynamicWorkAction}=$action

  # The finished connection keeps the page, the search and the selection.
  Update-DynamicManagerList $items[9].Id
  $worker=[pscustomobject]@{HadErrors=$false;Streams=@{Error=@()};Receipt=[pscustomobject]@{Cancelled=$false;Message='已连接';Items=$items;Status=$ui.Status;SelectedId=$null;Import=$null;CloudEntries=$null;ConnectionError=$null
    Connection=[pscustomobject]@{Available=$true;Connected=$true;Version='1';Reason='';Message='已连接'}}}
  $worker|Add-Member ScriptMethod EndInvoke {param($async) $this.Receipt};$worker|Add-Member ScriptMethod Dispose {}
  $ui.Workspace=$null;$ui.Worker=$ui.Runspace=$worker;$ui.Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new();$ui.Async=@{IsCompleted=$true}
  Complete-DynamicManagerWork
  Assert (!$ui.Busy -and $ui.PageIndex -eq 1 -and $ui.Selected.Id -eq $items[9].Id) 'The finished connection moved the user elsewhere'
  Assert ($c.ApplyButton.IsEnabled -and $c.ImportButton.IsEnabled -and $c.ImportButton.ToolTip -match 'Ctrl\+V') 'Actions stayed locked after connecting'
  Assert (!$c.HeaderImportCodeButton.IsEnabled -and !$c.ImportCodeButton.IsEnabled) 'Import tickets are enabled without a workspace'
  'PASS browsing, search and preview while connecting, explained waiting actions, kept page and selection'
}finally{
  if($ui){$ui.Busy=$false;foreach($name in 'ToastTimer','ProgressDismiss','DropTimer','CloudTimer','SearchTimer'){if($ui.$name){$ui.$name.Stop()}}}
  if($window){$window.Close()}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-browse-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

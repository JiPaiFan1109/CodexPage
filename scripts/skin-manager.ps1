. (Join-Path $PSScriptRoot 'cloud-catalog.ps1')
. (Join-Path $PSScriptRoot 'manager-cloud.ps1')
. (Join-Path $PSScriptRoot 'user-messages.ps1')
. (Join-Path $PSScriptRoot 'manager-theme.ps1')
$script:DynamicGalleryPageSize=8
# The most files one import takes.
$script:DynamicImportLimit=100
. (Join-Path $PSScriptRoot 'manager/application.ps1')
. (Join-Path $PSScriptRoot 'manager/studio.ps1')
. (Join-Path $PSScriptRoot 'manager/work-actions.ps1')
. (Join-Path $PSScriptRoot 'manager/studio-controls.ps1')
. (Join-Path $PSScriptRoot 'manager/connection.ps1')
. (Join-Path $PSScriptRoot 'manager/gallery.ps1')
. (Join-Path $PSScriptRoot 'manager/work.ps1')
. (Join-Path $PSScriptRoot 'manager/dialogs.ps1')
. (Join-Path $PSScriptRoot 'manager/preview.ps1')
. (Join-Path $PSScriptRoot 'manager/quality.ps1')
. (Join-Path $PSScriptRoot 'manager/window.ps1')

function Set-DynamicButtonMotion {
  param($Button)
  if(Test-DynamicManagerMotionEnabled){return}
  $null=$Button.ApplyTemplate()
  $root=$Button.Template.FindName('ActionRoot',$Button)
  foreach($group in [Windows.VisualStateManager]::GetVisualStateGroups($root)){
    foreach($transition in $group.Transitions){$transition.GeneratedDuration=[Windows.Duration]::new([timespan]::Zero)}
  }
}

function New-DynamicSkinManagerWindow {
  param([string]$IconPath=(Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/skin-manager.ico'),[string]$StateRoot)
  # Windows PowerShell selects older WPF behaviour, which cannot announce results to screen readers.
  [AppContext]::SetSwitch('Switch.UseLegacyAccessibilityFeatures',$false)
  Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
  # One compiler start for all types. Each start costs about half a second.
  $sources=@()
  if(-not ('DynamicSkin.ThumbnailPlayback' -as [type])){$sources+=Join-Path $PSScriptRoot 'manager-thumbnails.cs'}
  if(-not ('DynamicSkin.IconProgress' -as [type])){$sources+=Join-Path $PSScriptRoot 'icon-progress.cs'}
  if(-not ('DynamicSkin.ThemeController' -as [type])){$sources+=Join-Path $PSScriptRoot 'manager-theme.cs'}
  if($sources.Count){
    Add-Type -Path $sources -ReferencedAssemblies @([Windows.Controls.MediaElement].Assembly.Location,
      [Windows.Media.ImageSource].Assembly.Location,
      [Windows.DependencyObject].Assembly.Location,
      [Windows.Markup.IQueryAmbient].Assembly.Location)
  }
  # The WPF window runs inside PowerShell; give it the manager's own taskbar identity.
  [Runtime.InteropServices.Marshal]::ThrowExceptionForHR([DynamicSkin.ManagerTaskbar]::SetCurrentProcessExplicitAppUserModelID('CodexDynamicSkin.Manager'))
  [DynamicSkin.ThumbnailPlayback]::Initialize()
  $xaml=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'skin-manager.xaml'))
  $doc=[xml]$xaml
  $reader=New-Object Xml.XmlNodeReader $doc
  try{$window=[Windows.Markup.XamlReader]::Load($reader)}finally{$reader.Close()}
  if(Test-Path -LiteralPath $IconPath -PathType Leaf){
    $iconStream=$null
    try{
      $iconStream=[IO.File]::OpenRead($IconPath)
      $image=[Windows.Media.Imaging.BitmapFrame]::Create($iconStream,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
      $image.Freeze()
      $window.Icon=$image
    }catch{
      # A missing or unreadable optional icon must not prevent managing wallpapers.
    }finally{if($iconStream){$iconStream.Dispose()}}
  }
  $appIcon=Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/chatgpt-app-light.ico'
  if(Test-Path -LiteralPath $appIcon){
    $bitmap=Read-DynamicManagerBitmap $appIcon
    if($bitmap){$window.FindName('CodexIcon').Source=$bitmap
    $window.FindName('CodexIconFallback').Visibility='Collapsed'}
  }
  $window.FindName('MinimizeButton').Add_Click({$script:SkinManager.Window.WindowState='Minimized'})
  $window.FindName('MaximizeButton').Add_Click({Switch-DynamicManagerZoom $script:SkinManager.Window})
  $window.FindName('CloseWindowButton').Add_Click({$script:SkinManager.Window.Close()})
  $artwork=Read-DynamicManagerBitmap $IconPath
  if(!$artwork){$artwork=Read-DynamicManagerBitmap (Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/skin-manager.ico')}
  $window.FindName('MineIcon').Source=$artwork
  $window.Resources['IconProgressTemplate']=[DynamicSkin.IconProgress]::TemplateFor($artwork)
  [DynamicSkin.PreviewPlayback]::Attach($window.FindName('PreviewVideo'))
  $window.FindName('PreviewVideo').Add_MediaOpened({
    param($video,$e)
    $owner=[Windows.Window]::GetWindow($video)
    if($owner -and $video.Source){
      $owner.FindName('PreviewProgress').Value=100
      $owner.FindName('PreviewLoading').Visibility='Collapsed'
    }
  })
  foreach($asset in @(
    @('BrandWordmark','codexpage-wordmark.png'),
    @('ConfirmationWordmark','codexpage-wordmark.png'),

    @('ConfirmationIcon','confirmation-icon.png')
  )){
    $path=Join-Path (Split-Path $PSScriptRoot -Parent) ('appearance/'+$asset[1])
    $frame=[Windows.Media.Imaging.BitmapFrame]::Create([uri]$path,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $frame.Freeze()
    $window.FindName($asset[0]).Source=$frame
  }
  foreach($corner in @('TopLeft','TopRight','BottomLeft','BottomRight')){
    $thumb=$window.FindName('Resize'+$corner)
    $thumb.Tag=$corner
    $thumb.Add_DragDelta({param($sender,$e)
      $w=[Windows.Window]::GetWindow($sender)
      $bounds=Get-DynamicProportionalBounds $w.Left $w.Top $w.Width $w.Height ([string]$sender.Tag) $e.HorizontalChange $e.VerticalChange
      $w.Left=$bounds.Left
      $w.Top=$bounds.Top
      $w.Width=$bounds.Width
      $w.Height=$bounds.Height
      $w.Tag=$null
      $e.Handled=$true
    })
  }
  $area=[Windows.SystemParameters]::WorkArea
  $window.Width=[Math]::Max(900,[Math]::Min(1440,[Math]::Min($area.Width*0.85,$area.Height*0.85*12/7)))
  $window.Height=$window.Width*7/12
  # Resolve the declared names once. Template names live in their own namescope.
  $controls=@{}
  foreach($node in $doc.SelectNodes('//*[@*[local-name()="Name"]]')){
    $name=$node.GetAttribute('Name','http://schemas.microsoft.com/winfx/2006/xaml')
    if($name){
      $element=$window.FindName($name)
      if($element){$controls[$name]=$element}
    }
  }
  $window.Resources['ManagerControls']=$controls
  $window.Resources['GalleryCover']=[DynamicSkin.GalleryCover]::new($window,$controls.HeroImage)

  foreach($name in 'ImportButton','ApplyButton','NewWorkButton','EditWorkButton','DownloadButton','PreviewButton','FavoriteButton','HeaderImportCodeButton','HeroShareButton'){
    Set-DynamicButtonMotion $controls[$name]
  }
  $window.FindName('AboutWordmark').Source=$window.FindName('BrandWordmark').Source
  $versionPath=Join-Path (Split-Path $PSScriptRoot -Parent) 'VERSION'
  $version=if(Test-Path -LiteralPath $versionPath){([IO.File]::ReadAllText($versionPath)).Trim()}else{'未知'}
  $window.FindName('AboutVersion').Text='版本 '+$version
  Initialize-DynamicManagerTheme -Window $window -StateRoot $StateRoot
  Initialize-DynamicAnimationQuality -Window $window -StateRoot $StateRoot
  return $window
}

function Invoke-DynamicManagerDispatcherFault {
  param($EventArgs)
  $ui=$script:SkinManager
  if(!$ui -or $ui.FaultInProgress){return}
  $ui.FaultInProgress=$true
  try{
    Write-DynamicManagerFault $ui.StateRoot dispatcher $EventArgs.Exception
    $cause=$EventArgs.Exception.GetBaseException()
    # Do not continue an unknown or interrupted write transaction. Hand
    # those failures to the launcher's outer boundary after logging.
    if($ui.Busy -or $ui.UpdateClosing -or
       ($cause -isnot [IO.IOException] -and $cause -isnot [UnauthorizedAccessException] -and $cause -isnot [FormatException])){return}
    $now=[datetime]::UtcNow
    if(!$ui.FaultWindow -or ($now-$ui.FaultWindow).TotalSeconds -ge 10){$ui.FaultWindow=$now;$ui.FaultCount=0}
    if(++$ui.FaultCount -gt 3){return}
    Show-DynamicManagerFailure ([InvalidOperationException]::new('界面操作未完成，请重试。')) 'Manager'
    $EventArgs.Handled=$true
  }finally{$ui.FaultInProgress=$false}
}

function Show-DynamicSkinManager {
  param([string]$InstallRoot,[string]$StateRoot,[switch]$PrepareOnly,[switch]$OwnProcess,[scriptblock]$WindowInitializer)
  if([Threading.Thread]::CurrentThread.ApartmentState -ne 'STA'){throw 'CodexPage 需要在 STA 模式下运行，请使用 powershell.exe -STA 启动。'}
  $window=New-DynamicSkinManagerWindow -StateRoot $StateRoot
  if(!$PrepareOnly){Restore-DynamicWindowPlacement $window $StateRoot}
  $controls=$window.Resources['ManagerControls']
  $script:SkinManager=@{Window=$window
  Controls=$controls
  InstallRoot=$InstallRoot
  StateRoot=$StateRoot
  ModuleRoot=$PSScriptRoot
  PrepareOnly=[bool]$PrepareOnly
  MonitorCheckAfter=[datetime]::UtcNow.AddMinutes(3)
  Items=@()
  Status=[pscustomobject]@{CurrentId=$null
  Paused=$false
  HasExternalCurrent=$false
  Error=$null}
  Selected=$null
  WorkItems=@()
  Section='Themes'
  Favorites=@{}
  VisibleItems=@()
  Sort='Default'
  Search=''
  Source='Mine'
  Filter='All'
  Busy=$false
  UpdateClosing=$false
  Playing=$false
  PromptShown=$false
  Worker=$null
  Runspace=$null
  Async=$null}
  $timer=New-Object Windows.Threading.DispatcherTimer
  $timer.Interval=[timespan]::FromMilliseconds(120)
  $timer.Add_Tick({Complete-DynamicManagerWork})
  $script:SkinManager.Timer=$timer
  $sourceTimer=New-Object Windows.Threading.DispatcherTimer
  $sourceTimer.Interval=[timespan]::FromSeconds(3)
  $sourceTimer.Add_Tick({
    $ui=$script:SkinManager
    if(-not $ui -or $ui.Busy -or $ui.UpdateClosing -or $ui.DialogOpen){return}
    # A queued handoff or failure waits for the current prompt. Keep the
    # read-only check alive so it can dismiss the waiting-for-window prompt.
    if($ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible' -and
        ($ui.PendingHandoff -or $ui.PendingUpdateNotice -or $ui.PendingFailures.Count -or $ui.CloudSyncId -or $ui.SyncPending -or $ui.CloudListPending)){
      Invoke-DynamicManagerPending
      if($ui.Busy -or $ui.UpdateClosing){return}
    }
    # Coalesce invalidated samples on a later tick. A new user operation
    # supersedes the retry, and a second click can also satisfy it sooner.
    if($null -ne $ui.ProbeRetryGeneration){
      $retry=$ui.ProbeRetryGeneration -eq $ui.WorkGeneration
      $ui.ProbeRetryGeneration=$null
      if($retry -and !$ui.ProbeWorker -and !$ui.PrepareOnly){
        Start-DynamicManagerWork ConnectionProbe Observe
        return
      }
    }
    # The launch monitor can replace a session while the library stays open.
    # Only ask for a read-only probe. Never run Open or disturb a preview here.
    if(!$ui.PrepareOnly -and !$ui.ProbeWorker -and $ui.ConnectionProbeAfter -and $ui.Connection.Signal -and
       (!$ui.ObserveAfter -or [datetime]::UtcNow -ge $ui.ObserveAfter)){
      $signal=Get-DynamicConnectionSignal $ui.StateRoot
      $waiting=$ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')
      # A stopped supervisor can only be woken by a dedicated job, once per
      # three minutes at most. A prompt, preview or new session takes priority.
      if($signal.Late -and !$waiting -and $ui.MonitorCheckAfter -and [datetime]::UtcNow -ge $ui.MonitorCheckAfter -and
          $signal.Files -ceq $ui.Connection.Signal.Files -and !$ui.Status.Paused -and !$ui.Status.Error -and
          !$ui.PendingHandoff -and !$ui.UpdateHandoff -and !$ui.UpdateWorker -and
          $ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible' -and $ui.Controls.PreviewOverlay.Visibility -ne 'Visible'){
        $ui.MonitorCheckAfter=[datetime]::UtcNow.AddMinutes(3)
        $ui.ObserveAfter=[datetime]::UtcNow.AddSeconds(2)
        Start-DynamicManagerWork MonitorHealth Observe
        return
      }
      # After a monitor stops even the file timestamps stop changing. Keep
      # checking the actual browser quietly, without the normal busy overlay.
      # An old launch decision can expire before the next heartbeat.
      $expires=$ui.Connection.Signal.HintUntil
      $expired=$expires -and $expires -le [datetime]::UtcNow
      $checked=$ui.Connection.Signal.Checked
      $due=$signal.Enabled -and (!$signal.Monitor -or !$ui.Connection.Signal.Summary) -and
        (!$checked -or $checked -le [datetime]::UtcNow.AddMinutes(-3) -or $checked -gt [datetime]::UtcNow)
      if($signal -and ($signal.Files -cne $ui.Connection.Signal.Files -or
          (!$waiting -and ($expired -or $due -or $signal.Monitor -ne $ui.Connection.Signal.Monitor)))){
        $ui.ObserveAfter=[datetime]::UtcNow.AddSeconds(2)
        $ui.ProbePause=0
        Start-DynamicManagerWork ConnectionProbe Observe
        return
      }
    }
    if(-not $ui.PrepareOnly -and ($ui.Connection.Reason -in @('waiting-visible','waiting-sign-in') -or ($ui.Connection.Reason -eq 'rendering-unverified' -and $ui.LookUntil -gt [datetime]::UtcNow)) -and $ui.ConnectionProbeAfter -and -not $ui.ProbeWorker){
      # Codex can stay hidden for hours, so the pauses between two full checks grow. Such a pause is over as soon as
      # a window of Codex comes into view, when Codex has ended, or when something else recorded a connection.
      $seen=if($ui.Connection.Process){[DynamicSkin.WindowCover]::Look($ui.Connection.Process)}else{1}
      $recorded=[IO.File]::GetLastWriteTimeUtc((Join-Path $ui.StateRoot 'state.json'))
      $changed=($seen -ne $ui.CodexSeen -and $seen -ne 1) -or ($ui.CodexRecorded -and $recorded -ne $ui.CodexRecorded)
      $ui.CodexSeen=$seen
      $ui.CodexRecorded=$recorded
      if($changed){$ui.ProbePause=0}
      if($changed -or [datetime]::UtcNow -ge $ui.ConnectionProbeAfter){
        Start-DynamicManagerWork ConnectionProbe
        return
      }
    }
    if($ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -or $ui.PendingOpacity -or $ui.SyncPending -or $ui.CloudSyncId){return}
    foreach($item in $ui.Items){
      if($item.External -and -not (Test-Path -LiteralPath $item.MediaPath -PathType Leaf)){
        Start-DynamicManagerWork LibrarySync
        break
      }
    }
  })
  $script:SkinManager.SourceTimer=$sourceTimer
  $sourceTimer.Start()
  # Somebody who comes back to the manager does not wait for the rest of a pause.
  $window.Add_Activated({
    $ui=$script:SkinManager
    if($ui.ConnectionProbeAfter){
      $ui.ConnectionProbeAfter=[datetime]::UtcNow
      $ui.ProbePause=15
    }
  })
  $script:SkinManager.Connection=[pscustomobject]@{Available=$false}
  . (Join-Path $PSScriptRoot 'update-ui.ps1')
  Initialize-DynamicUpdateUI
  Initialize-DynamicCloudUI
  if(-not $PrepareOnly -and (Get-DynamicConnectionSignal $StateRoot).Enabled){
    . (Join-Path $InstallRoot 'engine/scripts/multi-instance.ps1') -StateRoot $script:SkinManager.StateRoot
    Start-DreamSkinInstanceMonitor -StateRoot $script:SkinManager.StateRoot
  }
  $window.FindName('CopyProblemButton').Add_Click({
    try{[Windows.Clipboard]::SetText($script:SkinManager.Window.FindName('ProblemDetails').Text)
    $script:SkinManager.Window.FindName('CopyProblemButton').Content='已复制'}
    catch{$script:SkinManager.Window.FindName('CopyProblemButton').Content='复制失败，可选中文字复制'}
  })
  $controls.ConfirmAcceptButton.Add_Click({Complete-DynamicManagerConfirmation $true})
  $controls.ConfirmCancelButton.Add_Click({Complete-DynamicManagerConfirmation $false})
  $controls.ConfirmCloseButton.Add_Click({Complete-DynamicManagerConfirmation $false})
  $controls.AboutButton.Add_Click({Set-DynamicManagerAboutVisible $true})
  $window.FindName('CopyProjectAddress').Add_Click({try{[Windows.Clipboard]::SetText('https://github.com/JiPaiFan1109/CodexPage')
  $script:SkinManager.Window.FindName('CopyProjectAddress').Content='已复制项目地址'}catch{$script:SkinManager.Window.FindName('CopyProjectAddress').Content='复制失败，请重试'}})
  $window.FindName('CopyAuthorEmail').Add_Click({try{[Windows.Clipboard]::SetText('jipaifanyyds@gmail.com')
  $script:SkinManager.Window.FindName('CopyAuthorEmail').Content='已复制邮箱'}catch{$script:SkinManager.Window.FindName('CopyAuthorEmail').Content='复制失败，请重试'}})
  $controls.AboutCloseButton.Add_Click({Set-DynamicManagerAboutVisible $false})
  $controls.AboutDoneButton.Add_Click({Set-DynamicManagerAboutVisible $false})
  $controls.AboutGithubButton.Add_Click({Open-DynamicManagerAboutLink GitHub})
  $controls.AboutEmailButton.Add_Click({Open-DynamicManagerAboutLink Email})
  $controls.WallpaperOpacitySlider.Add_ValueChanged({
    $ui=$script:SkinManager
    if($ui.SyncOpacity -or -not $ui.Selected -or $ui.Selected.Kind -ne 'Image'){return}
    $value=[int][Math]::Round($ui.Controls.WallpaperOpacitySlider.Value)
    $ui.Controls.PreviewImage.Opacity=1-[Math]::Max(0.0,($value-50)/50.0)
    $ui.Controls.PreviewShade.Opacity=0.6*[Math]::Min(1.0,$value/50.0)
    $ui.Controls.OpacityValue.Text=([string]$value)+'%'
    $ui.PendingOpacity=@{Id=$ui.Selected.Id
    Value=$value}
    $ui.OpacityTimer.Stop()
    $ui.OpacityTimer.Start()
  })
  $opacityTimer=New-Object Windows.Threading.DispatcherTimer
  $opacityTimer.Interval=[timespan]::FromMilliseconds(300)
  $opacityTimer.Add_Tick({$script:SkinManager.OpacityTimer.Stop()
  Save-DynamicManagerOpacity})
  $script:SkinManager.OpacityTimer=$opacityTimer
  $controls.ClosePreviewButton.Add_Click({Close-DynamicCodexPreview})
  $controls.PreviewButton.Add_Click({Show-DynamicCodexPreview})
  Initialize-DynamicManagerDrag
  $controls.WallpaperList.AddHandler([Windows.Controls.Button]::ClickEvent,[Windows.RoutedEventHandler]{
    param($sender,$eventArgs)
    $button=$eventArgs.OriginalSource
    if($button.Tag -eq 'cloud-download' -and $button.DataContext.IsRemoteTheme){
      $eventArgs.Handled=$true
      Request-DynamicStudioDownload $button.DataContext
      return
    }
    if($button.Tag -ne 'card-menu'){return}
    $eventArgs.Handled=$true
    if(!(Select-DynamicWallpaperContextTarget $button.DataContext)){return}
    Update-DynamicManagerButtons
    $sender.ContextMenu.PlacementTarget=$button
    $sender.ContextMenu.Placement='Bottom'
    $sender.ContextMenu.IsOpen=$true
  })
  $controls.WallpaperList.ContextMenu.Add_Closed({
    param($menu,$eventArgs)
    $menu.ClearValue([Windows.Controls.ContextMenu]::PlacementTargetProperty)
    $menu.ClearValue([Windows.Controls.ContextMenu]::PlacementProperty)
  })
  $controls.WallpaperList.Add_PreviewMouseRightButtonDown({
    param($sender,$eventArgs)
    $region=Get-DynamicDragRegion $eventArgs.OriginalSource
    $script:SkinManager.ContextTargetValid=($region.Kind -eq 'Card' -and (Select-DynamicWallpaperContextTarget $region.Card.Content))
    # Prevent WPF from selecting a different card after a rejected draft save.
    $eventArgs.Handled=$true
  })
  $controls.WallpaperList.Add_ContextMenuOpening({
    param($sender,$eventArgs)
    $ui=$script:SkinManager
    $keyboard=$eventArgs.CursorLeft -lt 0
    if($keyboard){$valid=Select-DynamicWallpaperContextTarget $sender.SelectedItem}else{$valid=$ui.ContextTargetValid}
    if(-not $valid -or !(Test-DynamicManagerBrowsable)){$eventArgs.Handled=$true
    return}
    Update-DynamicManagerButtons
  })
  $controls.ContextPreviewButton.Add_Click({Show-DynamicCodexPreview})
  $controls.ContextApplyButton.Add_Click({$script:SkinManager.Controls.ApplyButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))})
  $controls.WallpaperList.Add_KeyDown({param($sender,$eventArgs)
  if($eventArgs.Key -eq 'Return'){$eventArgs.Handled=$true;Open-DynamicStudioSelection}})
  $window.Add_KeyDown({
    param($sender,$eventArgs)
    if($eventArgs.Key -eq 'Escape'){
      if($script:SkinManager.Controls.AboutOverlay.Visibility -eq 'Visible'){
        Set-DynamicManagerAboutVisible $false
        $eventArgs.Handled=$true
      }elseif($script:SkinManager.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){
        Complete-DynamicManagerConfirmation $false
      }elseif(Request-DynamicEngineCancel){
        $eventArgs.Handled=$true
      }else{
        Close-DynamicCodexPreview
        $script:SkinManager.Controls.SettingsPanel.Visibility='Collapsed'
      }
    }
  })
  $controls.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $controls.OpenButton.Add_Click({Start-DynamicCodexConnectionWork})
  $controls.RestoreButton.Add_Click({Close-DynamicStudioMenus;Start-DynamicManagerWork Restore})
  $controls.PreviewVideo.Add_MediaEnded({$video=$script:SkinManager.Controls.PreviewVideo
  $video.Position=[timespan]::Zero
  $video.Play()})
  $controls.PreviewVideo.Add_MediaFailed({Stop-DynamicManagerPreview
  $script:SkinManager.Controls.PreviewNotice.Text='暂时无法播放预览。你可以尝试应用壁纸；若在 Codex 中也无法播放，请重新导入兼容的视频。'
  $script:SkinManager.Controls.PreviewNotice.Visibility='Visible'})
  Register-DynamicManagerClosingGuard $window
  $window.Add_ContentRendered({
    if($script:DynamicUpdateReadyToken -match '^[a-f0-9]{32}$'){
      [IO.File]::WriteAllText((Join-Path $script:SkinManager.InstallRoot ('update-ready-'+$script:DynamicUpdateReadyToken)),'ready')
      $script:DynamicUpdateReadyToken=$null
    }
    Start-DynamicManagerStartup
  })
  $faultHandler=[Windows.Threading.DispatcherUnhandledExceptionEventHandler]{
    param($sender,$eventArgs)
    Invoke-DynamicManagerDispatcherFault $eventArgs
  }
  $window.Dispatcher.Add_UnhandledException($faultHandler)
  try {
    if($WindowInitializer){& $WindowInitializer $window}
    $script:SkinManager.Workspace=$window.Resources['MineCodexWorkspace']
    Initialize-DynamicStudioControls
    Update-DynamicManagerButtons
    if(!$script:SkinManager.StartupStarted -and !$script:SkinManager.Busy){Show-DynamicManagerProgress '正在读取壁纸库…'}
    $windowLife=@{closed=$false;frame=$null}
    $window.Add_Closed({$windowLife.closed=$true;if($windowLife.frame){$windowLife.frame.Continue=$false}}.GetNewClosure())
    $null=$window.ShowDialog()
    # Hiding a modal window (the MineCodex editor hides the manager while it is open) ends ShowDialog early.
    # Keep the manager alive until the window is really closed.
    if(!$windowLife.closed){
      $windowLife.frame=[Windows.Threading.DispatcherFrame]::new()
      [Windows.Threading.Dispatcher]::PushFrame($windowLife.frame)
    }
  }
  finally {
    $window.Dispatcher.Remove_UnhandledException($faultHandler)
    Save-DynamicManagerOpacity
    if(!$PrepareOnly){Save-DynamicWindowPlacement $window $StateRoot}
    $script:SkinManager.OpacityTimer.Stop()
    $script:SkinManager.SourceTimer.Stop()
    Stop-DynamicManagerPreview
    $timer.Stop()
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
    if($script:SkinManager.SearchTimer){$script:SkinManager.SearchTimer.Stop()}
    $script:SkinManager.UpdateTimer.Stop()
    $script:SkinManager.UpdateStartupTimer.Stop()
    Stop-DynamicManagerWorkers
    $exitAfterStop=$script:SkinManager.ExitAfterWorkerStop
    $script:SkinManager=$null
    # The close guard excludes active write transactions. An uncancellable native
    # call in a read/check worker can otherwise hold PowerShell's host shutdown
    # indefinitely even after BeginStop returns. Exit only this manager host once
    # settings/timers have been cleaned up; the native launcher releases its mutex.
    if($exitAfterStop -and $OwnProcess){[Environment]::Exit(0)}
  }
}

function Save-DynamicManagerOpacity {
  $ui=$script:SkinManager
  if(-not $ui -or -not $ui.PendingOpacity){return}
  $pending=$ui.PendingOpacity
  try{
    . (Join-Path $PSScriptRoot 'wallpaper-library.ps1')
    $saved=Set-DynamicWallpaperPreviewLevel -StateRoot $ui.StateRoot -Id $pending.Id -Level $pending.Value -LockTimeoutMilliseconds 0
    foreach($item in $ui.Items){if($item.Id -eq $pending.Id){$item|Add-Member -NotePropertyName PreviewLevel -NotePropertyValue $saved.PreviewLevel -Force}}
    $ui.PendingOpacity=$null
    $ui.Controls.PreviewNotice.Text='已保存'
    $ui.Controls.PreviewNotice.Visibility='Collapsed'
  }catch{
    if($_.Exception -is [TimeoutException] -and $ui.OpacityTimer){
      if(!$pending.RetryUntil){$pending.RetryUntil=[datetime]::UtcNow.AddSeconds(20)}
      if([datetime]::UtcNow -lt $pending.RetryUntil){
        $ui.Controls.PreviewNotice.Text='正在等后台操作完成，稍后会自动保存背景强度。'
        $ui.Controls.PreviewNotice.Visibility='Visible'
        $ui.OpacityTimer.Start()
        return
      }
    }
    $failure=Get-DynamicUserFailure $_.Exception SaveOpacity
    $null=Write-DynamicMessageDiagnostic $ui.StateRoot $failure
    $ui.Controls.PreviewNotice.Text='背景强度未能保存，本次调整暂时保留在窗口中。请再次点击“返回图库”重试保存。'
    $ui.Controls.PreviewNotice.Visibility='Visible'
  }
}

function Confirm-DynamicWallpaperApply {
  $ui=$script:SkinManager
  if(-not $ui.Selected -or $ui.PrepareOnly -or $ui.Busy){return}
  $id=$ui.Selected.Id
  Show-DynamicManagerConfirmation -Title '应用这张壁纸？' -Message '将更换 Codex 的壁纸。如需重启，会先询问你。' -AcceptText '应用壁纸' -Action {
    Save-DynamicManagerOpacity
    if($ui.PendingOpacity){Show-DynamicManagerToast '背景强度尚未保存。请先返回预览并重试保存，再应用壁纸。' Error
    return}
    Start-DynamicManagerWork Apply $id
  }.GetNewClosure()
}

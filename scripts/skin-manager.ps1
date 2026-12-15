. (Join-Path $PSScriptRoot 'cloud-catalog.ps1')
. (Join-Path $PSScriptRoot 'manager-cloud.ps1')
. (Join-Path $PSScriptRoot 'user-messages.ps1')
. (Join-Path $PSScriptRoot 'manager-theme.ps1')
$script:DynamicGalleryPageSize=12
. (Join-Path $PSScriptRoot 'manager/connection.ps1')
. (Join-Path $PSScriptRoot 'manager/gallery.ps1')
. (Join-Path $PSScriptRoot 'manager/work.ps1')
. (Join-Path $PSScriptRoot 'manager/dialogs.ps1')
. (Join-Path $PSScriptRoot 'manager/preview.ps1')
. (Join-Path $PSScriptRoot 'manager/quality.ps1')
. (Join-Path $PSScriptRoot 'manager/window.ps1')

function New-DynamicSkinManagerWindow {
  param([string]$IconPath=(Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/skin-manager.ico'),[string]$StateRoot)
  Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
  # The WPF window runs inside PowerShell; give it the manager's own taskbar identity.
  if(-not ('DynamicSkin.ManagerTaskbar' -as [type])){
    Add-Type -TypeDefinition @"
namespace DynamicSkin {
  public static class ManagerTaskbar {
    [System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    public static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
  }
}
"@
  }
  [Runtime.InteropServices.Marshal]::ThrowExceptionForHR([DynamicSkin.ManagerTaskbar]::SetCurrentProcessExplicitAppUserModelID('CodexDynamicSkin.Manager'))
  if(-not ('DynamicSkin.WallpaperCard' -as [type])){
    # WPF cannot bind ImageSource from a PSObject-wrapped property reliably.
    Add-Type -ReferencedAssemblies @([Windows.Media.ImageSource].Assembly.Location,[Windows.DependencyObject].Assembly.Location) -TypeDefinition @'
namespace DynamicSkin {
  public sealed class WallpaperCard : System.ComponentModel.INotifyPropertyChanged {
    public event System.ComponentModel.PropertyChangedEventHandler PropertyChanged;
    void Notify(string name) { var handler = PropertyChanged; if (handler != null) handler(this, new System.ComponentModel.PropertyChangedEventArgs(name)); }
    string downloadVisibility = "Collapsed", progressVisibility = "Collapsed", progressText = "";
    public string DownloadVisibility { get { return downloadVisibility; } set { downloadVisibility = value; Notify("DownloadVisibility"); } }
    public string ProgressVisibility { get { return progressVisibility; } set { progressVisibility = value; Notify("ProgressVisibility"); } }
    public string ProgressText { get { return progressText; } set { progressText = value; Notify("ProgressText"); } }
    public string CloudVisibility { get; set; }
    public bool IsRemoteTheme { get; set; }
    public string DownloadLabel { get { return IsRemoteTheme ? "下载主题" : "下载壁纸"; } }
    public string MenuVisibility { get { return IsRemoteTheme ? "Collapsed" : "Visible"; } }
    public string SizeText { get; set; }
    public string SendStyle { get; set; }
    public string SendPath { get; set; }
    public string SendInk { get; set; }
    public string SendFill { get; set; }
    public string GlyphVisibility { get { return string.IsNullOrEmpty(SendPath) ? "Collapsed" : "Visible"; } }
    public string DetailVisibility { get { return string.IsNullOrEmpty(SendStyle) ? "Collapsed" : "Visible"; } }
    public string Id { get; set; }
    public object Item { get; set; }
    public string Name { get; set; }
    public string Caption { get; set; }
    public string Placeholder { get; set; }
    public string CurrentVisibility { get; set; }
    public string PlayVisibility { get; set; }
    public string VideoPath { get; set; }
    public double CardWidth { get; set; }
    public double CardHeight { get; set; }
    public System.Windows.Media.ImageSource ThumbnailImage { get; set; }
  }
}
'@
  }
  if(-not ('DynamicSkin.ThumbnailPlayback' -as [type])){
    Add-Type -Path (Join-Path $PSScriptRoot 'manager-thumbnails.cs') -ReferencedAssemblies @([Windows.Controls.MediaElement].Assembly.Location,
      [Windows.Media.ImageSource].Assembly.Location,
      [Windows.DependencyObject].Assembly.Location,
      [Windows.Markup.IQueryAmbient].Assembly.Location)
  }
  [DynamicSkin.ThumbnailPlayback]::Initialize()
  $xaml=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'skin-manager.xaml'))
  $reader=New-Object Xml.XmlNodeReader ([xml]$xaml)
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
  foreach($asset in @(
    @('BrandWordmark','codexpage-wordmark.png'),
    @('ConfirmationWordmark','codexpage-wordmark.png'),
    @('EngineNavImage','wallpaper-engine.png'),
    @('ApplyIcon','apply-wallpaper.png'),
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
  # Respect the Windows setting for reduced interface motion.
  if(-not [Windows.SystemParameters]::ClientAreaAnimation){
    foreach($name in @('ImportButton','ApplyButton')){
      $button=$window.FindName($name)
      $button.ApplyTemplate()|Out-Null
      $root=$button.Template.FindName('ActionRoot',$button)
      foreach($group in [Windows.VisualStateManager]::GetVisualStateGroups($root)){
        foreach($transition in $group.Transitions){$transition.GeneratedDuration=[Windows.Duration]::new([timespan]::Zero)}
      }
    }
  }
  $window.FindName('AboutWordmark').Source=$window.FindName('BrandWordmark').Source
  $versionPath=Join-Path (Split-Path $PSScriptRoot -Parent) 'VERSION'
  $version=if(Test-Path -LiteralPath $versionPath){([IO.File]::ReadAllText($versionPath)).Trim()}else{'未知'}
  $window.FindName('AboutVersion').Text='版本 '+$version
  Initialize-DynamicManagerTheme -Window $window -StateRoot $StateRoot
  Initialize-DynamicAnimationQuality -Window $window -StateRoot $StateRoot
  return $window
}

function Show-DynamicSkinManager {
  param([string]$InstallRoot,[string]$StateRoot,[switch]$PrepareOnly,[switch]$OwnProcess,[scriptblock]$WindowInitializer)
  if([Threading.Thread]::CurrentThread.ApartmentState -ne 'STA'){throw 'CodexPage 需要在 STA 模式下运行，请使用 powershell.exe -STA 启动。'}
  $window=New-DynamicSkinManagerWindow -StateRoot $StateRoot
  $controls=@{}
  foreach($name in @(
    'EngineRefreshButton','EngineSearchSpinner','EngineSearchRotation','EngineSearchStatus','PreviewShade',
    'OpacityPanel','WallpaperOpacitySlider','OpacityValue','GalleryPager','PageLabel',
    'PreviousPageButton','NextPageButton','ImportButton','ImageFilter','VideoFilter',
    'WallpaperList','EmptyState','EmptyTitle','PreviewPlaceholder','PreviewImage',
    'PreviewVideo','SelectedName','SelectedDetails','SelectedFormat','SelectedSize',
    'SelectedImportedAt','SelectedStatus','PreviewNotice','ApplyButton','RenameButton',
    'DeleteButton','WorkProgress','StatusText','OpenButton','RestoreButton'
  )){
    $controls[$name]=$window.FindName($name)
  }
  foreach($name in @(
    'LocalNavButton','EngineNavButton','EngineImportButton','EngineFolderButton','EnginePanel',
    'SettingsButton','SettingsPanel','PreviewOverlay','ClosePreviewButton','EngineToolbar',
    'LocalNavLabel','EngineNavLabel','LocalNavIcon','EngineNavIcon','NavThumbTransform',
    'FilterThumb','FilterThumbTransform','ConnectionBadge','ConnectionBadgeText','ConnectionLoading',
    'ConnectionSpinner'
  )){
    $controls[$name]=$window.FindName($name)
  }
  foreach($name in @(
    'ConnectionLabel','ConnectionDetail','ConfirmationOverlay','ConfirmationTitle','ConfirmationMessage',
    'ConfirmationScroll','ConfirmationCancelColumn','ConfirmationGapColumn','ConfirmAcceptButton','ConfirmCancelButton',
    'ConfirmCloseButton','ToastPanel','ToastIcon','ToastIconBorder','ToastMessage'
  )){
    $controls[$name]=$window.FindName($name)
  }
  foreach($name in @(
    'ContextPreviewButton','ContextApplyButton','AboutButton','AboutOverlay','AboutCloseButton',
    'AboutDoneButton','AboutGithubButton','AboutEmailButton'
  )){
    $controls[$name]=$window.FindName($name)
  }
  foreach($name in @(
    'PreviewButton','GalleryViewport','GalleryFilterPanel','CurrentWallpaperSummary','CurrentWallpaperName'
  )){
    $controls[$name]=$window.FindName($name)
  }
  $script:SkinManager=@{Window=$window
  Controls=$controls
  InstallRoot=$InstallRoot
  StateRoot=$StateRoot
  ModuleRoot=$PSScriptRoot
  PrepareOnly=[bool]$PrepareOnly
  Items=@()
  Status=[pscustomobject]@{CurrentId=$null
  Paused=$false
  HasExternalCurrent=$false
  Error=$null}
  Selected=$null
  Source='Local'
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
    if(-not $ui -or $ui.Busy){return}
    if(-not $ui.PrepareOnly -and $ui.Connection.Reason -eq 'waiting-visible' -and
        $ui.ConnectionProbeAfter -and [datetime]::UtcNow -ge $ui.ConnectionProbeAfter){
      Start-DynamicManagerWork ConnectionProbe
      return
    }
    foreach($item in $ui.Items){
      if($item.External -and -not (Test-Path -LiteralPath $item.MediaPath -PathType Leaf)){
        Start-DynamicManagerWork LibrarySync
        break
      }
    }
  })
  $script:SkinManager.SourceTimer=$sourceTimer
  $sourceTimer.Start()
  $script:SkinManager.Connection=[pscustomobject]@{Available=$false}
  . (Join-Path $PSScriptRoot 'update-ui.ps1')
  Initialize-DynamicUpdateUI
  Initialize-DynamicCloudUI
  if(-not $PrepareOnly -and (Test-Path -LiteralPath (Join-Path $StateRoot 'state.json'))){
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
  $controls.LocalNavButton.Add_Click({Set-DynamicManagerSource Local})
  $controls.EngineNavButton.Add_Click({Set-DynamicManagerSource WallpaperEngine
  if(-not $script:SkinManager.EngineLocated -and -not $script:SkinManager.Busy){Start-DynamicManagerWork EngineLocate}})
  $controls.SettingsButton.Add_Click({$panel=$script:SkinManager.Controls.SettingsPanel
  if($panel.Visibility -eq 'Visible'){$panel.Visibility='Collapsed'}else{$panel.Visibility='Visible'}})
  $controls.AboutButton.Add_Click({Set-DynamicManagerAboutVisible $true})
  $window.FindName('CopyProjectAddress').Add_Click({try{[Windows.Clipboard]::SetText('https://github.com/JiPaiFan1109/CodexPage')
  $script:SkinManager.Window.FindName('CopyProjectAddress').Content='已复制项目地址'}catch{$script:SkinManager.Window.FindName('CopyProjectAddress').Content='复制失败，请重试'}})
  $window.FindName('CopyAuthorEmail').Add_Click({try{[Windows.Clipboard]::SetText('jipaifanyyds@gmail.com')
  $script:SkinManager.Window.FindName('CopyAuthorEmail').Content='已复制邮箱'}catch{$script:SkinManager.Window.FindName('CopyAuthorEmail').Content='复制失败，请重试'}})
  $controls.AboutCloseButton.Add_Click({Set-DynamicManagerAboutVisible $false})
  $controls.AboutDoneButton.Add_Click({Set-DynamicManagerAboutVisible $false})
  $controls.AboutGithubButton.Add_Click({Open-DynamicManagerAboutLink GitHub})
  $controls.AboutEmailButton.Add_Click({Open-DynamicManagerAboutLink Email})
  $controls.EngineImportButton.Add_Click({
    $ui=$script:SkinManager
    Show-DynamicManagerConfirmation '导入本地壁纸？' '图片和兼容视频可直接加入；需要转换时会再询问。场景和网页壁纸只能使用其中可读取的预览图或视频，无法保留完整互动效果。原文件保留。' {Start-DynamicManagerWork EngineImport} -AcceptText '开始导入'
  })
  $controls.EngineRefreshButton.Add_Click({if(-not $script:SkinManager.Busy){Start-DynamicManagerWork EngineRefresh}})
  $controls.EngineFolderButton.Add_Click({
    Add-Type -AssemblyName System.Windows.Forms
    $dialog=New-Object Windows.Forms.FolderBrowserDialog
    $dialog.Description='选择 Wallpaper Engine 安装目录、壁纸父目录或单个项目目录；支持改名后的目录'
    try{if($dialog.ShowDialog() -eq 'OK'){Start-DynamicManagerWork EngineImport $dialog.SelectedPath}}finally{$dialog.Dispose()}
  })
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
    if($button.Tag -ne 'card-menu'){return}
    $eventArgs.Handled=$true
    if($script:SkinManager.Busy -or !(Select-DynamicWallpaperContextTarget $button.DataContext)){return}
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
    if(-not $valid -or $ui.Busy){$eventArgs.Handled=$true
    return}
    Update-DynamicManagerButtons
  })
  $controls.ContextPreviewButton.Add_Click({Show-DynamicCodexPreview})
  $controls.ContextApplyButton.Add_Click({$script:SkinManager.Controls.ApplyButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))})
  $controls.WallpaperList.Add_KeyDown({param($sender,$eventArgs)
  if($eventArgs.Key -eq 'Return'){Show-DynamicCodexPreview}})
  $window.Add_KeyDown({
    param($sender,$eventArgs)
    if($eventArgs.Key -eq 'Escape'){
      if($script:SkinManager.Controls.AboutOverlay.Visibility -eq 'Visible'){
        Set-DynamicManagerAboutVisible $false
        $eventArgs.Handled=$true
      }elseif($script:SkinManager.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){
        Complete-DynamicManagerConfirmation $false
      }else{
        Close-DynamicCodexPreview
        $script:SkinManager.Controls.SettingsPanel.Visibility='Collapsed'
      }
    }
  })
  $controls.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $controls.PreviousPageButton.Add_Click({
    if(-not $script:SkinManager.Busy -and $script:SkinManager.PageIndex -gt 0){
      $script:SkinManager.PageIndex--
      Update-DynamicManagerList
    }
  })
  $controls.NextPageButton.Add_Click({
    if(-not $script:SkinManager.Busy -and $script:SkinManager.PageIndex -lt $script:SkinManager.PageCount-1){
      $script:SkinManager.PageIndex++
      Update-DynamicManagerList
    }
  })
  $controls.ImageFilter.Add_Click({Switch-DynamicManagerFilter Image})
  $controls.VideoFilter.Add_Click({Switch-DynamicManagerFilter Video})
  $controls.ImportButton.Add_Click({
    $dialog=New-Object Microsoft.Win32.OpenFileDialog
    $dialog.Title='导入壁纸'
    $dialog.Filter=(
      '图片 动图和视频|*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff;*.avif;*.gif;*.apng;*.mp4;*.mov;*.m4v;*.wmv;*.avi;*.mkv;*.webm;*.flv;*.mpg;*.mpeg;*.ts;*.m2ts;*.ogv|' +
      '图片|*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff;*.avif|' +
      '动图和视频|*.gif;*.apng;*.mp4;*.mov;*.m4v;*.wmv;*.avi;*.mkv;*.webm;*.flv;*.mpg;*.mpeg;*.ts;*.m2ts;*.ogv'
    )
    if($dialog.ShowDialog($script:SkinManager.Window)){Start-DynamicManagerWork Import $dialog.FileName}
  })
  $controls.ApplyButton.Add_Click({if($script:SkinManager.PrepareOnly){Show-DynamicManagerToast '草稿预览：正式版将在这里应用选中的壁纸。' Info}else{Confirm-DynamicWallpaperApply}})
  $controls.RenameButton.Add_Click({Show-DynamicWallpaperRename})
  $controls.DeleteButton.Add_Click({
    $ui=$script:SkinManager
    $id=$ui.Selected.Id
    Show-DynamicManagerConfirmation -Title ('删除“'+$ui.Selected.Name+'”？') -Message $(
      if($ui.Selected.External){'仅从壁纸库列表移除，不删除 Wallpaper Engine 中的文件。'}
      else{'将删除库中的副本，导入前的原文件保留。'}
    ) -AcceptText '删除壁纸' -Action {
      Stop-DynamicManagerPreview
      Start-DynamicManagerWork Delete $id
    }.GetNewClosure()
  })
  $controls.OpenButton.Add_Click({Start-DynamicCodexConnectionWork})
  $controls.RestoreButton.Add_Click({Start-DynamicManagerWork Restore})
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
  try {
    if($WindowInitializer){& $WindowInitializer $window}
    Update-DynamicManagerButtons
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
    Save-DynamicManagerOpacity
    $script:SkinManager.OpacityTimer.Stop()
    $script:SkinManager.SourceTimer.Stop()
    Stop-DynamicManagerPreview
    $timer.Stop()
    if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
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
    $saved=Set-DynamicWallpaperPreviewLevel -StateRoot $ui.StateRoot -Id $pending.Id -Level $pending.Value
    foreach($item in $ui.Items){if($item.Id -eq $pending.Id){$item|Add-Member -NotePropertyName PreviewLevel -NotePropertyValue $saved.PreviewLevel -Force}}
    $ui.PendingOpacity=$null
    $ui.Controls.PreviewNotice.Text='已保存'
    $ui.Controls.PreviewNotice.Visibility='Collapsed'
  }catch{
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

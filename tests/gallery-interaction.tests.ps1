$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$window=New-DynamicSkinManagerWindow
$controls=@{}
[regex]::Matches([IO.File]::ReadAllText((Join-Path $PSScriptRoot '../scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$controls[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
$script:SkinManager=@{Window=$window;Controls=$controls;Busy=$false;Source='Mine';Items=@();PrepareOnly=$true;Selected=$null;Status=@{};Connection=@{Available=$true}}
$script:previewCalls=0
function Show-DynamicCodexPreview {$script:previewCalls++}
try {
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.Opacity=0
  $window.Show()
  $card=New-Object DynamicSkin.WallpaperCard;$card.Id='test';$card.Name='壁纸';$card.CardWidth=180;$card.CardHeight=110
  $controls.WallpaperList.ItemsSource=@($card)
  $window.UpdateLayout()
  Initialize-DynamicManagerDrag
  $container=$controls.WallpaperList.ItemContainerGenerator.ContainerFromIndex(0)
  function Click-Card([int]$Count=1) {
    $down=[Windows.Input.MouseButtonEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,0,[Windows.Input.MouseButton]::Left)
    $down.RoutedEvent=[Windows.UIElement]::PreviewMouseLeftButtonDownEvent
    if($Count -gt 1){$down.GetType().GetProperty('ClickCount').SetValue($down,$Count,$null)}
    $down.Source=$container;$window.RaiseEvent($down)
    $controls.WallpaperList.SelectedItem=$card
    $up=[Windows.Input.MouseButtonEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,0,[Windows.Input.MouseButton]::Left)
    $up.RoutedEvent=[Windows.UIElement]::PreviewMouseLeftButtonUpEvent
    $up.Source=$container;$window.RaiseEvent($up)
  }
  Click-Card
  Assert ($container.IsSelected -and $script:previewCalls -eq 0) 'First click must select without opening preview'
  Click-Card
  Assert ($script:previewCalls -eq 0) 'A single selection must never start playback or change the background'
  $controls.PreviewButton.Add_Click({Show-DynamicCodexPreview})
  $controls.PreviewButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  Assert ($script:previewCalls -eq 1) 'Explicit preview must open the focused view'
  $script:edits=0
  function Invoke-DynamicWorkAction {param($Action,$Item);if($Action -ne 'Edit' -or $Item.Work.Id -ne 'sample'){throw 'Unexpected work action'};$script:edits++}
  $script:SkinManager.Selected=@{IsAvailable=$true;Kind='Theme';Work=@{Id='sample'}}
  Click-Card 2
  Assert ($script:edits -eq 1 -and $script:previewCalls -eq 1) 'Double-click did not reopen saved work'
  $script:SkinManager.Selected=@{IsAvailable=$true;Kind='Video'}
  Click-Card 2
  Assert ($script:previewCalls -eq 2) 'Double-click did not preview local media'
  $script:SkinManager.Selected=@{IsAvailable=$false;IsCloud=$true;Kind='Theme'}
  Click-Card 2
  Assert ($script:edits -eq 1 -and $script:previewCalls -eq 2) 'Unavailable item was opened'
  $script:SkinManager.Selected=$null
  Switch-DynamicStudioMenu Import
  Assert ($controls.ImportPanel.Visibility -eq 'Visible' -and !$controls.EngineNavButton) 'Unified import flyout or sidebar incorrect'
  Assert ((Get-DynamicStudioImportFilter Video) -match 'gif;.*apng' -and (Get-DynamicStudioImportFilter Image) -notmatch 'gif|apng') 'Animated format classification'
  Switch-DynamicStudioMenu Sort
  Assert ($controls.SortPanel.Visibility -eq 'Visible' -and $controls.ImportPanel.Visibility -eq 'Collapsed') 'Menus overlap'
  Close-DynamicStudioMenus
  Update-DynamicManagerButtons
  Assert (-not $controls.ApplyButton.IsEnabled) 'No selection must disable apply'
  $script:SkinManager.Selected=[pscustomobject]@{IsAvailable=$true;Kind='Image'}
  Update-DynamicManagerButtons
  Assert $controls.ApplyButton.IsEnabled 'Selected wallpaper must light up apply in draft'
  'PASS: select/preview mouse routing, import visibility, menu exclusivity and file types, apply state'
}finally{$window.Close()}

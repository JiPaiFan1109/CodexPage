function Stop-DynamicManagerPreview {
  $ui=$script:SkinManager
  $ui.Controls.PreviewVideo.Stop()
  $ui.Controls.PreviewVideo.Close()
  $ui.Controls.PreviewVideo.Source=$null
  $ui.Controls.PreviewVideo.Visibility='Collapsed'
  $ui.Playing=$false
}

function Test-DynamicManagerDraftSaved {
  Save-DynamicManagerOpacity
  return (-not $script:SkinManager -or -not $script:SkinManager.PendingOpacity)
}

function Show-DynamicCodexPreview {
  $ui=$script:SkinManager
  if($ui.Busy -or -not $ui.Selected -or -not $ui.Selected.IsAvailable){return}
  if(-not (Test-DynamicManagerDraftSaved)){return}
  $wasVisible=$ui.Controls.PreviewOverlay.Visibility -eq 'Visible'
  $ui.Controls.PreviewOverlay.Visibility='Visible'
  if($ui.Controls.GalleryViewport){$ui.Controls.GalleryViewport.Visibility='Hidden'}
  if($ui.Controls.GalleryFilterPanel){$ui.Controls.GalleryFilterPanel.Visibility='Collapsed'}
  if($ui.Controls.PreviewButton){$ui.Controls.PreviewButton.Visibility='Collapsed'}
  if($ui.Controls.CurrentWallpaperSummary){$ui.Controls.CurrentWallpaperSummary.Margin='0,0,240,0'}
  if($ui.Controls.SettingsPanel){$ui.Controls.SettingsPanel.Visibility='Collapsed'}
  Update-DynamicManagerSelection
  if($ui.Selected.Kind -eq 'Video' -and $ui.Selected.IsAvailable){
    $ui.Controls.PreviewVideo.Source=[uri]$ui.Selected.MediaPath
    $ui.Controls.PreviewVideo.Visibility='Visible'
    $ui.Controls.PreviewVideo.Play()
    $ui.Playing=$true
  }
  if(-not $wasVisible){Show-DynamicFocusTransition $ui.Controls.PreviewOverlay}
  [void]$ui.Controls.ClosePreviewButton.Focus()
}

function Close-DynamicCodexPreview {
  $ui=$script:SkinManager
  if($ui.Busy){return}
  if(-not (Test-DynamicManagerDraftSaved)){return}
  $wasVisible=$ui.Controls.PreviewOverlay.Visibility -eq 'Visible'
  Stop-DynamicManagerPreview
  $ui.Controls.PreviewOverlay.BeginAnimation([Windows.UIElement]::OpacityProperty,$null)
  $ui.Controls.PreviewOverlay.Visibility='Collapsed'
  if($ui.Controls.GalleryViewport){$ui.Controls.GalleryViewport.Visibility='Visible'}
  if($ui.Controls.GalleryFilterPanel){$ui.Controls.GalleryFilterPanel.Visibility='Visible'}
  if($ui.Controls.PreviewButton){$ui.Controls.PreviewButton.Visibility='Visible'}
  if($ui.Controls.CurrentWallpaperSummary){$ui.Controls.CurrentWallpaperSummary.Margin='250,0,370,0'}
  if($wasVisible -and $ui.Controls.GalleryViewport){
    Show-DynamicFocusTransition $ui.Controls.GalleryViewport
    $container=$ui.Controls.WallpaperList.ItemContainerGenerator.ContainerFromItem($ui.Controls.WallpaperList.SelectedItem)
    if($container){[void]$container.Focus()}else{[void]$ui.Controls.WallpaperList.Focus()}
  }
}

function Show-DynamicFocusTransition {
  param($Element)
  if(-not $Element){return}
  $Element.BeginAnimation([Windows.UIElement]::OpacityProperty,$null)
  if(-not (Test-DynamicManagerMotionEnabled)){return}
  $animation=[Windows.Media.Animation.DoubleAnimation]::new(0.7,1.0,[Windows.Duration]::new([timespan]::FromMilliseconds(160)))
  $animation.FillBehavior='Stop'
  $animation.EasingFunction=[Windows.Media.Animation.CubicEase]::new()
  $animation.EasingFunction.EasingMode='EaseOut'
  $Element.BeginAnimation([Windows.UIElement]::OpacityProperty,$animation)
}

function Move-DynamicSelectionThumb {
  param($Transform,[ValidateSet('X','Y')][string]$Axis,[double]$To,[bool]$Animate=$true)
  $property=[Windows.Media.TranslateTransform]::XProperty
  if($Axis -eq 'Y'){$property=[Windows.Media.TranslateTransform]::YProperty}
  $from=[double]$Transform.$Axis
  if([math]::Abs($from-$To) -lt 0.01 -and -not $Transform.HasAnimatedProperties){return}
  $Transform.BeginAnimation($property,$null)
  $Transform.$Axis=$To
  if($Animate -and (Test-DynamicManagerMotionEnabled)){
    $animation=New-Object Windows.Media.Animation.DoubleAnimation
    $animation.From=$from
    $animation.To=$To
    $animation.Duration=[timespan]::FromMilliseconds(240)
    $ease=New-Object Windows.Media.Animation.CubicEase
    $ease.EasingMode='EaseOut'
    $animation.EasingFunction=$ease
    $Transform.BeginAnimation($property,$animation)
  }
}

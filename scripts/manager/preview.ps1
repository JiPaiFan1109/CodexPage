function Stop-DynamicManagerPreview {
  $ui=$script:SkinManager
  if($ui.Controls.PreviewLoading){$ui.Controls.PreviewLoading.Visibility='Collapsed'}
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
  Close-DynamicStudioMenus
  Update-DynamicManagerSelection
  if($ui.Selected.Kind -eq 'Video' -and $ui.Selected.IsAvailable){
    $ui.Controls.PreviewProgress.Value=0
    $ui.Controls.PreviewLoading.Visibility='Visible'
    $ui.Controls.PreviewVideo.Source=[uri]$ui.Selected.MediaPath
    $ui.Controls.PreviewVideo.Visibility='Visible'
    $ui.Controls.PreviewVideo.Play()
    $ui.Controls.PreviewProgress.Value=50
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
  if($wasVisible -and $ui.Controls.GalleryViewport){
    $ui.Controls.PreviewImage.Source=$ui.Controls.WallpaperList.SelectedItem.ThumbnailImage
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

function Stop-DynamicManagerPreview {
  $ui=$script:SkinManager
  if($ui.Controls.PreviewLoading){$ui.Controls.PreviewLoading.Visibility='Collapsed'}
  $ui.Controls.PreviewVideo.Visibility='Collapsed'
  [DynamicSkin.PreviewPlayback]::Stop($ui.Controls.PreviewVideo)
  $ui.Playing=$false
}

function Start-DynamicManagerVideoPreview {
  $ui=$script:SkinManager
  if($ui.Playing -or $ui.Controls.PreviewOverlay.Visibility -ne 'Visible' -or
     $ui.Selected.Kind -ne 'Video' -or !$ui.Selected.IsAvailable){return}
  $ui.Controls.PreviewProgress.Value=0
  $ui.Controls.PreviewLoading.Visibility='Visible'
  $ui.Controls.PreviewVideo.Visibility='Visible'
  [DynamicSkin.PreviewPlayback]::Show($ui.Controls.PreviewVideo,[uri]$ui.Selected.MediaPath)
  $ui.Controls.PreviewProgress.Value=50
  $ui.Playing=$true
}

function Test-DynamicManagerDraftSaved {
  Save-DynamicManagerOpacity
  return (-not $script:SkinManager -or -not $script:SkinManager.PendingOpacity)
}

function Show-DynamicCodexPreview {
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or -not $ui.Selected -or -not $ui.Selected.IsAvailable){return}
  if(-not (Test-DynamicManagerDraftSaved)){return}
  $wasVisible=$ui.Controls.PreviewOverlay.Visibility -eq 'Visible'
  $ui.Controls.PreviewOverlay.Visibility='Visible'
  if($ui.Controls.GalleryViewport){$ui.Controls.GalleryViewport.Visibility='Hidden'}
  Close-DynamicStudioMenus
  Update-DynamicManagerSelection
  if(-not $wasVisible){Show-DynamicFocusTransition $ui.Controls.PreviewOverlay}
  [void]$ui.Controls.ClosePreviewButton.Focus()
}

function Close-DynamicCodexPreview {
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or $ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){return}
  if(-not (Test-DynamicManagerDraftSaved)){
    # Do not let a delayed automatic retry save a draft while the user decides to discard it.
    if($ui.OpacityTimer){$ui.OpacityTimer.Stop()}
    Show-DynamicManagerConfirmation -Title '背景强度尚未保存' -Message '继续调整后，可以再点“返回图库”重试保存。放弃本次调整会保留上次保存的背景强度。' -AcceptText '放弃调整并返回' -Action {
      $script:SkinManager.PendingOpacity=$null
      Close-DynamicCodexPreview
      Update-DynamicManagerSelection
    } -CancelAction {
      $model=$script:SkinManager
      if($model.PendingOpacity.RetryUntil -and $model.OpacityTimer){$model.OpacityTimer.Start()}
    }
    $ui.Controls.ConfirmCancelButton.Content='继续调整'
    return
  }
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

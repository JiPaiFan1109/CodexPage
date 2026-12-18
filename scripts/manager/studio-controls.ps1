function Close-DynamicStudioMenus {
  $ui=$script:SkinManager
  foreach($name in 'ImportPanel','SettingsPanel','SortPanel'){
    if($ui.Controls[$name]){$ui.Controls[$name].Visibility='Collapsed'}
  }
  if($ui.Controls.ImportChevron){$ui.Controls.ImportChevron.RenderTransform=[Windows.Media.Transform]::Identity}
}

function Switch-DynamicStudioMenu {
  param([ValidateSet('Import','Settings','Sort')][string]$Menu)
  $ui=$script:SkinManager
  $panel=$ui.Controls[($Menu+'Panel')]
  $open=$panel.Visibility -ne 'Visible'
  Close-DynamicStudioMenus
  if(!$open){return}
  if($ui.Controls.ToastPanel){$ui.Controls.ToastPanel.Visibility='Collapsed'}
  $panel.Visibility='Visible'
  if($Menu -eq 'Import'){$ui.Controls.ImportChevron.RenderTransform=[Windows.Media.RotateTransform]::new(180)}
  Show-DynamicFocusTransition $panel
  if($ui.Window.IsActive){[void]$panel.MoveFocus([Windows.Input.TraversalRequest]::new('First'))}
}

function Get-DynamicStudioImportFilter {
  param([ValidateSet('Image','Video')][string]$Kind)
  if($Kind -eq 'Video'){return '动图和视频|*.gif;*.apng;*.mp4;*.mov;*.m4v;*.wmv;*.avi;*.mkv;*.webm;*.flv;*.mpg;*.mpeg;*.ts;*.m2ts;*.ogv'}
  return '图片|*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff;*.avif'
}

function Show-DynamicStudioImport {
  param([string]$Kind)
  $ui=$script:SkinManager
  if($ui.Busy){return}
  Close-DynamicStudioMenus
  $dialog=New-Object Microsoft.Win32.OpenFileDialog
  $dialog.Title=if($Kind -eq 'Image'){'导入图片'}else{'导入视频'}
  $dialog.Filter=Get-DynamicStudioImportFilter $Kind
  if($dialog.ShowDialog($ui.Window)){
    if($ui.Controls.PreviewOverlay.Visibility -eq 'Visible'){Close-DynamicCodexPreview}
    Start-DynamicManagerWork Import $dialog.FileName
  }
}

function Request-DynamicStudioDownload {
  param($Card)
  $ui=$script:SkinManager
  if($ui.Busy -or !$Card -or !$Card.Item.IsCloud -or !(Select-DynamicWallpaperContextTarget $Card)){return}
  if($Card.IsRemoteTheme){Invoke-DynamicWorkAction Download $Card.Item}
  else{Request-DynamicCloudDownload $Card.Id}
}

function Invoke-DynamicStudioApply {
  $ui=$script:SkinManager
  if($ui.Busy -or !$ui.Selected.IsAvailable){return}
  if($ui.PrepareOnly){Show-DynamicManagerToast '预览模式下不会更换 Codex 的背景。' Info;return}
  if($ui.Selected.Kind -eq 'Theme'){
    $id=$ui.Selected.Work.Id
    Show-DynamicManagerConfirmation -Title '应用这件作品？' -Message '将显示作品中的图层和背景。如需重启 Codex，会先询问你。' -AcceptText '应用作品' -Action {
      Start-DynamicManagerWork ApplyWork $id
    }.GetNewClosure()
  }else{Confirm-DynamicWallpaperApply}
}

function Request-DynamicStudioDelete {
  $ui=$script:SkinManager
  $item=$ui.Selected
  if($ui.Busy -or !$item -or $item.IsCloud -or !$ui.Controls.DeleteButton.IsEnabled){return}
  if($item.Kind -eq 'Theme'){
    $message=if($item.PresetKey){'将移除已下载的本地副本和编辑记录。以后可以重新下载原作，当前的编辑内容无法恢复。'}else{'作品将从本机删除，无法恢复。已经分享出去的 CodexPage 码仍然可以导入。'}
    Show-DynamicManagerConfirmation -Title ('删除“'+$item.Name+'”？') -Message $message -AcceptText '删除作品' -Action {Invoke-DynamicWorkAction Delete $item}.GetNewClosure()
  }else{
    $message=if($item.External){'仅从壁纸库列表移除，保留外部文件。'}else{'将删除库中的副本，导入前的原文件保留。'}
    Show-DynamicManagerConfirmation -Title ('删除“'+$item.Name+'”？') -Message $message -AcceptText '删除壁纸' -Action {
      Stop-DynamicManagerPreview
      Start-DynamicManagerWork Delete $item.Id
    }.GetNewClosure()
  }
}

function Initialize-DynamicStudioControls {
  $ui=$script:SkinManager
  $c=$ui.Controls
  $ui.Favorites=@{}
  try{$ui.Favorites=Read-DynamicStudioFavorites $ui.StateRoot}
  catch{Show-DynamicManagerToast '暂时无法读取收藏，原有文件已保留。' Error}
  $c.ThemesTab.Add_Click({Set-DynamicStudioLocation Themes})
  $c.CreationsTab.Add_Click({Set-DynamicStudioLocation Creations})
  $c.MineNavButton.Add_Click({Set-DynamicStudioLocation $script:SkinManager.Section})
  $c.FavoriteNavButton.Add_Click({Set-DynamicStudioLocation $script:SkinManager.Section Favorite})
  $c.DownloadedNavButton.Add_Click({Set-DynamicStudioLocation Themes Downloaded})
  $c.FavoriteButton.Add_Click({Switch-DynamicStudioFavorite})
  $c.ContextFavoriteButton.Add_Click({Switch-DynamicStudioFavorite})
  $c.NextItemButton.Add_Click({Move-DynamicStudioSelection 1})
  $c.PreviousItemButton.Add_Click({Move-DynamicStudioSelection -1})
  $c.PreviousPageButton.Add_Click({Move-DynamicStudioSelection -1 -Page})
  $c.NextPageButton.Add_Click({Move-DynamicStudioSelection 1 -Page})
  $c.WallpaperList.Add_PreviewMouseWheel({param($sender,$e)
    if($e.Delta -and $script:SkinManager.PageCount -gt 1){
      $e.Handled=$true
      Move-DynamicStudioSelection (-[Math]::Sign($e.Delta)) -Page
    }
  })
  foreach($kind in 'All','Theme','Video','Image'){
    $c[($kind+'Filter')].Add_Click({param($sender,$e) Switch-DynamicManagerFilter ($sender.Name -replace 'Filter$','')})
  }
  $c.GallerySearch.Add_TextChanged({
    $ui=$script:SkinManager
    if($ui.Search -ceq $ui.Controls.GallerySearch.Text){return}
    $ui.Search=$ui.Controls.GallerySearch.Text
    $ui.PageIndex=0
    Update-DynamicManagerList
  })
  $c.ClearSearchButton.Add_Click({$script:SkinManager.Controls.GallerySearch.Clear();[void]$script:SkinManager.Controls.GallerySearch.Focus()})
  $c.DensityButton.Add_Click({
    $ui=$script:SkinManager
    $ui.Dense=!$ui.Dense
    Update-DynamicManagerList $ui.Selected.Id
  })
  $c.SortButton.Add_Click({Switch-DynamicStudioMenu Sort})
  foreach($field in 'Default','Name','Recent','Size'){
    $c[('Sort'+$field+'Button')].Add_Click({param($sender,$e)
      $ui=$script:SkinManager
      $ui.Sort=$sender.Name -replace '^Sort|Button$',''
      $ui.PageIndex=0
      Close-DynamicStudioMenus
      Update-DynamicManagerList
    })
  }
  $c.ImportButton.Add_Click({Switch-DynamicStudioMenu Import})
  $c.ImportImageButton.Add_Click({Show-DynamicStudioImport Image})
  $c.ImportVideoButton.Add_Click({Show-DynamicStudioImport Video})
  $c.ImportCodeButton.Add_Click({Invoke-DynamicWorkAction Adopt})
  $c.NewWorkButton.Add_Click({Invoke-DynamicWorkAction New})
  $c.EditWorkButton.Add_Click({Invoke-DynamicWorkAction Edit})
  $c.ContextEditButton.Add_Click({Invoke-DynamicWorkAction Edit})
  $c.ContextShareButton.Add_Click({Invoke-DynamicWorkAction Share})
  $c.ContextCopyButton.Add_Click({Invoke-DynamicWorkAction Copy})
  $c.DownloadButton.Add_Click({Request-DynamicStudioDownload $script:SkinManager.Controls.WallpaperList.SelectedItem})
  $c.ApplyButton.Add_Click({Invoke-DynamicStudioApply})
  $c.PreviewApplyButton.Add_Click({Invoke-DynamicStudioApply})
  $c.RenameButton.Add_Click({
    if($script:SkinManager.Selected.Kind -eq 'Theme'){Invoke-DynamicWorkAction Rename}
    else{Show-DynamicWallpaperRename}
  })
  $c.DeleteButton.Add_Click({Request-DynamicStudioDelete})
  $c.EmptyActionButton.Add_Click({
    $ui=$script:SkinManager
    switch($ui.Controls.EmptyActionButton.Content){
      '清空搜索'{$ui.Controls.GallerySearch.Clear()}
      '查看全部'{Set-DynamicStudioLocation $ui.Section}
      '重新读取'{Invoke-DynamicWorkAction Refresh}
      '新建作品'{Invoke-DynamicWorkAction New}
      default{Switch-DynamicStudioMenu Import}
    }
  })
  $c.SettingsButton.Add_Click({Switch-DynamicStudioMenu Settings})
  $c.LocateCurrentButton.Add_Click({
    $ui=$script:SkinManager
    $id=Get-DynamicCurrentStudioId $ui
    $section=if($ui.ActiveWork){'Creations'}else{'Themes'}
    Set-DynamicStudioLocation $section Mine $id
    if($ui.Selected.Id -ne $id){Show-DynamicManagerToast '当前使用的内容不在本地列表中。' Info}
  })
  $c.ClearWorkButton.Add_Click({Close-DynamicStudioMenus;Start-DynamicManagerWork ClearWork})
  $c.PauseButton.Add_Click({
    Close-DynamicStudioMenus
    if($script:SkinManager.Status.Paused){Start-DynamicManagerWork Resume}
    else{Start-DynamicManagerWork Pause}
  })
  $ui.Window.Add_PreviewMouseDown({
    $ui=$script:SkinManager
    foreach($name in 'Import','Settings','Sort'){
      $panel=$ui.Controls[($name+'Panel')]
      if($panel.Visibility -eq 'Visible' -and !$panel.IsMouseOver -and !$ui.Controls[($name+'Button')].IsMouseOver){Close-DynamicStudioMenus}
    }
  })
  $ui.Window.Add_PreviewKeyDown({
    param($sender,$e)
    $ui=$script:SkinManager
    $c=$ui.Controls
    if($c.ConfirmationOverlay.Visibility -eq 'Visible' -or $c.AboutOverlay.Visibility -eq 'Visible' -or $c.UpdateBanner.Visibility -eq 'Visible'){return}
    if($e.Key -eq 'Escape'){
      foreach($name in 'Settings','Import','Sort'){
        if($c[($name+'Panel')].Visibility -eq 'Visible'){
          Close-DynamicStudioMenus
          [void]$c[($name+'Button')].Focus()
          $e.Handled=$true;return
        }
      }
      if($c.GallerySearch.IsKeyboardFocusWithin -and $c.GallerySearch.Text){$c.GallerySearch.Clear();$e.Handled=$true}
      return
    }
    if($ui.Busy -or $c.PreviewOverlay.Visibility -eq 'Visible'){return}
    if($e.Key -eq 'F' -and [Windows.Input.Keyboard]::Modifiers -eq 'Control'){
      Close-DynamicStudioMenus
      [void]$c.GallerySearch.Focus();$c.GallerySearch.SelectAll();$e.Handled=$true
    }elseif($e.Key -in 'Left','Right'){
      if($c.ThemesTab.IsKeyboardFocused -or $c.CreationsTab.IsKeyboardFocused){
        $section=if($e.Key -eq 'Right'){'Creations'}else{'Themes'}
        Set-DynamicStudioLocation $section;[void]$c[($section+'Tab')].Focus();$e.Handled=$true
      }elseif($c.WallpaperList.IsKeyboardFocusWithin -or $c.Hero.IsKeyboardFocusWithin){
        Move-DynamicStudioSelection $(if($e.Key -eq 'Right'){1}else{-1})
        $e.Handled=$true
      }
    }
  })
  $ui.IsSmall=$ui.Window.Width -lt 1100
  $ui.Window.Add_SizeChanged({
    $ui=$script:SkinManager
    if(!$ui){return}
    $small=$ui.Window.Width -lt 1100
    if($small -ne $ui.IsSmall){
      $ui.IsSmall=$small
      if(!$ui.Busy -and $ui.VisibleItems.Count -and $ui.Controls.PreviewOverlay.Visibility -ne 'Visible'){Update-DynamicManagerList $ui.Selected.Id}
    }
  })
  Update-DynamicStudioNavigation
}

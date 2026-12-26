function Get-DynamicVisibleWallpapers {
  param($Items,[ValidateSet('All','Image','Video')][string]$Filter)
  @($Items | Where-Object {$Filter -eq 'All' -or $_.Kind -eq $Filter})
}

function Format-DynamicWallpaperSize {
  param([long]$Bytes)
  if($Bytes -ge 1GB){return ('{0:N1} GB' -f ($Bytes/1GB))}
  if($Bytes -ge 1MB){return ('{0:N1} MB' -f ($Bytes/1MB))}
  return ('{0:N0} KB' -f ([Math]::Max(1.0,$Bytes/1KB)))
}

function Get-DynamicManagerBitmapByteEstimate {
  param($Bitmap)
  # Budget at least a 32-bit surface, retaining higher precision when present.
  # This bounds cached pixel estimates, not WIC/GPU or total process memory.
  $stride=[long]([Math]::Ceiling(([double]$Bitmap.PixelWidth*[Math]::Max(32,$Bitmap.Format.BitsPerPixel))/32)*4)
  return $stride*[long]$Bitmap.PixelHeight
}

function Read-DynamicManagerBitmap {
  param([string]$Path,[int]$DecodeWidth=640)
  if(-not $Path){return $null}
  $stream=$null
  try {
    # The manager can render its bundled assets before the engine helper module
    # has been loaded (notably in the standalone UI and diagnostics runner).
    # Keep the reparse-point guard when available, but do not turn a missing
    # optional helper into a fake `>_` Codex icon.
    if(Test-Path function:Assert-DreamSkinNoReparseComponents){
      Assert-DreamSkinNoReparseComponents -Path $Path
    }
    $cache=$null
    $key=$null
    if($script:SkinManager){
      if($script:SkinManager.BitmapCache -isnot [Collections.Specialized.OrderedDictionary]){
        $script:SkinManager.BitmapCache=[ordered]@{}
        $script:SkinManager.BitmapCacheBytes=0L
      }
      $cache=$script:SkinManager.BitmapCache
      $file=[IO.FileInfo]::new([IO.Path]::GetFullPath($Path))
      if(-not $file.Exists){return $null}
      $key=$file.FullName+'|'+$file.Length+'|'+$file.LastWriteTimeUtc.Ticks+'|'+$DecodeWidth
      if($cache.Contains($key)){
        $cached=$cache[$key]
        $cache.Remove($key)
        $cache.Add($key,$cached)
        return $cached
      }
    }
    # Own the stream so failed WIC decoding cannot retain a lock until collection.
    $stream=[IO.File]::OpenRead([IO.Path]::GetFullPath($Path))
    if([IO.Path]::GetExtension($Path) -ieq '.ico'){
      $decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($stream,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
      $bitmap=$decoder.Frames|Sort-Object PixelWidth -Descending|Select-Object -First 1
    }else{
      $turn=if($Path -match '\.jpe?g$' -and ('DynamicSkin.PhotoRotation' -as [type])){[DynamicSkin.PhotoRotation]::Read($stream)}
      $bitmap=New-Object Windows.Media.Imaging.BitmapImage
      $bitmap.BeginInit()
      if($turn){$bitmap.Rotation=$turn}
      $bitmap.CacheOption=[Windows.Media.Imaging.BitmapCacheOption]::OnLoad
      $bitmap.StreamSource=$stream
      $bitmap.DecodePixelWidth=$DecodeWidth
      $bitmap.EndInit()
    }
    $bitmap.Freeze()
    # Full previews share this cache with thumbnails. Bound both entry count
    # and estimated pixels; an oversized image can display without retention.
    if($cache -ne $null){
      $bytes=Get-DynamicManagerBitmapByteEstimate $bitmap
      if($bytes -le 64MB){
        $cachedBytes=[long]$script:SkinManager.BitmapCacheBytes
        while($cache.Count -gt 0 -and ($cache.Count -ge 64 -or $cachedBytes+$bytes -gt 64MB)){
          $cachedBytes-=Get-DynamicManagerBitmapByteEstimate $cache[0]
          $cache.RemoveAt(0)
        }
        $cache.Add($key,$bitmap)
        $script:SkinManager.BitmapCacheBytes=$cachedBytes+$bytes
      }
    }
    return $bitmap
  }catch{return $null}finally{if($stream){$stream.Dispose()}}
}

function Update-DynamicManagerButtons {
  $ui=$script:SkinManager
  $c=$ui.Controls
  $item=$ui.Selected
  $work=$item.Kind -eq 'Theme'
  $ready=!$ui.Busy -and !$ui.UpdateClosing
  $browse=Test-DynamicManagerBrowsable
  $editable=$ready -and $item.IsAvailable
  $state=Get-DynamicManagerActionState $item $ui.Status (!$ready) $ui.PrepareOnly ([bool]$ui.Connection.Available)
  foreach($action in 'Import','Apply','Rename','Delete','Open','Restore'){
    if($c[($action+'Button')]){$c[($action+'Button')].IsEnabled=$state.$action}
  }
  if($c.OpenButton){$c.OpenButton.IsEnabled=$ready}
  if($ui.PrepareOnly -and $c.ApplyButton){$c.ApplyButton.IsEnabled=[bool]$editable}
  if($work -and $c.DeleteButton){
    # A damaged work can be taken off the list. One that is only locked right now cannot.
    $removable=$editable -or ($ready -and $item.Error -eq 'validation-failed')
    $c.DeleteButton.IsEnabled=($removable -and $ui.ActiveWork -ne $item.Work.Id)
  }
  if($c.GalleryPager){
    $c.PreviousPageButton.IsEnabled=($ui.PageIndex -gt 0 -and $browse)
    $c.NextPageButton.IsEnabled=($ui.PageIndex -lt $ui.PageCount-1 -and $browse)
  }
  foreach($name in 'ContextApplyButton','PreviewApplyButton'){
    if($c[$name]){$c[$name].IsEnabled=$c.ApplyButton.IsEnabled}
  }
  foreach($name in 'ApplyButton','DeleteButton','PreviewButton'){
    $button=$c[$name]
    if(!$button){continue}
    $hint=if(!$browse){'正在处理，请完成后再操作。'}
      elseif(!$ready -and $name -ne 'PreviewButton'){'正在连接 Codex，连接完成后即可操作。'}
      elseif(!$item){'请先选择一项。'}
      elseif($name -eq 'DeleteButton' -and $ui.Status.Error){'暂时无法确认当前背景，请重新打开 CodexPage 后再试。'}
      elseif($item.IsCloud){'下载到本机后即可使用。'}
      elseif($name -eq 'DeleteButton' -and $button.IsEnabled){'从库中删除'}
      elseif($name -eq 'DeleteButton' -and $item.Error -eq 'io-failed'){'作品暂时无法读取，请按 F5 重试。'}
      elseif($name -eq 'DeleteButton'){'请先切换壁纸或取消应用作品。'}
      elseif(!$item.IsAvailable){'文件不可用，请重新检查原文件。'}
      elseif($name -eq 'ApplyButton' -and !$ui.Connection.Available -and !$ui.PrepareOnly){'请先点击左下角 Codex 图标选择 Codex。'}
      else{if($name -eq 'ApplyButton'){'应用到 Codex'}else{'专注预览'}}
    $button.ToolTip=$hint
    [Windows.Controls.ToolTipService]::SetShowOnDisabled($button,$true)
    [Windows.Automation.AutomationProperties]::SetHelpText($button,$hint)
  }
  foreach($name in 'ContextPreviewButton','PreviewButton'){
    if($c[$name]){$c[$name].IsEnabled=[bool]($browse -and $item.IsAvailable)}
  }
  foreach($name in 'MineNavButton','FavoriteNavButton','DownloadedNavButton','ThemesTab','CreationsTab',
    'AllFilter','ThemeFilter','ImageFilter','VideoFilter','WallpaperList',
    'ClosePreviewButton','SortButton','DensityButton','GallerySearch','ClearSearchButton',
    'FavoriteButton','PreviousItemButton','NextItemButton'){
    if($c[$name]){$c[$name].IsEnabled=$browse}
  }
  foreach($name in 'WallpaperOpacitySlider','ImportImageButton','ImportVideoButton','DropTile'){
    if($c[$name]){$c[$name].IsEnabled=$ready}
  }
  if($c.EmptyActionButton){$c.EmptyActionButton.IsEnabled=$ready -or ($browse -and $c.EmptyActionButton.Content -in '清空搜索','查看全部')}
  if($c.ImportButton){
    if(!$ui.ImportHint){$ui.ImportHint=$c.ImportButton.ToolTip}
    $c.ImportButton.ToolTip=if($ui.UpdateClosing){'窗口正在关闭。'}elseif($browse -and !$ready){'正在连接 Codex，连接完成后即可导入。'}else{$ui.ImportHint}
    [Windows.Controls.ToolTipService]::SetShowOnDisabled($c.ImportButton,$true)
  }
  if($c.StudioNavigation){
    $c.NewWorkButton.IsEnabled=$ready -and [bool]$ui.Workspace
    if(!$ui.CodeImportHint){$ui.CodeImportHint=$c.HeaderImportCodeButton.ToolTip}
    foreach($ticket in $c.HeaderImportCodeButton,$c.ImportCodeButton){
      $ticket.IsEnabled=$state.Import -and [bool]$ui.Workspace
      if(!$ready -and $browse){$ticket.ToolTip=$c.ImportButton.ToolTip}
      elseif(!$ui.Workspace){$ticket.ToolTip='作品库暂不可用。'}
      else{$ticket.ToolTip=$ui.CodeImportHint}
    }
    $c.EditWorkButton.IsEnabled=$c.ContextEditButton.IsEnabled=($editable -and $work)
    $c.ContextCopyButton.IsEnabled=$editable -and [bool]$ui.Workspace
    $shareable=$work -and $item.Work -and $item.IsAvailable -and !$item.IsCloud -and $ui.Workspace
    $c.HeroShareButton.Visibility=$c.ContextShareButton.Visibility=if($shareable){'Visible'}else{'Collapsed'}
    $c.HeroShareButton.IsEnabled=$c.ContextShareButton.IsEnabled=($ready -and $shareable)
    $c.DownloadButton.IsEnabled=$browse -and $item.IsCloud -and !($ui.CloudProgress -and $ui.CloudProgress.ContainsKey($item.Id))
    $c.PauseButton.Content=if($ui.Status.Paused){'继续显示'}else{'暂停壁纸'}
    $c.PauseButton.IsEnabled=$ready -and !$ui.PrepareOnly -and !$ui.Status.Error -and ($ui.Connection.Connected -or $ui.Status.Paused -or $ui.Status.CurrentId -or $ui.ActiveWork)
    $c.LocateCurrentButton.IsEnabled=$browse -and [bool](Get-DynamicCurrentStudioId $ui)
    $c.ClearWorkButton.Visibility=if($ui.ActiveWork){'Visible'}else{'Collapsed'}
    $c.ClearWorkButton.IsEnabled=$ready -and !$ui.PrepareOnly
    $c.ContextEditButton.Visibility=if($work){'Visible'}else{'Collapsed'}
    $c.ContextCopyButton.Visibility=if($ui.Workspace -and !$item.IsCloud){'Visible'}else{'Collapsed'}
    $c.ContextApplyButton.Header=if($work){'应用作品'}else{'应用壁纸'}
    $c.ContextPreviewButton.Header=if($work){'预览作品'}else{'预览壁纸'}
    $c.DeleteButton.Header=if($work){'删除作品'}else{'删除壁纸'}
  }
  if($ui.Controls.CheckUpdateButton){
    $ui.Controls.CheckUpdateButton.IsEnabled=(-not $ui.Busy -and -not $ui.UpdateWorker -and -not $ui.PrepareOnly)
    foreach($name in @('InstallUpdateButton','LaterUpdateButton','SkipUpdateButton')){$ui.Controls[$name].IsEnabled=(-not $ui.Busy -and -not $ui.UpdateWorker)}
    if($ui.UpdateHandoff){$ui.Controls.InstallUpdateButton.IsEnabled=(-not $ui.UpdateHandoff.Stopping -and -not $ui.UpdateClosing)}
    elseif($ui.UpdateWorker -and $ui.UpdateOperation -in @('Check','Download')){$ui.Controls.InstallUpdateButton.IsEnabled=(-not $ui.UpdateCancellation.Cancel)}
  }
}


function Update-DynamicStudioHero {
  $ui=$script:SkinManager
  $c=$ui.Controls
  if(!$c.Hero){return}
  $item=$ui.Selected
  $view=$c.WallpaperList.SelectedItem
  $c.EmptyLandscape.Visibility=if($item){'Collapsed'}else{'Visible'}
  $c.HeroActions.Visibility=if($item){'Visible'}else{'Collapsed'}
  $c.HeroNavigation.Visibility=if($ui.VisibleItems.Count -gt 1){'Visible'}else{'Collapsed'}
  $c.HeroTimeRow.Visibility=if($item -and $ui.Section -eq 'Creations'){'Visible'}else{'Collapsed'}
  foreach($kind in 'Image','Video','Layer'){$c[('Hero'+$kind+'Glyph')].Visibility='Collapsed'}
  if(!$item){
    $ui.Window.Resources['GalleryCover'].Select($null,$null)
    if($ui.Source -eq 'Favorite'){
      $c.HeroTitle.Text='我的收藏'
      $c.HeroMeta.Text=if($ui.Section -eq 'Creations'){'这里显示你收藏的本机作品。'}else{'这里显示你收藏的主题、视频和图片。'}
    }elseif($ui.Source -eq 'Downloaded'){
      $c.HeroTitle.Text='已下载'
      $c.HeroMeta.Text='已下载的主题和本机壁纸可以离线使用。'
    }elseif($ui.Section -eq 'Creations'){
      $c.HeroTitle.Text='我的创作'
      $c.HeroMeta.Text='新建、下载和导入的作品会保存在这台电脑上。'
    }else{
      $c.HeroTitle.Text='MineCodex'
      $c.HeroMeta.Text='选中一张卡片，在这里预览或应用到 Codex。'
    }
    return
  }
  $work=$item.Kind -eq 'Theme'
  $kind=if($work){'主题'}elseif($item.Kind -eq 'Video'){'视频'}else{'图片'}
  $glyph=if($work){'Layer'}elseif($item.Kind -eq 'Video'){'Video'}else{'Image'}
  $c[('Hero'+$glyph+'Glyph')].Visibility='Visible'
  $c.HeroTitle.Text=$item.Name
  $c.HeroTime.Text=if($work){(Format-DynamicEditTime $item.ImportedAtUtc) -replace '^编辑于','上次编辑于'}else{''}
  $state=if($item.IsCloud){'未下载'}elseif(!$item.IsAvailable){'暂不可用'}elseif((Get-DynamicCurrentStudioId $ui) -eq $item.Id){'正在使用'}elseif($work){'已保存至本机'}elseif($item.External){'外部引用'}else{'已下载'}
  $c.HeroMeta.Text=$kind+'   ·   '+$view.SizeText+'   ·   '+$state
  if($work -and $item.PresetKey -and $item.ThumbnailPath -match '[\\/]previews[\\/][a-z-]+\.png$'){
    $c.HeroMeta.Text+='   ·   示意封面'
  }
  $cover=if($item.Kind -eq 'Image' -and $item.IsAvailable){$item.MediaPath}else{$item.ThumbnailPath}
  if($cover -and (Test-Path function:Assert-DreamSkinNoReparseComponents)){
    try{Assert-DreamSkinNoReparseComponents -Path $cover}catch{$cover=$null}
  }
  $poster=if($c.PreviewImage.Source){$c.PreviewImage.Source}else{$view.ThumbnailImage}
  $ui.Window.Resources['GalleryCover'].Select($cover,$poster)
  $c.EditWorkButton.Visibility=if($work -and !$item.IsCloud){'Visible'}else{'Collapsed'}
  $c.DownloadButton.Visibility=if($item.IsCloud){'Visible'}else{'Collapsed'}
  $c.ApplyButton.Visibility=$c.PreviewButton.Visibility=if($item.IsCloud){'Collapsed'}else{'Visible'}
  if($item.IsCloud -and !$work){Update-DynamicCloudDownloadLabel $view}
  else{$c.DownloadLabel.Text='下载'+$kind}
  $c.ApplyLabel.Text=if($state -eq '正在使用'){'重新应用'}else{'应用到 Codex'}
  foreach($button in $c.EditWorkButton,$c.DownloadButton,$c.ApplyButton){
    $primary=($button -ne $c.ApplyButton -or !$work)
    $button.Background=if($primary){[Windows.Media.Brushes]::White}else{[Windows.Media.BrushConverter]::new().ConvertFromString('#80203342')}
    $button.Foreground=if($primary){[Windows.Media.BrushConverter]::new().ConvertFromString('#182438')}else{[Windows.Media.Brushes]::White}
  }
  $starred=$ui.Favorites.ContainsKey($item.Id)
  $c.FavoriteFilled.Visibility=if($starred){'Visible'}else{'Collapsed'}
  $c.FavoriteEmpty.Visibility=if($starred){'Collapsed'}else{'Visible'}
  $c.FavoriteButton.ToolTip=$c.ContextFavoriteButton.Header=if($starred){'取消收藏'}else{'加入收藏'}
  [Windows.Automation.AutomationProperties]::SetName($c.FavoriteButton,$c.FavoriteButton.ToolTip)
  [Windows.Automation.AutomationProperties]::SetName($c.DownloadButton,$c.DownloadLabel.Text)
}

function Update-DynamicManagerSelection {
  $ui=$script:SkinManager
  if($ui.RestoringSelection){return}
  if(-not (Test-DynamicManagerDraftSaved)){
    $ui.RestoringSelection=$true
    try{$ui.Controls.WallpaperList.SelectedItem=@($ui.Controls.WallpaperList.Items|Where-Object Id -eq $ui.PendingOpacity.Id|Select-Object -First 1)[0]}
    finally{$ui.RestoringSelection=$false}
    return
  }
  # A catalog or connection refresh replaces card objects. Keep a live decoder
  # only while the same available video is still in the focused preview.
  $view=$ui.Controls.WallpaperList.SelectedItem
  $keepVideo=$ui.Playing -and $ui.Controls.PreviewOverlay.Visibility -eq 'Visible' -and
    $view.Item.IsAvailable -and $view.Item.Kind -eq 'Video' -and $ui.Selected.Id -eq $view.Item.Id -and
    [DynamicSkin.PreviewPlayback]::Wants($ui.Controls.PreviewVideo,$view.Item.MediaPath)
  if(!$keepVideo){Stop-DynamicManagerPreview}
  $ui.Controls.PreviewPlaceholder.Visibility='Collapsed'
  $ui.Controls.OpacityPanel.Visibility='Collapsed'
  $ui.Controls.PreviewImage.Opacity=1
  $ui.Controls.PreviewShade.Opacity=0.6
  $ui.Controls.PreviewImage.Source=$null
  $ui.Controls.PreviewNotice.Text=''
  $ui.Controls.PreviewNotice.Visibility='Collapsed'
  $ui.Selected=$null
  if($view){$ui.Selected=$view.Item}
  $item=$ui.Selected
  if(-not $item){
    $ui.Controls.SelectedName.Text='尚未选择壁纸'
    $ui.Controls.SelectedName.ToolTip=$null
    $ui.Controls.SelectedDetails.Text='请先从壁纸库选择一张壁纸，也可点击右上角“导入”。'
    $ui.Controls.PreviewPlaceholder.Text='选择一张壁纸'
    $ui.Controls.SelectedStatus.Text='已选中'
    foreach($field in @('SelectedFormat','SelectedSize','SelectedImportedAt')){$ui.Controls[$field].Text='—'}
  }else{
    $ui.Controls.SelectedName.Text=$item.Name
    $ui.Controls.SelectedName.ToolTip=$item.Name
    $kind='图片'
    if($item.Kind -eq 'Theme'){$kind='主题'}elseif($item.Kind -eq 'Video'){$kind='视频'}elseif($item.Kind -eq 'Unknown'){$kind='不可用'}
    $format='—'
    if($item.MediaPath){$format=[IO.Path]::GetExtension($item.MediaPath).TrimStart('.').ToUpperInvariant()}
    $ui.Controls.SelectedFormat.Text=$kind+' · '+$format
    $ui.Controls.SelectedSize.Text=Format-DynamicWallpaperSize $item.Size
    $ui.Controls.SelectedImportedAt.Text=$item.ImportedAtUtc.ToLocalTime().ToString('yyyy.MM.dd')
    $ui.Controls.SelectedStatus.Text='已选中'
    $ui.Controls.SelectedDetails.Text='这里只显示预览，点击“应用到 Codex”后才会更换 Codex 的壁纸。'
    if((Get-DynamicCurrentStudioId $ui) -eq $item.Id){$ui.Controls.SelectedStatus.Text='正在使用'
    $ui.Controls.SelectedDetails.Text='当前正在使用这张壁纸。'
    if($item.Kind -eq 'Image'){$ui.Controls.SelectedDetails.Text+='调整背景强度后，再点“应用到 Codex”才会在 Codex 中生效。'}}
    $ui.Controls.PreviewPlaceholder.Text='预览暂不可用'
    if($item.IsCloud){
      $ui.Controls.SelectedFormat.Text=$kind+' · 云端'
      $ui.Controls.SelectedStatus.Text='未下载'
      $ui.Controls.SelectedDetails.Text='点击下载按钮，下载完成后即可预览和应用。'
      $ui.Controls.PreviewImage.Source=Read-DynamicManagerBitmap $item.ThumbnailPath
      $ui.Controls.PreviewNotice.Text='云端壁纸，下载后可预览和应用。'
      $ui.Controls.PreviewNotice.Visibility='Visible'
      if(-not $ui.Controls.PreviewImage.Source){$ui.Controls.PreviewPlaceholder.Visibility='Visible'}
    }
    elseif($item.Kind -eq 'Theme'){
      $ui.Controls.PreviewImage.Source=$view.ThumbnailImage
      $ui.Controls.SelectedFormat.Text='MineCodex · 主题'
      $ui.Controls.SelectedDetails.Text='作品封面预览。打开编辑器可查看动态效果和交互。'
      if(!$view.ThumbnailImage){
        $ui.Controls.PreviewPlaceholder.Text='尚未生成封面，请在编辑器中预览。'
        $ui.Controls.PreviewPlaceholder.Visibility='Visible'
      }
    }
    elseif(-not $item.IsAvailable){$ui.Controls.PreviewNotice.Text=Get-DynamicUserErrorMessage $item.Error Preview
    $ui.Controls.PreviewNotice.Visibility='Visible'}
    elseif($item.Kind -eq 'Video'){
      $ui.Controls.PreviewImage.Source=Read-DynamicManagerBitmap $item.ThumbnailPath
      $ui.Controls.PreviewNotice.Text='静音循环预览，不会更换当前壁纸。'
      Start-DynamicManagerVideoPreview
    }else{
      $ui.SyncOpacity=$true
      try{
        $value=50
        if($null -ne $item.PreviewLevel){$value=[int]$item.PreviewLevel}
        $ui.Controls.WallpaperOpacitySlider.Value=$value
        $ui.Controls.OpacityValue.Text=([string]$value)+'%'
        $ui.Controls.PreviewImage.Opacity=1-[Math]::Max(0.0,($value-50)/50.0)
    $ui.Controls.PreviewShade.Opacity=0.6*[Math]::Min(1.0,$value/50.0)
        $ui.Controls.OpacityPanel.Visibility='Visible'
      }finally{$ui.SyncOpacity=$false}
      $ui.Controls.PreviewNotice.Text='50% 对应原图效果，调整会自动保存'
      $path=$item.MediaPath
      $width=1600
      if($ui.Controls.PreviewOverlay.Visibility -ne 'Visible' -and $item.ThumbnailPath){$path=$item.ThumbnailPath
      $width=640}
      $bitmap=Read-DynamicManagerBitmap $path $width
      if(-not $bitmap){$bitmap=Read-DynamicManagerBitmap $item.ThumbnailPath
      $ui.Controls.PreviewNotice.Text='无法显示完整预览，当前显示缩略图。'
      $ui.Controls.PreviewNotice.Visibility='Visible'}
      $ui.Controls.PreviewImage.Source=$bitmap
      if(-not $bitmap){$ui.Controls.PreviewPlaceholder.Visibility='Visible'
      $ui.Controls.PreviewNotice.Text='暂时无法预览这张壁纸。请确认原文件能正常打开，再重新导入。'
      $ui.Controls.PreviewNotice.Visibility='Visible'}
    }
  }
  Update-DynamicStudioHero
  Update-DynamicManagerButtons
}

function Get-DynamicWallpaperPage {
  param($Items,[int]$Page=0,[string]$SelectedId,[ValidateRange(1,48)][int]$PageSize=$script:DynamicGalleryPageSize)
  $all=@($Items)
  $count=[Math]::Max(1,[int][Math]::Ceiling($all.Count/[double]$pageSize))
  if($SelectedId){
    for($i=0;$i -lt $all.Count;$i++){
      if($all[$i].Id -eq $SelectedId){
        $Page=[int][Math]::Floor($i/[double]$pageSize)
        break
      }
    }
  }
  $Page=[Math]::Max(0.0,[Math]::Min($Page,$count-1))
  [pscustomobject]@{
    Index=$Page
    Count=$count
    Items=@($all|Select-Object -Skip ($Page*$pageSize) -First $pageSize)
  }
}


function Set-DynamicListFocus {
  # New cards replace the focused one. Move the keyboard to the selected card, so
  # arrow keys, Enter, F2 and Delete keep working.
  $list=$script:SkinManager.Controls.WallpaperList
  if($list -isnot [Windows.Controls.ListBox] -or !$list.IsVisible -or !$list.IsEnabled -or !$list.SelectedItem){return}
  $list.UpdateLayout()
  $card=$list.ItemContainerGenerator.ContainerFromItem($list.SelectedItem)
  if($card){[void]$card.Focus()}
}

function Update-DynamicManagerList {
  param([string]$SelectedId)
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerDraftSaved)){return}
  $ui.CloudListPending=$false
  if($ui.SearchTimer){$ui.SearchTimer.Stop()}
  $c=$ui.Controls
  $hadFocus=$c.WallpaperList.IsKeyboardFocusWithin
  if(!$ui.Section){$ui.Section='Themes'}
  if(!$ui.Source -or $ui.Source -eq 'Local'){$ui.Source='Mine'}
  if(!$ui.Favorites){$ui.Favorites=@{}}
  $visible=@(Get-DynamicStudioItems $ui)
  $ui.VisibleItems=$visible
  $small=$ui.Window.Width -lt 1100
  $columns=if($ui.Dense){if($small){4}else{5}}elseif($small){3}else{4}
  $rows=if($ui.Dense){3}else{2}
  $ui.PageSize=$columns*$rows
  if(!$SelectedId -and $c.PreviewOverlay.Visibility -eq 'Visible'){$SelectedId=$ui.Selected.Id}
  $page=Get-DynamicWallpaperPage $visible ([int]$ui.PageIndex) $SelectedId $ui.PageSize
  $ui.PageIndex=$page.Index
  $ui.PageCount=$page.Count
  if(!$SelectedId -and $ui.Selected){$SelectedId=$ui.Selected.Id}
  $currentId=Get-DynamicCurrentStudioId $ui
  # 1146 logical pixels, 20 px gaps, 4 px outer selection ring.
  $cardWidth=[Math]::Floor(1166/$columns)-20
  $cardHeight=if($ui.Dense){69}else{143}
  $views=@(foreach($item in $page.Items){
    $kind=switch($item.Kind){'Video'{'视频'}'Theme'{'主题'}'Image'{'图片'}default{'不可用'}}
    $card=[DynamicSkin.WallpaperCard]::new()
    $card.CardWidth=$cardWidth
    $card.CardHeight=$cardHeight
    $card.Id=$item.Id
    $card.Item=$item
    $card.Name=$item.Name
    $card.SizeText=Format-DynamicWallpaperSize $item.Size
    $card.Caption=if(!$item.IsAvailable -and !$item.IsCloud){'文件暂不可用'}
      elseif($ui.Section -eq 'Creations'){Format-DynamicEditTime $item.ImportedAtUtc}
      else{$kind+' · '+$card.SizeText}
    $card.Placeholder=if($item.Kind -eq 'Theme'){'MineCodex'}else{$kind}
    $card.CloudVisibility=if($item.IsCloud){'Visible'}else{'Collapsed'}
    $card.IsRemoteTheme=($item.Kind -eq 'Theme' -and $item.IsCloud)
    if($item.IsCloud){Set-DynamicCloudCardState $card}
    if($item.Kind -eq 'Video' -and $item.IsAvailable){$card.VideoPath=$item.MediaPath}
    $card.PlayVisibility=if($item.Kind -eq 'Video' -and $item.IsAvailable -and !$item.IsCloud){'Visible'}else{'Collapsed'}
    $card.CurrentVisibility=if($currentId -eq $item.Id){'Visible'}else{'Collapsed'}
    $card.FavoriteVisibility=if($ui.Favorites.ContainsKey($item.Id)){'Visible'}else{'Collapsed'}
    if($item.Kind -eq 'Theme' -and $ui.Workspace.ReadThumbnail){
      $card.ThumbnailImage=& $ui.Workspace.ReadThumbnail $item.Work.Id $item.PresetKey
    }else{$card.ThumbnailImage=Read-DynamicManagerBitmap $item.ThumbnailPath}
    $card
  })
  $ui.RestoringSelection=$true
  try{
    $c.WallpaperList.ItemsSource=[DynamicSkin.WallpaperCard[]]@($views)
    $choice=@($views|Where-Object Id -eq $SelectedId|Select-Object -First 1)
    if($choice.Count){$c.WallpaperList.SelectedItem=$choice[0]}elseif($views.Count){$c.WallpaperList.SelectedIndex=0}
  }finally{$ui.RestoringSelection=$false}
  Update-DynamicImportTip $columns $rows $views.Count $cardWidth $cardHeight
  $c.EmptyState.Visibility=if(!$views.Count){'Visible'}else{'Collapsed'}
  if(!$views.Count){
    $title='这里还没有主题';$hint='把图片或视频拖进窗口即可导入，也可以点下面的按钮选择。';$action='导入'
    if($ui.Search){$title='没有匹配的内容';$hint='换个关键词，或清空搜索再看看。';$action='清空搜索'}
    elseif($ui.Source -eq 'Favorite' -and !$ui.FavoriteCount){$title='还没有收藏';$hint='选择喜欢的内容，点击大图上的心形按钮。';$action='查看全部'}
    elseif($ui.Source -eq 'Downloaded' -or $ui.Filter -ne 'All'){$title='这个分类还没有内容';$hint=if($ui.Filter -eq 'Theme'){'切换到全部主题看看。'}else{'把图片或视频拖进窗口即可导入，也可以先看看全部主题。'};$action='查看全部'}
    elseif($ui.Section -eq 'Creations'){$title='还没有创作';$hint='新建作品，或从右上角导入 CodexPage 码。';$action='新建作品'}
    if($ui.WorkError -and ($ui.Section -eq 'Creations' -or $ui.Filter -eq 'Theme')){$title='暂时无法读取作品';$hint='文件仍保留在原位置，请重试。';$action='重新读取'}
    $c.EmptyTitle.Text=$title
    $c.EmptyHint.Text=$hint
    $c.EmptyActionButton.Content=$action
  }
  Update-DynamicStudioNavigation
  Update-DynamicManagerSelection
  if($hadFocus){Set-DynamicListFocus}
}

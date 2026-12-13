function Get-DynamicVisibleWallpapers {
  param($Items,[ValidateSet('All','Image','Video')][string]$Filter,[ValidateSet('All','Local','WallpaperEngine')][string]$Source='All')
  @($Items | Where-Object {
    $sources=@($_.Sources)
    if(-not $_.Sources){$sources=@('Local')}
    ($Filter -eq 'All' -or $_.Kind -eq $Filter) -and ($Source -eq 'All' -or $sources -contains $Source)
  })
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
    if(Get-Command Assert-DreamSkinNoReparseComponents -ErrorAction SilentlyContinue){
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
      $bitmap=New-Object Windows.Media.Imaging.BitmapImage
      $bitmap.BeginInit()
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
  if($ui.Controls.GalleryPager){
    $ui.Controls.PreviousPageButton.IsEnabled=($ui.PageIndex -gt 0 -and -not $ui.Busy)
    $ui.Controls.NextPageButton.IsEnabled=($ui.PageIndex -lt $ui.PageCount-1 -and -not $ui.Busy)
  }
  $state=Get-DynamicManagerActionState $ui.Selected $ui.Status $ui.Busy $ui.PrepareOnly ([bool]$ui.Connection.Available)
  foreach($action in @('Import','Apply','Rename','Delete','Open','Restore')){$ui.Controls[($action+'Button')].IsEnabled=$state.$action}
  $ui.Controls.OpenButton.IsEnabled=(-not $ui.Busy)
  if($ui.PrepareOnly){$ui.Controls.ApplyButton.IsEnabled=([bool]$ui.Selected -and $ui.Selected.IsAvailable -and -not $ui.Busy)}
  if($ui.Controls.ContextApplyButton){$ui.Controls.ContextApplyButton.IsEnabled=$ui.Controls.ApplyButton.IsEnabled}
  foreach($name in @('ApplyButton','DeleteButton','PreviewButton')){
    $button=$ui.Controls[$name]
    if(-not $button){continue}
    $hint=if($ui.Busy){'正在处理，请完成后再操作。'}elseif(-not $ui.Selected){'请先选择一张壁纸。'}elseif($name -eq 'DeleteButton' -and $ui.Status.Error){'暂时无法确认正在使用的壁纸，请重新打开 CodexPage 后再试。'}elseif($name -eq 'DeleteButton' -and $ui.Status.CurrentId -eq $ui.Selected.Id){'正在使用这张壁纸，请先更换壁纸或恢复原始外观。'}elseif(-not $ui.Selected.IsAvailable){'文件不可用，请重新导入原文件。'}elseif($name -eq 'ApplyButton' -and -not $ui.Connection.Available){'请先点击左下角 Codex 图标选择 Codex。'}else{switch($name){'ApplyButton'{'应用到 Codex'}'DeleteButton'{'从壁纸库删除'}'PreviewButton'{'预览壁纸'}}}
    $button.ToolTip=$hint
    [Windows.Controls.ToolTipService]::SetShowOnDisabled($button,$true)
    [Windows.Automation.AutomationProperties]::SetHelpText($button,$hint)
  }
  if($ui.Controls.ContextPreviewButton){$ui.Controls.ContextPreviewButton.IsEnabled=([bool]$ui.Selected -and $ui.Selected.IsAvailable -and -not $ui.Busy)}
  if($ui.Controls.PreviewButton){$ui.Controls.PreviewButton.IsEnabled=([bool]$ui.Selected -and $ui.Selected.IsAvailable -and -not $ui.Busy)}
  if($ui.Controls.ClosePreviewButton){$ui.Controls.ClosePreviewButton.IsEnabled=(-not $ui.Busy)}
  if($ui.Controls.WallpaperOpacitySlider){$ui.Controls.WallpaperOpacitySlider.IsEnabled=(-not $ui.Busy)}
  if($ui.Controls.CurrentWallpaperName){
    $current=@($ui.Items|Where-Object {$_.Id -eq $ui.Status.CurrentId}|Select-Object -First 1)
    $ui.Controls.CurrentWallpaperName.Text=if($current.Count){$current[0].Name}elseif($ui.Status.CurrentId -or $ui.Status.HasExternalCurrent){'当前壁纸不在此列表中'}else{'尚未应用壁纸'}
  }
  foreach($name in @('LocalNavButton','EngineNavButton','ImageFilter','VideoFilter','WallpaperList')){if($ui.Controls[$name]){$ui.Controls[$name].IsEnabled=(-not $ui.Busy)}}
  foreach($name in @('EngineImportButton','EngineFolderButton','EngineRefreshButton')){if($ui.Controls[$name]){$ui.Controls[$name].IsEnabled=(-not $ui.Busy)}}
  if($ui.Controls.CheckUpdateButton){
    $ui.Controls.CheckUpdateButton.IsEnabled=(-not $ui.Busy -and -not $ui.UpdateWorker -and -not $ui.PrepareOnly)
    foreach($name in @('InstallUpdateButton','LaterUpdateButton','SkipUpdateButton')){$ui.Controls[$name].IsEnabled=(-not $ui.Busy -and -not $ui.UpdateWorker)}
    if($ui.UpdateWorker -and $ui.UpdateOperation -in @('Check','Download')){$ui.Controls.InstallUpdateButton.IsEnabled=(-not $ui.UpdateCancellation.Cancel)}
  }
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
  Stop-DynamicManagerPreview
  $ui.Controls.PreviewPlaceholder.Visibility='Collapsed'
  $ui.Controls.OpacityPanel.Visibility='Collapsed'
  $ui.Controls.PreviewImage.Opacity=1
  $ui.Controls.PreviewShade.Opacity=0.6
  $ui.Controls.PreviewImage.Source=$null
  $ui.Controls.PreviewNotice.Text=''
  $ui.Controls.PreviewNotice.Visibility='Collapsed'
  $view=$ui.Controls.WallpaperList.SelectedItem
  $ui.Selected=$null
  if($view){$ui.Selected=$view.Item}
  $item=$ui.Selected
  if(-not $item){
    $ui.Controls.SelectedName.Text='尚未选择壁纸'
    $ui.Controls.SelectedName.ToolTip=$null
    $ui.Controls.SelectedDetails.Text='请先从壁纸库选择一张壁纸，也可点击右上角“导入壁纸”。'
    $ui.Controls.PreviewPlaceholder.Text='选择一张壁纸'
    $ui.Controls.SelectedStatus.Text='已选中'
    foreach($field in @('SelectedFormat','SelectedSize','SelectedImportedAt')){$ui.Controls[$field].Text='—'}
  }else{
    $ui.Controls.SelectedName.Text=$item.Name
    $ui.Controls.SelectedName.ToolTip=$item.Name
    $kind='图片'
    if($item.Kind -eq 'Video'){$kind='视频'}elseif($item.Kind -eq 'Unknown'){$kind='不可用'}
    $format='—'
    if($item.MediaPath){$format=[IO.Path]::GetExtension($item.MediaPath).TrimStart('.').ToUpperInvariant()}
    $ui.Controls.SelectedFormat.Text=$kind+' · '+$format
    $ui.Controls.SelectedSize.Text=Format-DynamicWallpaperSize $item.Size
    $ui.Controls.SelectedImportedAt.Text=$item.ImportedAtUtc.ToLocalTime().ToString('yyyy.MM.dd')
    $ui.Controls.SelectedStatus.Text='已选中'
    $ui.Controls.SelectedDetails.Text='这里只显示预览，点击“应用壁纸”后才会更换 Codex 的壁纸。'
    if($ui.Status.CurrentId -eq $item.Id){$ui.Controls.SelectedStatus.Text='正在使用'
    $ui.Controls.SelectedDetails.Text='当前正在使用这张壁纸。'}
    $ui.Controls.PreviewPlaceholder.Text='预览暂不可用'
    if($item.IsCloud){
      $ui.Controls.SelectedFormat.Text=$kind+' · 云端'
      $ui.Controls.SelectedStatus.Text='未下载'
      $ui.Controls.SelectedDetails.Text='点击缩略图上的下载按钮，下载完成后即可预览和应用。'
      $ui.Controls.PreviewImage.Source=Read-DynamicManagerBitmap $item.ThumbnailPath
      $ui.Controls.PreviewNotice.Text='云端壁纸，下载后可预览和应用。'
      $ui.Controls.PreviewNotice.Visibility='Visible'
      if(-not $ui.Controls.PreviewImage.Source){$ui.Controls.PreviewPlaceholder.Visibility='Visible'}
    }
    elseif(-not $item.IsAvailable){$ui.Controls.PreviewNotice.Text=Get-DynamicUserErrorMessage $item.Error Preview
    $ui.Controls.PreviewNotice.Visibility='Visible'}
    elseif($item.Kind -eq 'Video'){
      $ui.Controls.PreviewImage.Source=Read-DynamicManagerBitmap $item.ThumbnailPath
      $ui.Controls.PreviewNotice.Text='静音循环预览，不会更换当前壁纸。'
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
      $ui.Controls.PreviewNotice.Text='无法显示完整预览，当前显示缩略图。'}
      $ui.Controls.PreviewImage.Source=$bitmap
      if(-not $bitmap){$ui.Controls.PreviewPlaceholder.Visibility='Visible'
      $ui.Controls.PreviewNotice.Text='暂时无法预览这张壁纸。请确认原文件能正常打开，再重新导入。'
      $ui.Controls.PreviewNotice.Visibility='Visible'}
    }
  }
  Update-DynamicManagerButtons
}

function Switch-DynamicManagerFilter {
  param([ValidateSet('Image','Video')][string]$Filter)
  $ui=$script:SkinManager
  if($ui.Busy){return}
  if(-not (Test-DynamicManagerDraftSaved)){return}
  $ui.Filter=if($ui.Filter -eq $Filter){'All'}else{$Filter}
  Update-DynamicManagerList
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

function Update-DynamicManagerList {
  param([string]$SelectedId)
  $ui=$script:SkinManager
  if(-not (Test-DynamicManagerDraftSaved)){return}
  $requestedId=$SelectedId
  if(-not $SelectedId -and $ui.Selected){$SelectedId=$ui.Selected.Id}
  $source='Local'
  if($ui.Source){$source=$ui.Source}
  $title=$ui.Window.FindName('GalleryTitle')
  $count=$ui.Window.FindName('GalleryCount')
  if($title){$title.Text=if($source -eq 'WallpaperEngine'){'Wallpaper'}else{'本地壁纸'}
  if($ui.Filter -eq 'Image'){$title.Text+=' · 图片'}elseif($ui.Filter -eq 'Video'){$title.Text+=' · 视频'}}
  $pool=$ui.Items
  if($source -eq 'Local'){$pool=@(Get-DynamicGalleryItems $ui.Items $ui.CloudEntries)}
  $visible=@(Get-DynamicVisibleWallpapers $pool $ui.Filter $source)
  if($count){$count.Text=([string]$visible.Count)+' 张'}
  $context=$source+'|'+$ui.Filter
  if($ui.PageContext -ne $context){$ui.PageIndex=0
  $ui.PageContext=$context}
  $page=Get-DynamicWallpaperPage $visible ([int]$ui.PageIndex) $requestedId
  $ui.PageIndex=$page.Index
  $ui.PageCount=$page.Count
  if($ui.Controls.GalleryPager){
    $ui.Controls.GalleryPager.Visibility=if($page.Count -gt 1){'Visible'}else{'Collapsed'}
    $ui.Controls.PageLabel.Text=('{0} / {1}' -f ($page.Index+1),$page.Count)
    $ui.Controls.PreviousPageButton.IsEnabled=($page.Index -gt 0 -and -not $ui.Busy)
    $ui.Controls.NextPageButton.IsEnabled=($page.Index -lt $page.Count-1 -and -not $ui.Busy)
  }
  Update-DynamicManagerNavigation
  $ui.Window.Content.UpdateLayout()
  $rows=if($page.Items.Count -gt 8){3}else{2}
  $views=@(foreach($item in $page.Items){
    $kind='图片'
    $placeholder='图片'
    if($item.Kind -eq 'Video'){$kind='视频'
    $placeholder='视频'}
    if(-not $item.IsAvailable -and -not $item.IsCloud){$kind='不可用'
    $placeholder='!'}
    $visibility='Collapsed'
    if($ui.Status.CurrentId -eq $item.Id){$visibility='Visible'}
    $card=New-Object DynamicSkin.WallpaperCard
    $availableWidth=$ui.Controls.WallpaperList.ActualWidth
    if($availableWidth -lt 200){$availableWidth=$ui.Window.Width-238}
    $card.CardWidth=[Math]::Max(140,[Math]::Floor(($availableWidth-24)/4)-26)
    $availableHeight=$ui.Controls.WallpaperList.ActualHeight
    $card.CardHeight=[Math]::Round($card.CardWidth/1.73)
    if($availableHeight -gt 100){$card.CardHeight=[Math]::Min($card.CardHeight,[Math]::Max(50,[Math]::Floor($availableHeight/$rows)-82))}
    $card.Id=$item.Id
    $card.Item=$item
    $card.Name=$item.Name
    $card.Caption=($kind+' · '+(Format-DynamicWallpaperSize $item.Size))
    if($item.Kind -eq 'Video' -and $item.IsAvailable){$card.VideoPath=$item.MediaPath}
    $card.PlayVisibility=if($item.Kind -eq 'Video' -and -not $item.IsCloud){'Visible'}else{'Collapsed'}
    $card.CloudVisibility=if($item.IsCloud){'Visible'}else{'Collapsed'}
    $card.SizeText=Format-DynamicWallpaperSize $item.Size
    if($item.IsCloud){$card.Caption='云端'+$kind+' · '+$card.SizeText}
    if($item.IsCloud){Set-DynamicCloudCardState $card}
    $card.Placeholder=$placeholder
    $card.ThumbnailImage=Read-DynamicManagerBitmap $item.ThumbnailPath
    $card.CurrentVisibility=$visibility
    $card
  })
  # A typed array keeps WPF bound to the cards themselves, so progress changes reach the view.
  $ui.Controls.WallpaperList.ItemsSource=[DynamicSkin.WallpaperCard[]]@($views)
  $selection=@($views|Where-Object Id -eq $SelectedId)
  if($selection.Count){$ui.Controls.WallpaperList.SelectedItem=$selection[0]}else{$ui.Controls.WallpaperList.SelectedIndex=-1}
  $ui.Controls.EmptyState.Visibility='Collapsed'
  if(-not $views.Count){$ui.Controls.EmptyState.Visibility='Visible'
  $ui.Controls.EmptyTitle.Text='壁纸库还没有内容'
  if($ui.Items.Count){$ui.Controls.EmptyTitle.Text='此分类没有壁纸'}}
  $hint=$ui.Window.FindName('EmptyHint')
  if($hint){$hint.Text='点击“导入壁纸”添加图片或视频。点击已选中的分类可显示全部。'}
  foreach($name in @('All','Image','Video')){
    if(-not $ui.Controls[($name+'Filter')]){continue}
    $ui.Controls[($name+'Filter')].BorderBrush=[Windows.Media.Brushes]::Transparent
    $ui.Controls[($name+'Filter')].SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeFilterText')
    $ui.Controls[($name+'Filter')].Background=[Windows.Media.Brushes]::Transparent
    if($ui.Filter -eq $name){
      $ui.Controls[($name+'Filter')].SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeFilterBorder')
      $ui.Controls[($name+'Filter')].SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
    }
  }
  Update-DynamicManagerNavigation
  Update-DynamicManagerFilterSlider
  Update-DynamicManagerSelection
}

function Update-DynamicManagerFilterSlider {
  param([bool]$Animate=$true)
  $ui=$script:SkinManager
  if(-not $ui.Controls.FilterThumbTransform){return}
  $ui.Controls.FilterThumb.Visibility='Visible'
  if($ui.Filter -eq 'All'){$ui.Controls.FilterThumb.Visibility='Collapsed'
  return}
  $x=0
  if($ui.Filter -eq 'Video'){$x=108}
  if($ui.FilterTarget -ne $ui.Filter -or -not $Animate){Move-DynamicSelectionThumb $ui.Controls.FilterThumbTransform X $x $Animate}
  $ui.FilterTarget=$ui.Filter
}

function Update-DynamicManagerNavigation {
  param([bool]$Animate=$true)
  $ui=$script:SkinManager
  if(-not $ui.Controls.NavThumbTransform){return}
  $engine=$ui.Source -eq 'WallpaperEngine'
  $ui.Controls.LocalNavLabel.Visibility='Visible'
  $ui.Controls.EngineNavLabel.Visibility='Visible'
  $ui.Controls.LocalNavIcon.Margin='0,0,12,0'
  $ui.Controls.EngineNavIcon.Margin='0,0,12,0'
  $ui.Controls.EngineToolbar.Visibility='Collapsed'
  $ui.Controls.EnginePanel.Visibility='Collapsed'
  $ui.Controls.ImportButton.Visibility='Visible'
  $y=0
  if($engine){
    $y=80
    $ui.Controls.LocalNavLabel.Visibility='Visible'
    $ui.Controls.EngineNavLabel.Visibility='Visible'
    $ui.Controls.LocalNavIcon.Margin='0,0,12,0'
    $ui.Controls.EngineNavIcon.Margin='0,0,12,0'
    $ui.Controls.EngineToolbar.Visibility='Visible'
    $ui.Controls.ImportButton.Visibility='Visible'
    if(@(Get-DynamicVisibleWallpapers $ui.Items All WallpaperEngine).Count -eq 0){$ui.Controls.EnginePanel.Visibility='Visible'
    $ui.Controls.EmptyState.Visibility='Collapsed'}
  }
  if($ui.NavigationTarget -ne $ui.Source -or -not $Animate){Move-DynamicSelectionThumb $ui.Controls.NavThumbTransform Y $y $Animate}
  $ui.NavigationTarget=$ui.Source
}

function Set-DynamicManagerSource {
  param([ValidateSet('Local','WallpaperEngine')][string]$Source)
  $ui=$script:SkinManager
  if($ui.Busy -or $ui.Source -eq $Source){return}
  if(-not (Test-DynamicManagerDraftSaved)){return}
  Close-DynamicCodexPreview
  $region=$ui.Window.FindName('GalleryRegion')
  $outgoing=$ui.Window.FindName('GalleryOutgoing')
  $incomingTransform=$region.RenderTransform
  $outgoingTransform=$outgoing.RenderTransform
  $ui.GalleryTransition=1+[int]$ui.GalleryTransition
  $generation=$ui.GalleryTransition
  $incomingTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$null)
  $outgoingTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$null)
  $outgoing.Visibility='Collapsed'
  $outgoing.Source=$null
  $region.IsHitTestVisible=$true
  $width=$region.ActualWidth
  $height=$region.ActualHeight
  $animate=[Windows.SystemParameters]::ClientAreaAnimation -and $width -gt 0 -and $height -gt 0
  if($animate){
    $snapshot=[Windows.Media.Imaging.RenderTargetBitmap]::new([int][Math]::Ceiling($width),[int][Math]::Ceiling($height),96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $snapshot.Render($region)
    $snapshot.Freeze()
    $outgoing.Source=$snapshot
  }
  $ui.Source=$Source
  Update-DynamicManagerList
  if(-not $animate){return}
  $direction=1
  if($Source -eq 'Local'){$direction=-1}
  $duration=[Windows.Duration]::new([timespan]::FromMilliseconds(280))
  $ease=New-Object Windows.Media.Animation.CubicEase
  $ease.EasingMode='EaseInOut'
  $enter=[Windows.Media.Animation.DoubleAnimation]::new(($direction*$width),0,$duration)
  $enter.EasingFunction=$ease
  $enter.FillBehavior='Stop'
  $leave=[Windows.Media.Animation.DoubleAnimation]::new(0,(-$direction*$width),$duration)
  $leave.EasingFunction=$ease
  $leave.FillBehavior='Stop'
  $enter.Add_Completed({
    if($ui.GalleryTransition -ne $generation){return}
    $outgoing.Visibility='Collapsed'
    $outgoing.Source=$null
    $region.IsHitTestVisible=$true
  }.GetNewClosure())
  $region.IsHitTestVisible=$false
  $outgoing.Visibility='Visible'
  $outgoingTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$leave)
  $incomingTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$enter)
}

function Set-DynamicEngineSearchState {
  param([bool]$Searching=$false,[string[]]$Roots=@())
  $ui=$script:SkinManager
  $spinner=$ui.Controls.EngineSearchSpinner
  $rotation=$ui.Controls.EngineSearchRotation
  $rotation.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty,$null)
  $spinner.Visibility=if($Searching){'Visible'}else{'Collapsed'}
  $ui.Controls.EngineFolderButton.Visibility='Collapsed'
  $ui.Controls.EngineRefreshButton.Visibility=if(@($ui.EngineRoots).Count){'Visible'}else{'Collapsed'}
  if($Searching){
    $ui.Controls.EngineSearchStatus.Text='正在查找本机壁纸…'
    if(Test-DynamicManagerMotionEnabled){
      $animation=[Windows.Media.Animation.DoubleAnimation]::new(0,360,[Windows.Duration]::new([timespan]::FromMilliseconds(900)))
      $animation.RepeatBehavior=[Windows.Media.Animation.RepeatBehavior]::Forever
      $rotation.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty,$animation)
    }
  }elseif($Roots.Count){
    $ui.EngineRoots=@($Roots)
    $ui.Controls.EngineSearchStatus.Text='已找到 '+$Roots.Count+' 个壁纸文件夹'
    $ui.Controls.EngineSearchStatus.ToolTip=($Roots -join '；')
    $ui.Controls.EngineRefreshButton.Visibility='Visible'
  }else{
    $ui.EngineRoots=@()
    $ui.Controls.EngineRefreshButton.Visibility='Collapsed'
    $ui.Controls.EngineFolderButton.Visibility='Visible'
    $ui.Controls.EngineSearchStatus.Text='未找到本机壁纸。请点击“选择壁纸目录”，选择已下载壁纸所在的文件夹。'
  }
}

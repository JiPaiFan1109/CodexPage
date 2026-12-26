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

function Get-DynamicImportExtensions {
  param([ValidateSet('Image','Video')][string]$Kind)
  if($Kind -eq 'Video'){return '.gif','.apng','.mp4','.mov','.m4v','.wmv','.avi','.mkv','.webm','.flv','.mpg','.mpeg','.ts','.m2ts','.ogv'}
  return '.png','.jpg','.jpeg','.jfif','.webp','.bmp','.tif','.tiff','.avif'
}

function Get-DynamicImportKinds {
  # Extension to kind. Looking thousands of files up here is fast, asking per file is not.
  $kinds=@{}
  foreach($kind in 'Image','Video'){foreach($extension in Get-DynamicImportExtensions $kind){$kinds[$extension]=$kind}}
  return $kinds
}

function Get-DynamicImportKind {
  param([string]$Path)
  return (Get-DynamicImportKinds)[[IO.Path]::GetExtension($Path)]
}

function Get-DynamicStudioImportFilter {
  param([ValidateSet('Image','Video','Any')][string]$Kind)
  $kinds=if($Kind -eq 'Any'){'Image','Video'}else{,$Kind}
  $label=@{Image='图片';Video='动图和视频';Any='图片和视频'}[$Kind]
  return $label+'|'+(($kinds|ForEach-Object {Get-DynamicImportExtensions $_}|ForEach-Object {'*'+$_}) -join ';')
}

function Get-DynamicImportFiles {
  # Files keep the order in which they were selected. A folder stands for the
  # pictures and videos directly inside it. The window waits for this list, and a
  # folder can hold thousands of files, so stop once the limit is passed. Hidden
  # files that Windows keeps in a folder, such as desktop.ini, are not counted.
  param([string[]]$Paths,[int]$Limit=[int]::MaxValue)
  $kinds=Get-DynamicImportKinds
  $seen=@{};$files=[Collections.Generic.List[string]]::new();$ignored=0
  foreach($path in $Paths){
    if($files.Count -gt $Limit){break}
    if(!$path){continue}
    if([IO.Directory]::Exists($path)){
      $found=[Collections.Generic.List[string]]::new()
      try{
        foreach($file in [IO.DirectoryInfo]::new($path).EnumerateFiles()){
          if($kinds.ContainsKey($file.Extension)){
            $found.Add($file.FullName)
            if($found.Count -gt $Limit){break}
          }elseif(!($file.Attributes -band [IO.FileAttributes]'Hidden,System')){$ignored++}
        }
      }catch{$ignored++}
      $found=@($found|Sort-Object {[IO.Path]::GetFileName($_)})
    }elseif($kinds.ContainsKey([IO.Path]::GetExtension($path))){$found=@($path)}
    else{$ignored++;continue}
    foreach($file in $found){
      if(!$seen.ContainsKey($file)){$seen[$file]=$true;$files.Add($file)}
    }
  }
  return [pscustomobject]@{Files=$files.ToArray();Ignored=$ignored;Exceeded=($files.Count -gt $Limit)}
}

function Test-DynamicImportReady {
  $ui=$script:SkinManager
  if(!$ui -or $ui.Busy -or $ui.UpdateClosing){return $false}
  foreach($name in 'ConfirmationOverlay','AboutOverlay','UpdateBanner'){
    if($ui.Controls[$name] -and $ui.Controls[$name].Visibility -eq 'Visible'){return $false}
  }
  return $true
}

function Start-DynamicManagerImport {
  # Every way to add wallpapers ends here: the file dialogs, dropping and pasting.
  param([string[]]$Paths,[switch]$Temporary)
  $ui=$script:SkinManager
  if(!(Test-DynamicImportReady)){
    # Something else can start while a file dialog is open. Never drop the choice silently.
    if($ui){Show-DynamicManagerToast '这次没有导入。请先完成当前操作，再重新选择文件。' Info}
    return $false
  }
  $limit=$script:DynamicImportLimit
  $selection=Get-DynamicImportFiles $Paths $limit
  if($selection.Exceeded){
    Show-DynamicManagerToast ('这次的图片和视频超过 {0} 个，没有导入。一次最多导入 {0} 个，请分批导入。' -f $limit) Info
    return $false
  }
  if(!$selection.Files.Count){
    $skipped=if($selection.Ignored){'，跳过了 {0} 个格式不支持的文件' -f $selection.Ignored}
    Show-DynamicManagerToast ('没有可以导入的图片或视频'+$skipped+'。支持 JPG、PNG、WebP、MP4、MOV、GIF 等格式。') Info
    return $false
  }
  Close-DynamicStudioMenus
  if($ui.Controls.PreviewOverlay.Visibility -eq 'Visible'){Close-DynamicCodexPreview}
  $ui.ImportIgnored=$selection.Ignored
  Start-DynamicManagerWork Import $selection.Files[0] $(if($Temporary){'temporary'}) -Files $selection.Files
  return [bool]$ui.Busy
}

function Save-DynamicPastedImage {
  # Keep the bytes a browser or a screenshot tool already encoded. A plain bitmap
  # often carries an empty alpha channel, so it is stored without transparency.
  param([Windows.IDataObject]$Data)
  $folder=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-paste-'+[guid]::NewGuid().ToString('N'))
  $path=Join-Path $folder ('粘贴的图片 '+(Get-Date -Format 'M-d HH.mm.ss')+'.png')
  $null=[IO.Directory]::CreateDirectory($folder)
  $write={param($Encoder,$Picture)
    $Encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($Picture))
    $file=[IO.File]::Create($path)
    try{$Encoder.Save($file)}finally{$file.Dispose()}
  }
  try{
    $encoded=if($Data.GetDataPresent('PNG')){$Data.GetData('PNG')}
    if($encoded -is [IO.Stream]){
      $file=[IO.File]::Create($path)
      try{$encoded.Position=0;$encoded.CopyTo($file)}finally{$file.Dispose()}
      if((Get-Item -LiteralPath $path).Length -le 10MB){return $path}
      $encoded.Position=0
      $bitmap=[Windows.Media.Imaging.BitmapFrame]::Create($encoded,'PreservePixelFormat','OnLoad')
    }else{
      $bitmap=$Data.GetData([Windows.DataFormats]::Bitmap,$true)
      if($bitmap -isnot [Windows.Media.Imaging.BitmapSource]){throw '剪贴板里没有可用的图片。'}
    }
    $opaque=[Windows.Media.Imaging.FormatConvertedBitmap]::new($bitmap,[Windows.Media.PixelFormats]::Bgr24,$null,0)
    if(!$encoded){
      & $write ([Windows.Media.Imaging.PngBitmapEncoder]::new()) $opaque
      if((Get-Item -LiteralPath $path).Length -le 10MB){return $path}
    }
    # Pictures are limited to 10 MB. A large photo fits as a high quality JPEG.
    [IO.File]::Delete($path)
    $path=[IO.Path]::ChangeExtension($path,'.jpg')
    $jpeg=[Windows.Media.Imaging.JpegBitmapEncoder]::new();$jpeg.QualityLevel=93
    & $write $jpeg $opaque
    return $path
  }catch{
    Remove-DynamicPastedFile $path
    throw
  }
}

function Remove-DynamicPastedFile {
  param([string[]]$Paths)
  foreach($path in $Paths){
    $folder=Split-Path $path -Parent
    if((Split-Path $folder -Leaf) -cmatch '\Acodexpage-paste-[0-9a-f]{32}\z' -and [IO.Directory]::Exists($folder)){
      try{[IO.Directory]::Delete($folder,$true)}catch{}
    }
  }
}

# Both the manager and a paste into the import dialog read the whole message.
function Get-DynamicImportCode {
  param([string]$Text)
  if($Text.Length -gt 65536){return}
  if($Text -cmatch '\A\s*(MC[01]\.[A-Za-z0-9_-]+)\s*\z'){return $Matches[1]}
  Get-MineCodexCloudCode $Text
}

# Use the same recognition for Ctrl+V and the two explicit import buttons.
# Never prefill an entire clipboard message, or fail to open a blank dialog.
function Get-DynamicClipboardCode {
  param([Windows.IDataObject]$Data)
  try{
    if(!$Data){$Data=[Windows.Clipboard]::GetDataObject()}
    if(!$Data -or !$Data.GetDataPresent([Windows.DataFormats]::UnicodeText)){return}
    Get-DynamicImportCode $Data.GetData([Windows.DataFormats]::UnicodeText)
  }catch{return}
}

function Invoke-DynamicManagerPaste {
  param([Windows.IDataObject]$Data)
  $ui=$script:SkinManager
  if(!(Test-DynamicImportReady)){return $false}
  if(!$Data){try{$Data=[Windows.Clipboard]::GetDataObject()}catch{$Data=$null}}
  if(!$Data){return $false}
  if($Data.GetDataPresent([Windows.DataFormats]::FileDrop)){
    return (Start-DynamicManagerImport ([string[]]$Data.GetData([Windows.DataFormats]::FileDrop)))
  }
  if(!$Data.GetDataPresent('PNG') -and !$Data.GetDataPresent([Windows.DataFormats]::Bitmap)){
    if($ui.Workspace){
      $code=Get-DynamicClipboardCode $Data
      if($code){Invoke-DynamicWorkAction Adopt -Prefill $code;return $true}
    }
    Show-DynamicManagerToast '剪贴板里没有图片、视频文件或 CodexPage 码。请先复制其中一项，再按 Ctrl+V。' Info
    return $false
  }
  try{$path=Save-DynamicPastedImage $Data}
  catch{Show-DynamicManagerToast '无法读取剪贴板里的图片，请保存成文件后再导入。' Error;return $false}
  if(Start-DynamicManagerImport $path -Temporary){return $true}
  Remove-DynamicPastedFile $path
  return $false
}

function Update-DynamicManagerLibrary {
  $ui=$script:SkinManager
  if($ui.Section -eq 'Creations'){Invoke-DynamicWorkAction Refresh;return}
  $ui.ManualSync=$true
  Start-DynamicManagerWork LibrarySync
}

function Show-DynamicStudioImport {
  param([string]$Kind)
  $ui=$script:SkinManager
  if($ui.Busy){return}
  Close-DynamicStudioMenus
  $dialog=New-Object Microsoft.Win32.OpenFileDialog
  $dialog.Title=@{Image='导入图片';Video='导入视频';Any='导入图片和视频'}[$Kind]
  $dialog.Filter=Get-DynamicStudioImportFilter $Kind
  $dialog.Multiselect=$true
  if((Show-DynamicManagerDialog $dialog -FilePicker) -and (Test-DynamicDialogReady)){
    $null=Start-DynamicManagerImport $dialog.FileNames
  }
}

function Update-DynamicImportTip {
  # Tell people that files can simply be dropped. A page with a free place shows
  # it as a card there, a full page as one line beside the filters.
  param([int]$Columns,[int]$Rows,[int]$Count,[double]$CardWidth,[double]$CardHeight)
  $ui=$script:SkinManager
  $c=$ui.Controls
  if(!$c.DropTile){return}
  # Dropped files join the wallpapers. Favourites, works and search results would
  # not show them, and an empty page explains itself.
  $useful=$Count -gt 0 -and $ui.Section -eq 'Themes' -and $ui.Source -ne 'Favorite' -and !$ui.Search
  $free=$useful -and $ui.Filter -ne 'Theme' -and $Count -lt $Columns*$Rows
  if($free){
    # The same steps as the cards: 20 px between columns, 73 px between covers.
    $c.DropTile.Width=$CardWidth
    $c.DropTile.Height=$CardHeight
    $c.DropTile.Margin=[Windows.Thickness]::new(($Count%$Columns)*($CardWidth+20),[Math]::Floor($Count/$Columns)*($CardHeight+73),0,0)
    $c.DropTileDetail.Visibility=if($CardHeight -lt 100){'Collapsed'}else{'Visible'}
  }
  $c.DropTile.Visibility=if($free){'Visible'}else{'Collapsed'}
  $c.DropTip.Visibility=if($useful -and !$free){'Visible'}else{'Collapsed'}
}

function Get-DynamicImportMessage {
  param($Outcome,[int]$Ignored)
  $done=$Outcome.Added+$Outcome.Known
  if($Outcome.Total -eq 1 -and !$Ignored){
    if($Outcome.Known){return '这张壁纸已在库中，已为你选中。'}
    return '已导入壁纸。选中后点击“应用到 Codex”即可使用。'
  }
  $parts=@()
  if($Outcome.Added){$parts+='已导入 {0} 张壁纸' -f $Outcome.Added}
  if($Outcome.Known){$parts+='{0} 张已在库中' -f $Outcome.Known}
  if(!$done){$parts+='没有导入新的壁纸'}
  if($Outcome.Skipped){$parts+='{0} 个未处理' -f $Outcome.Skipped}
  if($Ignored){$parts+='跳过了 {0} 个格式不支持的文件' -f $Ignored}
  return ($parts -join '，')+'。'
}

function Show-DynamicImportIssues {
  param($Outcome,[string]$Message)
  $lines=@($Message,'')
  foreach($issue in @($Outcome.Failed|Select-Object -First 5)){
    $name=$issue.Name
    if($name.Length -gt 40){$name=$name.Substring(0,24)+'…'+$name.Substring($name.Length-12)}
    $lines+=$name+'：'+$issue.Message
  }
  if($Outcome.Failed.Count -gt 5){$lines+='另有 {0} 个文件未能导入。' -f ($Outcome.Failed.Count-5)}
  Show-DynamicManagerConfirmation -Title ('{0} 个文件未能导入' -f $Outcome.Failed.Count) -Message ($lines -join "`n") -AcceptText '知道了' -NoticeOnly
}

function Request-DynamicStudioDownload {
  param($Card)
  $ui=$script:SkinManager
  if(!$Card -or !$Card.Item.IsCloud -or ($Card.IsRemoteTheme -and (Show-DynamicConnectingNotice)) -or !(Select-DynamicWallpaperContextTarget $Card)){return}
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
  if($item.Kind -eq 'Theme' -and $item.Error){
    Show-DynamicManagerConfirmation -Title ('移除“'+$item.Name+'”？') -Message '这件作品已损坏，或由更新版本的 CodexPage 创建。移除后不再显示，原文件会改名保留在本机。' -AcceptText '移除作品' -Action {Invoke-DynamicWorkAction Delete $item}.GetNewClosure()
  }elseif($item.Kind -eq 'Theme'){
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

function Invoke-DynamicStudioShortcut {
  # Returns whether the key was used. Editing keys stay with the search box, and
  # keys that change an item need the keyboard to be in the gallery.
  param([string]$Key,[string]$Modifiers,[bool]$Typing,[bool]$InGallery)
  $c=$script:SkinManager.Controls
  if($Modifiers -eq 'Control'){
    if($Key -eq 'F'){
      Close-DynamicStudioMenus
      [void]$c.GallerySearch.Focus();$c.GallerySearch.SelectAll()
      return $true
    }
    if($Key -eq 'V' -and !$Typing){if(!(Show-DynamicConnectingNotice)){$null=Invoke-DynamicManagerPaste};return $true}
    return $false
  }
  if($Modifiers -ne 'None'){return $false}
  if($Key -eq 'F5'){if(!(Show-DynamicConnectingNotice)){Update-DynamicManagerLibrary};return $true}
  if($Key -in 'F2','Delete' -and $InGallery -and !$Typing){
    if(Show-DynamicConnectingNotice){return $true}
    Update-DynamicManagerButtons
    $item=if($Key -eq 'F2'){$c.RenameButton}else{$c.DeleteButton}
    if($item.IsEnabled){$item.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))}
    return $true
  }
  return $false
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
    $model=$script:SkinManager
    if(!$e.Delta -or $model.PageCount -le 1){return}
    $e.Handled=$true
    if(!(Test-DynamicManagerBrowsable)){$model.PageWheel=$null;return}
    $direction=-[Math]::Sign($e.Delta)
    $distance=[Math]::Abs($e.Delta)
    # A wheel sends whole detents of 120. A touchpad sends a stream of other sizes,
    # in a quick swipe also above 120. Such a stream turns one page, until it pauses
    # or changes direction.
    $gesture=$model.PageWheel
    $gap=[long]$e.Timestamp-[long]$gesture.Time
    $same=$gesture -and $gesture.Direction -eq $direction -and $gap -ge 0 -and $gap -le 250
    if(!$same -and $distance%120 -eq 0){$model.PageWheel=$null}
    else{
      if(!$same){
        $gesture=@{Direction=$direction;Distance=0;Turned=$false}
        $model.PageWheel=$gesture
      }
      $gesture.Time=$e.Timestamp
      if($gesture.Turned){return}
      $gesture.Distance+=$distance
      if($gesture.Distance -lt 120){return}
      $gesture.Turned=$true
    }
    Move-DynamicStudioSelection $direction -Page
  })
  foreach($kind in 'All','Theme','Video','Image'){
    $c[($kind+'Filter')].Add_Click({param($sender,$e) Switch-DynamicManagerFilter ($sender.Name -replace 'Filter$','')})
  }
  # Rebuilding a page takes longer than the pause between two keys. Wait for a short rest.
  $searchTimer=[Windows.Threading.DispatcherTimer]::new()
  $searchTimer.Interval=[timespan]::FromMilliseconds(200)
  $searchTimer.Add_Tick({
    $ui=$script:SkinManager
    if(!$ui -or !(Test-DynamicManagerBrowsable)){return}
    $ui.SearchTimer.Stop()
    Update-DynamicManagerList
  })
  $ui.SearchTimer=$searchTimer
  $c.GallerySearch.Add_TextChanged({
    $ui=$script:SkinManager
    if($ui.Search -ceq $ui.Controls.GallerySearch.Text){return}
    $ui.Search=$ui.Controls.GallerySearch.Text
    $ui.PageIndex=0
    $ui.SearchTimer.Stop()
    if($ui.Search){
      $c=$ui.Controls
      $c.SearchHint.Visibility='Collapsed'
      $c.ClearSearchButton.Visibility='Visible'
      $ui.SearchTimer.Start()
    }else{Update-DynamicManagerList}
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
  $importCode={param($sender,$e)
    if($sender.IsEnabled -and (Test-DynamicImportReady)){Invoke-DynamicWorkAction Adopt -Prefill (Get-DynamicClipboardCode)}
  }
  $c.HeaderImportCodeButton.Add_Click($importCode)
  $c.ImportCodeButton.Add_Click($importCode)
  $c.DropTile.Add_Click({Show-DynamicStudioImport Any})
  # The card covers part of the list. Keep turning pages with the wheel there.
  $c.DropTile.Add_PreviewMouseWheel({param($sender,$e)
    $turn=[Windows.Input.MouseWheelEventArgs]::new($e.MouseDevice,$e.Timestamp,$e.Delta)
    $turn.RoutedEvent=[Windows.UIElement]::PreviewMouseWheelEvent
    $script:SkinManager.Controls.WallpaperList.RaiseEvent($turn)
    $e.Handled=$true
  })
  $c.NewWorkButton.Add_Click({Invoke-DynamicWorkAction New})
  $c.EditWorkButton.Add_Click({Invoke-DynamicWorkAction Edit})
  $c.ContextEditButton.Add_Click({Invoke-DynamicWorkAction Edit})
  $shareCode={param($sender,$e)
    if($sender.IsEnabled){Invoke-DynamicWorkAction Share}
  }
  $c.HeroShareButton.Add_Click($shareCode)
  $c.ContextShareButton.Add_Click($shareCode)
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
      '重新读取壁纸库'{Start-DynamicManagerWork LibraryLoad}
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
    if(!(Test-DynamicManagerBrowsable) -or $c.PreviewOverlay.Visibility -eq 'Visible'){return}
    $typing=$c.GallerySearch.IsKeyboardFocusWithin
    $inGallery=$c.WallpaperList.IsKeyboardFocusWithin -or $c.Hero.IsKeyboardFocusWithin
    if(Invoke-DynamicStudioShortcut ([string]$e.Key) ([string][Windows.Input.Keyboard]::Modifiers) $typing $inGallery){
      $e.Handled=$true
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
      if((Test-DynamicManagerBrowsable) -and $ui.VisibleItems.Count -and $ui.Controls.PreviewOverlay.Visibility -ne 'Visible'){Update-DynamicManagerList $ui.Selected.Id}
    }
  })
  Update-DynamicStudioNavigation
}

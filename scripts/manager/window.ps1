function Test-DynamicManagerMotionEnabled {
  return [Windows.SystemParameters]::ClientAreaAnimation
}

function Get-DynamicProportionalBounds {
  param([double]$Left,[double]$Top,[double]$Width,[double]$Height,[ValidateSet('TopLeft','TopRight','BottomLeft','BottomRight')][string]$Corner,[double]$DeltaX,[double]$DeltaY)
  $dx=$DeltaX
  if($Corner -like '*Left'){$dx=-$dx}
  $dy=$DeltaY
  if($Corner -like 'Top*'){$dy=-$dy}
  $change=$dx
  if([math]::Abs($dy/$Height) -gt [math]::Abs($dx/$Width)){$change=$dy*12/7}
  $newWidth=[math]::Max(900,$Width+$change)
  $newHeight=$newWidth*7/12
  if($Corner -like '*Left'){$Left+=$Width-$newWidth}
  if($Corner -like 'Top*'){$Top+=$Height-$newHeight}
  [pscustomobject]@{Left=$Left
  Top=$Top
  Width=$newWidth
  Height=$newHeight}
}

function Get-DynamicMonitorAreas {
  # Work areas of every monitor in WPF units. The manager uses one scale for all.
  # WPF turns DPI awareness on when it is first asked, which changes the numbers
  # Windows reports. Ask it first and compare the same area on both sides.
  Add-Type -AssemblyName System.Windows.Forms
  $main=[Windows.SystemParameters]::WorkArea
  $scale=[Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Width/$main.Width
  foreach($screen in [Windows.Forms.Screen]::AllScreens){
    $area=$screen.WorkingArea
    [Windows.Rect]::new($area.Left/$scale,$area.Top/$scale,$area.Width/$scale,$area.Height/$scale)
  }
}

function Select-DynamicMonitorArea {
  # The monitor showing most of these bounds. Nothing when they are off every screen.
  param([Windows.Rect]$Bounds,[Windows.Rect[]]$Areas)
  $best=$null;$most=0.0
  foreach($area in $Areas){
    $shared=[Windows.Rect]::Intersect($area,$Bounds)
    if($shared.IsEmpty){continue}
    $size=$shared.Width*$shared.Height
    if($size -gt $most){$best=$area;$most=$size}
  }
  return $best
}

function Get-DynamicWindowPlacement {
  param($Saved,[Windows.Rect[]]$Areas)
  # Reopen where the window was closed. Keep the whole title bar reachable, also
  # after a monitor was unplugged or its resolution changed.
  $place=@{}
  foreach($name in 'left','top','width'){
    $number=0.0
    if(!$Saved -or ![double]::TryParse([string]$Saved.$name,[Globalization.NumberStyles]::Float,[Globalization.CultureInfo]::InvariantCulture,[ref]$number) -or
       [double]::IsNaN($number) -or [double]::IsInfinity($number) -or [Math]::Abs($number) -gt 100000){return}
    $place[$name]=$number
  }
  $area=Select-DynamicMonitorArea ([Windows.Rect]::new($place.left,$place.top,[Math]::Max(900.0,$place.width),48)) $Areas
  if(!$area){return}
  $width=[Math]::Max(900.0,[Math]::Min($place.width,[Math]::Min($area.Width,$area.Height*12/7)))
  $height=$width*7/12
  [pscustomobject]@{
    Left=[Math]::Max($area.Left,[Math]::Min($place.left,$area.Right-$width))
    Top=[Math]::Max($area.Top,[Math]::Min($place.top,$area.Bottom-$height))
    Width=$width;Height=$height
  }
}

function Restore-DynamicWindowPlacement {
  param($Window,[string]$StateRoot)
  try{
    $file=Join-Path $StateRoot 'manager-window.json'
    if(![IO.File]::Exists($file) -or [IO.FileInfo]::new($file).Length -gt 4KB){return}
    $saved=[IO.File]::ReadAllText($file)|ConvertFrom-Json -ErrorAction Stop
    if($saved.schema -ne 1){return}
    $place=Get-DynamicWindowPlacement $saved @(Get-DynamicMonitorAreas)
    if(!$place){return}
    $Window.WindowStartupLocation='Manual'
    $Window.Width=$place.Width;$Window.Height=$place.Height
    $Window.Left=$place.Left;$Window.Top=$place.Top
  }catch{
    # The default size and place are always usable.
  }
}

function Save-DynamicWindowPlacement {
  param($Window,[string]$StateRoot)
  try{
    $place=$Window
    if($Window.Tag -and $Window.Tag.ZoomRestore){$place=$Window.Tag.ZoomRestore}
    elseif($Window.WindowState -ne 'Normal'){$place=$Window.RestoreBounds}
    $culture=[Globalization.CultureInfo]::InvariantCulture
    $record=[ordered]@{schema=1}
    foreach($name in 'Left','Top','Width'){
      $value=[double]$place.$name
      if([double]::IsNaN($value) -or [double]::IsInfinity($value)){return}
      $record[$name.ToLowerInvariant()]=[Math]::Round($value,1)
    }
    . (Join-Path $PSScriptRoot '../../engine/scripts/config-utf8.ps1')
    $file=Join-Path $StateRoot 'manager-window.json'
    if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $file}
    Write-DreamSkinUtf8FileAtomically -Path $file -Content ($record|ConvertTo-Json -Compress)
  }catch{
    # Losing this convenience must not keep the manager from closing.
  }
}

function Switch-DynamicManagerZoom {
  param($Window)
  if($Window.Tag -and $Window.Tag.ZoomRestore){
    $b=$Window.Tag.ZoomRestore
    $Window.Left=$b.Left
    $Window.Top=$b.Top
    $Window.Width=$b.Width
    $Window.Height=$b.Height
    $Window.Tag=$null
  }else{
    $Window.Tag=@{ZoomRestore=[pscustomobject]@{Left=$Window.Left
    Top=$Window.Top
    Width=$Window.Width
    Height=$Window.Height}}
    # Grow on the monitor the window is on, not always on the main one.
    $area=try{Select-DynamicMonitorArea ([Windows.Rect]::new($Window.Left,$Window.Top,$Window.Width,$Window.Height)) @(Get-DynamicMonitorAreas)}catch{}
    if(!$area){$area=[Windows.SystemParameters]::WorkArea}
    $width=[math]::Max(900,[math]::Min($area.Width-16,($area.Height-16)*12/7))
    $Window.Width=$width
    $Window.Height=$width*7/12
    $Window.Left=$area.Left+($area.Width-$Window.Width)/2
    $Window.Top=$area.Top+($area.Height-$Window.Height)/2
  }
}

function Get-DynamicDragRegion {
  param($Element)
  while($null -ne $Element){
    if($Element -is [Windows.Controls.ListBoxItem]){return [pscustomobject]@{Kind='Card'
    Card=$Element}}
    if($Element -is [Windows.Controls.Slider] -or $Element -is [Windows.Controls.Primitives.Track] -or
       ($Element -is [Windows.Controls.Primitives.RepeatButton] -and $Element.TemplatedParent -is [Windows.Controls.Slider]) -or
       $Element -is [Windows.Controls.Primitives.Thumb] -or $Element -is [Windows.Controls.Primitives.TextBoxBase] -or $Element -is [Windows.Controls.Primitives.ScrollBar]){return [pscustomobject]@{Kind='Excluded'
    Card=$null}}
    if($Element -is [Windows.Controls.Primitives.ButtonBase]){return [pscustomobject]@{Kind='Control'
    Card=$null}}
    try{$parent=[Windows.Media.VisualTreeHelper]::GetParent($Element)}catch{$parent=$null}
    if(-not $parent){$parent=[Windows.LogicalTreeHelper]::GetParent($Element)}
    $Element=$parent
  }
  [pscustomobject]@{Kind='Window'
  Card=$null}
}

function Test-DynamicLongDrag {
  param([double]$ElapsedMilliseconds,[double]$DeltaX,[double]$DeltaY)
  return ($ElapsedMilliseconds -ge 350 -and ($DeltaX*$DeltaX+$DeltaY*$DeltaY) -ge 36)
}

function Test-DynamicWindowDrag {
  param([string]$Kind,[double]$ElapsedMilliseconds,[double]$DeltaX,[double]$DeltaY)
  $distance=$DeltaX*$DeltaX+$DeltaY*$DeltaY
  if($Kind -eq 'Card'){return (Test-DynamicLongDrag $ElapsedMilliseconds $DeltaX $DeltaY)}
  if($Kind -eq 'Control'){return ($ElapsedMilliseconds -ge 180 -and $distance -ge 16)}
  return ($Kind -eq 'Window' -and $distance -ge 9)
}

function Invoke-DynamicManagerCardSwap {
  param([string]$FirstId,[string]$SecondId)
  $ui=$script:SkinManager
  if($ui.Busy -or ($ui.Sort -and $ui.Sort -ne "Default") -or $FirstId -eq $SecondId){return}
  $visible=@($ui.Controls.WallpaperList.ItemsSource|ForEach-Object {$_.Id})
  if($visible -notcontains $FirstId -or $visible -notcontains $SecondId){return}
  $library=@($ui.Items|ForEach-Object {$_.Id})
  if($library -notcontains $FirstId -or $library -notcontains $SecondId){return}
  Start-DynamicManagerWork Swap $FirstId $SecondId
}

function Open-DynamicStudioSelection {
  $ui=$script:SkinManager
  $item=$ui.Selected
  if(!(Test-DynamicManagerBrowsable) -or !$item){return}
  if(!$item.IsAvailable){
    $why=if($item.IsCloud -and $ui.CloudProgress -and $ui.CloudProgress.ContainsKey($item.Id)){'正在下载，完成后即可使用。'}
      elseif($item.IsCloud){'还没有下载。点击卡片上的下载按钮，完成后即可使用。'}
      elseif($item.Error -eq 'validation-failed'){'这件作品已损坏，或由更新版本的 CodexPage 创建，暂时无法打开。'}
      elseif($item.Kind -eq 'Theme'){'作品暂时无法读取，请按 F5 重试。'}
      else{Get-DynamicUserErrorMessage $item.Error Preview}
    Show-DynamicManagerToast $why Info
  }elseif($item.Kind -eq 'Theme' -and $item.Work){
    if(!(Show-DynamicConnectingNotice)){Invoke-DynamicWorkAction Edit $item}
  }else{Show-DynamicCodexPreview}
}

function Hide-DynamicDropHint {
  $ui=$script:SkinManager
  if(!$ui){return}
  if($ui.DropTimer){$ui.DropTimer.Stop()}
  $ui.DropFiles=$null
  if($ui.Controls.DropHint){$ui.Controls.DropHint.Visibility='Collapsed'}
}

function Update-DynamicDropHint {
  # Show whether the dragged files can be imported. Returns the matching effect.
  param([Windows.IDataObject]$Data)
  $ui=$script:SkinManager
  $c=$ui.Controls
  if($ui.DropTimer){$ui.DropTimer.Stop()}
  if($null -eq $ui.DropFiles){
    # Asking Explorer for the list again on every mouse move is slow. Folders are
    # opened only once they are dropped.
    $paths=try{[string[]]$Data.GetData([Windows.DataFormats]::FileDrop)}catch{@()}
    # Counting stops at the limit: thousands of dragged files must not hold up the pointer.
    $kinds=Get-DynamicImportKinds
    $ui.DropFiles=0
    foreach($path in $paths){
      if($ui.DropFiles -gt $script:DynamicImportLimit){break}
      if($path -and ($kinds.ContainsKey([IO.Path]::GetExtension($path)) -or [IO.Directory]::Exists($path))){$ui.DropFiles++}
    }
  }
  $ready=Test-DynamicImportReady
  $tooMany=$ui.DropFiles -gt $script:DynamicImportLimit
  $accepted=$ready -and $ui.DropFiles -gt 0 -and !$tooMany
  if(!$ready){
    $title='现在还不能导入'
    $detail=if($ui.Busy -and (Test-DynamicManagerBrowsable)){'正在连接 Codex，连接完成后再把文件拖进来。'}else{'请先完成当前操作，再把文件拖进来。'}
  }elseif($tooMany){
    $title='一次最多导入 {0} 个文件' -f $script:DynamicImportLimit
    $detail='这次拖入的文件太多，请分批拖入。'
  }elseif(!$accepted){
    $title='这些文件不能作为壁纸'
    $detail='支持 JPG、PNG、WebP、MP4、MOV、GIF 等格式。'
  }else{
    $title=if($ui.DropFiles -gt 1){'松开鼠标，导入 {0} 个项目' -f $ui.DropFiles}else{'松开鼠标即可导入'}
    $detail='图片和视频会添加到壁纸库，原文件不变。'
  }
  if($c.DropHint){
    $c.DropHintTitle.Text=$title
    $c.DropHintDetail.Text=$detail
    $c.DropHint.Visibility='Visible'
  }
  if($accepted){return [Windows.DragDropEffects]::Copy}
  return [Windows.DragDropEffects]::None
}

function Initialize-DynamicManagerDrag {
  $ui=$script:SkinManager
  $window=$ui.Window
  $list=$ui.Controls.WallpaperList
  $list.AllowDrop=$true
  # Files can be dropped anywhere on the window. Dragged cards carry their own
  # format and keep going to the list below.
  $window.AllowDrop=$true
  $dropTimer=[Windows.Threading.DispatcherTimer]::new()
  $dropTimer.Interval=[timespan]::FromMilliseconds(150)
  $dropTimer.Add_Tick({Hide-DynamicDropHint})
  $ui.DropTimer=$dropTimer
  $hover={param($sender,$e)
    if(!$e.Data.GetDataPresent([Windows.DataFormats]::FileDrop)){return}
    $e.Effects=Update-DynamicDropHint $e.Data
    $e.Handled=$true
  }
  $window.Add_PreviewDragEnter($hover)
  $window.Add_PreviewDragOver($hover)
  # Moving between two controls also leaves one of them. Hide the hint only when
  # no other control reports the drag right afterwards.
  $window.Add_PreviewDragLeave({if($script:SkinManager.DropTimer){$script:SkinManager.DropTimer.Start()}})
  $window.Add_PreviewDrop({param($sender,$e)
    if(!$e.Data.GetDataPresent([Windows.DataFormats]::FileDrop)){return}
    $ui=$script:SkinManager
    $e.Handled=$true
    $e.Effects=Update-DynamicDropHint $e.Data
    Hide-DynamicDropHint
    if($e.Effects -eq [Windows.DragDropEffects]::None){return}
    # Let Explorer finish its drag before the import starts.
    $ui.DroppedPaths=[string[]]$e.Data.GetData([Windows.DataFormats]::FileDrop)
    $null=$ui.Window.Dispatcher.BeginInvoke([Windows.Threading.DispatcherPriority]::Background,[Action]{
      $ui=$script:SkinManager
      $paths=$ui.DroppedPaths;$ui.DroppedPaths=$null
      if($paths){$null=Start-DynamicManagerImport $paths}
    })
  })
  $window.Add_PreviewMouseLeftButtonDown({param($sender,$e)
    $ui=$script:SkinManager
    $region=Get-DynamicDragRegion $e.OriginalSource
    $ui.DragGesture=$null
    $ui.SuppressPreview=$false
    if($region.Kind -eq 'Excluded' -or ($region.Kind -eq 'Card' -and !(Test-DynamicManagerBrowsable))){return}
    $point=$e.GetPosition($ui.Window)
    $ui.DragGesture=@{WasSelected=($region.Kind -eq 'Card' -and $region.Card.IsSelected)
    Region=$region
    ClickCount=$e.ClickCount
    Point=$point
    ScreenPoint=$ui.Window.PointToScreen($point)
    Left=$ui.Window.Left
    Top=$ui.Window.Top
    Moving=$false
    Watch=[Diagnostics.Stopwatch]::StartNew()}
    if($region.Kind -eq 'Window'){[Windows.Input.Mouse]::Capture($ui.Window,[Windows.Input.CaptureMode]::SubTree)|Out-Null
    $e.Handled=$true}
  })
  $window.Add_PreviewMouseMove({param($sender,$e)
    $ui=$script:SkinManager
    $gesture=$ui.DragGesture
    if(-not $gesture -or $e.LeftButton -ne 'Pressed'){return}
    $point=$e.GetPosition($ui.Window)
    if(-not $gesture.Moving -and -not(Test-DynamicWindowDrag $gesture.Region.Kind $gesture.Watch.Elapsed.TotalMilliseconds ($point.X-$gesture.Point.X) ($point.Y-$gesture.Point.Y))){return}
    $ui.SuppressPreview=$true
    $e.Handled=$true
    if($gesture.Region.Kind -in @('Window','Control')){
      $screenPoint=$ui.Window.PointToScreen($point)
      if(-not $gesture.Moving){
        # Capture cancels a pressed button and keeps movement routed to this window.
        $gesture.Moving=$true
        [Windows.Input.Mouse]::Capture($ui.Window,[Windows.Input.CaptureMode]::SubTree)|Out-Null
      }
      $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($ui.Window)
      Move-DynamicWindowFromPointer $ui.Window $gesture $screenPoint $dpi.DpiScaleX $dpi.DpiScaleY
    }else{
      $ui.DragGesture=$null
      [Windows.Input.Mouse]::Capture($null)|Out-Null
      $card=$gesture.Region.Card
      $ui.Controls.WallpaperList.SelectedItem=$card.Content
      if($ui.Busy -or $card.Content.Item.IsCloud -or $card.Content.Item.Kind -eq 'Theme' -or ($ui.Sort -and $ui.Sort -ne 'Default')){return}
      $data=New-Object Windows.DataObject
      $data.SetData('CodexWallpaperId',[string]$card.Content.Id)
      $card.Opacity=0.6
      try{[Windows.DragDrop]::DoDragDrop($card,$data,[Windows.DragDropEffects]::Move)|Out-Null}finally{$card.Opacity=1}
    }
  })
  $window.Add_PreviewMouseLeftButtonUp({param($sender,$e)
    $ui=$script:SkinManager
    if($ui.DragGesture -and ($ui.DragGesture.Moving -or $ui.DragGesture.Region.Kind -eq 'Window')){[Windows.Input.Mouse]::Capture($null)|Out-Null}
    $gesture=$ui.DragGesture
    $ui.DragGesture=$null
    if($ui.SuppressPreview){$e.Handled=$true
    $ui.SuppressPreview=$false
    return}
    $region=Get-DynamicDragRegion $e.OriginalSource
    if($region.Kind -eq 'Card' -and $gesture -and $gesture.Region.Card -eq $region.Card){$ui.Controls.WallpaperList.SelectedItem=$region.Card.Content
    if($gesture.ClickCount -eq 2){Open-DynamicStudioSelection}
    $e.Handled=$true}
  })
  $window.Add_Deactivated({if($script:SkinManager){if($script:SkinManager.DragGesture -and ($script:SkinManager.DragGesture.Moving -or $script:SkinManager.DragGesture.Region.Kind -eq 'Window')){[Windows.Input.Mouse]::Capture($null)|Out-Null}
  $script:SkinManager.DragGesture=$null}})
  $list.Add_DragOver({param($sender,$e)
    $region=Get-DynamicDragRegion $e.OriginalSource
    $e.Effects=[Windows.DragDropEffects]::None
    if(-not $script:SkinManager.Busy -and $region.Kind -eq 'Card' -and $e.Data.GetDataPresent('CodexWallpaperId')){$e.Effects=[Windows.DragDropEffects]::Move}
    $e.Handled=$true
  })
  $list.Add_Drop({param($sender,$e)
    $ui=$script:SkinManager
    $ui.SuppressPreview=$true
    $ui.DragGesture=$null
    $e.Handled=$true
    $region=Get-DynamicDragRegion $e.OriginalSource
    if($region.Kind -ne 'Card' -or -not $e.Data.GetDataPresent('CodexWallpaperId')){return}
    try{Invoke-DynamicManagerCardSwap ([string]$e.Data.GetData('CodexWallpaperId')) ([string]$region.Card.Content.Id)}catch{Show-DynamicManagerFailure $_.Exception Swap}
  })
}

function Move-DynamicWindowFromPointer {
  param($Window,$Gesture,$ScreenPoint,[double]$ScaleX,[double]$ScaleY)
  $Window.Left=$Gesture.Left+($ScreenPoint.X-$Gesture.ScreenPoint.X)/$ScaleX
  $Window.Top=$Gesture.Top+($ScreenPoint.Y-$Gesture.ScreenPoint.Y)/$ScaleY
}

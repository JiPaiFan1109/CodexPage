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
    $area=[Windows.SystemParameters]::WorkArea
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
    if($Element -is [Windows.Controls.Primitives.Thumb] -or $Element -is [Windows.Controls.Primitives.TextBoxBase] -or $Element -is [Windows.Controls.Primitives.ScrollBar]){return [pscustomobject]@{Kind='Excluded'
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
  if($ui.Busy -or !$item -or !$item.IsAvailable){return}
  if($item.Kind -eq 'Theme' -and $item.Work){
    Invoke-DynamicWorkAction Edit $item
  }else{Show-DynamicCodexPreview}
}

function Initialize-DynamicManagerDrag {
  $ui=$script:SkinManager
  $window=$ui.Window
  $list=$ui.Controls.WallpaperList
  $list.AllowDrop=$true
  $window.Add_PreviewMouseLeftButtonDown({param($sender,$e)
    $ui=$script:SkinManager
    $region=Get-DynamicDragRegion $e.OriginalSource
    $ui.DragGesture=$null
    $ui.SuppressPreview=$false
    if($region.Kind -eq 'Excluded' -or ($region.Kind -eq 'Card' -and $ui.Busy)){return}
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
      if($card.Content.Item.IsCloud -or $card.Content.Item.Kind -eq 'Theme' -or ($ui.Sort -and $ui.Sort -ne 'Default')){return}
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

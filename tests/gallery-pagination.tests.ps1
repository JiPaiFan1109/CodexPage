param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$window=New-DynamicSkinManagerWindow
$window.Width=1440;$window.Height=840
try{
  $controls=@{}
  [regex]::Matches([IO.File]::ReadAllText((Join-Path $PSScriptRoot '../scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$controls[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
  $items=@(for($i=0;$i -lt 25;$i++){[pscustomobject]@{Id=[string]$i;Name=('壁纸 '+($i+1));Kind=if($i%2){'Image'}else{'Video'};Sources=@('Local');IsAvailable=$true;Size=1024;ThumbnailPath=$null;ImportedAtUtc=[datetime]::UtcNow}})
  if($PreviewDirectory){
    $thumbs=@(Get-Item -LiteralPath (Join-Path $PSScriptRoot '../engine/assets/demo-background.png'))
    for($i=0;$i -lt $items.Count;$i++){if($thumbs.Count){$items[$i].ThumbnailPath=$thumbs[$i%$thumbs.Count].FullName};$items[$i].Name=if($items[$i].Kind -eq 'Video'){'视频壁纸 '+($i+1)}else{'图片壁纸 '+($i+1)}}
  }
  $script:SkinManager=@{Window=$window;Controls=$controls;Items=$items;Filter='All';Source='Mine';Status=@{CurrentId='0'};Busy=$false;PrepareOnly=$false}
  $surface=$window.Content
  $surface.Measure([Windows.Size]::new(1440,840));$surface.Arrange([Windows.Rect]::new(0,0,1440,840));$surface.UpdateLayout()
  $ui=$script:SkinManager
  $ui.StateRoot=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
  $ui.Section='Themes';$ui.Search='';$ui.Sort='Default'
  Initialize-DynamicStudioControls
  $controls.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  Update-DynamicManagerList
  Assert ($controls.WallpaperList.Items.Count -eq 8 -and $controls.PageLabel.Text -eq '1 / 4') 'First page incorrect'
  Assert (!$controls.PreviousPageButton.IsEnabled -and $controls.NextPageButton.IsEnabled) 'First page navigation incorrect'
  $theme=$window.Resources['ManagerThemeController']
  $theme.Apply($true,$false)
  $selected=$controls.WallpaperList.SelectedItem.Id
  $script:SkinManager.Busy=$true;Update-DynamicManagerList
  Assert (-not $controls.NextPageButton.IsEnabled) 'Loading must disable pagination'
  $list=$controls.WallpaperList
  Assert (!$list.IsEnabled -and $list.SelectedItem.Id -eq $selected) 'Busy gallery must block input and preserve selection'
  # The stock ListBox template paints its own white border even when ListBox.Background is transparent.
  $surface.UpdateLayout()
  $point=$list.TranslatePoint([Windows.Point]::new(2,195),$surface)
  $frame=[Windows.Media.Imaging.RenderTargetBitmap]::new(1440,840,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $frame.Render($surface)
  $pixel=New-Object byte[] 4
  $frame.CopyPixels([Windows.Int32Rect]::new([int]$point.X,[int]$point.Y,1,1),$pixel,4,0)
  $color=[Windows.Media.Color]::FromArgb($pixel[3],$pixel[2],$pixel[1],$pixel[0])
  Assert ($color -eq $controls.DesignSurface.Background.GradientStops[0].Color) "Disabled night gallery covered the theme surface with $color"
  $script:SkinManager.Busy=$false;Update-DynamicManagerButtons
  Assert ($list.IsEnabled -and $list.SelectedItem.Id -eq $selected) 'Completion must unlock the same selection'
  $theme.Apply($false,$false)
  Assert ($controls.NextPageButton.IsEnabled) 'Completed background work did not restore pagination'
  $click=[Windows.Controls.Button]::ClickEvent
  $controls.NextPageButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  Assert ($controls.PageLabel.Text -eq '2 / 4' -and $controls.WallpaperList.Items[0].Id -eq '8') 'Next click did not display second page'
  $controls.NextPageButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  $controls.NextPageButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  Assert ($controls.PageLabel.Text -eq '4 / 4' -and -not $controls.NextPageButton.IsEnabled) 'Next click did not reach last page'
  $script:SkinManager.Busy=$true;Update-DynamicManagerButtons
  Assert (-not $controls.PreviousPageButton.IsEnabled -and -not $controls.NextPageButton.IsEnabled) 'Work must disable both page buttons'
  $script:SkinManager.Busy=$false;Update-DynamicManagerButtons
  Assert ($controls.PreviousPageButton.IsEnabled -and -not $controls.NextPageButton.IsEnabled) 'Completion lost last-page boundary'
  1..3|ForEach-Object {$controls.PreviousPageButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))}
  Assert ($controls.PageLabel.Text -eq '1 / 4' -and -not $controls.PreviousPageButton.IsEnabled) 'Previous clicks did not return to first page'
  foreach($card in $controls.WallpaperList.Items){Assert (($card.PlayVisibility -eq 'Visible') -eq ($card.Item.Kind -eq 'Video')) 'Static wallpaper has play badge'}
  Switch-DynamicManagerFilter Image
  Assert ($script:SkinManager.Filter -eq 'Image') 'Image filter not selected'
  Assert ($controls.WallpaperList.Items.Count -gt 0 -and @($controls.WallpaperList.Items|Where-Object {$_.Item.Kind -ne 'Image'}).Count -eq 0) 'Image filter did not return only pictures'
  Assert ($controls.ImageFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.ImageFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for Image filter'
  Switch-DynamicManagerFilter Image
  Assert ($script:SkinManager.Filter -eq 'All') 'Repeated Image click did not clear filter'
  Assert ($controls.AllFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.AllFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for All filter'
  Switch-DynamicManagerFilter Video
  Assert (@($controls.WallpaperList.Items|Where-Object {$_.Item.Kind -ne 'Video'}).Count -eq 0) 'Video filter includes static wallpaper'
  Switch-DynamicManagerFilter Image
  Assert ($script:SkinManager.Filter -eq 'Image') 'Switching type failed'
  Switch-DynamicManagerFilter Video
  Switch-DynamicManagerFilter Video
  Assert ($script:SkinManager.Filter -eq 'All') 'Repeated Video click did not clear filter'
  Assert ($controls.AllFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.AllFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for All filter'
  Assert (($controls.WallpaperList.Items.Id -join ',') -eq (($items|Select-Object -First 8).Id -join ',')) 'Clearing filter changed stored order'
  Move-DynamicStudioSelection -1
  Assert ($ui.PageIndex -eq 3 -and $ui.Selected.Id -eq '24' -and !$controls.NextPageButton.IsEnabled) 'Previous item did not wrap to last page'
  Move-DynamicStudioSelection 1
  Assert ($ui.PageIndex -eq 0 -and $ui.Selected.Id -eq '0') 'Next item did not wrap'
  Switch-DynamicManagerFilter Image
  Assert ($ui.PageIndex -eq 0 -and $ui.VisibleItems.Count -eq 12) 'Filter count incorrect'
  Switch-DynamicManagerFilter Video
  Update-DynamicManagerList -SelectedId '24'
  Assert ($ui.PageIndex -eq 1 -and $controls.WallpaperList.SelectedItem.Id -eq '24') 'Imported selection not located'
  $ui.Items=@($items|Where-Object {[int]$_.Id -lt 16});Update-DynamicManagerList
  Assert ($ui.PageIndex -eq 0 -and $controls.GalleryPager.Visibility -eq 'Collapsed') 'Deletion did not clamp page'
  Set-DynamicStudioLocation Themes Favorite
  Assert (!$controls.WallpaperList.Items.Count -and $ui.PageIndex -eq 0) 'Empty collection page incorrect'
  Assert ($controls.EmptyLandscape.Visibility -eq 'Visible' -and $controls.EmptyTitle.Text -eq '还没有收藏') 'No illustration for an empty collection'
  $ui.Favorites['0']=$true
  Switch-DynamicManagerFilter Image
  Assert ($ui.FavoriteCount -eq 1 -and $controls.EmptyTitle.Text -eq '这个分类还没有内容') 'Empty filter hid an existing favorite'
  $controls.EmptyActionButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  Assert ($ui.VisibleItems.Count -eq 16 -and $controls.EmptyLandscape.Visibility -eq 'Collapsed') 'Visible selection overlaid by the empty cover'
  $ui.Favorites.Remove('0')
  $ui.Items=$items
  Set-DynamicStudioLocation Themes
  $controls.ConnectionLabel.Text='连接成功';$controls.ConnectionDetail.Text='Codex 26.1013';$controls.ConnectionBadge.Visibility='Visible'
  foreach($size in @(@(1440,840),@(1200,700),@(900,525))){
    $window.Width=$size[0];$window.Height=$size[1]
    Update-DynamicManagerList
    Assert ($ui.PageSize -eq $(if($size[0] -ge 1100){8}else{6})) 'Small windows should keep three columns'
    $surface.Measure([Windows.Size]::new($size[0],$size[1]));$surface.Arrange([Windows.Rect]::new(0,0,$size[0],$size[1]));$surface.UpdateLayout()
    $list=$controls.WallpaperList
    $last=$list.ItemContainerGenerator.ContainerFromIndex($ui.PageSize-1)
    $bounds=$last.TransformToAncestor($list).TransformBounds([Windows.Rect]::new(0,0,$last.ActualWidth,$last.ActualHeight))
    Assert ($last.ActualWidth -ge 140 -and $last.ActualHeight -gt 90) 'Cards became too small'
    Assert ([Windows.Controls.ScrollViewer]::GetVerticalScrollBarVisibility($list) -eq 'Disabled') 'Approved paginated gallery unexpectedly scrolls'
    Assert ($bounds.Bottom -le $list.ActualHeight+1) 'Bottom row clipped'
    if($PreviewDirectory){
      $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($size[0],$size[1],96,96,[Windows.Media.PixelFormats]::Pbgra32);$bitmap.Render($surface)
      $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
      $stream=[IO.File]::Create((Join-Path $PreviewDirectory ('gallery-pagination-'+$size[0]+'.png')));try{$encoder.Save($stream)}finally{$stream.Dispose()}
    }
  }
  Set-DynamicStudioLocation Creations
  Set-DynamicStudioLocation Themes Downloaded
  Set-DynamicStudioLocation Themes
  Assert ($ui.Source -eq 'Mine' -and $controls.GalleryViewport.IsHitTestVisible -and $ui.Selected.Id -eq '0') 'Rapid navigation left stale content or blocked input'
  $controls.DensityButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  $surface.UpdateLayout()
  Assert ($ui.PageSize -eq 12 -and $controls.WallpaperList.Items.Count -eq 12) 'Compact view must fit three rows at minimum size'
  $last=$list.ItemContainerGenerator.ContainerFromIndex(11)
  $bounds=$last.TransformToAncestor($list).TransformBounds([Windows.Rect]::new(0,0,$last.ActualWidth,$last.ActualHeight))
  Assert ($bounds.Bottom -le $list.ActualHeight+1 -and $bounds.Right -le $list.ActualWidth+1) 'Compact gallery clipped'
  'PASS: pagination, carousel wrap, filters, desktop and compact layout, rapid source changes'
}finally{$window.Close()}

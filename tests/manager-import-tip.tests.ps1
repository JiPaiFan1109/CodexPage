param([string]$PreviewDirectory)
# People must be told that pictures and videos can be dropped, without covering a card or appearing where dropping would not help.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$window=New-DynamicSkinManagerWindow
$window.Width=1440;$window.Height=840
$surface=$window.Content
function Layout([double]$Width=1440,[double]$Height=840){$surface.Measure([Windows.Size]::new($Width,$Height));$surface.Arrange([Windows.Rect]::new(0,0,$Width,$Height));$surface.UpdateLayout()}
function Render([string]$Name,[int]$Width=1440,[int]$Height=840){
  if(!$PreviewDirectory){return}
  $null=[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($PreviewDirectory))
  Layout $Width $Height
  $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($Width,$Height,96,96,[Windows.Media.PixelFormats]::Pbgra32);$bitmap.Render($surface)
  $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $stream=[IO.File]::Create((Join-Path $PreviewDirectory ($Name+'.png')));try{$encoder.Save($stream)}finally{$stream.Dispose()}
}
function Bounds($Element){return $Element.TransformToAncestor($window.FindName('GalleryViewport')).TransformBounds([Windows.Rect]::new(0,0,$Element.ActualWidth,$Element.ActualHeight))}
try{
  $c=@{}
  [regex]::Matches([IO.File]::ReadAllText((Join-Path $PSScriptRoot '../scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$c[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
  $thumbs=@(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot '../engine/assets/default-wallpapers') -Filter thumbnail.png -Recurse)
  $items=@(for($i=0;$i -lt 11;$i++){[pscustomobject]@{Id=[string]$i;Name=('壁纸 '+($i+1));Kind=if($i%3){'Image'}else{'Video'};Sources=@('Local');IsAvailable=$true;Size=26214400;ThumbnailPath=if($thumbs.Count){$thumbs[$i%$thumbs.Count].FullName};MediaPath=$null;ImportedAtUtc=[datetime]::UtcNow}})
  $script:SkinManager=@{Window=$window;Controls=$c;Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default';Status=@{CurrentId='0'};Busy=$false;PrepareOnly=$true;Connection=[pscustomobject]@{Available=$true;Connected=$true;Version='26.1215';Message=''}
    StateRoot=(Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N')))}
  $ui=$script:SkinManager
  $script:opened=@();function Show-DynamicStudioImport{param([string]$Kind)$script:opened+=$Kind}
  Initialize-DynamicStudioControls
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  Update-DynamicManagerConnectionBadge
  Assert ($c.DropTile.Visibility -eq 'Collapsed' -and $c.DropTip.Visibility -eq 'Collapsed') 'The tip appeared before the library was read'

  # A full page has no free place: one line beside the filters.
  Update-DynamicManagerList;Layout
  Assert ($c.DropTile.Visibility -eq 'Collapsed' -and $c.DropTip.Visibility -eq 'Visible') 'A full page must use the line beside the filters'
  $tip=Bounds $c.DropTip;$filters=Bounds $c.ImageFilter;$pager=Bounds $c.GalleryPager
  Assert ($tip.Left -ge $filters.Right -and $tip.Right -le $pager.Left) 'The line collides with the filters or the pager'
  Assert (($c.DropTip.Children|Where-Object {$_ -is [Windows.Controls.TextBlock]}).Text -match '拖') 'The line does not mention dragging'
  Render 'full-page-day'

  # The last page has a free place: a card there, exactly on the grid.
  foreach($dense in $false,$true){
    foreach($width in 1440,900){
      $window.Width=$width;$window.Height=$width*7/12;$ui.Dense=$dense
      $ui.PageIndex=0;$ui.Selected=$null;Update-DynamicManagerList '10';Layout $width ($width*7/12)
      Assert ($c.DropTile.Visibility -eq 'Visible' -and $c.DropTip.Visibility -eq 'Collapsed') "No card on a page with a free place (dense=$dense width=$width)"
      $tile=Bounds $c.DropTile;$list=Bounds $c.WallpaperList;$covers=@()
      for($i=0;$i -lt $c.WallpaperList.Items.Count;$i++){
        $card=Bounds $c.WallpaperList.ItemContainerGenerator.ContainerFromIndex($i)
        $covers+=$card
        Assert ([Windows.Rect]::Intersect($card,$tile).IsEmpty -or [Windows.Rect]::Intersect($card,$tile).Width -lt 1) "The card overlaps wallpaper $i (dense=$dense width=$width)"
      }
      Assert ($tile.Right -le $list.Right+1 -and $tile.Bottom -le $list.Bottom+1) "The card leaves the gallery (dense=$dense width=$width)"
      $columns=@($covers|Group-Object {[Math]::Round($_.Left)}|ForEach-Object {[double]$_.Name+4})
      if($covers.Count -ge 2 -and $covers.Count -lt $columns.Count){throw 'Unexpected column count'}
      $row=@($covers|Where-Object {[Math]::Abs($_.Top+4-$tile.Top) -lt 1})
      if($row.Count){Assert ([Math]::Abs($tile.Left-($row|Measure-Object Right -Maximum).Maximum-16) -lt 1.5) "The card is not in the next column (dense=$dense width=$width)"}
      $text=Bounds $c.DropTileTitle
      Assert ($text.Left -ge $tile.Left+4 -and $text.Right -le $tile.Right-4 -and $text.Bottom -le $tile.Bottom-2) "The card text is clipped (dense=$dense width=$width)"
    }
  }
  $window.Width=1440;$window.Height=840;$ui.Dense=$false;Update-DynamicManagerList '10';Layout
  Render 'last-page-day'
  $ui.Dense=$true;Update-DynamicManagerList '10';Render 'last-page-dense';$ui.Dense=$false;Update-DynamicManagerList '10';Layout

  # Clicking it, using the wheel over it, and the busy state.
  # A colour set on the card itself would win over the states of its template.
  $origin=[Windows.DependencyPropertyHelper]::GetValueSource($c.DropTile,[Windows.Controls.Control]::ForegroundProperty).BaseValueSource
  Assert ($origin -eq 'Style') "The card cannot change its colour under the pointer: $origin"
  foreach($state in 'IsMouseOver','IsPressed','IsKeyboardFocused','IsEnabled'){Assert (@($c.DropTile.Template.Triggers|Where-Object{$_.Property.Name -eq $state}).Count -eq 1) "No feedback for $state"}
  $c.DropTile.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  Assert (($script:opened -join ',') -ceq 'Any') 'The card must offer pictures and videos together'
  $wheel=[Windows.Input.MouseWheelEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,[Environment]::TickCount,120)
  $wheel.RoutedEvent=[Windows.UIElement]::PreviewMouseWheelEvent
  $c.DropTile.RaiseEvent($wheel)
  Assert ($ui.PageIndex -eq 0) 'The wheel stopped working over the card'
  Update-DynamicManagerList '10';$ui.Busy=$true;Update-DynamicManagerButtons
  Assert (!$c.DropTile.IsEnabled) 'The card stayed active while something else runs'
  $ui.Busy=$false;Update-DynamicManagerButtons
  Assert ($c.DropTile.IsEnabled) 'The card did not recover'

  # Dropping would not show anything here, or the page explains itself.
  foreach($case in @(@{Name='works';Section='Creations'},@{Name='favourites';Source='Favorite'},@{Name='search';Search='壁纸'},@{Name='empty';Empty=$true})){
    $ui.Section='Themes';$ui.Source='Mine';$ui.Search='';$ui.Filter='All';$ui.Items=$items;$ui.Favorites=@{'0'=$true}
    foreach($key in 'Section','Source','Search'){if($case[$key]){$ui[$key]=$case[$key]}}
    if($case.Empty){$ui.Items=@()}
    $ui.PageIndex=0;$ui.Selected=$null;Update-DynamicManagerList
    Assert ($c.DropTile.Visibility -eq 'Collapsed' -and $c.DropTip.Visibility -eq 'Collapsed') ('The tip does not belong in: '+$case.Name)
  }
  Assert ($c.EmptyState.Visibility -eq 'Visible' -and $c.EmptyHint.Text -match '拖进窗口' -and $c.EmptyActionButton.Content -eq '导入') 'An empty library must explain dropping'
  Render 'empty-day'
  $ui.Filter='Image';Update-DynamicManagerList;Assert ($c.EmptyHint.Text -match '拖进窗口') 'An empty picture filter must explain dropping'
  $ui.Filter='Theme';Update-DynamicManagerList;Assert ($c.EmptyHint.Text -notmatch '拖') 'Pictures do not become themes'
  $ui.Filter='All';$ui.Items=$items;Update-DynamicManagerList

  # The import menu mentions it, and the combined file filter covers both kinds.
  Switch-DynamicStudioMenu Import;Layout
  Assert ($c.ImportPanel.Visibility -eq 'Visible' -and $c.ImportDropNote.Text -match '拖' -and $c.ImportDropNote.ActualHeight -gt 0) 'The import menu does not mention dropping'
  $panel=$c.ImportPanel.TranslatePoint([Windows.Point]::new(0,$c.ImportPanel.ActualHeight),$surface).Y
  Assert ($panel -lt 840) 'The import menu leaves the window'
  $filter=Get-DynamicStudioImportFilter Any
  Assert ($filter -match '^图片和视频\|' -and $filter -match '\*\.png' -and $filter -match '\*\.mp4') 'The combined filter is incomplete'
  Render 'import-menu-day'
  Close-DynamicStudioMenus

  # Collections are visibly one level below MineCodex, in both columns of the rail.
  $rail=$window.FindName('StudioNavigation')
  $left=@{};foreach($name in 'Mine','Favorite','Downloaded'){$left[$name]=$c[($name+'NavButton')].TranslatePoint([Windows.Point]::new(0,0),$surface).X}
  Assert ($left.Favorite -ge $left.Mine+30 -and [Math]::Abs($left.Favorite-$left.Downloaded) -lt .5) 'Collections are not indented below MineCodex'
  foreach($name in 'Mine','Favorite','Downloaded'){$button=$c[($name+'NavButton')];Assert ($button.TranslatePoint([Windows.Point]::new($button.ActualWidth,0),$surface).X -le 221) 'A navigation entry leaves the rail'}
  $ui.FavoriteCount=128;$ui.DownloadedCount=128;Update-DynamicStudioNavigation;Layout
  foreach($name in 'Favorite','Downloaded'){
    $label=$c[($name+'Count')].Parent.Children|Where-Object {$_ -is [Windows.Controls.StackPanel]}
    Assert ($label.TranslatePoint([Windows.Point]::new($label.ActualWidth,0),$surface).X -le $c[($name+'Count')].TranslatePoint([Windows.Point]::new(0,0),$surface).X-4) 'A three digit count touches the label'
  }
  if($PreviewDirectory){
    $theme=$window.Resources['ManagerThemeController'];$theme.Apply($true,$false)
    $ui.Source='Downloaded';Update-DynamicManagerList '10';Render 'last-page-night'
    $ui.Source='Mine';$ui.PageIndex=0;$ui.Selected=$null;Update-DynamicManagerList;Render 'full-page-night'
    Render 'full-page-night-900' 900 525
  }
  'PASS drop tips in the grid, beside the filters, in the import menu and on empty pages; collections indented below MineCodex'
}finally{$window.Close()}

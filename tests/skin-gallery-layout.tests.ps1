$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$window=New-DynamicSkinManagerWindow
try{
  Assert ($null -eq $window.FindName('EngineImportButton')) 'Retired module still present'

  foreach($size in @(@(1440,840),@(900,525))){
    $window.Width=$size[0];$window.Height=$size[1]
    $window.Content.Measure([Windows.Size]::new($size[0],$size[1]));$window.Content.Arrange([Windows.Rect]::new(0,0,$size[0],$size[1]));$window.Content.UpdateLayout()
    foreach($name in @('ImportButton','ApplyButton','MineNavButton','FavoriteNavButton','DownloadedNavButton','Hero','ThemesTab','CreationsTab','OpenButton','NewWorkButton','GallerySearch','SortButton','DensityButton','WallpaperList')){
      $control=$window.FindName($name);$bounds=$control.TransformToAncestor($window.Content).TransformBounds([Windows.Rect]::new(0,0,$control.ActualWidth,$control.ActualHeight));$position=$bounds.TopLeft
      Assert ($control.ActualWidth -gt 0 -and $position.X -ge 0 -and $position.X+$bounds.Width -le $window.Content.ActualWidth+1) "Clipped horizontal action: $name"
      Assert ($position.Y -ge 0 -and $position.Y+$bounds.Height -le $window.Content.ActualHeight+1) "Clipped vertical action: $name"
    }
    foreach($hide in 'Visible','Collapsed'){
      $window.FindName('DownloadedNavButton').Visibility=$hide
      $window.Content.UpdateLayout()
      $nav=$window.FindName('StudioNavigation')
      $y=$nav.TranslatePoint([Windows.Point]::new(0,$nav.ActualHeight/2),$window.Content).Y
      Assert ([math]::Abs($y-$size[1]/2) -lt 1) 'Navigation group not centered'
      $navBottom=$nav.TranslatePoint([Windows.Point]::new(0,$nav.ActualHeight),$window.Content).Y
      $first=$window.FindName('MineNavButton')
      $last=$window.FindName('FavoriteNavButton')
      $top=$first.TranslatePoint([Windows.Point]::new(0,0),$window.Content).Y
      $end=$last.TranslatePoint([Windows.Point]::new(0,$last.ActualHeight),$window.Content).Y
      Assert ([math]::Abs(($top+$end)/2-$size[1]/2) -lt 1) 'MineCodex and favorites moved when switching tabs'
      if($hide -eq 'Visible'){
        $aux=$window.FindName('DownloadedNavButton')
        Assert ($aux.TranslatePoint([Windows.Point]::new(0,0),$window.Content).Y -ge $end) 'Downloaded overlaps favorites'
        $navBottom=$aux.TranslatePoint([Windows.Point]::new(0,$aux.ActualHeight),$window.Content).Y
      }
      $bottom=$window.FindName('ConnectionArea').TranslatePoint([Windows.Point]::new(0,0),$window.Content).Y
      Assert ($navBottom -lt $bottom -and $window.FindName('OpenButton').ActualWidth -eq 82 -and $window.FindName('OpenButton').ActualHeight -eq 78) 'Connection card moved or resized'
    }
    $window.FindName('DownloadedNavButton').Visibility='Visible'
    Assert ($window.FindName('PreviewOverlay').Visibility -eq 'Collapsed') 'Preview obscures library before a click'
  }
  'PASS: gallery and navigation fit desktop and compact windows; preview starts closed'
}finally{$window.Close()}

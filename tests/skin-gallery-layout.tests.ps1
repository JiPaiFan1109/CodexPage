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
  $c=$window.Resources['ManagerControls']
  $c.HeroShareButton.Visibility='Visible'
  $c.HeroTitle.Text='星夜'+('远方的灯塔和夜航的帆船'*5)
  $c.ImportPanel.Visibility='Visible'
  $entries=$c.ImportPanel.Child.Children
  Assert ($entries.Count -eq 3 -and $entries[0] -eq $c.ImportImageButton -and $entries[1] -eq $c.ImportVideoButton -and
    $entries[2] -is [Windows.Controls.Border] -and $entries[2].IsAncestorOf($c.ImportDropNote)) 'Import must start with image and video, followed only by the drop hint'
  Assert ($c.ImportButton.ToolTip -notmatch 'CodexPage' -and $c.HeaderImportCodeButton.Content -ceq '导入 CodexPage 码') 'Keep code import on the title bar only'
  function TicketBounds($element){
    $element.TransformToAncestor($window.Content).TransformBounds([Windows.Rect]::new(0,0,$element.ActualWidth,$element.ActualHeight))
  }
  function Get-TicketLabels($button){
    $slot=$button.Template.FindName('ButtonContent',$button)
    [Windows.Media.VisualTreeHelper]::GetChild($slot,0)
  }
  function Assert-TicketText($button){
    $paper=$button.Template.FindName('TicketPaper',$button)
    $stub=$button.Template.FindName('TicketStub',$button)
    foreach($label in Get-TicketLabels $button){
      Assert ($label -is [Windows.Controls.TextBlock] -and $label.TextTrimming -eq 'None' -and
        [Windows.Media.VisualTreeHelper]::GetDpi($label).PixelsPerDip -eq $dpi) ('Unexpected label or DPI: '+$button.Name)
      # WPF clips a constrained NoWrap label at the label or a parent, even if ActualWidth is unchanged.
      for($node=$label;$node -ne $paper;$node=[Windows.Media.VisualTreeHelper]::GetParent($node)){
        Assert ($node -is [Windows.FrameworkElement] -and
          ![Windows.Controls.Primitives.LayoutInformation]::GetLayoutClip($node)) ("Layout clip on "+$button.Name+" at "+$dpi+"x")
      }
      $ink=[Windows.Media.VisualTreeHelper]::GetDrawing($label).Bounds
      $bounds=$label.TransformToAncestor($paper).TransformBounds($ink)
      $dots=$button.Template.FindName('Pixels',$button)
      $left=$stub.TransformToAncestor($paper).TransformBounds([Windows.Rect]::new($stub.RenderSize)).Right
      $right=$dots.TransformToAncestor($paper).TransformBounds([Windows.Rect]::new($dots.RenderSize)).Left
      Assert (!$ink.IsEmpty -and $bounds.Left -gt $left -and $bounds.Right -lt $right -and
        $bounds.Top -ge 0 -and $bounds.Bottom -le $paper.ActualHeight) ('Clipped glyphs: '+$button.Name)
    }
  }
  $tickets=$c.HeaderImportCodeButton,$c.HeroShareButton
  $window.Content.UpdateLayout()
  foreach($dpi in 1.0,1.25,1.5,2.0){
    [Windows.Media.VisualTreeHelper]::SetRootDpi($window.Content,[Windows.DpiScale]::new($dpi,$dpi))
    # SetRootDpi on this detached tree keeps Display-mode text measured at the previous DPI.
    # Remeasure the actual labels, then let the full tree arrange them with the real constraints.
    foreach($button in $tickets){
      foreach($label in Get-TicketLabels $button){
        $label.InvalidateMeasure()
        $label.InvalidateVisual()
        $label.Measure([Windows.Size]::new([double]::PositiveInfinity,[double]::PositiveInfinity))
      }
    }
    foreach($size in @(@(900,525),@(1200,700),@(1440,840))){
      $window.Width=$size[0];$window.Height=$size[1]
      $window.Content.Measure([Windows.Size]::new($size[0],$size[1]))
      $window.Content.Arrange([Windows.Rect]::new(0,0,$size[0],$size[1]));$window.Content.UpdateLayout()
      $header=TicketBounds $c.HeaderImportCodeButton;$import=TicketBounds $c.ImportButton
      Assert ((TicketBounds $c.CreationsTab).Right -lt (TicketBounds $c.ThemeToggle).Left -and
        (TicketBounds $c.ThemeToggle).Right -lt $header.Left -and $header.Right -lt $import.Left -and
        $c.HeaderImportCodeButton.ActualHeight -eq 42 -and [math]::Abs(($header.Top+$header.Bottom-$import.Top-$import.Bottom)/2) -lt 0.5) 'Ticket order or baseline'
      $share=TicketBounds $c.HeroShareButton;$hero=TicketBounds $c.Hero;$nav=TicketBounds $c.HeroNavigation
      Assert ([math]::Abs($share.Right-$nav.Right) -lt 0.1 -and [math]::Abs(($share.Top-$hero.Top)-($hero.Bottom-$nav.Bottom)) -lt 0.1 -and
        $share.Right -lt $hero.Right -and $share.Bottom -lt $nav.Top -and (TicketBounds $c.HeroTitle).Right -lt $share.Left -and
        $c.HeroTitle.TextTrimming -eq 'CharacterEllipsis' -and $c.HeroTitle.ToolTip -ceq $c.HeroTitle.Text) 'Share overlaps the title or misses navigation inset'
      $panel=TicketBounds $c.ImportPanel;$image=TicketBounds $c.ImportImageButton;$video=TicketBounds $c.ImportVideoButton
      $hint=TicketBounds $c.ImportDropNote
      Assert ($panel.Bottom -lt $size[1] -and $panel.Top -gt $import.Bottom -and $image.Top -gt $panel.Top -and
        $image.Left -gt $panel.Left -and $image.Right -lt $panel.Right -and $image.Bottom -le $video.Top+0.01 -and
        $video.Bottom -lt $hint.Top -and $hint.Bottom -lt $panel.Bottom) 'Menu order or clipping'
      foreach($button in $tickets){Assert-TicketText $button}
    }
  }
  'PASS: gallery and navigation fit desktop and compact windows; preview starts closed'
}finally{$window.Close()}

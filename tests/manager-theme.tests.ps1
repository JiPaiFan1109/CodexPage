param([string]$PreviewDirectory,[switch]$ReducedMotionFixture,[string]$DocumentationDirectory)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
. (Join-Path $PSScriptRoot '../prototypes/minecodex-host/workspace-view.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
function ColorHex([Windows.Media.Color]$color){return ('#{0:X2}{1:X2}{2:X2}{3:X2}' -f $color.A,$color.R,$color.G,$color.B)}
function Assert-ConnectionFallbackContrast($window,[string]$mode){
 # The icon can be missing or unreadable. Its fallback stays on a light tile in both themes.
 $fg=$window.FindName('CodexIconFallback').Foreground.Color
 $bg=$window.FindName('OpenButton').Background.Color
 # WPF ScRGB channels are linear, so no second gamma conversion is needed.
 $text=0.2126*$fg.ScR+0.7152*$fg.ScG+0.0722*$fg.ScB
 $tile=0.2126*$bg.ScR+0.7152*$bg.ScG+0.0722*$bg.ScB
 $ratio=([Math]::Max($text,$tile)+0.05)/([Math]::Min($text,$tile)+0.05)
 $result=('{0} connection fallback {1} on {2} contrast {3:F2}' -f $mode,(ColorHex $fg),(ColorHex $bg),$ratio)
 Assert ($fg.A -eq 255 -and $bg.A -eq 255 -and $ratio -ge 4.5) $result
 Write-Output ('PASS '+$result)
}
function Pump([int]$ms=50){
 $frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms)
 $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)
}
function Settle($condition,[string]$stage){
 for($i=0;$i -lt 40;$i++){if(& $condition){return};Pump}
 $diagnosticWindow=if($window){$window}else{$reopened}
 $background=if($diagnosticWindow){ColorHex $diagnosticWindow.FindName('DesignSurface').Background.GradientStops[0].Color}else{'unavailable'}
 throw ('Timed out waiting for '+$stage+'; thumb='+$theme.ThumbX+'; duration='+$theme.LastDuration+'; background='+$background+'; saved='+(Read-DynamicManagerTheme $state))
}
function Render($window,$name,$width=1440,$height=840,$visual=$null,$directory=$PreviewDirectory){
 if(-not $directory){return}
 $window.UpdateLayout();$drawing=[Windows.Media.DrawingVisual]::new();$context=$drawing.RenderOpen()
 if(!$visual){$visual=$window.FindName('DesignSurface')}
 $brush=[Windows.Media.VisualBrush]::new($visual);$brush.Stretch='Fill';$brush.AutoLayoutContent=$false
 $brush.ViewboxUnits='Absolute';$brush.Viewbox=[Windows.Rect]::new(0,0,$visual.ActualWidth,$visual.ActualHeight)
 $context.DrawRectangle($brush,$null,[Windows.Rect]::new(0,0,$width,$height));$context.Close()
 $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($width,$height,96,96,[Windows.Media.PixelFormats]::Pbgra32);$bitmap.Render($drawing)
 $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
 $stream=[IO.File]::Create((Join-Path $directory ($name+'.png')));try{$encoder.Save($stream)}finally{$stream.Dispose()}
}
function Assert-TicketColors($button,$paper,$stub,$ink){
 $face=$button.Template.FindName('TicketPaper',$button)
 $tab=$button.Template.FindName('TicketStub',$button)
 $arrow=$button.Template.FindName('TicketArrow',$button)
 $direction=$button.Template.FindName('Direction',$button)
 $mini=$button.Tag -eq 'Mini'
 $menu=$button.Tag -eq 'Menu'
 $cover=$button.Tag -eq 'Cover'
 $sign=if($mini -or $button.Name -in 'HeroShareButton','ConfirmShareCodeButton'){-1}else{1}
 $matrix=$direction.RenderTransform.Value
 Assert ([math]::Abs($matrix.M11-1) -lt 0.001 -and [math]::Abs($matrix.M22-$sign) -lt 0.001) ('Wrong arrow: '+$button.Name)
 $dots=$button.Template.FindName('Pixels',$button)
 $stars=$button.Template.FindName('Stars',$button)
 $shadow=$button.Template.FindName('CodeShadow',$button)
 $checks=[Collections.ArrayList]::new()
 if($cover -or $menu -or $mini){
   Assert ($tab.Background -is [Windows.Media.LinearGradientBrush] -and $tab.Background.GradientStops.Count -eq 3 -and
     (ColorHex $arrow.Stroke.Color) -eq '#FFFFFFFF') 'Missing blue arrow medallion'
   foreach($stop in $tab.Background.GradientStops){[void]$checks.Add(@($arrow.Stroke.Color,$stop.Color,3.0))}
 }else{
   Assert ((ColorHex $tab.Background.Color) -eq $stub) ('Missing light arrow medallion: '+$button.Name)
   [void]$checks.Add(@($arrow.Stroke.Color,$tab.Background.Color,3.0))
 }
 if($mini){
   Assert ($face.ActualWidth -eq 18 -and $face.ActualHeight -eq 18 -and $tab.ActualWidth -eq 18 -and
     $dots.Visibility -eq 'Collapsed' -and $stars.Visibility -eq 'Collapsed' -and $shadow.Visibility -eq 'Collapsed') 'Context icon proportions'
 }else{
   Assert ($dots.OpacityMask -and $stars.OpacityMask -and $dots.ActualWidth -eq 18 -and
     $tab.ActualWidth -eq $tab.ActualHeight -and $tab.ActualWidth -ge 30 -and $button.ActualHeight -ge 42) ('Incomplete code face: '+$button.Name)
   Assert (($shadow.Visibility -eq 'Collapsed') -eq $menu) 'Menu should not cast a second shadow'
   if($menu){
     $paper=ColorHex $window.Resources['TicketMenu'].Color
     $ink=ColorHex $window.Resources['TicketMenuInk'].Color
     [void]$checks.Add(@($button.Content.Children[1].Foreground.Color,$face.Background.Color,4.5))
   }
   Assert ((ColorHex $face.Background.Color) -eq $paper -and (ColorHex $button.Foreground.Color) -eq $ink) ('Code colors: '+$button.Name+' '+(ColorHex $face.Background.Color)+' '+(ColorHex $button.Foreground.Color))
   [void]$checks.Add(@($button.Foreground.Color,$face.Background.Color,4.5))
 }
 foreach($pair in $checks){
   $a=$pair[0];$b=$pair[1]
   $l1=0.2126*$a.ScR+0.7152*$a.ScG+0.0722*$a.ScB
   $l2=0.2126*$b.ScR+0.7152*$b.ScG+0.0722*$b.ScB
   $ratio=([Math]::Max($l1,$l2)+0.05)/([Math]::Min($l1,$l2)+0.05)
   Assert ($ratio -ge $pair[2]) ('Contrast '+$button.Name+' '+$ratio)
 }
}
function Test-TicketDialog($dialog,$ok,$caption,$name,$colors){
 Assert ($window.Icon -and $dialog.Icon -eq $window.Icon) ('Wrong icon in the title bar: '+$name)
 # Layout the actual title, rounded frame, scrollable content and footer off-screen.
 $panel=$dialog.Content
 Assert ($dialog.Template -eq $window.Resources['CodeDialogChrome']) 'Missing code window frame'
 [void]$dialog.ApplyTemplate()
 $frame=[Windows.Media.VisualTreeHelper]::GetChild($dialog,0)
 $width=$dialog.Width
 $frame.Measure([Windows.Size]::new($width,[double]::PositiveInfinity))
 $height=[math]::Ceiling($frame.DesiredSize.Height)
 $frame.Arrange([Windows.Rect]::new(0,0,$width,$height))
 $frame.UpdateLayout()
 $bounds=$ok.TransformToAncestor($frame).TransformBounds([Windows.Rect]::new($ok.RenderSize))
 Assert ($bounds.Right -le $frame.ActualWidth-$panel.Margin.Right -and $bounds.Bottom -le $frame.ActualHeight-$panel.Margin.Bottom -and
   $bounds.Left -gt $panel.Margin.Left -and $bounds.Height -eq 42) ('Cropped confirmation: '+$name)
 Assert-TicketColors $ok @colors
 Assert ($ok.IsDefault -and $ok.IsEnabled -and $ok.ToolTip -and $ok.Content -ceq $caption -and
   [Windows.Automation.AutomationProperties]::GetName($ok) -ceq $caption) ('Missing confirmation: '+$name)
 Render $window $name $width $height $frame
}
function Initialize-TicketScene {
 $c=$window.Resources['ManagerControls']
 $keys='bit','gallery-tengen','fortune','term','gallery-giyu','gallery-shinobu','gallery-rengoku','gallery-mitsuri',
   'gallery-muichiro','gallery-obanai','gallery-sanemi','gallery-gyomei'
 $names='暮色星河','星夜花火','银杏与风','远方电台','蓝色潮汐','紫藤花开','日落时分','春日回声','清晨薄雾','河畔月色','风过山林','群山暮雪'
 $sizes=3.3MB,3.1MB,344KB,554KB,2.9MB,2.6MB,2.7MB,3.4MB,2.3MB,2.8MB,3.2MB,2.1MB
 $previews=Join-Path $state 'previews'
 if($DocumentationDirectory -or $PreviewDirectory){
   # Reuse the release's original landscape generator. Never fall back to the like-named source JPEGs.
   [void][IO.Directory]::CreateDirectory($previews)
   $art=Join-Path $PSScriptRoot '../scripts/theme-cover-art.mjs'
   $illustrations=@($keys|Where-Object {$_ -notin 'fortune','term'})
   $draw="import {writeFileSync} from 'node:fs';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
     const [source,folder,...keys]=process.argv.slice(1);
     const {renderCover}=await import(pathToFileURL(source).href);
     for(const key of keys)writeFileSync(join(folder,key+'.png'),renderCover(key));"
   & node --input-type=module -e $draw $art $previews @illustrations
   Assert ($LASTEXITCODE -eq 0) 'Could not render the bundled landscape illustrations'
 }
 $works=@(for($i=0;$i -lt $keys.Count;$i++){
   $key=$keys[$i]
   $path=if($key -in 'fortune','term'){Join-Path $PSScriptRoot ("../engine/minecodex/previews/"+$key+'.jpg')}
     elseif($DocumentationDirectory -or $PreviewDirectory){Join-Path $previews ($key+'.png')}
     else{Join-Path $PSScriptRoot '../engine/minecodex/previews/term.jpg'}
   Assert ([IO.File]::Exists($path)) ("Missing demo cover: "+$key)
   $id=('{0:x32}' -f ($i+1))
   [pscustomobject]@{Id='work:'+$id;Name=$names[$i];Kind='Theme';Work=@{Id=$id};PresetKey=$key
     IsAvailable=$false;IsCloud=$true;Size=$sizes[$i];ImportedAtUtc=[datetime]::UtcNow.AddMinutes(-8-39*$i);ThumbnailPath=$path}
 })
 $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$state;Section='Themes';Source='Mine';Filter='Theme';Sort='Default'
   Status=@{};Favorites=@{};Workspace=@{State=@{}};WorkItems=$works;Connection=@{Available=$true};PrepareOnly=$true}
 $c.WallpaperList.IsHitTestVisible=$true
 $window.Width=1440;$window.Height=840
 # Keep the demo free of third-party logos, accounts and local installation details.
 $window.FindName('CodexIcon').Visibility='Collapsed'
 $window.FindName('CodexIconFallback').Visibility='Visible'
 $window.FindName('MineIcon').Source=[Windows.Media.DrawingImage]::new([Windows.Media.GeometryDrawing]::new($window.Resources['StudioActive'],$null,$window.Resources['GlyphLayer']))
 $c.ConnectionLabel.Text='演示模式'
 $c.ConnectionDetail.Text='CodexPage 4.4.0'
 if($DocumentationDirectory){
   Update-DynamicManagerList $works[0].Id
   $window.UpdateLayout()
   Assert ($c.DownloadButton.Visibility -eq 'Visible' -and $c.HeroShareButton.Visibility -eq 'Collapsed' -and
     $c.HeroTitle.Text -ceq '暮色星河' -and $c.HeroImage.Source -and $c.PageLabel.Text -eq '1 / 2') 'Library demo selection'
   Render $window 'library-4.4' -directory $DocumentationDirectory
 }
 Reset-DynamicStudioLocation Creations
 $works=@($works|Select-Object -First 8)
 foreach($work in $works){$work.IsAvailable=$true;$work.IsCloud=$false}
 $works[4].Size=2680000
 $script:SkinManager.WorkItems=$works
 $script:SkinManager.Favorites[$works[2].Id]=$true
 Update-DynamicManagerList $works[4].Id
 $window.UpdateLayout()
 Assert ($c.HeroShareButton.IsVisible -and $c.HeroShareButton.IsEnabled -and $c.HeroImage.Source -and $c.HeroTitle.Text -ceq '蓝色潮汐' -and $c.GalleryCount.Text -eq '8') 'Missing local project preview'
}
function Test-TicketScene([string]$mode){
 $c=$window.Resources['ManagerControls']
 $colors=if($mode -eq 'night'){'#FF3346D9','#FFF8FBFF','#FFFFFFFF'}else{'#FF3145D1','#FFF8FBFF','#FFFFFFFF'}
 $window.UpdateLayout()
 Assert-TicketColors $c.HeaderImportCodeButton @colors
 foreach($ticket in $c.HeaderImportCodeButton,$c.HeroShareButton){
   $root=$ticket.Template.FindName('ActionRoot',$ticket)
   $group=[Windows.VisualStateManager]::GetVisualStateGroups($root)[0]
   $duration=if(Test-DynamicManagerMotionEnabled){150}else{0}
   Assert ($group.Transitions[0].GeneratedDuration.TimeSpan.TotalMilliseconds -eq $duration -and
     $group.Transitions[2].GeneratedDuration.TimeSpan.TotalMilliseconds -eq 0) 'Ticket ignores motion preference'
   $hover=@($group.States|Where-Object Name -eq 'MouseOver')[0].Storyboard.Children
   Assert ($hover[0].To -eq 1.4 -and $hover[1].To -gt 0 -and $hover[1].To -lt 0.1 -and $hover[2].To -eq 1) 'Missing arrow or rim feedback'
   $focus=$ticket.Template.FindName('TicketFocus',$ticket)
   Assert ($focus.CornerRadius.TopLeft -gt $ticket.ActualHeight/2 -and $focus.Margin.Left -lt 0 -and !$focus.IsHitTestVisible) 'Focus must follow the full pill'
 }
 Assert-TicketColors $c.HeroShareButton '#FFFFFFFF' $null '#FF192E69'
 Render $window "ticket-creations-$mode"
 if($mode -eq 'night'){Render $window 'creations-4.4' -directory $DocumentationDirectory}
 Switch-DynamicStudioMenu Import
 $c.ImportPanel.BeginAnimation([Windows.UIElement]::OpacityProperty,$null)
 $window.UpdateLayout()
 Assert-TicketColors $c.ImportCodeButton @colors
 Render $window "ticket-menu-$mode"
 if($mode -eq 'day'){Render $window 'import-4.4' -directory $DocumentationDirectory}
 Close-DynamicStudioMenus
 # Measure the real menu without opening a system popup on the user's monitor.
 $menu=$c.WallpaperList.ContextMenu
 $menu.Resources=$window.Resources
 $menu.Visibility='Visible'
 $menu.Measure([Windows.Size]::new(480,780))
 $menu.Arrange([Windows.Rect]::new([Windows.Point]::new(0,0),$menu.DesiredSize))
 $menu.UpdateLayout()
 Assert-TicketColors $c.ContextShareButton.Icon @colors
 $centers=foreach($item in $c.ContextEditButton,$c.ContextShareButton){
   $icon=$item.Icon
   $icon.TranslatePoint([Windows.Point]::new($icon.ActualWidth/2,$icon.ActualHeight/2),$item)
 }
 Assert (($centers[0]-$centers[1]).Length -le 0.5) 'Share icon not centered with edit icon'
 Assert ($c.ContextShareButton.Header -ceq '分享 CodexPage 码' -and $c.ContextShareButton.Foreground.Color -eq $window.Resources['ThemeBrush70'].Color) 'Share menu label or foreground'
 Render $window "ticket-context-$mode" $menu.ActualWidth $menu.ActualHeight $menu
 $dialog=New-DynamicWorkDialog Adopt $null 'CP-7K2QX9M4ABCDEF'
 try{
   Test-TicketDialog $dialog $dialog.Content.Children[3].Children[1] '导入 CodexPage 码' "ticket-dialog-$mode" $colors
 }finally{$dialog.Close()}
 $dialog=New-MineCodexShareDialog -Owner $window -Cover $c.WallpaperList.SelectedItem.ThumbnailImage -Name '蓝色潮汐' -Author '' -MissingAssets @() -Cloud ([pscustomobject]@{available=$true;hasKey=$true;bytes=2680000;files=2})
 try{
   Test-TicketDialog $dialog $dialog.Tag.Copy '上传并复制 CodexPage 码' "ticket-share-$mode" $colors
 }finally{$dialog.Close()}
 if($mode -eq 'day' -and $PreviewDirectory){
   $works=$script:SkinManager.WorkItems
   Update-DynamicManagerList $works[2].Id
   Assert ($c.HeroImage.Source -and $c.HeroTitle.Text -ceq '银杏与风') 'Missing light cover'
   Render $window 'ticket-light'
   $works[0].Name='星夜与海岸'+('远方的灯塔和夜航的帆船'*5)
   foreach($width in 900,1200,1440){
     $window.Width=$width;$window.Height=$width*7/12
     Update-DynamicManagerList $works[0].Id
     Render $window "ticket-long-$width" $width ($width*7/12)
   }
   Render $window 'ticket-200pct' 2880 1680
 }
}
$state=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-theme-'+[guid]::NewGuid().ToString('N'))
$window=$null;$reopened=$null;$renamed=$null;$locked=$null
try{
 foreach($folder in $PreviewDirectory,$DocumentationDirectory){
   if($folder){[void][IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($folder))}
 }
 if($ReducedMotionFixture){function Test-DynamicManagerMotionEnabled {return $false}}
 $window=New-DynamicSkinManagerWindow -StateRoot $state
 $theme=$window.Resources['ManagerThemeController'];$toggle=$window.FindName('ThemeToggle')
 if($ReducedMotionFixture){$theme.ReduceMotion=$true}
 Assert (-not $theme.IsNight -and -not (Test-Path $state)) 'First launch must be Day without writing settings'
 $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000
 $cards=[Collections.Generic.List[DynamicSkin.WallpaperCard]]::new()
 $samples=@();if($PreviewDirectory){$samples=@(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot '../engine/assets/default-wallpapers') -Filter thumbnail.png -Recurse)}
 for($i=0;$i -lt 12;$i++){
  $card=[DynamicSkin.WallpaperCard]::new();$card.Id=[string]$i;$card.Name='示例壁纸 '+($i+1);$card.CardWidth=252;$card.CardHeight=122;$card.PlayVisibility='Collapsed';$card.CurrentVisibility='Collapsed'
  if($samples.Count){$card.ThumbnailImage=Read-DynamicManagerBitmap $samples[$i%$samples.Count].FullName}
  $cards.Add($card)
 }
 $window.FindName('WallpaperList').ItemsSource=$cards;$window.FindName('WallpaperList').SelectedIndex=1
 $window.FindName('WallpaperList').IsHitTestVisible=$false
 $window.FindName('ThemesLine').Visibility='Visible'
 $window.FindName('ConnectionLabel').Text='隔离验证';$window.FindName('ConnectionDetail').Text='未连接生产';$window.FindName('ApplyButton').IsEnabled=$true
 $window.Show();Pump 100;Render $window 'day-1440';Render $window 'day-900' 900 525
 Assert-ConnectionFallbackContrast $window 'Day'
 $selected=$window.FindName('WallpaperList').SelectedItem
 $toggle.IsChecked=$true;Pump 90
 $expectedDuration=if([Windows.SystemParameters]::ClientAreaAnimation -and -not $ReducedMotionFixture){300}else{0}
 Assert ($theme.LastDuration -eq $expectedDuration) 'Theme animation duration ignored system or fixture preference'
 if($theme.LastDuration -gt 0){$theme.Seek(90);Assert ($theme.ThumbX -gt 0 -and $theme.ThumbX -lt 46) 'Animation did not reach an intermediate position'}
 Assert-TicketColors $window.FindName('HeaderImportCodeButton') '#FF3346D9' '#FFF8FBFF' '#FFFFFFFF'
 $before=$theme.ThumbX;$color=$window.FindName('DesignSurface').Background.GradientStops[0].Color
 $toggle.IsChecked=$false
 if($theme.LastDuration -gt 0){Assert ([Math]::Abs($theme.ThumbX-$before) -lt 0.1) 'Reversal snapped slider';Assert ($color -eq $window.FindName('DesignSurface').Background.GradientStops[0].Color) 'Reversal snapped background'}
 foreach($i in 1..15){$toggle.IsChecked=-not $toggle.IsChecked;Pump 15}
 $toggle.IsChecked=$true
 Pump 400
 Write-Output ('Theme natural sample: thumb='+$theme.ThumbX+'; duration='+$theme.LastDuration+'; background='+$window.FindName('DesignSurface').Background.GradientStops[0].Color)
 # Headless/offscreen WPF has no guaranteed render tick. Sample the same native clocks deterministically.
 $theme.Seek(350)
 $window.UpdateLayout()
 Settle { $theme.ThumbX -eq 46 -and (ColorHex $window.FindName('DesignSurface').Background.GradientStops[0].Color) -eq '#FF101B2B' } 'animation endpoint'
 Settle { (Read-DynamicManagerTheme $state) -eq 'Night' } 'debounced preference save'
 Assert ($window.FindName('WallpaperList').SelectedItem -eq $selected) 'Theme lost gallery selection'
 Assert-ConnectionFallbackContrast $window 'Night'
 $primary=$window.FindName('EmptyActionButton')
 Assert ((ColorHex $primary.Background.Color) -eq '#FF3463DF' -and (ColorHex $primary.Foreground.Color) -eq '#FFFFFFFF') 'Night primary button must keep contrast with white text'
 Assert ((ColorHex $window.Resources['MutedBrush'].Color) -eq '#FFA7B7CC') 'Secondary text did not follow theme'
 Render $window 'night-1440';Render $window 'night-900' 900 525
 foreach($scene in @(@('SettingsPanel','settings'),@('AboutOverlay','about'),@('ConfirmationOverlay','confirmation'),@('UpdateBanner','update'),@('PreviewOverlay','preview'))){
  $window.FindName($scene[0]).Visibility='Visible';Render $window ('night-'+$scene[1]);$window.FindName($scene[0]).Visibility='Collapsed'
 }
 $renamed=New-DynamicRenameWindow $window '长文件名称 — 夜间重命名'
 Assert ((ColorHex $renamed.Background.Color) -eq '#FF263345') 'Rename surface stayed white'
 Assert ((ColorHex $renamed.Tag.Foreground.Color) -eq '#FFE8EDF5') 'Rename text unreadable'
 $renamed.Close();$renamed=$null
 Initialize-TicketScene
 Test-TicketScene night
 $theme.ReduceMotion=$true;$toggle.IsChecked=$false
 Test-TicketScene day
 $script:SkinManager=$null
 $toggle.IsChecked=$true;$toggle.IsChecked=$false
 Assert ($theme.ThumbX -eq 0 -and $theme.LastDuration -eq 0) 'Reduced motion failed'
 # Close inside debounce interval: latest choice must be flushed.
 $window.Close();$window=$null
 Assert ((Read-DynamicManagerTheme $state) -eq 'Day') 'Closing lost pending theme'
 Save-DynamicManagerTheme $state Night
 $reopened=New-DynamicSkinManagerWindow -StateRoot $state
 Assert ($reopened.Resources['ManagerThemeController'].IsNight -and $reopened.FindName('ThemeToggle').IsChecked) 'Reopen lost saved Night mode'
 Assert ($reopened.Resources['ManagerThemeController'].LastDuration -eq 0) 'Startup should not animate from Day'
 $path=Join-Path $state 'manager-appearance.json'
 $locked=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
 $reopened.FindName('ThemeToggle').IsChecked=$false
 Settle {$reopened.Resources['ManagerThemeSaveState'].Failed} 'locked preference failure'
 Assert ($reopened.Resources['ManagerThemeSaveState'].Pending) 'Failed save discarded pending choice'
 Assert ((Read-DynamicManagerTheme $state) -eq 'Night') 'Failed save damaged previous preference'
 $locked.Dispose();$locked=$null;$reopened.Close();$reopened=$null
 Assert ((Read-DynamicManagerTheme $state) -eq 'Day') 'Close did not retry failed save'
 [IO.File]::WriteAllText($path,'{broken')
 Assert ((Read-DynamicManagerTheme $state) -eq 'Day') 'Invalid preference did not safely default'
 $reopened=New-DynamicSkinManagerWindow -StateRoot $state;$reopened.Close();$reopened=$null
 Assert ([IO.File]::ReadAllText($path) -eq '{broken') 'Reading invalid preference modified it'
 Assert (-not (Test-Path (Join-Path $state 'state.json'))) 'Theme touched engine state'
 'PASS: day/night rendering, rapid reversal, selection, persistence/reopen/close, reduced motion, locked-write recovery, corrupt settings and popup colors'
}finally{
 if($locked){$locked.Dispose()};if($renamed){$renamed.Close()};if($window){$window.Close()};if($reopened){$reopened.Close()}
 $resolved=[IO.Path]::GetFullPath($state)
 if($resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath())) -and (Split-Path $resolved -Leaf) -like 'codexpage-theme-*' -and (Test-Path $resolved)){Remove-Item -LiteralPath $resolved -Recurse -Force}
}

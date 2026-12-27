$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. "$repo/scripts/skin-manager.ps1"
function Assert($c,$m){if(-not $c){throw $m}}
$w=New-DynamicSkinManagerWindow
try{
 Assert ($null -ne $w.FindName('StudioNavigation')) 'Animated navigation selector is missing'
 $controls=@{};foreach($m in [regex]::Matches([IO.File]::ReadAllText("$repo/scripts/skin-manager.xaml"),'x:Name="([^"]+)"')){$controls[$m.Groups[1].Value]=$w.FindName($m.Groups[1].Value)}
 $script:SkinManager=@{Window=$w;Controls=$controls;Section='Themes';Source='Mine';Filter='Video';Connection=[pscustomobject]@{Available=$true;Connected=$true;Message='Connected'};PrepareOnly=$false}
 Update-DynamicManagerConnectionBadge
 Assert ($controls.ConnectionBadgeText.Text -eq [char]0x2713 -and $controls.ConnectionBadge.Background.Color.G -gt $controls.ConnectionBadge.Background.Color.R) 'Connected badge is not green check'
 $script:SkinManager.Connection.Connected=$false;Update-DynamicManagerConnectionBadge
 Assert ($controls.ConnectionBadgeText.Text -eq [char]0x00d7 -and $controls.ConnectionBadge.Background.Color.R -gt $controls.ConnectionBadge.Background.Color.G) 'Disconnected badge is not red cross'
 foreach($source in 'Mine','Favorite','Downloaded'){
   $script:SkinManager.Source=$source
   Update-DynamicStudioNavigation
   $marks=@('Mine','Favorite','Downloaded'|Where-Object {$controls[($_+'RailMark')].Visibility -eq 'Visible'})
   Assert ($marks.Count -eq 1 -and $marks[0] -eq $source) 'Sidebar highlight disagrees with selection'
 }
 $script:SkinManager.Source='Mine'
 $script:SkinManager.Section='Creations'
 Update-DynamicStudioNavigation
 Assert ($controls.GalleryHeading.Visibility -eq 'Visible' -and $controls.DownloadedNavButton.Visibility -eq 'Collapsed') 'Creations should show a heading and two centered navigation options'
 $script:SkinManager.VisibleItems=@()
 $controls.EmptyHint.Text='新建作品，或从右上角导入 CodexPage 码。'
 Update-DynamicStudioHero
 Assert ($controls.EmptyLandscape.Visibility -eq 'Visible' -and $controls.HeroActions.Visibility -eq 'Collapsed') 'Missing empty state or stale actions'
 Assert ($controls.HeroTitle.Text -ceq '我的创作' -and $controls.HeroMeta.Text -and $controls.HeroMeta.Text -cne $controls.EmptyHint.Text) 'Repeated empty collection instructions'
 $script:SkinManager.Source='Favorite'
 Update-DynamicStudioHero
 Assert ($controls.HeroTitle.Text -ceq '我的收藏' -and $controls.HeroMeta.Text.Contains('本机作品')) 'Missing collection scope'
 $script:SkinManager.Source='Mine'
 $script:SkinManager.Section='Themes'
 Update-DynamicStudioNavigation
 Assert (($controls.GalleryFilterPanel.Children.Content -join '|') -ceq '全部|主题|视频|图片') 'Media filter order'
 Assert ($controls.VideoFilter.Foreground -eq $w.Resources['StudioMark'] -and $controls.VideoFilter.Background -eq $w.Resources['StudioFace']) 'Wrong active media filter'
 # Selected filters use a raised surface and stronger ink than the sort actions.
 foreach($active in 'Video','Image','Theme','All'){
   $script:SkinManager.Filter=$active
   Update-DynamicStudioNavigation
   foreach($name in 'All','Theme','Video','Image'){
     $button=$controls[($name+'Filter')]
     if($name -eq $active){
       Assert ($button.Foreground -eq $w.Resources['StudioMark'] -and $button.Background -eq $w.Resources['StudioFace']) ('Selected media filter: '+$name)
     }else{
       Assert ($button.Foreground -eq $w.Resources['StudioMuted'] -and $button.Background.Color.A -eq 0) ('Previous filter still highlighted: '+$name)
     }
   }
 }
 'PASS connection badges, navigation selection, library layout and filter labels'
}finally{$w.Close()}

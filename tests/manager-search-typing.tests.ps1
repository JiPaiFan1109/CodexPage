$ErrorActionPreference='Stop'
# Rebuilding a page of cards takes longer than the pause between two keys. Typing must rebuild it
# once, for the last text, while clearing the box still answers at once.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=40){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/skin-manager.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-search-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls'];$window.Width=1200;$window.Height=700
  $items=@(0..29|ForEach-Object{[pscustomobject]@{Id=('{0:x32}' -f ($_+1));Name="壁纸$_";Kind='Image';IsAvailable=$true;Size=1000;PreviewLevel=50;ThumbnailPath=$null;MediaPath=$null;ImportedAtUtc=[datetime]::UtcNow}})
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$null;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$true}}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $script:rebuilds=0
  $list=${function:Update-DynamicManagerList}
  function Update-DynamicManagerList {param([string]$SelectedId)$script:rebuilds++;& $list $SelectedId}
  function Wait-Results([int]$Count){
    $watch=[Diagnostics.Stopwatch]::StartNew()
    while($ui.VisibleItems.Count -ne $Count -and $watch.ElapsedMilliseconds -lt 5000){Pump 20}
    Assert ($ui.VisibleItems.Count -eq $Count) ("Expected $Count results, got "+$ui.VisibleItems.Count)
  }
  Update-DynamicManagerList;Move-DynamicStudioSelection 1 -Page;Assert ($ui.PageIndex -eq 1) 'Fixture page is wrong'

  $script:rebuilds=0
  foreach($text in '壁','壁纸','壁纸2','壁纸29'){$c.GallerySearch.Text=$text}
  Assert (!$script:rebuilds -and $ui.Search -ceq '壁纸29') 'Every key rebuilt the page'
  Wait-Results 1;Pump 450
  Assert ($script:rebuilds -eq 1 -and $c.WallpaperList.Items[0].Name -eq '壁纸29' -and $ui.PageIndex -eq 0) ('Typing rebuilt the page '+$script:rebuilds+' times')

  # An empty box answers at once and leaves nothing behind.
  $script:rebuilds=0;$c.GallerySearch.Text='壁纸1';$c.GallerySearch.Clear()
  Assert ($script:rebuilds -eq 1 -and $ui.VisibleItems.Count -eq 30) 'Clearing the search waited'
  Pump 450;Assert ($script:rebuilds -eq 1) 'A finished search ran again'

  # Changing the page contents another way already uses the new text.
  $script:rebuilds=0;$c.GallerySearch.Text='壁纸1';Switch-DynamicManagerFilter Image
  Assert ($ui.VisibleItems.Count -eq 11) 'The filter ignored the typed text'
  Pump 450;Assert ($script:rebuilds -eq 1) 'The filter was followed by a second rebuild'

  # A running operation keeps its cards. The results follow when it ends.
  $script:rebuilds=0;$c.GallerySearch.Text='壁纸2';$ui.Busy=$true;$ui.PendingOperation='Import';Pump 450
  Assert (!$script:rebuilds) 'The page was rebuilt under a running operation'
  $ui.Busy=$false;Wait-Results 11
  'PASS one rebuild for quick typing, immediate clearing, no repeated or lost search'
}finally{
  if($ui.SearchTimer){$ui.SearchTimer.Stop()}
  if($window){$window.Close()}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-search-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

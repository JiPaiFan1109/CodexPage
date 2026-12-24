$ErrorActionPreference='Stop'
# The online catalog often arrives while something else is running. The list is already in memory
# then, so it must appear without scanning the whole library again behind the progress cover.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'scripts/update-ui.ps1')
function Test-DynamicManagerMotionEnabled {return $false}
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-catalog-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $window.Width=1200;$window.Height=700
  $thumb=Join-Path $repo 'engine/assets/demo-background.png'
  function New-Entry([int]$Number,[bool]$Online){[pscustomobject]@{Id=('{0:x32}' -f $Number);Name="壁纸$Number";Kind='Image';IsCloud=$Online;IsAvailable=!$Online;Size=1000;PreviewLevel=50;ThumbnailPath=$thumb;MediaPath=$thumb;ImportedAtUtc=[datetime]::UtcNow}}
  $items=@(1..12|ForEach-Object {New-Entry $_ $false})
  $online=@(101..103|ForEach-Object {New-Entry $_ $true});$stale=@($online[0])
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;InstallRoot=$repo;ModuleRoot=(Join-Path $repo 'scripts');Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$items[0].Id;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$true};Timer=$timer}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls;Initialize-DynamicCloudUI
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $script:started=@();function Start-DynamicManagerWork {param([string]$Operation)$script:started+=$Operation}
  function New-Worker($Receipt){
    $worker=[pscustomobject]@{HadErrors=$false;Streams=@{Error=@()};Receipt=$Receipt}
    $worker|Add-Member ScriptMethod EndInvoke {param($async) $this.Receipt};$worker|Add-Member ScriptMethod Dispose {}
    return $worker
  }
  function Receive-Catalog {
    $worker=New-Worker ([pscustomobject]@{Kind='Refresh';Entries=$online})
    $ui.CloudJob=@{Worker=$worker;Runspace=$worker;Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new();Async=@{IsCompleted=$true};Kind='Refresh'}
    Complete-DynamicCloudWork
  }
  function Complete-Work([string]$Operation,$Entries,$Status=$ui.Status){
    $ui.PendingOperation=$Operation
    $ui.Worker=$ui.Runspace=New-Worker ([pscustomobject]@{Cancelled=$false;Message='完成';Items=$items;Status=$Status;SelectedId=$null;Import=$null;CloudEntries=$Entries;ConnectionError=$null;Connection=$ui.Connection})
    $ui.Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new();$ui.Async=@{IsCompleted=$true}
    Complete-DynamicManagerWork
  }
  function Reset-List {$ui.CloudEntries=@();Update-DynamicManagerList $items[9].Id;Assert ($ui.PageIndex -eq 1 -and $ui.VisibleItems.Count -eq 12) 'Fixture page is wrong'}

  # While connecting the gallery is in use: the new cards appear at once, on the same page.
  Reset-List;$ui.Busy=$true;$ui.PendingOperation='Open';Receive-Catalog
  Assert ($ui.VisibleItems.Count -eq 15 -and $ui.Selected.Id -eq $items[9].Id -and $ui.PageIndex -eq 1) 'The catalog did not appear while connecting'
  Complete-Work 'Open' $null
  Assert (!$ui.Busy -and !$script:started.Count -and $ui.VisibleItems.Count -eq 15 -and $ui.Selected.Id -eq $items[9].Id) ('Connecting was followed by '+($script:started -join ','))

  # Any other operation finishes first. Its own list update already shows the new cards.
  Reset-List;$ui.Busy=$true;$ui.PendingOperation='Rename';Receive-Catalog
  Assert ($ui.VisibleItems.Count -eq 12) 'The list changed under a running operation'
  Complete-Work 'Rename' $null
  Assert (!$script:started.Count -and $ui.VisibleItems.Count -eq 15 -and $ui.Selected.Id -eq $items[9].Id -and $ui.PageIndex -eq 1) 'The catalog got lost or restarted a library scan'

  # A library scan that began earlier read the previous catalog. It must not win.
  Reset-List;$ui.Busy=$true;$ui.PendingOperation='LibrarySync';Receive-Catalog
  Complete-Work 'LibrarySync' $stale
  Assert ($ui.VisibleItems.Count -eq 15 -and !$script:started.Count) 'An older catalog replaced the new one'
  Complete-Work 'LibrarySync' $stale
  Assert ($ui.VisibleItems.Count -eq 13) 'Later scans no longer update the catalog'

  # Work actions do not always rebuild the list. The pending step does it then, once.
  Reset-List;$ui.Busy=$true;$ui.PendingOperation='StudioShare';Receive-Catalog
  $ui.Busy=$false;$ui.PendingOperation=$null;Invoke-DynamicManagerPending
  Assert ($ui.VisibleItems.Count -eq 15 -and $ui.Selected.Id -eq $items[9].Id -and !$ui.CloudListPending -and !$script:started.Count) 'The waiting catalog was not shown'

  # Reading the library again changes nothing, so the window may close meanwhile.
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000
  Register-DynamicManagerClosingGuard $window
  $window.Show();$ui.Busy=$true;$ui.PendingOperation='LibrarySync';$window.Close()
  Assert (!$window.IsVisible) 'Reading the library blocked closing'
  'PASS catalog arrival during other work, newer catalog wins, no extra library scan, closing while reading'
}finally{
  if($ui){$ui.Busy=$false;foreach($name in 'ToastTimer','ProgressDismiss','DropTimer','CloudTimer','SearchTimer'){if($ui.$name){$ui.$name.Stop()}}}
  if($window -and $window.IsVisible){$window.Close()}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-catalog-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

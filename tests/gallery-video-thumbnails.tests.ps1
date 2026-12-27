param([string]$EvidenceDirectory)
$ErrorActionPreference='Stop'
$BudgetProbe=$env:CODEXPAGE_TASK004_PROBE
if(!$EvidenceDirectory){$EvidenceDirectory=$env:CODEXPAGE_TASK004_EVIDENCE}
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
function Pump([int]$ms=100){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
function Wait-VideoState([scriptblock]$Condition,[string]$Message){
  $watch=[Diagnostics.Stopwatch]::StartNew()
  do{Pump 100;if(& $Condition){Write-Host ($Message+' ready after '+$watch.ElapsedMilliseconds+' ms');return}}while($watch.Elapsed.TotalSeconds -lt 15)
  $videos|Select-Object Tag,Source,Opacity,Position,NaturalVideoWidth,IsLoaded,IsVisible,IsEnabled|Format-List|Out-String|Write-Host
  throw $Message
}
function Wait-Released([string]$Message,[string[]]$Paths=@(),$Players=$videos){
  # A player that is still opening closes once it has opened. Opening its file from
  # here would disturb that, so look at the files only after every player let go.
  $watch=[Diagnostics.Stopwatch]::StartNew()
  do{
    Pump 50;$held=@($Players|Where-Object Source|ForEach-Object {$_.Source.LocalPath})
    if(!$held.Count){
      foreach($path in $Paths){try{[IO.File]::Open($path,'Open','ReadWrite','None').Dispose()}catch [IO.IOException]{$held+=$path}}
      if(!$held.Count){Write-Host ($Message+' after '+$watch.ElapsedMilliseconds+' ms');return}
    }
  }while($watch.Elapsed.TotalSeconds -lt 25)
  throw ($Message+' did not happen: '+(($held|Select-Object -Unique|ForEach-Object {[IO.Path]::GetFileName($_)}) -join ', '))
}
function Show-Cover($Window){
  $cover=[Windows.Window]::new();$cover.WindowStyle='None';$cover.ResizeMode='NoResize';$cover.ShowActivated=$false;$cover.ShowInTaskbar=$false;$cover.WindowStartupLocation='Manual'
  $cover.Left=$Window.Left-20;$cover.Top=$Window.Top-20;$cover.Width=$Window.ActualWidth+40;$cover.Height=$Window.ActualHeight+40
  $cover.Show();$cover
}
function Videos($element){
  if($element -is [Windows.Controls.MediaElement] -and $element.Name -eq 'ThumbnailVideo'){$element}
  for($i=0;$i -lt [Windows.Media.VisualTreeHelper]::GetChildrenCount($element);$i++){Videos ([Windows.Media.VisualTreeHelper]::GetChild($element,$i))}
}
if($BudgetProbe){
  $state=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-task004-'+[guid]::NewGuid().ToString('N'))
  $window=New-DynamicSkinManagerWindow -StateRoot $state
  try{
    $list=$window.FindName('WallpaperList');$theme=$window.Resources['ManagerThemeController'];$theme.ReduceMotion=$true
    $sources=@(Get-ChildItem -LiteralPath (Join-Path $repo 'engine/assets/default-wallpapers') -Directory | Where-Object {Test-Path -LiteralPath (Join-Path $_.FullName 'wallpaper.mp4')})
    Assert ($sources.Count -ge 3) 'Video fixtures missing'
    $cards=@(for($i=0;$i -lt 12;$i++){
      $source=$sources[$i%$sources.Count];$card=[DynamicSkin.WallpaperCard]::new();$card.Id=[string]$i;$card.Name='视频 '+($i+1)
      $card.CardWidth=252;$card.CardHeight=120;$card.PlayVisibility='Visible';$card.VideoPath=Join-Path $source.FullName 'wallpaper.mp4'
      $card.ThumbnailImage=Read-DynamicManagerBitmap (Join-Path $source.FullName 'thumbnail.png');$card
    })
    $list.ItemsSource=$cards;$window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000;$window.Show()
    Pump 1800;$videos=@(Videos $list);Assert ($videos.Count -eq 12) 'Expected twelve realized videos'
    $p=Get-Process -Id $PID;$p.Refresh();$cpu=$p.TotalProcessorTime.TotalMilliseconds;$clock=[Diagnostics.Stopwatch]::StartNew();$peak=0;$peakBytes=[long]0
    foreach($i in 1..40){Pump 125;$p.Refresh();$peakBytes=[Math]::Max($peakBytes,$p.PrivateMemorySize64);$open=@($videos|Where-Object Source).Count;$peak=[Math]::Max($peak,$open)}
    [pscustomobject]@{phase=$BudgetProbe;cards=$videos.Count;peakOpen=$peak;cpuMilliseconds=[math]::Round($p.TotalProcessorTime.TotalMilliseconds-$cpu,1);sampleMilliseconds=$clock.ElapsedMilliseconds;peakPrivateBytes=$peakBytes;animation=[Windows.SystemParameters]::ClientAreaAnimation}|ConvertTo-Json -Compress
    if($BudgetProbe -eq 'Candidate' -and [Windows.SystemParameters]::ClientAreaAnimation){
      Assert ($peak -eq 3) 'Expected exactly three open sources at peak'
      $list.SelectedIndex=11;Pump 700;Assert ($null -ne $videos[11].Source -and @($videos|Where-Object Source).Count -eq 3) 'Selection did not take priority'
      Assert ($null -eq $videos[10].Source) 'Hover test requires an idle card'
      $card=$list.ItemContainerGenerator.ContainerFromIndex(10)
      $mouse=[Windows.Input.Mouse]::PrimaryDevice
      $changeHover=[Windows.Input.MouseDevice].GetMethod('ChangeMouseOver',[Reflection.BindingFlags]'Instance,NonPublic')
      # Drive WPF's hover state on the offscreen window without moving the system pointer.
      try{
        $hoverClock=[Diagnostics.Stopwatch]::StartNew()
        $null=$changeHover.Invoke($mouse,@($card,[Environment]::TickCount))
        Assert ($card.IsMouseOver) 'Offscreen hover did not reach the card'
        do{
          Pump 20
          Assert (@($videos|Where-Object Source).Count -le 3) 'Hover exceeded the decoder budget'
        }while($videos[10].Position -le [timespan]::Zero -and $hoverClock.ElapsedMilliseconds -lt 1000)
        Assert ($videos[10].Opacity -eq 1 -and $videos[10].Position -gt [timespan]::Zero -and $hoverClock.ElapsedMilliseconds -lt 1000) 'Hover did not start playback within one second'
        Assert ($null -ne $videos[11].Source -and @($videos|Where-Object Source).Count -eq 3) 'Hover did not displace one of the lower-priority cards'
        Write-Host ('Offscreen WPF hover began playing after '+$hoverClock.ElapsedMilliseconds+' ms')
      }finally{$null=$changeHover.Invoke($mouse,@($null,[Environment]::TickCount))}
    }
    if($EvidenceDirectory){
      $null=New-Item -ItemType Directory -Force -Path $EvidenceDirectory
      foreach($mode in 'day','night'){
        $window.FindName('ThemeToggle').IsChecked=$mode -eq 'night';$theme.Seek(350);Pump 100
        $surface=$window.FindName('DesignSurface');$visual=[Windows.Media.DrawingVisual]::new();$context=$visual.RenderOpen()
        $brush=[Windows.Media.VisualBrush]::new($surface);$brush.Stretch='Fill';$context.DrawRectangle($brush,$null,[Windows.Rect]::new(0,0,1440,840));$context.Close()
        $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new(1440,840,96,96,[Windows.Media.PixelFormats]::Pbgra32);$bitmap.Render($visual)
        $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
        $stream=[IO.File]::Create((Join-Path $EvidenceDirectory ($mode+'.png')));try{$encoder.Save($stream)}finally{$stream.Dispose()}
      }
    }
  }finally{$window.Close();Pump 150}
  return
}
$fixture=[IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('codexpage-thumbnail-test-'+[guid]::NewGuid().ToString('N')))).FullName
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot (Join-Path $fixture 'state')
  $controls=@{};[regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$controls[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
  $catalog=Get-Content (Join-Path $repo 'engine/assets/default-wallpapers/manifest.json') -Raw -Encoding UTF8|ConvertFrom-Json
  $items=@(foreach($entry in $catalog.items){
    $dir=Join-Path $repo ('engine/assets/default-wallpapers/'+$entry.id)
    $mediaPath=Join-Path $fixture ($entry.id+'.mp4')
    Copy-Item -LiteralPath (Join-Path $dir 'wallpaper.mp4') -Destination $mediaPath
    [pscustomobject]@{Id=$entry.id;Name=$entry.name;Kind='Video';Sources=@('Local');IsAvailable=$true;Size=$entry.size;MediaPath=$mediaPath;ThumbnailPath=(Join-Path $dir 'thumbnail.png');ImportedAtUtc=[datetime]::UtcNow;PreviewLevel=50}
  })
  $script:SkinManager=@{Window=$window;Controls=$controls;Items=$items;Filter='All';Source='Local';Status=@{CurrentId=$null};Busy=$false;PrepareOnly=$true;Connection=@{Available=$false};PageIndex=0;PageCount=1}
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000;$window.Show();Pump
  Update-DynamicManagerList;Pump 2500
  $videos=@(Videos $controls.WallpaperList)
  Assert ($videos.Count -eq 3) 'Template did not realize three video cards'
  if([Windows.SystemParameters]::ClientAreaAnimation){
    Wait-VideoState { @($videos|Where-Object {$null -eq $_.Source -or $_.Opacity -ne 1}).Count -eq 0 } 'All thumbnails opened'
    $before=@($videos|ForEach-Object{$_.Position.TotalMilliseconds})
    $advanced=@{}
    Wait-VideoState {
      foreach($i in 0..2){
        $video=$videos[$i]
        if($video.Source -and $video.Opacity -eq 1 -and $video.Position.TotalMilliseconds -gt $before[$i]){$advanced[$i]=$true}
      }
      $advanced.Count -eq $videos.Count
    } 'All thumbnails played'
    foreach($video in $videos){Assert ($video.IsMuted -and $video.Volume -eq 0) 'Thumbnail audio is enabled'}
    $loop=$videos[0];Assert $loop.NaturalDuration.HasTimeSpan 'Video duration unavailable'
    $duration=$loop.NaturalDuration.TimeSpan.TotalSeconds
    $loop.Position=$loop.NaturalDuration.TimeSpan-[timespan]::FromMilliseconds(300)
    Wait-VideoState { $loop.Position.TotalSeconds -lt $duration-0.5 } 'Video looped at end'
    $originalTag=$loop.Tag;$loop.Tag=Join-Path ([IO.Path]::GetTempPath()) ('missing-'+[guid]::NewGuid().ToString('N')+'.mp4')
    Wait-VideoState { $null -eq $loop.Source -and $loop.Opacity -eq 0 } 'Failed video fell back to poster'
    $loop.Tag=$originalTag
    Wait-VideoState { $null -ne $loop.Source -and $loop.Source.LocalPath -eq $originalTag -and $loop.Opacity -eq 1 } 'Reused card reopened valid media'
    # Behind another window nobody sees the videos. A card that shows again plays again.
    $cover=Show-Cover $window
    try{
      Pump 1500
      Assert (@($videos|Where-Object Source).Count -eq 3) 'A window that only passes by stopped the videos'
      Wait-Released 'Covered window released its decoders' $items.MediaPath
      $corner=$videos[0].PointToScreen([Windows.Point]::new(0,0));$scale=[Windows.PresentationSource]::FromVisual($window).CompositionTarget.TransformFromDevice.M11
      $cover.Left=$corner.X*$scale+$videos[0].ActualWidth/2+10
      Wait-VideoState { @($videos|Where-Object {$null -eq $_.Source -or $_.Opacity -ne 1}).Count -eq 0 } 'Partly shown window played again'
      # A dialog disables the window it belongs to. The videos around it are still in sight, also with other windows behind.
      $native=Add-Type -PassThru -Namespace CodexPageTest -Name WindowInput -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool EnableWindow(System.IntPtr window,bool enable);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr window,System.IntPtr after,int x,int y,int width,int height,uint flags);
'@
      $handle=[Windows.Interop.WindowInteropHelper]::new($window).Handle
      $null=$native::SetWindowPos([Windows.Interop.WindowInteropHelper]::new($cover).Handle,$handle,0,0,0,0,0x13);$cover.Left=$window.Left-20
      $null=$native::EnableWindow($handle,$false)
      try{Pump 4500;Assert (@($videos|Where-Object Source).Count -eq 3) 'The videos stopped behind the dialog of their own window'}finally{$null=$native::EnableWindow($handle,$true)}
      # Dragged almost off the screen: only a corner is left, and no card.
      $place=$window.Left,$window.Top
      $screen=([Windows.Forms.Screen]::AllScreens|Sort-Object {$_.Bounds.Left}|Select-Object -First 1).Bounds
      $window.Left=$screen.Left*$scale-$window.ActualWidth+2;$window.Top=$screen.Top*$scale-$window.ActualHeight+2
      Wait-Released 'Cards outside the screen released their decoders' $items.MediaPath
      $window.Left,$window.Top=$place
      Wait-VideoState { @($videos|Where-Object {$null -eq $_.Source -or $_.Opacity -ne 1}).Count -eq 0 } 'Cards played again after the way back'
    }finally{if($cover){$cover.Close()}}
  }else{foreach($video in $videos){Assert ($null -eq $video.Source) 'Reduced motion started autoplay'}}
  $window.WindowState='Minimized'
  Wait-Released 'Minimized window released its decoders' $items.MediaPath
  $window.WindowState='Normal';Pump 1000
  $controls.WallpaperList.SelectedItem=$controls.WallpaperList.Items[0];Update-DynamicManagerSelection;Show-DynamicCodexPreview
  Wait-Released 'Focus preview released the gallery decoders'
  # Exercise both completion paths with the real MediaElement, never a live Codex instance.
  $ui=$script:SkinManager;$ui.StateRoot=$fixture
  $focus=$controls.PreviewVideo
  Wait-VideoState { $focus.Source -and $focus.Position.TotalMilliseconds -gt 0 } 'Focused preview began playback'
  $opened=$focus.Source
  $script:sourceChanges=0
  $descriptor=[ComponentModel.DependencyPropertyDescriptor]::FromProperty([Windows.Controls.MediaElement]::SourceProperty,[Windows.Controls.MediaElement])
  $listener=[EventHandler]{$script:sourceChanges++}
  $descriptor.AddValueChanged($focus,$listener)
  try{
    $ui.Timer=[Windows.Threading.DispatcherTimer]::new()
    $ui.CloudTimer=[Windows.Threading.DispatcherTimer]::new()
    $ui.CloudQueue=[Collections.Generic.List[string]]::new()
    $ui.CloudReady=[Collections.Generic.Queue[object]]::new()
    foreach($channel in 'catalog','connection'){
      $result=if($channel -eq 'catalog'){@{Entries=@(@{Id=$items[0].Id})}}
        else{@{Items=$items;Status=$ui.Status;Connection=$ui.Connection;Message='checked'}}
      $space=[RunspaceFactory]::CreateRunspace();$space.Open()
      $worker=[PowerShell]::Create();$worker.Runspace=$space
      $null=$worker.AddScript('param($reply) $reply').AddArgument($result)
      $pending=$worker.BeginInvoke()
      Assert ($pending.AsyncWaitHandle.WaitOne(30000)) 'Fixture result timed out'
      $job=@{Worker=$worker;Runspace=$space;Async=$pending;Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new();Kind='Refresh'}
      if($channel -eq 'catalog'){$ui.CloudJob=$job;Complete-DynamicCloudWork}
      else{
        foreach($k in 'Worker','Runspace','Async','Queue'){$ui[$k]=$job[$k]}
        $ui.PendingOperation='Refresh';$ui.Busy=$true;Complete-DynamicManagerWork
      }
      Assert ($ui.Playing -and $focus.IsVisible -and $focus.Source -eq $opened -and !$script:sourceChanges) ("Focused video was replaced by a poster during "+$channel)
      $before=$focus.Position
      Wait-VideoState { $focus.Position -ne $before } ('Focused preview advances after '+$channel)
    }
  }finally{$descriptor.RemoveValueChanged($focus,$listener)}
  Stop-DynamicManagerPreview
  Update-DynamicManagerList $items[0].Id
  Wait-VideoState { $ui.Playing -and $focus.Source -eq $opened -and $focus.Position.TotalMilliseconds -gt 0 } 'Reopened preview after releasing a file for a write'
  # The large preview follows the same rule. A refresh behind another window leaves it closed.
  $cover=Show-Cover $window
  try{
    Wait-Released 'Covered preview released its decoder' @($items[0].MediaPath) $focus
    Update-DynamicManagerList $items[0].Id;Pump 1000
    Assert ($ui.Playing -and !$focus.Source) 'A refresh behind another window opened the preview again'
  }finally{$cover.Close()}
  Wait-VideoState { $focus.Source -eq $opened -and $focus.Position.TotalMilliseconds -gt 0 } 'Preview played again once it showed'
  $window.WindowState='Minimized'
  Wait-Released 'Minimized preview released its decoder' @($items[0].MediaPath) $focus
  $window.WindowState='Normal'
  Wait-VideoState { $focus.Source -eq $opened -and $focus.Position.TotalMilliseconds -gt 0 } 'Restored preview played again'
  Close-DynamicCodexPreview;Pump 1000
  Assert (!$focus.Source -and !$ui.Playing) 'Focused decoder did not close'
  # Leave the preview, or browse on, before its video has opened. Closing a player at
  # that moment can lock the file until the manager exits.
  $script:loaded=@()
  $focus.Add_MediaOpened({$script:loaded+=$focus.Source.LocalPath})
  $early=@(foreach($n in 1..4){$file=Join-Path $fixture "early-$n.mp4";Copy-Item -LiteralPath (Join-Path $repo 'docs/media/earth-demo.mp4') -Destination $file;$file})
  $original=$ui.Selected.MediaPath;$ui.Selected.MediaPath=$early[0]
  Show-DynamicCodexPreview
  Assert ($ui.Playing -and $focus.Source.LocalPath -eq $early[0]) 'Preview did not start'
  Close-DynamicCodexPreview
  Assert (!$ui.Playing -and !$focus.IsVisible -and $focus.Source) 'A preview that was still opening was closed at once'
  $ui.Selected.MediaPath=$early[1];Show-DynamicCodexPreview
  Stop-DynamicManagerPreview;$ui.Selected.MediaPath=$early[2];Start-DynamicManagerVideoPreview
  Wait-VideoState { $focus.Source -and $focus.Source.LocalPath -eq $early[2] -and $focus.Position.TotalMilliseconds -gt 0 } 'Preview continued with the last requested video'
  Assert (($script:loaded -join '|') -eq $early[2]) ('The preview reported a video nobody asked for any more: '+($script:loaded -join ', '))
  # Minimized before the video has opened: it opens first, then it closes and lets go of its file.
  $script:loaded=@();$ui.Selected.MediaPath=$early[3];Close-DynamicCodexPreview;Show-DynamicCodexPreview
  $window.WindowState='Minimized'
  $private=[Reflection.BindingFlags]'Static,Instance,NonPublic';$player=$focus.GetValue([DynamicSkin.PreviewPlayback].GetField('ControllerProperty',$private).GetValue($null))
  $null=[DynamicSkin.PreviewPlayback].GetMethod('Look',$private).Invoke($player,@())
  Assert ($focus.Source -and !$script:loaded.Count) 'A preview that was still opening was closed at once by the minimized window'
  Wait-Released 'Preview minimized while opening released its file' @($early[3]) $focus
  Assert (!$script:loaded.Count -and $controls.PreviewLoading.Visibility -eq 'Visible') 'A video nobody can see was reported as shown'
  $window.WindowState='Normal'
  Wait-VideoState { $focus.Source -and $focus.Position.TotalMilliseconds -gt 0 } 'Preview minimized while opening played later'
  Assert ($controls.PreviewLoading.Visibility -eq 'Collapsed') 'The preview kept its loading mark'
  Close-DynamicCodexPreview;$ui.Selected.MediaPath=$original
  Wait-Released 'Preview released every requested video' $early $focus
  if($ui.ProgressDismiss){$ui.ProgressDismiss.Stop()}
  # Catalog/connection refresh realized new cards. Check the current players.
  $videos=@(Videos $controls.WallpaperList)
  Assert ($videos.Count -eq 3) 'Refresh lost the gallery cards'
  $rapidPaths=@()
  if([Windows.SystemParameters]::ClientAreaAnimation){
    # The same moment in the gallery: catch a thumbnail that has a source but has not opened yet.
    $opening=@();$watch=[Diagnostics.Stopwatch]::StartNew()
    while(!$opening.Count -and $watch.Elapsed.TotalSeconds -lt 60){
      $controls.GalleryViewport.Visibility='Hidden';Wait-Released 'Gallery released its files' $items.MediaPath
      $controls.GalleryViewport.Visibility='Visible';$turn=[Diagnostics.Stopwatch]::StartNew()
      do{Pump 5;$opening=@($videos|Where-Object {$_.Source -and $_.Opacity -eq 0})}while(!$opening.Count -and $turn.ElapsedMilliseconds -lt 3000)
    }
    Assert ($opening.Count) 'No thumbnail was caught while opening'
    $controls.GalleryViewport.Visibility='Hidden'
    Assert (@($opening|Where-Object {$_.Source -and $_.Opacity -eq 0}).Count -eq $opening.Count) 'A thumbnail that was still opening was closed at once'
    Wait-Released 'Hidden gallery released thumbnails that were still opening' $items.MediaPath
    $controls.GalleryViewport.Visibility='Visible'
  }
  if([Windows.SystemParameters]::ClientAreaAnimation){
    Wait-VideoState { @($videos|Where-Object Source).Count -eq 3 } 'Thumbnails restarted after preview'
    # Leave a page during preroll. Use distinct files so opening a later
    # thumbnail cannot silently release an earlier player's handle for us.
    $skipped=@()
    foreach($turn in 1..3){
      $ui.Items=@(foreach($original in $items){
        $copy=$original.PSObject.Copy()
        $copy.MediaPath=Join-Path $fixture ("switch-$turn-"+$copy.Id+'.mp4')
        Copy-Item -LiteralPath (Join-Path $repo 'docs/media/earth-demo.mp4') -Destination $copy.MediaPath
        $rapidPaths+=$copy.MediaPath
        $copy
      })
      Update-DynamicManagerList
      $window.UpdateLayout()
      $videos=@(Videos $controls.WallpaperList)
      Wait-VideoState { @($videos|Where-Object {$_.Source -and $_.Source.LocalPath -in $ui.Items.MediaPath}).Count -eq 3 } "Page $turn opened its own sources"
      $controls.GalleryViewport.Visibility='Hidden';Pump 150
      $controls.GalleryViewport.Visibility='Visible'
      if($turn -lt 3){$skipped+=$videos}
    }
    # The gallery stays open: none of the skipped pages may keep its files.
    Wait-Released 'Skipped pages released their files' @($rapidPaths|Where-Object {$_ -notin $ui.Items.MediaPath}) $skipped
    $ui.Items=$items
    Update-DynamicManagerList
    $window.UpdateLayout()
    $videos=@(Videos $controls.WallpaperList)
    Wait-VideoState { @($videos|Where-Object {$_.Source -and $_.Source.LocalPath -in $items.MediaPath}).Count -eq 3 } 'Original thumbnails restarted'
  }
  $script:SkinManager.Busy=$true;$script:SkinManager.PendingOperation='Import';Update-DynamicManagerButtons
  Wait-Released 'Write operation released the video handles' $items.MediaPath
  $script:SkinManager.Busy=$false;Update-DynamicManagerButtons
  Switch-DynamicManagerFilter Image;Pump 500
  Assert ($controls.WallpaperList.Items.Count -eq 0) 'Image filter has wrong behavior'
  Assert ($controls.ImageFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.ImageFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for Image filter'
  Wait-Released 'Filter change released the unloaded media' $items.MediaPath
  Switch-DynamicManagerFilter Video;Pump 1200
  Assert ($controls.WallpaperList.Items.Count -eq 3) 'Video filter has wrong behavior'
  Assert ($controls.VideoFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.VideoFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for Video filter'
  Switch-DynamicManagerFilter Video;Pump 500
  Assert ($script:SkinManager.Filter -eq 'All') 'Repeated click did not clear filter'
  Assert ($controls.AllFilter.Foreground -eq $window.Resources['StudioMark'] -and $controls.AllFilter.Background -eq $window.Resources['StudioFace']) 'Wrong selected style for All filter'
  $parent=[Windows.Media.VisualTreeHelper]::GetParent($controls.ImageFilter)
  Assert ($parent.Children[0] -eq $controls.AllFilter -and $parent.Children[1] -eq $controls.ThemeFilter -and $parent.Children[2] -eq $controls.VideoFilter -and $parent.Children[3] -eq $controls.ImageFilter) 'Visual order differs from filter behavior'
  $videos=@(Videos $controls.WallpaperList);$window.Close()
  Wait-Released 'Closed window released its decoders' (@($items.MediaPath)+$rapidPaths)
  'PASS real video thumbnails, mute, minimization, focus preview, busy, filters, close and exclusive media access'
}finally{
  if($script:SkinManager){Stop-DynamicManagerPreview}
  if($window){$window.Close()}
  $script:SkinManager=$null
  if($fixture.StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'codexpage-thumbnail-test-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $fixture -Recurse -Force
  }
}

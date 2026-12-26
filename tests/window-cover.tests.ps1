$ErrorActionPreference='Stop'
# Whether somebody can see a window, with real windows. Most of it happens beside the screen.
# The rest shows for a moment in a corner of it and never takes the keyboard.
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Xaml
Add-Type -Path (Join-Path $PSScriptRoot '../scripts/manager-thumbnails.cs') -ReferencedAssemblies @([Windows.Controls.MediaElement].Assembly.Location,
  [Windows.Media.ImageSource].Assembly.Location,[Windows.DependencyObject].Assembly.Location,[Windows.Markup.IQueryAmbient].Assembly.Location)
function Assert($ok,$message){if(-not $ok){throw $message}}
function Pump([int]$ms){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
Add-Type -Namespace Fixture -Name Native -MemberDefinition @'
[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr CreateWindowExW(int extended,string kind,string title,int style,int left,int top,int width,int height,IntPtr owner,IntPtr menu,IntPtr program,IntPtr unused);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window,int how);
[DllImport("user32.dll")] public static extern bool DestroyWindow(IntPtr window);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr window,int index,int value);
[DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr window,uint key,byte alpha,uint flags);
[DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr window,IntPtr shape,bool redraw);
[DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr window,int attribute,[Out] int[] bounds,int size);
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
[DllImport("gdi32.dll")] public static extern IntPtr CreateEllipticRgn(int left,int top,int right,int bottom);
[DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int left,int top,int right,int bottom);
'@
$windows=[Collections.Generic.List[Windows.Window]]::new();$beside=-10000
# Places are in pixels of the screen, counted from the corner of the test. A window that is not solid can be seen through, but hardly be seen.
function Move-Window($Window,[int]$Left,[int]$Width=240,[int]$Top=0,[int]$Height=140,[int]$From=$beside){
  $Window.Left=$From+$Left/$scale;$Window.Top=$From+$Top/$scale;$Window.Width=$Width/$scale;$Window.Height=$Height/$scale
}
function Show-Window([switch]$Solid,[int]$From=$beside,[int]$Width=240,[int]$Height=140){
  $window=[Windows.Window]@{WindowStyle='None';AllowsTransparency=!$Solid;Background=$(if($Solid){'#202020'}else{'#01000000'});Topmost=$true;ShowActivated=$false;ShowInTaskbar=$false
    WindowStartupLocation='Manual';MinWidth=1;MinHeight=1;Content=[Windows.Controls.Border]::new()}
  $windows.Add($window);Move-Window $window 0 $Width 0 $Height $From;$window.Show();$window
}
# WPF does not allow every kind of window, so these are made by Windows itself: above the others, without a button on the taskbar.
function New-NativeWindow([int]$Extended,[int]$Style=0){
  $at=[int]($beside*$scale);$handle=[Fixture.Native]::CreateWindowExW((0x8000088 -bor $Extended),'Static','',([int]::MinValue -bor $Style),$at,$at,240,140,0,0,0,0)
  Assert ($handle -ne 0) 'Windows did not make a window';$null=[Fixture.Native]::ShowWindow($handle,4);$handle
}
# How long it takes until the answer is $Expected, or -1 when that does not happen in time.
function Measure-Answer([bool]$Expected,[int]$Within){
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while($clock.ElapsedMilliseconds -lt $Within){
    if($cover.Hides($seen,$seen.Content) -eq $Expected){return [int]$clock.ElapsedMilliseconds}
    Pump 50
  }
  -1
}
$look={Pump 100;[DynamicSkin.WindowCover]::Look($PID)}
try{
  Assert ([DynamicSkin.WindowCover]::Look($PID) -ne 2) 'This PowerShell has a window of its own in sight. Run the test from an open terminal'
  $probe=[Windows.Window]@{WindowStyle='None';ShowActivated=$false;ShowInTaskbar=$false;WindowStartupLocation='Manual';Left=$beside;Top=$beside;Width=100;Height=100}
  $windows.Add($probe);$probe.Show();$scale=[Windows.PresentationSource]::FromVisual($probe).CompositionTarget.TransformToDevice.M11;$probe.Close()

  # What other windows leave of one: its size, where they are and whether something of it shows.
  $seen=Show-Window;$first=Show-Window -Solid;$second=Show-Window -Solid;$wrong=@()
  foreach($case in @(
    @(1440,840,@(0,670),@(770,670),$true),    # A gap between two windows, wherever it is.
    @(1440,840,@(0,600),@(610,830),$true),
    @(1200,700,@(55,1145),@(400,200),$true),  # An edge.
    @(1200,700,@(0,1190),@(400,200),$true),
    @(240,140,@(0,78),@(162,78),$true),
    @(1440,840,@(0,700),@(700,740),$false),   # Two windows together hide it.
    @(1440,840,@(0,700),@(702,738),$false),   # A line is nothing to see.
    @(1440,840,@(-90,1600),@(400,200),$false))){
    $width,$height=$case[0,1];Move-Window $seen 0 $width 0 $height
    Move-Window $first $case[2][0] $case[2][1] -30 ($height+60);Move-Window $second $case[3][0] $case[3][1] -30 ($height+60)
    if([DynamicSkin.WindowCover]::Shows($seen,$seen.Content) -ne $case[4]){$wrong+="$width x ${height}: $($case[2] -join '+'), $($case[3] -join '+')"}
  }
  # Below or above instead of beside, and a corner.
  Move-Window $seen 0 800 0 600
  foreach($case in @(0,800,0,560,$true),@(0,800,40,560,$true),@(0,760,0,600,$true),@(0,800,0,600,$false)){
    Move-Window $second -900 10;Move-Window $first $case[0] $case[1] $case[2] $case[3]
    if([DynamicSkin.WindowCover]::Shows($seen,$seen.Content) -ne $case[4]){$wrong+="800 x 600: $($case[0..3] -join ' ')"}
  }
  Move-Window $first 0 760 0 600;Move-Window $second 300 500 0 570
  if(![DynamicSkin.WindowCover]::Shows($seen,$seen.Content)){$wrong+='a corner'}
  # The top window splits the bottom right corner into two strips of three pixels. Together they show 100 x 6.
  Move-Window $second 0 700 0 597;Move-Window $first 0 800 0 594
  if(![DynamicSkin.WindowCover]::Shows($seen,$seen.Content)){$wrong+='a split corner'}
  Move-Window $first 0 800 0 597
  if([DynamicSkin.WindowCover]::Shows($seen,$seen.Content)){$wrong+='only a three-pixel line'}
  Assert (!$wrong.Count) "Wrong about what these windows leave to see: $($wrong -join '; ')"

  # Not every window hides what is below it.
  Move-Window $seen 0;Move-Window $first 0;$first.Hide();$second.Hide();$answers=[ordered]@{}
  $check={param($name)$answers[$name]=[DynamicSkin.WindowCover]::Shows($seen,$seen.Content)}
  # Windows of other desktops are still there, but Windows keeps them out of sight. It calls that a cloak.
  $cloak={param($handle,[int]$on)Assert ([Fixture.Native]::DwmSetWindowAttribute($handle,13,[ref]$on,4) -eq 0) 'Windows did not hide a window';Pump 100}
  # On systems with invisible resize borders, the outer rectangle alone would cover the whole window.
  $handle=New-NativeWindow 0 0xC40000
  try{
    $bounds=New-Object int[] 4
    if([Fixture.Native]::DwmGetWindowAttribute($handle,9,$bounds,16) -eq 0 -and $bounds[2] -gt $bounds[0] -and $bounds[2]-$bounds[0] -le 232){
      Assert ([DynamicSkin.WindowCover]::Shows($seen,$seen.Content)) 'An invisible resize border hides a visible strip'
    }
  }finally{$null=[Fixture.Native]::DestroyWindow($handle)}
  $handle=New-NativeWindow 0;& $check 'solid';& $cloak $handle 1;& $check 'other desktop';& $cloak $handle 0;& $check 'back'
  foreach($case in @('round',$true,240),@('whole',$false,240),@('smaller',$false,200)){
    $shape=if($case[1]){[Fixture.Native]::CreateEllipticRgn(0,0,240,140)}else{[Fixture.Native]::CreateRectRgn(0,0,$case[2],140)}
    $null=[Fixture.Native]::SetWindowRgn($handle,$shape,$false);& $check $case[0]
  }
  $null=[Fixture.Native]::SetWindowRgn($handle,[IntPtr]::Zero,$false);& $check 'no shape'
  $null=[Fixture.Native]::SetWindowLong($handle,-20,0x80000A8);& $check 'click-through';$null=[Fixture.Native]::DestroyWindow($handle)
  $handle=New-NativeWindow 0x80000;& $check 'own pixels'
  foreach($case in @('opaque',255,2),@('faint',200,2),@('colour',255,1)){$null=[Fixture.Native]::SetLayeredWindowAttributes($handle,0,$case[1],$case[2]);& $check $case[0]}
  $null=[Fixture.Native]::DestroyWindow($handle)
  $handle=New-NativeWindow 0x200000;& $check 'own surface';$null=[Fixture.Native]::DestroyWindow($handle)
  $own=[Windows.Interop.WindowInteropHelper]::new($seen).Handle;& $cloak $own 1;& $check 'itself on another desktop';& $cloak $own 0;& $check 'itself back'
  $handle=New-NativeWindow 0x200000 0xC00000;& $check 'own surface with a title';$null=[Fixture.Native]::DestroyWindow($handle)
  $first.Show();& $check 'window'
  $first.WindowState='Minimized';& $check 'minimized';$first.WindowState='Normal'
  $first.Hide();& $check 'hidden'
  # A program that lays an empty window over everything, first alone and then above one that hides it.
  $overlay=Show-Window;& $check 'overlay'
  $first.Show();$overlay.Topmost=$false;$overlay.Topmost=$true;& $check 'both'
  $overlay.Close()
  # Only the part of an element within its window counts, and one without a size by its place.
  $seen.Content=[Windows.Controls.Border]@{Width=900;Height=90;HorizontalAlignment='Left'};$seen.UpdateLayout();& $check 'wide element'
  $seen.Content=[Windows.Controls.Border]@{Width=0;Height=0};$seen.UpdateLayout();& $check 'empty element'
  $first.Hide();& $check 'empty element in sight'
  $list=($answers.GetEnumerator()|ForEach-Object{"$($_.Key)=$([int]$_.Value)"}) -join ', '
  Assert ($list -eq ('solid=0, other desktop=1, back=0, round=1, whole=0, smaller=1, no shape=0, click-through=1, own pixels=1, opaque=0, faint=1, colour=1, own surface=1, itself on another desktop=0, itself back=1, own surface with a title=0, window=0, minimized=1, hidden=1, overlay=1, both=0, ' +
    'wide element=0, empty element=0, empty element in sight=1')) "Wrong about windows that can be seen through (1 = shows): $list"

  # The answer changes slowly to hidden and at once back.
  $seen.Content=[Windows.Controls.Border]::new();$seen.UpdateLayout();$cover=[DynamicSkin.WindowCover]::new()
  Assert ((Measure-Answer $true 4000) -eq -1) 'A window in sight counts as hidden'
  $first.Show()
  $after=Measure-Answer $true 6000
  Assert ($after -ge 2500) "A covered window counted as hidden after $after ms, expected about 3000"
  # Nobody looked for a while. The next look is not an old answer.
  Move-Window $first 120
  $after=Measure-Answer $false 1500
  Assert ($after -ge 0) 'A window that shows again still counts as hidden'
  Move-Window $first 0
  Assert ((Measure-Answer $true 6000) -ge 0) 'A window that is covered again counts as seen'
  # At once after somebody came back to it.
  $first.Hide();$cover.Reset()
  Assert ((Measure-Answer $false 40) -ge 0) 'A look after the return waits'
  $seen.WindowState='Minimized'
  Assert ((Measure-Answer $true 6000) -ge 0) 'A minimized window counts as seen'
  $seen.Close();$first.Close();$second.Close()

  # The same look at another program, as the check of a hidden Codex uses it.
  $shown=Show-Window -From 40 -Width 120 -Height 60;$answers=@(& $look)
  Assert ($answers[0] -eq 2) 'A window on the screen does not count as shown, or another topmost window lies over this test'
  $shown.ResizeMode='NoResize';$answers+=& $look
  $shown.ResizeMode='CanResize';$shown.Left=[Windows.SystemParameters]::VirtualScreenLeft-2000;$answers+=& $look
  $shown.Left=40;$answers+=& $look
  $above=Show-Window -From 40 -Width 120 -Height 60;$above.ResizeMode='NoResize';$answers+=& $look
  $above.Close();$above=Show-Window -Solid -From 40 -Width 120 -Height 60;$above.ResizeMode='NoResize';$answers+=& $look
  $above.Close();$shown.WindowState='Minimized';$answers+=& $look
  $shown.Hide();$answers+=& $look
  Assert (($answers -join ' ') -eq '2 1 1 2 2 1 1 1') "Wrong look at a window that shows, cannot be maximized, is off the screen, shows, is below an empty window, covered, minimized and hidden: $answers"
  $ended=Start-Process -FilePath "$env:SystemRoot\System32\whoami.exe" -WindowStyle Hidden -PassThru;$ended.WaitForExit()
  $number=$ended.Id;$ended.Dispose()
  Assert ([DynamicSkin.WindowCover]::Look($number) -eq 0) 'A program that has ended counts as running'
}finally{foreach($window in $windows){$window.Close()}}
'PASS windows in sight, covered, partly covered, below windows to see through, minimized, off the screen and gone'

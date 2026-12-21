$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
. (Join-Path $repo 'scripts/skin-manager.ps1')
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-window-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$file=Join-Path $root 'manager-window.json'
# A main monitor and a smaller one to its left, as Windows reports them.
$main=[Windows.Rect]::new(0,0,1920,1040);$left=[Windows.Rect]::new(-1366,120,1366,728)
function New-Place($Left,$Top,$Width){[pscustomobject]@{schema=1;left=$Left;top=$Top;width=$Width}}
$window=$null
try{
  $place=Get-DynamicWindowPlacement (New-Place 300 100 1200) @($main,$left)
  Assert ($place.Left -eq 300 -and $place.Top -eq 100 -and $place.Width -eq 1200 -and $place.Height -eq 700) 'A valid place was changed'
  $place=Get-DynamicWindowPlacement (New-Place -1300 150 1100) @($main,$left)
  Assert ($place.Left -eq -1300 -and $place.Top -eq 150 -and $place.Width -eq 1100) 'The second monitor was not kept'
  # Unplugged: that place no longer exists, so the default centred window is used.
  Assert (!(Get-DynamicWindowPlacement (New-Place -1300 150 1100) @($main))) 'A window was restored outside every monitor'
  Assert (!(Get-DynamicWindowPlacement (New-Place 100 1500 1100) @($main))) 'A window was restored below the screen'
  # Lower resolution: shrink and move until the whole window fits.
  $small=[Windows.Rect]::new(0,0,1280,680)
  $place=Get-DynamicWindowPlacement (New-Place 700 500 1400) @($small)
  Assert ($place.Left -ge 0 -and $place.Top -ge 0 -and $place.Left+$place.Width -le 1280.01 -and $place.Top+$place.Height -le 680.01 -and [Math]::Abs($place.Width*7/12-$place.Height) -lt 0.01) 'The window does not fit a smaller screen'
  foreach($bad in (New-Place 'x' 0 1000),(New-Place 0 0 'NaN'),(New-Place 0 $null 1000),(New-Place 1e9 0 1000),$null){Assert (!(Get-DynamicWindowPlacement $bad @($main))) 'A damaged record was used'}

  # On this computer the main area must match what WPF itself reports, also when
  # another component looked at the screens before WPF was ready.
  foreach($early in $false,$true){
    $probe='$ProgressPreference=''SilentlyContinue'';'+$(if($early){'Add-Type -AssemblyName System.Windows.Forms;$null=[Windows.Forms.Screen]::PrimaryScreen.Bounds;'})
    $probe+='. '''+(Join-Path $repo 'scripts/manager/window.ps1').Replace("'","''")+''';Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase;'
    $probe+='$areas=@(Get-DynamicMonitorAreas);$work=[Windows.SystemParameters]::WorkArea;@($areas|Where-Object {[Math]::Abs($_.Left-$work.Left) -lt 1 -and [Math]::Abs($_.Top-$work.Top) -lt 1 -and [Math]::Abs($_.Width-$work.Width) -lt 1 -and [Math]::Abs($_.Height-$work.Height) -lt 1}).Count'
    $found=& powershell.exe -STA -NoProfile -ExecutionPolicy RemoteSigned -EncodedCommand ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($probe)))
    Assert ($found -eq 1) "The main monitor was measured wrongly (early=$early)"
  }

  function Get-DynamicMonitorAreas {$main;$left}
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$default=$window.Width
  Restore-DynamicWindowPlacement $window $root
  Assert ($window.Width -eq $default -and $window.WindowStartupLocation -eq 'CenterScreen') 'A first start must use the default size and place'
  $window.Left=-1200;$window.Top=200;$window.Width=1000;$window.Height=1000*7/12
  Save-DynamicWindowPlacement $window $root
  $window.Width=1300;$window.Left=10;$window.Top=10
  Restore-DynamicWindowPlacement $window $root
  Assert ($window.Left -eq -1200 -and $window.Top -eq 200 -and $window.Width -eq 1000 -and $window.WindowStartupLocation -eq 'Manual') 'Size and place were not restored'

  # Enlarging stays on the monitor the window is on, and is not remembered as the normal size.
  Switch-DynamicManagerZoom $window
  Assert ($window.Left -ge $left.Left -and $window.Left+$window.Width -le $left.Right -and $window.Top -ge $left.Top -and $window.Top+$window.Height -le $left.Bottom -and $window.Width -gt 1000) ("Enlarged on the wrong monitor: $($window.Left),$($window.Top) $($window.Width)")
  Save-DynamicWindowPlacement $window $root
  Assert (([IO.File]::ReadAllText($file)|ConvertFrom-Json).width -eq 1000) 'The enlarged size replaced the normal one'
  Switch-DynamicManagerZoom $window
  Assert ($window.Left -eq -1200 -and $window.Width -eq 1000) 'The previous size did not come back'
  $window.Left=200;$window.Top=50
  Switch-DynamicManagerZoom $window
  Assert ($window.Left -ge 0 -and $window.Width -gt 1400) 'Enlarging on the main monitor changed'

  # Unreadable files never block the start or the exit.
  foreach($text in '','{','[]','{"schema":2,"left":1,"top":1,"width":1000}','{"schema":1}',('x'*9000)){
    [IO.File]::WriteAllText($file,$text);$window.Left=77;Restore-DynamicWindowPlacement $window $root
    Assert ($window.Left -eq 77) "A damaged file moved the window: $text"
  }
  $locked=[IO.File]::Open($file,'Open','ReadWrite','None')
  try{Save-DynamicWindowPlacement $window $root;Restore-DynamicWindowPlacement $window $root}finally{$locked.Dispose()}
  Assert (!@(Get-ChildItem $root -Filter '*.tmp*').Count) 'A failed save left temporary files'
  'PASS window size and place, unplugged and smaller monitors, enlarging on a second monitor and damaged records'
}finally{
  if($window){$window.Close()}
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-window-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

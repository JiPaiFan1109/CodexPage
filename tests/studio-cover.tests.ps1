$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
Add-Type -AssemblyName System.Drawing
function Assert-Cover($ok,$message){if(!$ok){throw $message}}
function Wait-Cover([int]$ms){
  $frame=New-Object Windows.Threading.DispatcherFrame
  $timer=New-Object Windows.Threading.DispatcherTimer
  $timer.Interval=[timespan]::FromMilliseconds($ms)
  $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure())
  $timer.Start()
  [Windows.Threading.Dispatcher]::PushFrame($frame)
}
function New-Cover($file,$w,$h,[Drawing.Color]$color){
  $bmp=[Drawing.Bitmap]::new($w,$h)
  $dc=[Drawing.Graphics]::FromImage($bmp)
  try{$dc.Clear($color);$bmp.Save($file,[Drawing.Imaging.ImageFormat]::Png)}
  finally{$dc.Dispose();$bmp.Dispose()}
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('studio-cover-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$window=New-DynamicSkinManagerWindow -StateRoot $root
$hero=$window.FindName('Hero')
$image=$window.FindName('HeroImage')
$cover=$window.Resources['GalleryCover']
$wide=Join-Path $root 'wide.png'
$tall=Join-Path $root 'tall.png'
New-Cover $wide 2000 240 'Red'
New-Cover $tall 1024 2048 'Blue'
try{
  $window.Width=1440;$window.Height=840
  $window.Content.Measure([Windows.Size]::new(1440,840))
  $window.Content.Arrange([Windows.Rect]::new(0,0,1440,840))
  foreach($last in $tall,$wide){
    foreach($i in 1..100){$cover.Select(@($tall,$wide)[$i%2],$null)}
    $cover.Select($last,$null)
    $limit=[datetime]::UtcNow.AddSeconds(5)
    while(!$image.Source -and [datetime]::UtcNow -lt $limit){Wait-Cover 30}
    Assert-Cover ($image.Source -and $image.Source.IsFrozen) 'High resolution cover was not decoded'
    $pixel=[byte[]]::new(4)
    $image.Source.CopyPixels([Windows.Int32Rect]::new(0,0,1,1),$pixel,4,0)
    if($last -eq $tall){Assert-Cover ($image.Source.PixelHeight -eq 1600 -and $pixel[0] -eq 255) 'Portrait selection replaced by a stale image'}
    else{Assert-Cover ($image.Source.PixelWidth -eq 1600 -and $pixel[2] -eq 255) 'Landscape selection replaced by a stale image'}
    $window.Content.Measure([Windows.Size]::new(1440,840))
    $window.Content.Arrange([Windows.Rect]::new(0,0,1440,840))
    $window.Content.UpdateLayout()
    $center=$image.TranslatePoint([Windows.Point]::new($image.ActualWidth/2,$image.ActualHeight/2),$hero)
    Assert-Cover ([math]::Abs($center.Y-$hero.ActualHeight/2) -le 1 -and [math]::Abs($center.X-$hero.ActualWidth/2) -le 1) 'Off-center crop'
    Assert-Cover ($image.Parent.ClipToBounds -and $image.ActualWidth -ge $hero.ActualWidth-1 -and $image.ActualHeight -ge $hero.ActualHeight-1) 'Blank edges or overflow on the banner'
    [IO.File]::Open($last,'Open','ReadWrite','None').Dispose()
  }
  $fallback=$image.Source
  $cover.Select((Join-Path $root 'missing.png'),$fallback)
  Wait-Cover 350
  Assert-Cover ([object]::ReferenceEquals($image.Source,$fallback)) 'Missing image lost the thumbnail'
  $cover.Select($tall,$fallback)
}finally{
  $window.Close()
  [IO.File]::Delete($tall)
  [IO.File]::Delete($wide)
}
Wait-Cover 250
Assert-Cover (!$image.Source) 'Window closure retained a cover'
'PASS: 200 cover changes, wide and tall centered crops, fallback and release'

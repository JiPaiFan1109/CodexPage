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
# A phone photo: stored lying down, left half red, with the note to turn it.
function New-Photo($file,[int]$orientation){
  $bytes=[byte[]]::new(64*48*3)
  for($y=0;$y -lt 48;$y++){for($x=0;$x -lt 64;$x++){$bytes[($y*64+$x)*3+$(if($x -lt 32){2}else{0})]=255}}
  $picture=[Windows.Media.Imaging.BitmapSource]::Create(64,48,96,96,[Windows.Media.PixelFormats]::Bgr24,$null,$bytes,192)
  $note=[Windows.Media.Imaging.BitmapMetadata]::new('jpg');$note.SetQuery('/app1/ifd/{ushort=274}',[uint16]$orientation)
  $encoder=[Windows.Media.Imaging.JpegBitmapEncoder]::new()
  $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($picture,$null,$note,$null))
  $file=[IO.File]::Create($file);try{$encoder.Save($file)}finally{$file.Dispose()}
}
function Get-RedSide($picture){
  $rgb=[Windows.Media.Imaging.FormatConvertedBitmap]::new($picture,[Windows.Media.PixelFormats]::Bgr24,$null,0)
  $w=$rgb.PixelWidth;$h=$rgb.PixelHeight
  $sides=[ordered]@{left=@(4,[int]($h/2));right=@(($w-5),[int]($h/2));top=@([int]($w/2),4);bottom=@([int]($w/2),($h-5))}
  # The colours meet in the middle of the other two sides, so compare with the opposite side.
  $red=@{};foreach($side in $sides.Keys){$pixel=[byte[]]::new(3);$rgb.CopyPixels([Windows.Int32Rect]::new($sides[$side][0],$sides[$side][1],1,1),$pixel,3,0);$red[$side]=[int]$pixel[2]}
  if($w -gt $h){if($red.left -gt $red.right){'left'}else{'right'}}elseif($red.top -gt $red.bottom){'top'}else{'bottom'}
}
$photo=Join-Path $root 'photo.jpg'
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
  foreach($case in @(1,'left',64),@(3,'right',64),@(6,'top',48),@(8,'bottom',48)){
    New-Photo $photo $case[0]
    $cover.Select($photo,$null)
    $limit=[datetime]::UtcNow.AddSeconds(5)
    while(!$image.Source -and [datetime]::UtcNow -lt $limit){Wait-Cover 30}
    Assert-Cover ($image.Source.PixelWidth -eq $case[2] -and (Get-RedSide $image.Source) -eq $case[1]) "The cover of a photo with orientation $($case[0]) is not upright"
    $full=Read-DynamicManagerBitmap $photo 64
    Assert-Cover ($full.PixelWidth -eq $case[2] -and (Get-RedSide $full) -eq $case[1]) "The preview of a photo with orientation $($case[0]) is not upright"
    [IO.File]::Delete($photo)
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
'PASS: 200 cover changes, wide and tall centered crops, upright photos, fallback and release'

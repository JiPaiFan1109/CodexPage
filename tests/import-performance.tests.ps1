$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. "$repo/scripts/media.ps1";Initialize-DynamicMedia $repo
. "$repo/scripts/wallpaper-library.ps1"
function Assert($c,$m){if(-not $c){throw $m}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('fast-import-'+[guid]::NewGuid().ToString('N'))
try{
 $source=Join-Path $repo 'docs/media/earth-demo.mp4'
 $hash=(Get-FileHash $source).Hash
 $timer=[Diagnostics.Stopwatch]::StartNew()
 $first=Import-DynamicWallpaper $source Video $root
 $timer.Stop();$firstMs=$timer.ElapsedMilliseconds
 Assert ((Get-FileHash $first.Item.MediaPath).Hash -eq $hash) 'Compatible MP4 was unnecessarily transcoded'
 $original=${function:New-DynamicPreparedMedia}
 function New-DynamicPreparedMedia {throw 'Duplicate import reached expensive media preparation'}
 try{$timer.Restart();$second=Import-DynamicWallpaper $source Video $root;$timer.Stop()}finally{Set-Item Function:New-DynamicPreparedMedia $original}
 Assert ($second.AlreadyExists -and $second.Item.Id -eq $first.Item.Id) 'Early duplicate check failed'
 "PASS: lossless compatible MP4 import ${firstMs}ms, duplicate $($timer.ElapsedMilliseconds)ms"

 # A large library: importing or deleting one wallpaper must not read every other entry in full.
 Add-Type -AssemblyName System.Drawing
 function Save-Picture([string]$Path,[string]$Color,[string]$Format){
  $bitmap=[Drawing.Bitmap]::new(96,54);$graphics=[Drawing.Graphics]::FromImage($bitmap)
  try{$graphics.Clear([Drawing.ColorTranslator]::FromHtml($Color));$bitmap.Save($Path,[Drawing.Imaging.ImageFormat]::$Format)}finally{$graphics.Dispose();$bitmap.Dispose()}
 }
 $large=Join-Path $root 'large';$items=(Get-DynamicWallpaperPaths $large).Items
 $red=Join-Path $root 'red.png';$blue=Join-Path $root 'blue.bmp';$green=Join-Path $root 'green.png'
 Save-Picture $red '#aa1122' Png;Save-Picture $blue '#1122aa' Bmp;Save-Picture $green '#11aa22' Png
 $redItem=(Import-DynamicWallpaper $red Image $large).Item
 $blueItem=(Import-DynamicWallpaper $blue Image $large).Item
 $template=[IO.File]::ReadAllText((Join-Path $items ($redItem.Id+'/item.json')))
 foreach($n in 1..60){
  $id='{0:x32}' -f $n;$folder=Join-Path $items $id;$null=[IO.Directory]::CreateDirectory($folder)
  [IO.File]::Copy($redItem.MediaPath,(Join-Path $folder 'wallpaper.png'))
  [IO.File]::WriteAllText((Join-Path $folder 'item.json'),$template.Replace($redItem.Id,$id).Replace($redItem.Sha256,('{0:x64}' -f $n)))
 }
 # Entries that cannot be read, or whose picture was changed, are no reason to skip an import.
 [IO.File]::WriteAllText((Join-Path $items (('{0:x32}' -f 1)+'/item.json')),('{"sha256":"'+$redItem.Sha256+'"'))
 $changed='{0:x32}' -f 2
 [IO.File]::WriteAllText((Join-Path $items ($changed+'/item.json')),$template.Replace($redItem.Id,$changed).Replace($redItem.Sha256,(Get-FileHash $green).Hash.ToLowerInvariant()))
 $read=${function:Read-DynamicWallpaperItem};$script:reads=0
 function Read-DynamicWallpaperItem {param([string]$Directory,[string]$Id)$script:reads++;& $read $Directory $Id}
 $timer.Restart();$added=Import-DynamicWallpaper $green Image $large;$addedMs=$timer.ElapsedMilliseconds
 Assert (!$added.AlreadyExists -and $added.Item.IsAvailable) 'A changed picture was taken for the imported one'
 Assert ($script:reads -le 5) "Importing one picture read $($script:reads) entries"
 $script:reads=0;$timer.Restart()
 Assert ((Import-DynamicWallpaper $red Image $large).Item.Id -eq $redItem.Id) 'A known picture was imported again'
 $converted=Import-DynamicWallpaper $blue Image $large
 Assert ($converted.AlreadyExists -and $converted.Item.Id -eq $blueItem.Id) 'A known picture that was converted was imported again'
 $knownMs=$timer.ElapsedMilliseconds;$script:reads=0;$timer.Restart()
 Remove-DynamicWallpaper $large $added.Item.Id
 Assert (!(Test-Path (Join-Path $items $added.Item.Id)) -and $script:reads -le 2) "Deleting one picture read $($script:reads) entries"
 "PASS: 62 entries, import ${addedMs}ms, two known pictures ${knownMs}ms, delete $($timer.ElapsedMilliseconds)ms"
}finally{if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path $root)){Remove-Item -LiteralPath $root -Recurse -Force}}

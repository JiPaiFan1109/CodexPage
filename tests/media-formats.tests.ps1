$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
function Assert($condition,$message){if(-not $condition){throw $message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('media-formats-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
try {
  Add-Type -AssemblyName System.Drawing
  $bitmap=[Drawing.Bitmap]::new(48,32)
  try{
    $bitmap.SetPixel(1,1,[Drawing.Color]::Red)
    foreach($extension in @('bmp','tiff')){
      $format=[Drawing.Imaging.ImageFormat]::Bmp;if($extension -eq 'tiff'){$format=[Drawing.Imaging.ImageFormat]::Tiff}
      $source=Join-Path $root ('中文 空格 & '+$extension+'.'+$extension)
      $bitmap.Save($source,$format)
      $result=Import-DynamicWallpaper $source Image (Join-Path $root 'state')
      Assert ($result.Item.IsAvailable -and $result.Item.Kind -eq 'Image' -and $result.Item.MediaPath.EndsWith('.png')) "$extension was not normalized to PNG"
      $image=[Drawing.Bitmap]::new($result.Item.MediaPath)
      try{Assert ($image.Width -eq 48 -and $image.Height -eq 32 -and $image.GetPixel(1,1).R -eq 255) 'Image conversion changed dimensions or pixels'}finally{$image.Dispose()}
    }
    # Pictures from the web often carry the extension of another format.
    $png=Join-Path $root 'saved.jpg';$bitmap.SetPixel(2,2,[Drawing.Color]::Lime);$bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
    $jpeg=Join-Path $root 'saved.png';$bitmap.SetPixel(3,3,[Drawing.Color]::Blue);$bitmap.Save($jpeg,[Drawing.Imaging.ImageFormat]::Jpeg)
    $jfif=Join-Path $root 'saved from chrome.jfif';$bitmap.SetPixel(4,4,[Drawing.Color]::White);$bitmap.Save($jfif,[Drawing.Imaging.ImageFormat]::Jpeg)
    $webp=Join-Path $root 'photo.jpg'
    [IO.File]::WriteAllBytes($webp,[Convert]::FromBase64String('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='))
    foreach($case in @(@($png,'.png'),@($jpeg,'.jpg'),@($jfif,'.jpg'),@($webp,'.webp'))){
      $result=Import-DynamicWallpaper $case[0] Image (Join-Path $root 'state')
      Assert ($result.Item.IsAvailable -and [IO.Path]::GetExtension($result.Item.MediaPath) -ceq $case[1]) "$($case[0]) was stored as $($result.Item.MediaPath)"
      Assert ((Get-FileHash $result.Item.MediaPath).Hash -eq (Get-FileHash $case[0]).Hash) 'The picture itself changed'
      Assert (Import-DynamicWallpaper $case[0] Image (Join-Path $root 'state')).AlreadyExists 'A renamed picture was imported twice'
    }
  }finally{$bitmap.Dispose()}
  $text=Join-Path $root 'text.jfif';[IO.File]::WriteAllText($text,'not an image')
  $failure=$null;try{Import-DynamicWallpaper $text Image (Join-Path $root 'state')|Out-Null}catch{$failure=Get-DynamicUserFailure $_.Exception Import}
  Assert ($failure.Code -eq 'D07-dimensions') "A damaged jfif file was not explained: $($failure.Code)"
  $bad=Join-Path $root 'corrupt.bmp';[IO.File]::WriteAllText($bad,'not an image')
  $failed=$false;try{Import-DynamicWallpaper $bad Image (Join-Path $root 'state')|Out-Null}catch{$failed=$true}
  Assert $failed 'Corrupt image was accepted'
  Assert (@(Get-ChildItem (Join-Path $root 'state/wallpaper-library/staging')).Count -eq 0) 'Failed conversion leaked staging files'
  'PASS: BMP/TIFF pixel preservation, pictures under a wrong extension, Unicode paths, corrupt input and staging cleanup'
}finally{if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase)){Remove-Item -LiteralPath $root -Recurse -Force}}

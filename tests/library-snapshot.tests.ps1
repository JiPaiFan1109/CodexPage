$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/wallpaper-library.ps1')
$script:scans=0
function Test-DreamSkinExternalSourceMissing {return $false}
function Test-DreamSkinPaused {return $false}
function Read-DynamicCurrentVideo {[pscustomobject]@{filePath='C:\Skin\video.mp4';expectedSha256='hash'}}
function Get-DynamicWallpaperItems {$script:scans++;return @($item)}
$item=[pscustomobject]@{Id='selected';IsAvailable=$true;Kind='Video';MediaPath='C:\Skin\video.mp4';Sha256='hash'}
$status=Get-DynamicWallpaperStatus 'C:\Skin' -Items @($item)
if($status.CurrentId -ne 'selected' -or $script:scans -ne 0){throw 'Status must use the freshly loaded gallery snapshot without rescanning'}
$status=Get-DynamicWallpaperStatus 'C:\Skin' -Items @()
if($status.CurrentId -or -not $status.HasExternalCurrent -or $script:scans -ne 0){throw 'An explicitly empty snapshot must remain empty'}
$status=Get-DynamicWallpaperStatus 'C:\Skin'
if($status.CurrentId -ne 'selected' -or $script:scans -ne 1){throw 'Standalone status must still load fresh items'}
# The picture in use was checked when it was applied. Every operation of the manager ends
# with this status, so it must not start Node for the size of that picture again.
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
function Test-DreamSkinExternalSourceMissing {return $false}
function Test-DreamSkinPaused {return $false}
function Read-DynamicCurrentVideo {return $null}
function Get-DreamSkinNodeRuntime {throw 'Node was started for a status'}
$root=Join-Path ([IO.Path]::GetTempPath()) ('status-image-'+[guid]::NewGuid().ToString('N'))
try{
  $active=Join-Path $root 'active-theme';$null=[IO.Directory]::CreateDirectory($active)
  $image=Join-Path $active 'picture.png';[IO.File]::WriteAllBytes($image,[byte[]](1..64))
  [IO.File]::WriteAllText((Join-Path $active 'theme.json'),'{"schemaVersion":1,"id":"status-image","name":"Status","image":"picture.png"}')
  $hash=(Get-FileHash -LiteralPath $image -Algorithm SHA256).Hash.ToLowerInvariant()
  $items=foreach($id in 'other','picture'){[pscustomobject]@{Id=$id;IsAvailable=$true;Kind='Image';MediaPath=$image;Sha256=$(if($id -eq 'picture'){$hash}else{'0'});External=$false;SourceBound=$false}}
  $status=Get-DynamicWallpaperStatus $root -Items $items
  if($status.Error -or $status.CurrentId -ne 'picture'){throw "Picture status: $($status.CurrentId) $($status.Error)"}
}finally{if(Test-Path -LiteralPath $root){Remove-Item -LiteralPath $root -Recurse -Force}}
'PASS shared gallery snapshot, empty collection, and standalone refresh'

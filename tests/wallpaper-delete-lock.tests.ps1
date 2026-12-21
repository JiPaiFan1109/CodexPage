$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
$state=Join-Path ([IO.Path]::GetTempPath()) ('wallpaper-delete-lock-'+[guid]::NewGuid().ToString('N'))
$handle=$worker=$null
function Add-Wallpaper {
  $id=[guid]::NewGuid().ToString('N');$directory=Join-Path (Get-DynamicWallpaperPaths $state).Items $id
  $null=[IO.Directory]::CreateDirectory($directory)
  $media=Join-Path $directory 'wallpaper.mp4';[IO.File]::WriteAllBytes($media,[byte[]](1..200))
  [IO.File]::WriteAllText((Join-Path $directory 'thumbnail.png'),'poster')
  $entry=[ordered]@{schema='codex-dynamic-skin-wallpaper/1';id=$id;name='fixture';kind='Video';mediaFile='wallpaper.mp4';thumbnailFile='thumbnail.png';size=200
    sha256=(Get-FileHash -LiteralPath $media -Algorithm SHA256).Hash.ToLowerInvariant();importedAtUtc=[datetime]::UtcNow.ToString('o');sources=@('Local')}
  [IO.File]::WriteAllText((Join-Path $directory 'item.json'),($entry|ConvertTo-Json))
  return [pscustomobject]@{Id=$id;Directory=$directory;Media=$media}
}
function Open-Media([string]$Path){return [IO.File]::Open($Path,'Open','Read','Read')}
try{
  $null=[IO.Directory]::CreateDirectory($state)
  # Windows Media lets go of a video a moment after the gallery closed its player.
  $item=Add-Wallpaper;$handle=Open-Media $item.Media
  $worker=[PowerShell]::Create();$null=$worker.AddScript('param($held) Start-Sleep -Milliseconds 2500;$held.Dispose()').AddArgument($handle)
  $release=$worker.BeginInvoke()
  Remove-DynamicWallpaper $state $item.Id
  $null=$worker.EndInvoke($release)
  Assert (!(Test-Path -LiteralPath $item.Directory)) 'Released wallpaper was not deleted'

  # An unrelated file must not be swept up, even if it arrives while the player is closing.
  $item=Add-Wallpaper
  $extra=Join-Path $item.Directory 'keep[1].txt'
  [IO.File]::WriteAllText($extra,'unrelated')
  [IO.File]::SetAttributes($extra,[IO.FileAttributes]::Hidden)
  $failure=$null
  try{Remove-DynamicWallpaper $state $item.Id}catch{$failure=$_.Exception}
  Assert ($failure -and (Get-DynamicUserFailure $failure Delete).Code -eq 'C04') 'Unknown files must stop deletion'
  Assert ((Get-DynamicWallpaperItem $state $item.Id).IsAvailable -and [IO.File]::ReadAllText($extra) -eq 'unrelated') 'Unexpected file or wallpaper was removed'
  [IO.File]::Delete($extra)

  # A thumbnail that was not in the original inventory must not join a retry.
  $thumb=Join-Path $item.Directory 'thumbnail.png'
  [IO.File]::Delete($thumb)
  $handle=Open-Media $item.Media
  $worker.Dispose()
  $worker=[PowerShell]::Create()
  $null=$worker.AddScript('param($held,$file) Start-Sleep -Milliseconds 1500;[IO.File]::WriteAllText($file,"new");$held.Dispose()').AddArgument($handle).AddArgument($thumb)
  $release=$worker.BeginInvoke()
  $failure=$null
  try{Remove-DynamicWallpaper $state $item.Id}catch{$failure=$_.Exception}
  $null=$worker.EndInvoke($release)
  Assert ($failure -and (Get-DynamicUserFailure $failure Delete).Code -eq 'C04') 'Changed inventory must stop deletion'
  Assert ((Get-DynamicWallpaperItem $state $item.Id).IsAvailable -and [IO.File]::ReadAllText($thumb) -eq 'new') 'A concurrent update was lost'
  Remove-DynamicWallpaper $state $item.Id
  Assert (![IO.Directory]::Exists($item.Directory)) 'A new request should accept a stable thumbnail'

  # A lasting lock is reported, and the wallpaper stays complete for another attempt.
  foreach($locked in 'wallpaper.mp4','thumbnail.png','item.json'){
    $item=Add-Wallpaper;$handle=Open-Media (Join-Path $item.Directory $locked);$failure=$null
    $clock=[Diagnostics.Stopwatch]::StartNew()
    try{Remove-DynamicWallpaper $state $item.Id}catch{$failure=$_.Exception}
    Assert ($failure -and $clock.Elapsed.TotalSeconds -lt 25) 'A locked wallpaper must fail in bounded time'
    Assert ((Get-DynamicUserFailure $failure Delete).Code -eq 'file-busy') ('Wrong advice for a locked wallpaper: '+(Get-DynamicUserFailure $failure Delete).Message)
    $left=(Get-ChildItem -LiteralPath $item.Directory -File|Sort-Object Name|ForEach-Object Name) -join ','
    Assert ($left -eq 'item.json,thumbnail.png,wallpaper.mp4') "A failed deletion with $locked locked left only: $left"
    $handle.Dispose()
    Assert (Get-DynamicWallpaperItem $state $item.Id).IsAvailable "After releasing $locked the wallpaper must still be available"
    Remove-DynamicWallpaper $state $item.Id
    Assert (!(Test-Path -LiteralPath $item.Directory)) 'Wallpaper could not be deleted after the lock ended'
  }
  'PASS deletion waits for a released video; unknown files, changed inventory and persistent locks preserve the item'
}finally{
  if($handle){$handle.Dispose()};if($worker){$worker.Dispose()}
  if([IO.Path]::GetFullPath($state).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'wallpaper-delete-lock-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $state)){Remove-Item -LiteralPath $state -Recurse -Force}
}

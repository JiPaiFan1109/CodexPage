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

  # A lasting lock is reported, and the wallpaper stays complete for another attempt.
  $item=Add-Wallpaper;$handle=Open-Media $item.Media;$failure=$null
  $clock=[Diagnostics.Stopwatch]::StartNew()
  try{Remove-DynamicWallpaper $state $item.Id}catch{$failure=$_.Exception}
  Assert ($failure -and $clock.Elapsed.TotalSeconds -lt 25) 'A locked wallpaper must fail in bounded time'
  Assert ((Get-DynamicUserFailure $failure Delete).Code -eq 'file-busy') ('Wrong advice for a locked wallpaper: '+(Get-DynamicUserFailure $failure Delete).Message)
  $left=(Get-ChildItem -LiteralPath $item.Directory -File|Sort-Object Name|ForEach-Object Name) -join ','
  Assert ($left -eq 'item.json,thumbnail.png,wallpaper.mp4') "A failed deletion left only: $left"
  Assert (Get-DynamicWallpaperItem $state $item.Id).IsAvailable 'A failed deletion damaged the wallpaper'
  $handle.Dispose()
  Remove-DynamicWallpaper $state $item.Id
  Assert (!(Test-Path -LiteralPath $item.Directory)) 'Wallpaper could not be deleted after the lock ended'
  'PASS deletion waits for a released video, and a lasting lock leaves the wallpaper complete'
}finally{
  if($handle){$handle.Dispose()};if($worker){$worker.Dispose()}
  if([IO.Path]::GetFullPath($state).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'wallpaper-delete-lock-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $state)){Remove-Item -LiteralPath $state -Recurse -Force}
}

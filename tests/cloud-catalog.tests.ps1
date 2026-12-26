param([string]$NodeRuntimePath)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1'); Initialize-DynamicMedia $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $repo 'scripts/cloud-catalog.ps1')
function Assert($Value, $Message) { if (-not $Value) { throw $Message } }
if (-not $NodeRuntimePath) { $NodeRuntimePath = Join-Path $repo 'engine/runtime/node/node.exe' }
if (-not (Test-Path -LiteralPath $NodeRuntimePath)) { $NodeRuntimePath = (Get-Command node -ErrorAction Stop).Source }
$root = Join-Path ([IO.Path]::GetTempPath()) ('cloud-catalog-' + [guid]::NewGuid().ToString('N'))
$server = $null
function Sha([byte[]]$Bytes) { $sha = [Security.Cryptography.SHA256]::Create(); try { [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() } }
function Requests { @(Get-Content -LiteralPath (Join-Path $serve 'requests.log') -ErrorAction SilentlyContinue) }
try {
  # Fixture installation: a throwaway signing key and one bundled default.
  $install = Join-Path $root 'install'; $state = Join-Path $root 'state'; $serve = Join-Path $root 'serve'
  foreach ($dir in @((Join-Path $install 'scripts'), (Join-Path $serve 'blobs'), $state)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
  $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider 2048; $rsa.PersistKeyInCsp = $false
  [IO.File]::WriteAllText((Join-Path $install 'scripts/update-public-key.xml'), $rsa.ToXmlString($false))
  Add-Type -AssemblyName System.Drawing
  function New-Png([string]$Path, [int]$Seed) { $b = New-Object Drawing.Bitmap 8, 8; try { $b.SetPixel(0, 0, [Drawing.Color]::FromArgb($Seed, 10, 20)); $b.Save($Path, [Drawing.Imaging.ImageFormat]::Png) } finally { $b.Dispose() } }
  $bundledId = 'a' * 32
  $bundleDir = Join-Path $install ('engine/assets/default-wallpapers/' + $bundledId); [IO.Directory]::CreateDirectory($bundleDir) | Out-Null
  New-Png (Join-Path $bundleDir 'thumbnail.png') 1
  $video = New-Object byte[] (2 * 1024 * 1024 + 300000); (New-Object Random 7).NextBytes($video)
  $videoSha = Sha $video
  [IO.File]::WriteAllBytes((Join-Path $serve ('blobs/' + $videoSha)), $video)
  $bundledThumbSha = Sha ([IO.File]::ReadAllBytes((Join-Path $bundleDir 'thumbnail.png')))
  [IO.File]::WriteAllText((Join-Path $install 'engine/assets/default-wallpapers/manifest.json'), (@{ schema = 1; items = @(@{ id = $bundledId; name = '默认1'; size = $video.Length; sha256 = $videoSha; thumbnailSha256 = $bundledThumbSha; importedAtUtc = '2026-11-09T00:00:03Z' }) } | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))

  # Remote catalog: one image, one future MineCodex theme (ignored by 3.9.0).
  $image = [IO.File]::ReadAllBytes((Join-Path $bundleDir 'thumbnail.png'))
  $remoteThumb = Join-Path $root 'remote-thumb.png'; New-Png $remoteThumb 200; $remoteThumbBytes = [IO.File]::ReadAllBytes($remoteThumb)
  [IO.File]::WriteAllBytes((Join-Path $serve ('blobs/' + (Sha $image))), $image)
  [IO.File]::WriteAllBytes((Join-Path $serve ('blobs/' + (Sha $remoteThumbBytes))), $remoteThumbBytes)
  $remoteId = 'b' * 32
  $index = @{ schema = 'codexpage-catalog/1'; sequence = 2; generatedAt = '2026-11-21T00:00:00Z'; items = @(
      @{ id = $remoteId; kind = 'Image'; extension = 'png'; name = '云端图片'; size = $image.Length; sha256 = (Sha $image); thumbnailSha256 = (Sha $remoteThumbBytes); thumbnailSize = $remoteThumbBytes.Length }
      @{ id = ('c' * 32); kind = 'MineCodexTheme'; name = '主题'; size = 10; sha256 = (Sha $image); thumbnailSha256 = (Sha $remoteThumbBytes); thumbnailSize = $remoteThumbBytes.Length }
    ) } | ConvertTo-Json -Depth 5 -Compress
  $signature = [Convert]::ToBase64String($rsa.SignData([Text.Encoding]::UTF8.GetBytes($index), 'SHA256'))
  function Write-Catalog([string]$Sig) { [IO.File]::WriteAllText((Join-Path $serve 'catalog.json'), (@{ v = 1; index = $index; signature = $Sig; chunk = 2097152 } | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false)) }
  Write-Catalog $signature

  $readyFile = Join-Path $root 'port.txt'
  $server = Start-Process $NodeRuntimePath -ArgumentList @((Join-Path $PSScriptRoot 'support/catalog-server.mjs'), $serve, $readyFile) -PassThru -WindowStyle Hidden
  for ($i = 0; $i -lt 100 -and -not (Test-Path $readyFile); $i++) { Start-Sleep -Milliseconds 100 }
  $port = [int](Get-Content $readyFile -Raw)
  [IO.File]::WriteAllText((Join-Path $state 'cloud-service.override.json'), ('{"baseUrl":"http://127.0.0.1:' + $port + '"}'))

  # Base URL rules.
  [IO.File]::WriteAllText((Join-Path $root 'bad.json'), '{"baseUrl":"http://example.com"}')
  $badState = Join-Path $root 'bad'; [IO.Directory]::CreateDirectory($badState) | Out-Null
  Copy-Item (Join-Path $root 'bad.json') (Join-Path $badState 'cloud-service.override.json')
  try { Get-DynamicCloudBaseUrl $badState $install; throw 'unexpected' } catch { Assert ($_.Exception.Message -ne 'unexpected') 'Plain-HTTP remote services must be refused' }

  # Offline: only the bundled default, with its packaged thumbnail.
  $entries = @(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install)
  Assert ($entries.Count -eq 1 -and $entries[0].Id -eq $bundledId -and $entries[0].Bundled -and $entries[0].ThumbnailPath) 'Bundled defaults must show without network'
  Assert (@(Requests).Count -eq 0) 'Listing without refresh must not use the network'

  # Forged signature: remote items are ignored and nothing is cached.
  Write-Catalog ([Convert]::ToBase64String((New-Object byte[] 256)))
  $entries = @(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh)
  Assert ($entries.Count -eq 1) 'A catalog with an invalid signature must be ignored'
  Assert (-not (Test-Path (Join-Path $state 'cloud-catalog/index.json'))) 'An unverified catalog must not be cached'

  # Version 4.0.4 Workers sign the same schema without a sequence.
  # Before seeing a numbered catalog, pin the first verified legacy catalog.
  $numbered = $index
  $legacyIndex = $index | ConvertFrom-Json
  $legacyIndex.PSObject.Properties.Remove('sequence')
  $legacyIndex.items[0].name = '旧目录'
  $index = $legacyIndex | ConvertTo-Json -Depth 8 -Compress
  $legacy = $index
  $legacySignature = [Convert]::ToBase64String($rsa.SignData([Text.Encoding]::UTF8.GetBytes($index), 'SHA256'))
  Write-Catalog $legacySignature
  $first = @(Get-DynamicCloudEntries $state $install -Refresh)
  Assert ($first.Count -eq 2 -and $first.Name -contains '旧目录') 'A fresh client must import an authentic unnumbered catalog'
  Assert (@(Get-DynamicCloudEntries $state $install).Count -eq 2) 'The first verified legacy response must work offline'
  $index = $index.Replace('旧目录','更早的版本')
  Write-Catalog ([Convert]::ToBase64String($rsa.SignData([Text.Encoding]::UTF8.GetBytes($index), 'SHA256')))
  Assert (@(Get-DynamicCloudEntries $state $install -Refresh).Name -contains '旧目录') 'A second unnumbered catalog must not replace the pinned first one'
  $index = $numbered

  # Valid signature: remote image appears with a verified thumbnail; unknown kinds are skipped.
  Write-Catalog $signature
  $entries = @(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh)
  Assert ($entries.Count -eq 2 -and ($entries.Id -contains $remoteId)) 'A signed catalog must add its supported items'
  $remote = @($entries | Where-Object Id -EQ $remoteId)[0]
  Assert ($remote.ThumbnailPath -and (Sha ([IO.File]::ReadAllBytes($remote.ThumbnailPath))) -eq (Sha $remoteThumbBytes)) 'Remote thumbnail must be downloaded and verified'
  $floor = Join-Path $state 'cloud-catalog/highest.txt'
  Assert ([IO.File]::ReadAllText($floor) -eq '2') 'Highest signed sequence must be durable'
  Assert ($entries.Name -contains '云端图片') 'A numbered catalog must upgrade the pinned legacy response'
  $index = $legacy
  Write-Catalog $legacySignature
  Assert (@(Get-DynamicCloudEntries $state $install -Refresh).Name -contains '云端图片') 'An unnumbered catalog must never replace a numbered one'
  $index = $numbered
  Write-Catalog $signature
  $backup = Join-Path $state 'cloud-catalog/highest-copy.txt'
  [IO.File]::WriteAllText($floor,'corrupt')
  Assert (@(Get-DynamicCloudEntries $state $install).Count -eq 2) 'Recover offline from a corrupt high-water mark'
  Assert ([IO.File]::ReadAllText($floor) -eq '2' -and [IO.File]::ReadAllText($backup) -eq '2') 'Repair the damaged high-water mark'
  # Simulate restoring a signed cache on another system without its local floor.
  [IO.File]::WriteAllText($floor,'0')
  $null = Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install
  Assert ([IO.File]::ReadAllText($floor) -eq '2') 'A verified local cache advances the remembered floor'
  $original = $index
  $index = $index.Replace('"sequence":2', '"sequence":1').Replace('云端图片','旧版')
  Write-Catalog ([Convert]::ToBase64String($rsa.SignData([Text.Encoding]::UTF8.GetBytes($index), 'SHA256')))
  $null = Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh
  Assert (([IO.File]::ReadAllText((Join-Path $state 'cloud-catalog/index.json')) | ConvertFrom-Json).sequence -eq 2) 'Signed rollback refused'
  [IO.File]::WriteAllText((Join-Path $state 'cloud-catalog/index.sig'), 'broken')
  $entriesAfterDamage = @(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh)
  Assert ($entriesAfterDamage.Count -eq 1) 'Removing the cache signature cannot reset the floor'
  [IO.File]::WriteAllText($floor,'bad')
  Assert (@(Get-DynamicCloudEntries $state $install -Refresh).Count -eq 1) 'A corrupt primary and missing signature must still reject older signed responses'
  Assert ([IO.File]::ReadAllText($floor) -eq '2') 'Repair the damaged mark from its independent copy'
  [IO.File]::WriteAllText($floor,'?')
  [IO.File]::WriteAllText($backup,'-1')
  Assert (@(Get-DynamicCloudEntries $state $install -Refresh).Count -eq 1) 'No recovery source must not silently reset rollback protection'
  [IO.File]::WriteAllText($backup,'2')
  $index = $legacy
  Write-Catalog $legacySignature
  Assert (@(Get-DynamicCloudEntries $state $install -Refresh).Count -eq 1) 'Corrupt cache must not let an unnumbered catalog reset a positive floor'
  $index = $original
  Write-Catalog $signature
  $null = Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh
  $cached = @(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install)
  Assert ($cached.Count -eq 2) 'The verified catalog must be usable offline from the cache'
  [IO.File]::WriteAllText((Join-Path $state 'cloud-catalog/index.json'), $index.Replace('云端图片', '改过的名字'))
  Assert (@(Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install).Count -eq 1) 'A tampered cache must fail verification'
  $null = Get-DynamicCloudEntries -StateRoot $state -InstallRoot $install -Refresh

  # Gallery merge: cloud cards follow the library and are not available until downloaded.
  $gallery = @(Get-DynamicGalleryItems @() $entries)
  Assert ($gallery.Count -eq 2 -and @($gallery | Where-Object { -not $_.IsCloud -or $_.IsAvailable }).Count -eq 0) 'Undownloaded items must be cloud cards'
  Assert (@(Get-DynamicGalleryItems @() $null).Count -eq 0) 'No cloud entries must add nothing'

  # A link in the place of a download is not followed, and nothing is asked for.
  $foreign = Join-Path $root 'foreign'; [IO.Directory]::CreateDirectory($foreign) | Out-Null
  foreach ($suffix in '', '.part') {
    $link = Join-Path $state ('cloud-catalog/downloads/' + $videoSha + '.mp4' + $suffix)
    $null = New-Item -ItemType Junction -Path $link -Target $foreign
    Clear-Content (Join-Path $serve 'requests.log')
    try { Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id $bundledId; throw 'unexpected' } catch { Assert ($_.Exception.Message -like '*junction or symbolic link*') "A download went through a link: $_" }
    Assert (@(Requests).Count -eq 0 -and @(Get-ChildItem -LiteralPath $foreign).Count -eq 0) 'A download began behind a link'
    [IO.Directory]::Delete($link)
  }

  # A deduplicated cache hit needs neither a write nor a request.
  $originalFile = Join-Path $foreign 'original.bin'
  $cachedVideo = Join-Path $state ('cloud-catalog/downloads/' + $videoSha + '.mp4')
  $blob = @{ BaseUrl = "http://127.0.0.1:$port"; Sha256 = $videoSha; Size = $video.Length; Destination = $cachedVideo }
  [IO.File]::WriteAllBytes($originalFile, $video)
  $null = New-Item -ItemType HardLink -Path $cachedVideo -Target $originalFile
  Clear-Content (Join-Path $serve 'requests.log')
  Save-DynamicCloudBlob @blob
  Assert (@(Requests).Count -eq 0 -and (Get-DynamicFileSha256 $cachedVideo) -eq $videoSha) 'A verified hard link should be used offline'
  Assert ((Get-Item -LiteralPath $cachedVideo).LinkType -eq 'HardLink') 'A verified cache hit was replaced'
  [IO.File]::Delete($cachedVideo)

  # Even a valid first chunk must not be resumed through a hard link.
  $prefix = [byte[]]::new(2MB)
  [Array]::Copy($video, $prefix, $prefix.Length)
  foreach ($suffix in '', '.part') {
    # A scratch file equal to the first chunk would hide an accidental overwrite.
    if ($suffix) { [IO.File]::WriteAllBytes($originalFile, [byte[]](1, 2, 3)) }
    else { [IO.File]::WriteAllBytes($originalFile, $prefix) }
    $before = Get-DynamicFileSha256 $originalFile
    $null = New-Item -ItemType HardLink -Path ($cachedVideo + $suffix) -Target $originalFile
    Clear-Content (Join-Path $serve 'requests.log')
    Save-DynamicCloudBlob @blob
    Assert (@(Requests | Where-Object { $_ -like "*/$videoSha/0" }).Count -eq 1 -and (Get-DynamicFileSha256 $cachedVideo) -eq $videoSha) "Did not restart the linked download: $suffix"
    Assert ((Get-DynamicFileSha256 $originalFile) -eq $before) "Changed the other name of a hard link: $suffix"
    [IO.File]::Delete($cachedVideo)
  }

  # Corrupted parts never become library items.
  [IO.File]::WriteAllText((Join-Path $serve 'corrupt'), '1')
  try { Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id $bundledId; throw 'unexpected' } catch { Assert ($_.Exception.Message -ne 'unexpected') 'A corrupted download must fail' }
  Assert (-not (Test-Path (Join-Path $state ('wallpaper-library/items/' + $bundledId)))) 'A corrupted download must not reach the library'
  Remove-Item (Join-Path $serve 'corrupt')

  # Resume: one complete part is already on disk, so part 0 is not requested again.
  $partial = Join-Path $state ('cloud-catalog/downloads/' + $videoSha + '.mp4')
  [IO.File]::WriteAllBytes($partial, [byte[]]($video[0..(2 * 1024 * 1024 - 1)]))
  Clear-Content (Join-Path $serve 'requests.log')
  $reports = New-Object Collections.Generic.List[string]
  Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id $bundledId -Report { param($m) $reports.Add($m) }
  Assert (@(Requests | Where-Object { $_ -like "*/$videoSha/0" }).Count -eq 0 -and @(Requests | Where-Object { $_ -like "*/$videoSha/1" }).Count -eq 1) 'An interrupted download must continue where it stopped'
  Assert ($reports -contains ('@cloud-progress:' + $bundledId + ':100')) 'Progress must reach 100%'
  $values=@($reports | Where-Object { $_ -like '@cloud-progress:*' } | ForEach-Object { [int]$_.Split(':')[-1] })
  $prefixPercent=[int][Math]::Floor(100.0 * 2MB / $video.Length)
  Assert ($values[0] -eq 0 -and $values[1] -eq $prefixPercent -and $values[-2] -eq 99 -and $values[-1] -eq 100) 'Download must account for the retained prefix, verification and installation'
  Assert ($values.Count -ge 6 -and ($values -join ',') -eq (($values|Sort-Object -Unique) -join ',')) 'Progress must advance inside the last part without duplicate or regressing percentages'
  $items = @(Get-DynamicWallpaperItems $state)
  $item = @($items | Where-Object Id -EQ $bundledId)
  Assert ($item.Count -eq 1 -and $item[0].IsAvailable -and $item[0].Kind -eq 'Video' -and $item[0].Name -eq '默认1') 'The download must become an ordinary library item'
  Assert ((Get-FileHash -LiteralPath $item[0].MediaPath).Hash -ieq $videoSha) 'Downloaded media must match the catalog'
  Assert (-not (Test-Path $partial)) 'The download copy must be removed after import'
  $gallery = @(Get-DynamicGalleryItems $items $entries)
  Assert (@($gallery | Where-Object Id -EQ $bundledId).Count -eq 1 -and -not @($gallery | Where-Object Id -EQ $bundledId)[0].IsCloud) 'A downloaded item must replace its cloud card'

  # The remote image downloads too; a second download is a no-op.
  # An earlier version left its working folder behind, and somebody put a file of their own in there.
  $staging = (Get-DynamicWallpaperPaths $state).Staging
  $abandoned = Join-Path $staging ('cloud-' + $remoteId)
  [IO.Directory]::CreateDirectory($abandoned) | Out-Null
  foreach ($name in 'wallpaper.png', 'notes.md') { [IO.File]::WriteAllText((Join-Path $abandoned $name), 'mine') }
  Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id $remoteId
  Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id $remoteId
  $image = @(Get-DynamicWallpaperItems $state | Where-Object Id -EQ $remoteId)
  Assert ($image.Count -eq 1 -and $image[0].IsAvailable -and $image[0].Kind -eq 'Image') 'Remote images download into the library'
  Assert ((Test-Path (Join-Path $abandoned 'notes.md')) -and [IO.File]::ReadAllText((Join-Path $abandoned 'notes.md')) -eq 'mine') 'Downloading again deleted a file of the user'
  Assert (@([IO.Directory]::EnumerateDirectories($staging)).Count -eq 1) 'A finished download left its working folder behind'
  try { Save-DynamicCloudWallpaper -StateRoot $state -InstallRoot $install -Id ('d' * 32); throw 'unexpected' } catch { Assert ($_.Exception.Message -ne 'unexpected') 'Unknown IDs must be refused' }
  # Libraries set up by earlier versions do not get deleted defaults back as cloud cards.
  $upgraded = Join-Path $root 'upgraded'; [IO.Directory]::CreateDirectory((Join-Path $upgraded 'wallpaper-library')) | Out-Null
  [IO.File]::WriteAllText((Join-Path $upgraded 'wallpaper-library/defaults.json'), '{"schema":1,"complete":true,"pending":[]}')
  Assert (@(Get-DynamicCloudEntries -StateRoot $upgraded -InstallRoot $install | Where-Object Bundled).Count -eq 0) 'Deleted defaults from an earlier version must stay deleted'
  [IO.File]::WriteAllText((Join-Path $upgraded 'wallpaper-library/defaults.json'), '{"schema":1,"complete":true,"pending":[],"cloudDefaults":true}')
  Assert (@(Get-DynamicCloudEntries -StateRoot $upgraded -InstallRoot $install | Where-Object Bundled).Count -eq 1) 'A cloud-defaults library offers the packaged defaults'
  'PASS: bundled defaults offline, signed catalog only, verified thumbnails and cache, ignored future kinds, gallery merge, corruption refusal, resume, progress and library import'
} finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  if ($rsa) { $rsa.Dispose() }
  Start-Sleep -Milliseconds 300
  $resolved = [IO.Path]::GetFullPath($root)
  if ($resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $resolved)) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}

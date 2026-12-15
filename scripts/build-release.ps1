[CmdletBinding()]
param(
  [string]$NodeRuntimePath,
  [string]$OutputDirectory,
  [string]$EsbuildPackage,
  [string]$WebView2SdkPackage
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
& (Join-Path $PSScriptRoot 'check-release-docs.ps1') -RepositoryRoot $repo | Write-Host
$clientKey=$env:CODEXPAGE_MINECODEX_CLIENT_KEY
if($clientKey){
  Remove-Item Env:CODEXPAGE_MINECODEX_CLIENT_KEY
  if($clientKey -cnotmatch '^[A-Za-z0-9_-]{20,128}$'){throw 'Invalid MineCodex client key format.'}
}
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repo 'dist' }
. (Join-Path $PSScriptRoot 'install.ps1')
$pin = Get-Content (Join-Path $PSScriptRoot 'node-runtime.json') -Raw | ConvertFrom-Json
$version = (Get-Content (Join-Path $repo 'VERSION') -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version.' }
if((Get-Content (Join-Path $repo 'package.json') -Raw|ConvertFrom-Json).version -cne $version){throw 'package.json version differs from VERSION'}
$temp = Join-Path ([IO.Path]::GetTempPath()) ('dynamic-build-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $temp 'package'
New-Item -ItemType Directory -Path $stage -Force | Out-Null
try {
  if (-not $NodeRuntimePath) {
    $archive = Join-Path $temp $pin.archive
    Invoke-WebRequest -UseBasicParsing -Uri $pin.url -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ine $pin.sha256) { throw 'Official Node archive SHA256 mismatch.' }
    Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $temp 'node')
    $NodeRuntimePath = Join-Path (Join-Path $temp 'node') $pin.nodeEntry
  }
  Assert-DynamicSkinNode $NodeRuntimePath (Join-Path $PSScriptRoot 'node-runtime.json')
  $nodeLicense = Join-Path (Split-Path $NodeRuntimePath -Parent) 'LICENSE'
  if (-not (Test-Path -LiteralPath $nodeLicense -PathType Leaf)) { throw 'Node LICENSE missing.' }
  # Bundle the manager artwork and the Codex connection icon for clean installations.
  $files = @(
    'VERSION','LICENSE','THIRD_PARTY_NOTICES.md','README.md','README.en.md','CHANGELOG.md','SECURITY.md','docs/earth-background.md','docs/images/wechat-donation.jpg','Install.cmd',
    'docs/images/focus-preview-day.png','docs/images/focus-preview-night.png','docs/images/app-icon.png','docs/images/skin-manager.png','docs/images/skin-manager-v2.0.0.png','docs/windows-application.md','docs/windows-application-validation.md','docs/pre-release-audit.md',
    # ZIP readers get both guides and the screenshots. Inno only installs runtime files.
    'docs/images/codexpage-wordmark-night.png','docs/images/sea-letter.jpg','docs/images/sea-letter-en.jpg','docs/images/codexpage-library.jpg',
    'docs/images/minecodex-editor.jpg','docs/images/minecodex-library.jpg','docs/images/minecodex-states.jpg','docs/images/minecodex-states-en.jpg',
    'docs/media/codexpage-4.en.vtt','docs/media/codexpage-4.zh-CN.vtt',"docs/releases/v$version.md","docs/releases/v$version.en.md",
    'docs/minecodex/quick-start.md','docs/minecodex/quick-start.en.md',
    'scripts/install.ps1','scripts/manage-background.ps1','scripts/media.ps1','scripts/media-tools.ps1','scripts/ffmpeg-runtime.json','scripts/prepare-media-tools.ps1','scripts/node-runtime.json',
    'scripts/wallpaper-library.ps1','scripts/cloud-catalog.ps1','scripts/manager-cloud.ps1','scripts/cloud-service.json','scripts/wallpaper-preview.ps1','scripts/wallpaper-engine.ps1','scripts/skin-manager.ps1','scripts/skin-manager.xaml',
    'scripts/manager-theme.ps1','scripts/manager-theme.cs','scripts/manager-theme-palette.json','scripts/manager-thumbnails.cs',
    'scripts/manager/connection.ps1','scripts/manager/dialogs.ps1','scripts/manager/gallery.ps1','scripts/manager/quality.ps1',
    'scripts/manager/preview.ps1','scripts/manager/window.ps1','scripts/manager/work.ps1',
    'scripts/manager-launcher.cs','scripts/uninstall-app.ps1','appearance/skin-manager.ico','appearance/chatgpt-app-light.ico','appearance/wallpaper-engine.png','appearance/apply-wallpaper.png','appearance/confirmation-icon.png','appearance/codexpage-wordmark.png',
    'scripts/check-upgrade.ps1',
    'scripts/user-messages.ps1','scripts/user-messages.json','scripts/app-update.ps1','scripts/update-ui.ps1','scripts/finish-update.ps1','scripts/update-progress.ps1','scripts/update-progress.xaml','scripts/update-public-key.xml',
    'engine/VERSION',
    'engine/assets/demo-background.png','engine/assets/theme.json',
    'engine/assets/selectors.json','engine/assets/safe-css-validator.mjs','engine/assets/safe-css-policy.json',
    'engine/assets/renderer-inject.js','engine/assets/earth-background.css',
    'engine/scripts/video-windows.ps1','engine/scripts/video-server.mjs','engine/scripts/video-blob.mjs','engine/scripts/video-cache.mjs',
    'engine/scripts/launch-dream-skin.ps1','engine/scripts/loopback-http.ps1',
    'engine/scripts/existing-session.ps1','engine/scripts/multi-instance.ps1','engine/scripts/background-task.ps1','engine/scripts/launch-entries.ps1','engine/scripts/state-cleanup.ps1',
    'engine/scripts/quick-launcher.cs',
    'engine/scripts/validate-safe-css-file.mjs','engine/scripts/theme-windows.ps1','engine/scripts/start-dream-skin.ps1',
    'engine/scripts/restore-dream-skin.ps1','engine/scripts/localization-windows.ps1','engine/scripts/injector.mjs',
    'engine/scripts/image-metadata.mjs','engine/scripts/fast-resume.ps1','engine/scripts/config-utf8.ps1','engine/scripts/common-windows.ps1',
    'engine/minecodex/active-work.mjs','engine/minecodex/asset-store.mjs','engine/minecodex/editor-session.mjs','engine/minecodex/editor-worker.mjs',
    'engine/minecodex/launch.mjs','engine/minecodex/particles.mjs','engine/minecodex/renderer-media-binding.mjs','engine/minecodex/renderer-work-session.mjs',
    'engine/minecodex/runtime-media.mjs','engine/minecodex/runtime-work-store.mjs','engine/minecodex/schema.mjs','engine/minecodex/share-code.mjs',
    'engine/minecodex/static-layers.mjs','engine/minecodex/timeline.mjs','engine/minecodex/work-file.mjs','engine/minecodex/work-follower.mjs',
    'engine/minecodex/work-store.mjs','engine/minecodex/todo.mjs','engine/minecodex/todo-card.mjs','engine/minecodex/todo-view.cjs','engine/minecodex/todo-store.mjs',
    'engine/minecodex/state-file.mjs','engine/minecodex/quality-state.mjs','engine/minecodex/animation-quality.mjs','engine/minecodex/cloud-share.mjs','engine/minecodex/cloud.json',
    'engine/minecodex/football-send.mjs','engine/minecodex/send-marks.cjs','engine/minecodex/work-summary.cjs','engine/minecodex/fortune-cards.cjs',
    'engine/minecodex/theme-catalog.mjs','engine/minecodex/preset-library.mjs','engine/minecodex/companion-library.mjs','engine/minecodex/buddy-sheet.cjs'
  )
  $files += @('engine/assets/default-wallpapers/manifest.json','engine/assets/default-wallpapers/SOURCE.md')
  $defaults=Get-Content -LiteralPath (Join-Path $repo 'engine/assets/default-wallpapers/manifest.json') -Raw -Encoding UTF8|ConvertFrom-Json
  if($defaults.schema -ne 1 -or @($defaults.items).Count -ne 3){throw 'Default wallpaper manifest invalid.'}
  foreach($entry in $defaults.items){
    if($entry.id -cnotmatch '^[0-9a-f]{32}$'){throw 'Default wallpaper ID invalid.'}
    # Since 3.9.0 the default videos are downloaded from the CodexPage cloud;
    # the package carries only their thumbnails and the signed-package manifest.
    foreach($file in @('thumbnail.png')){
      $relative='engine/assets/default-wallpapers/'+$entry.id+'/'+$file
      $expected=if($file -eq 'wallpaper.mp4'){$entry.sha256}else{$entry.thumbnailSha256}
      if((Get-FileHash -LiteralPath (Join-Path $repo $relative) -Algorithm SHA256).Hash -ine $expected){throw "Default wallpaper hash mismatch: $relative"}
      $files += $relative
    }
  }
  foreach ($relative in $files) {
    $source = Join-Path $repo $relative
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Release source missing: $relative" }
    $destination = Join-Path $stage $relative
    New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination
  }
  # Do not add the promotional movies to each installation archive.
  $videoRef=if($env:GITHUB_REPOSITORY -eq 'JiPaiFan1109/CodexPage' -and $env:GITHUB_SHA -match '^[a-f0-9]{40}$'){
    $env:GITHUB_SHA
  }elseif([IO.File]::ReadAllText((Join-Path $stage 'README.md')).Contains("](docs/releases/v$version.md) | 候选版")){
    "refs/heads/codex/minecodex-$version"
  }else{"refs/tags/v$version"}
  $mediaUrl="https://raw.githubusercontent.com/JiPaiFan1109/CodexPage/$videoRef/docs/media/"
  foreach($name in 'README.md','README.en.md'){
    $guide=Join-Path $stage $name
    $content=[IO.File]::ReadAllText($guide) -creplace 'docs/media/([a-z0-9-]+\.mp4)\?raw=1',($mediaUrl+'$1')
    [IO.File]::WriteAllText($guide,$content,[Text.UTF8Encoding]::new($false))
  }
  $runtime = Join-Path $stage 'engine/runtime/node'
  New-Item -ItemType Directory -Path $runtime -Force | Out-Null
  Copy-Item -LiteralPath $NodeRuntimePath -Destination (Join-Path $runtime 'node.exe')
  Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $runtime 'LICENSE')
  Assert-DynamicSkinNode (Join-Path $runtime 'node.exe') (Join-Path $stage 'scripts/node-runtime.json')
  # Stage only validated, distributable theme packages with their filtered catalog.
  # The optional shared client upload key belongs in the package only.
  # Public source and forks have no maintainer credentials. This is not an admin token.
  if($clientKey){
    $cloudFile=Join-Path $stage 'engine/minecodex/cloud.json'
    $cloud=Get-Content -LiteralPath $cloudFile -Encoding UTF8 -Raw|ConvertFrom-Json
    $cloud|Add-Member -NotePropertyName key -NotePropertyValue $clientKey -Force
    [IO.File]::WriteAllText($cloudFile,($cloud|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
    $clientKey=$null
  }
  & (Join-Path $runtime 'node.exe') (Join-Path $PSScriptRoot 'release-themes.mjs') stage (Join-Path $repo 'engine/minecodex') (Join-Path $stage 'engine/minecodex')
  if ($LASTEXITCODE -ne 0) { throw 'MineCodex theme release validation failed.' }
  # MineCodex works: renderer bundle, WebView2 editor host and its SDK (TASK-113).
  $mineCodexPin=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'minecodex-build.json') -Raw|ConvertFrom-Json
  $pinnedInput={
    param([string]$Path,$Pin,[string]$Name)
    if(-not $Path){
      $Path=Join-Path $temp ([IO.Path]::GetFileName(([Uri]$Pin.url).AbsolutePath))
      Invoke-WebRequest -UseBasicParsing -Uri $Pin.url -OutFile $Path
    }
    if((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ine $Pin.sha256){throw "$Name package SHA256 mismatch."}
    (Resolve-Path -LiteralPath $Path).Path
  }
  $esbuildArchive=& $pinnedInput $EsbuildPackage $mineCodexPin.esbuild 'esbuild'
  $esbuildRoot=Join-Path $temp 'esbuild'
  New-Item -ItemType Directory -Path $esbuildRoot -Force | Out-Null
  & tar.exe -xzf $esbuildArchive -C $esbuildRoot $mineCodexPin.esbuild.entry
  if($LASTEXITCODE -ne 0){throw 'esbuild package could not be extracted.'}
  $bundle=Join-Path $stage 'engine/minecodex/renderer-bundle.js'
  & (Join-Path $repo 'tools/isolated-host/build-minecodex-renderer.ps1') -EsbuildPath (Join-Path $esbuildRoot $mineCodexPin.esbuild.entry) -OutputPath $bundle | Out-Null
  if(-not (Test-Path -LiteralPath $bundle -PathType Leaf)){throw 'MineCodex renderer bundle was not produced.'}
  $sdkArchive=& $pinnedInput $WebView2SdkPackage $mineCodexPin.webview2 'WebView2 SDK'
  $sdkTarget=Join-Path $stage 'engine/runtime/webview2'
  New-Item -ItemType Directory -Path $sdkTarget -Force | Out-Null
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $sdkZip=[IO.Compression.ZipFile]::OpenRead($sdkArchive)
  try{
    foreach($entryName in $mineCodexPin.webview2.files){
      $entry=$sdkZip.GetEntry($entryName)
      if(-not $entry){throw "WebView2 SDK entry missing: $entryName"}
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $sdkTarget ([IO.Path]::GetFileName($entryName))))
    }
  }finally{$sdkZip.Dispose()}
  $hostTarget=Join-Path $stage 'scripts/minecodex'
  New-Item -ItemType Directory -Path $hostTarget -Force | Out-Null
  foreach($name in 'workspace-view.ps1','run-probe.ps1','editor-adapter.js','editor.html','buddy-library.js','buddy-art.js','buddy-play.js','buddy-controls.js','live-buddy.js','community-launch-assets.js','line-md-license.txt','svg-loaders-license.txt'){
    Copy-Item -LiteralPath (Join-Path $repo ('prototypes/minecodex-host/'+$name)) -Destination (Join-Path $hostTarget $name)
  }
  $posterTarget=Join-Path $hostTarget 'theme-art/pillars'
  [void][IO.Directory]::CreateDirectory($posterTarget)
  Copy-Item -LiteralPath (Join-Path $repo 'prototypes/minecodex-host/theme-art/pillars/opening-preview.webp') -Destination $posterTarget
  $null=New-DynamicSkinQuickLauncher -StageRoot $stage
  $null=New-DynamicSkinManagerLauncher -StageRoot $stage
  # Inventory matches the EXE [Files] selection, excluding the extracted preflight helper.
  $installed=@(Get-ChildItem -LiteralPath $stage -Recurse -File | ForEach-Object {
    $relative=$_.FullName.Substring($stage.Length+1).Replace('\','/')
    if(($relative -match '^(engine/|scripts/|appearance/)' -and $relative -ne 'scripts/check-upgrade.ps1') -or $relative -in @('VERSION','LICENSE','THIRD_PARTY_NOTICES.md','CodexSkinManager.exe')){
      [ordered]@{path=$relative;size=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
    }
  })
  [IO.File]::WriteAllText((Join-Path $stage 'installed-files.json'),(@{schema=1;version=$version;files=$installed}|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
  $hashes = @(Get-ChildItem -LiteralPath $stage -Recurse -File | Sort-Object FullName | ForEach-Object {
    (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + $_.FullName.Substring($stage.Length + 1).Replace('\','/')
  })
  [IO.File]::WriteAllLines((Join-Path $stage 'SHA256SUMS.txt'), $hashes, (New-Object Text.UTF8Encoding($false)))
  New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
  $outputRoot = [IO.Path]::GetFullPath($OutputDirectory)
  $zipPath = Join-Path $outputRoot "CodexPage-$version-windows-x64.zip"
  $legacyZipPath = Join-Path $outputRoot "Codex-Dynamic-Skin-$version-windows-x64.zip"
  if ((Test-Path -LiteralPath $zipPath) -or (Test-Path -LiteralPath $legacyZipPath)) { throw "Output already exists: $zipPath" }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zipPath, [IO.Compression.CompressionLevel]::Optimal, $false)
  $sum = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($zipPath)
  [IO.File]::WriteAllText(($zipPath + '.sha256'), $sum + "`n", (New-Object Text.UTF8Encoding($false)))
  # Preserve the historical archive as a byte-identical compatibility alias.
  Copy-Item -LiteralPath $zipPath -Destination $legacyZipPath
  $legacySum = (Get-FileHash -LiteralPath $legacyZipPath -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($legacyZipPath)
  [IO.File]::WriteAllText(($legacyZipPath + '.sha256'), $legacySum + "`n", (New-Object Text.UTF8Encoding($false)))
  Write-Output $zipPath
  Write-Output $sum
} finally {
  if ([IO.Path]::GetFullPath($temp).StartsWith([IO.Path]::GetTempPath(), [StringComparison]::OrdinalIgnoreCase)) {
    Assert-DynamicSkinTree $temp
    Remove-Item -LiteralPath $temp -Recurse -Force
  }
}

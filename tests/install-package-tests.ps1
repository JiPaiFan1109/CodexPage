param([string]$NodeRuntimePath = "$env:LOCALAPPDATA\CodexDreamSkin\engine\runtime\node\node.exe",
      [string]$ArchivePath,[string]$EsbuildPackage,[string]$WebView2SdkPackage)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path "$repo/scripts/build-release.ps1")) { throw 'Release builder is missing.' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ('dynamic-package-test-' + [guid]::NewGuid().ToString('N'))
New-Item $temp -ItemType Directory | Out-Null
try {
  if(!$ArchivePath){
    & "$repo/scripts/build-release.ps1" -NodeRuntimePath $NodeRuntimePath -OutputDirectory $temp -EsbuildPackage $EsbuildPackage -WebView2SdkPackage $WebView2SdkPackage
    if(!$?){throw 'Build failed'}
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $version=(Get-Content (Join-Path $repo 'VERSION') -Raw).Trim()
  $zipPath=Join-Path $temp "CodexPage-$version-windows-x64.zip"
  if($ArchivePath){
    # For a trusted CI output, reuse the exact ZIP built for the installer.
    $zipPath=(Resolve-Path -LiteralPath $ArchivePath).Path
    if([IO.Path]::GetFileName($zipPath) -cne "CodexPage-$version-windows-x64.zip"){throw 'Unexpected archive version'}
    $claimed=([IO.File]::ReadAllText($zipPath+'.sha256') -split '\s+')[0]
    if((Get-FileHash -LiteralPath $zipPath).Hash -ine $claimed){throw 'Release archive checksum mismatch'}
  }
  $managerModules=@('connection','dialogs','gallery','preview','window','work','application','studio','studio-controls','work-actions') |
    ForEach-Object { "scripts/manager/$_.ps1" }
  # Both shell entry points dot-source the proxy helper from the packaged host.
  $managerModules+=@('scripts/minecodex/workspace-view.ps1','scripts/minecodex/run-probe.ps1','scripts/minecodex/worker-proxy.ps1')
  $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $byPath=@{}
    foreach($entry in $zip.Entries){
      $name=$entry.FullName.Replace('\','/')
      if($name -match '(^/|:|(^|/)\.\.?(/|$))' -or $byPath.ContainsKey($name)){throw 'Ambiguous or unsafe ZIP path'}
      $byPath[$name]=$entry
    }
    $entries=@($byPath.Keys)
    foreach ($required in @('engine/runtime/node/node.exe','engine/runtime/node/LICENSE','engine/scripts/quick-launcher.cs','LICENSE','THIRD_PARTY_NOTICES.md','CHANGELOG.md','README.md','README.en.md','docs/images/wechat-donation.jpg','Install.cmd','scripts/manage-background.ps1','scripts/media.ps1','scripts/wallpaper-library.ps1','scripts/wallpaper-preview.ps1','scripts/skin-manager.ps1','scripts/skin-manager.xaml')) {
      if ($entries -notcontains $required) { throw "Release missing $required" }
    }
    foreach ($guide in 'README.md','README.en.md'){
      $entry=$zip.GetEntry($guide)
      $reader=[IO.StreamReader]::new($entry.Open(),[Text.Encoding]::UTF8)
      try{$md=$reader.ReadToEnd()}finally{$reader.Dispose()}
      foreach($link in [regex]::Matches($md,'(?:src="|srcset="|href="|\]\()((?:docs|appearance)/[^"\)]+)')){
        $file=$link.Groups[1].Value
        if($entries -notcontains $file){throw "Broken link in ZIP $guide : $file"}
      }
      $movie = if ($guide -eq 'README.md') { 'codex-campfire-720p.mp4' } else { 'codexpage-4.mp4' }
      if($md -notmatch ('https://raw\.githubusercontent\.com/JiPaiFan1109/CodexPage/.+?/docs/media/' + [regex]::Escape($movie))){
        throw "Missing online film link in ZIP $guide"
      }
    }
    foreach ($guide in 'docs/minecodex/quick-start.md','docs/minecodex/quick-start.en.md'){
      $reader=[IO.StreamReader]::new($byPath[$guide].Open(),[Text.Encoding]::UTF8)
      try{$md=$reader.ReadToEnd()}finally{$reader.Dispose()}
      $pictures=[regex]::Matches($md,'!\[[^\]]*\]\(\.\./images/([^\)]+)\)')
      if($pictures.Count -ne 3){throw "Expected all three current screenshots in $guide"}
      foreach($picture in $pictures){
        if($entries -cnotcontains ('docs/images/'+$picture.Groups[1].Value)){throw "Missing guide image in $guide"}
      }
    }
    if($entries -match '(?i)(^|/)(wallpaper-engine\.(ps1|png)|apply-wallpaper\.png|chatgpt-app-light\.ico|opening-preview\.webp)$|^engine/minecodex/themes/|^docs/images/(minecodex-.*|codexpage-library)\.jpg$'){throw 'Retired application file entered release'}
    $reader=[IO.StreamReader]::new($zip.GetEntry('SECURITY.md').Open(),[Text.Encoding]::UTF8)
    try{$security=$reader.ReadToEnd()}finally{$reader.Dispose()}
    if(!$security.Contains('Network and cloud services') -or !$security.Contains('reuse the previous port')){throw 'Outdated security notice'}
    if ($entries -match '^docs/media/.*\.mp4$'){ throw 'Demo movies must stay out of the ZIP' }
    foreach($required in @('appearance/skin-manager.ico','CodexSkinManager.exe','scripts/uninstall-app.ps1')){
      if($entries -notcontains $required){throw "Application package missing $required"}
    }
    foreach($required in $managerModules){
      if($entries -notcontains $required){throw "Application package missing $required"}
    }
    foreach($module in 'connection','dialogs','gallery','preview','window','work'){
      if($entries -notcontains "scripts/manager/$module.ps1"){throw "Manager module missing: $module"}
    }
    foreach($obsolete in @('engine/assets/dream-skin.css','engine/assets/theme-package-validator.mjs','engine/scripts/tray-dream-skin.ps1','engine/scripts/apply-community-theme.ps1')){
      if($entries -contains $obsolete){throw "Obsolete upstream asset entered the application: $obsolete"}
    }
    if ($entries | Where-Object { $_ -notin @('appearance/skin-manager.ico') -and $_ -match '(?i)(^|/)(work|outputs|logs|config|backups)/|\.(ico|lnk)$|earth.*\.(mp4|webm)$' }) { throw 'Private or unlicensed asset entered release.' }
  } finally { $zip.Dispose() }
  $unpacked = Join-Path $temp '中文解压目录'
  Expand-Archive -LiteralPath $zipPath -DestinationPath $unpacked
  $installed = Join-Path $temp '中文安装目录'
  & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $unpacked 'scripts/install.ps1') -InstallRoot $installed -SkipShortcuts -SkipBackgroundTask
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $installed 'scripts/media.ps1')) -or
    -not (Test-Path (Join-Path $installed 'engine/launcher/CodexDynamicSkinLauncher.exe'))) { throw 'Extracted package failed to install on PowerShell 5 with Chinese paths.' }
  $installedManifest=Get-Content (Join-Path $unpacked 'installed-files.json') -Raw | ConvertFrom-Json
  $packageHashes=@(Get-Content (Join-Path $unpacked 'SHA256SUMS.txt'))
  $packagePaths=@($packageHashes | ForEach-Object { ($_ -split '  ',2)[1] })
  foreach($required in $managerModules){
    $record=@($installedManifest.files | Where-Object path -ceq $required)
    $installedPath=Join-Path $installed $required
    if($record.Count -ne 1 -or $required -cnotin $packagePaths -or -not (Test-Path -LiteralPath $installedPath -PathType Leaf)){
      throw "Manager module missing from an inventory or isolated install: $required"
    }
    if((Get-FileHash -LiteralPath $installedPath -Algorithm SHA256).Hash -ine $record[0].sha256){
      throw "Installed manager module hash mismatch: $required"
    }
  }
  foreach ($line in $packageHashes) {
    $parts = $line -split '  ', 2
    if ((Get-FileHash -LiteralPath (Join-Path $unpacked $parts[1]) -Algorithm SHA256).Hash -ine $parts[0]) { throw "Package hash mismatch: $($parts[1])" }
  }
  'PASS release required files and exclusion audit'
} finally {
  if ([IO.Path]::GetFullPath($temp).StartsWith([IO.Path]::GetTempPath(), [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $temp -Recurse -Force }
}

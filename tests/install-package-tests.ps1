param([string]$NodeRuntimePath = "$env:LOCALAPPDATA\CodexDreamSkin\engine\runtime\node\node.exe")
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path "$repo/scripts/build-release.ps1")) { throw 'Release builder is missing.' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ('dynamic-package-test-' + [guid]::NewGuid().ToString('N'))
New-Item $temp -ItemType Directory | Out-Null
try {
  & "$repo/scripts/build-release.ps1" -NodeRuntimePath $NodeRuntimePath -OutputDirectory $temp
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $version=(Get-Content (Join-Path $repo 'VERSION') -Raw).Trim()
  $zipPath=Join-Path $temp "CodexPage-$version-windows-x64.zip"
  $managerModules=@('connection','dialogs','gallery','preview','window','work') |
    ForEach-Object { "scripts/manager/$_.ps1" }
  $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $entries = @($zip.Entries.FullName | ForEach-Object { $_.Replace('\','/') })
    foreach ($required in @('engine/runtime/node/node.exe','engine/runtime/node/LICENSE','engine/scripts/quick-launcher.cs','LICENSE','THIRD_PARTY_NOTICES.md','CHANGELOG.md','README.md','README.en.md','docs/images/wechat-donation.jpg','Install.cmd','scripts/manage-background.ps1','scripts/media.ps1','scripts/wallpaper-library.ps1','scripts/wallpaper-preview.ps1','scripts/skin-manager.ps1','scripts/skin-manager.xaml')) {
      if ($entries -notcontains $required) { throw "Release missing $required" }
    }
    foreach ($guide in 'README.md','README.en.md'){
      $entry=$zip.GetEntry($guide)
      $reader=[IO.StreamReader]::new($entry.Open(),[Text.Encoding]::UTF8)
      try{$md=$reader.ReadToEnd()}finally{$reader.Dispose()}
      foreach($link in [regex]::Matches($md,'(?:src="|href="|\]\()((?:docs|appearance)/[^"\)]+)')){
        $file=$link.Groups[1].Value
        if($entries -notcontains $file){throw "Broken link in ZIP $guide : $file"}
      }
      if($md -notmatch 'https://raw\.githubusercontent\.com/JiPaiFan1109/CodexPage/.+?/docs/media/codexpage-4\.mp4'){
        throw "Missing online film link in ZIP $guide"
      }
    }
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
    if ($entries | Where-Object { $_ -notin @('appearance/skin-manager.ico','appearance/chatgpt-app-light.ico') -and $_ -match '(?i)(^|/)(work|outputs|logs|config|backups)/|\.(ico|lnk)$|earth.*\.(mp4|webm)$' }) { throw 'Private or unlicensed asset entered release.' }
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

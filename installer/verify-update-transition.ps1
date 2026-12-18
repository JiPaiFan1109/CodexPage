[CmdletBinding()]
param([Parameter(Mandatory)][string]$OldPackage,[Parameter(Mandatory)][string]$NewPackage,[Parameter(Mandatory)][string]$IsccPath,[string]$OldInstallerPath,[switch]$PreserveModifiedAsset)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$OldPackage=(Resolve-Path -LiteralPath $OldPackage).Path;$NewPackage=(Resolve-Path -LiteralPath $NewPackage).Path
$oldVersion=[IO.File]::ReadAllText((Join-Path $OldPackage 'VERSION')).Trim()
$newVersion=[IO.File]::ReadAllText((Join-Path $NewPackage 'VERSION')).Trim()
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-transition-'+[guid]::NewGuid().ToString('N'))
$installed=Join-Path $root 'installed'
[IO.Directory]::CreateDirectory($root)|Out-Null
function Run-SilentSetup($path){
  $params=@('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART')
  if([IO.Path]::GetFileName($path) -eq 'CodexPage-Setup.exe'){$params+=('/DIR="'+$installed+'"')}
  $p=Start-Process -FilePath $path -ArgumentList $params -WindowStyle Hidden -PassThru
  try{if(-not $p.WaitForExit(120000)){throw 'Isolated setup timed out'};if($p.ExitCode -ne 0){throw ('Setup exit '+$p.ExitCode)}}finally{$p.Dispose()}
}
function Assert-InstalledPayload($package){
  foreach($item in Get-ChildItem -LiteralPath $installed -Recurse -File){
    $relative=$item.FullName.Substring($installed.Length+1)
    if($relative -like 'unins*' -or $relative -like 'wallpaper-library*' -or $relative -in @('.update-gate','animation-quality.json')){continue}
    if($editedAsset -and $item.FullName -eq $editedAsset -and (Get-FileHash -LiteralPath $item.FullName).Hash -eq $editedHash){continue}
    $source=Join-Path $package $relative
    if(-not(Test-Path -LiteralPath $source) -or (Get-FileHash -LiteralPath $item.FullName).Hash -ne (Get-FileHash -LiteralPath $source).Hash){throw ('Installed bytes differ: '+$relative)}
  }
}
try{
  foreach($entry in @(@('old',$OldPackage),@('new',$NewPackage))){
    $out=Join-Path $root $entry[0];[IO.Directory]::CreateDirectory($out)|Out-Null
    $version=[IO.File]::ReadAllText((Join-Path $entry[1] 'VERSION')).Trim()
    $installer=Join-Path $PSScriptRoot 'windows.iss'
    if($entry[0] -eq 'old' -and $OldInstallerPath){$installer=(Resolve-Path -LiteralPath $OldInstallerPath).Path}
    & $IsccPath /Q ("/DSourceRoot="+$entry[1]) ("/DAppVersion=$version") ("/DTestInstallRoot=$installed") ("/O$out") $installer
    if($LASTEXITCODE -ne 0){throw 'Isolated installer build failed'}
  }
  Run-SilentSetup (Join-Path $root 'old/CodexPage-Setup.exe')
  Assert-InstalledPayload $OldPackage
  if([IO.File]::ReadAllText((Join-Path $installed 'VERSION')).Trim() -ne $oldVersion){throw 'Baseline version mismatch'}
  [IO.Directory]::CreateDirectory((Join-Path $installed 'wallpaper-library'))|Out-Null
  $keep=Join-Path $installed 'wallpaper-library/user-fixture.txt';[IO.File]::WriteAllText($keep,'user wallpaper and settings fixture')
  $hash=(Get-FileHash -LiteralPath $keep).Hash
  $quality=Join-Path $installed 'animation-quality.json'
  [IO.File]::WriteAllText($quality,'{"schema":1,"mode":"balanced","revision":"initial"}')
  $qualityHash=(Get-FileHash -LiteralPath $quality).Hash
  if($PreserveModifiedAsset){
    $editedAsset=Join-Path $installed 'engine/minecodex/previews/bit.jpg'
    if(!(Test-Path -LiteralPath $editedAsset -PathType Leaf)){throw 'Expected the original legacy cover'}
    [IO.File]::WriteAllText($editedAsset,'user-modified legacy cover')
    $editedHash=(Get-FileHash -LiteralPath $editedAsset).Hash
  }
  Run-SilentSetup (Join-Path $root 'new/CodexPage-Setup.exe')
  if($PreserveModifiedAsset){
    if(!(Test-Path -LiteralPath $editedAsset -PathType Leaf) -or (Get-FileHash -LiteralPath $editedAsset).Hash -ne $editedHash){throw 'Edited cover was removed or replaced'}
    'PASS modified legacy cover preserved during upgrade'
  }
  Assert-InstalledPayload $NewPackage
  if((Get-FileHash -LiteralPath $quality).Hash -ne $qualityHash){throw 'Upgrade changed the animation preference'}
  . (Join-Path $repo 'scripts/app-update.ps1')
  Assert-DynamicInstalledUpdate $installed $newVersion
  if([IO.File]::ReadAllText((Join-Path $installed 'VERSION')).Trim() -ne $newVersion){throw 'Upgrade version mismatch'}
  if((Get-FileHash -LiteralPath $keep).Hash -ne $hash){throw 'User library changed'}
  if(-not(Test-Path (Join-Path $installed 'engine/scripts/video-cache.mjs'))){throw 'Missing video dependency'}
  ('PASS real '+$oldVersion+' to '+$newVersion+' silent overlay, payload hashes and user library preservation')
  & (Join-Path $installed 'engine/runtime/node/node.exe') --input-type=module -e "import('file:///$(($installed.Replace('\','/')))/engine/scripts/video-blob.mjs').then(()=>console.log('PASS installed video module dependency import'))"
  if($LASTEXITCODE -ne 0){throw 'Installed module import failed'}
  # When both fixtures were built with this installer's preflight, try the
  # lower version again and verify that preparation rejected it before writes.
  if(!$OldInstallerPath -and [version]$oldVersion -lt [version]$newVersion){
    $log=Join-Path $root 'downgrade.log'
    $arguments=@('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$installed+'"'),('/LOG="'+$log+'"'))
    $process=Start-Process -FilePath (Join-Path $root 'old/CodexPage-Setup.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru
    try{
      if(!$process.WaitForExit(120000) -or $process.ExitCode -eq 0){throw 'Downgrade was accepted or hung'}
    }finally{$process.Dispose()}
    if(![IO.File]::ReadAllText($log).Contains('此安装包的版本低于已安装的版本')){throw 'Wrong reason for rejecting the downgrade'}
    Assert-DynamicInstalledUpdate $installed $newVersion
    'PASS blocked lower version before replacing files'
  }
  $cache=Join-Path $installed 'update-cache'
  [void][IO.Directory]::CreateDirectory($cache)
  $data=Join-Path $cache 'fixture'
  [IO.File]::WriteAllText($data,'cached setup')
  $cacheFile=Join-Path $cache ((Get-FileHash -LiteralPath $data).Hash.ToLowerInvariant()+'.exe')
  [IO.File]::Move($data,$cacheFile)
  Run-SilentSetup (Join-Path $installed 'unins000.exe')
  if([IO.File]::Exists($cacheFile)){throw 'Uninstall left a verified cached installer'}
  if((Get-FileHash -LiteralPath $keep).Hash -ne $hash){throw 'Uninstall removed library'}
  'PASS isolated uninstall preserves library'
}finally{
  # Keep isolated evidence on failure; never delete the real installation.
  Write-Output ('Transition evidence: '+$root)
}

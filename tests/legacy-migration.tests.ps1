$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
$env:LOCALAPPDATA=$root
. (Join-Path $PSScriptRoot '../scripts/install.ps1')
if ($InstallRoot -ne (Join-Path $root 'CodexPage') -or (Get-Command Install-DynamicSkin).Definition -notmatch '\$defaultRoot = '){ throw 'Missing default install root' }
$legacy=Join-Path $root 'CodexDreamSkin'
$stage=Join-Path $root 'stage'
$null=[IO.Directory]::CreateDirectory((Join-Path $legacy 'active-theme'))
$null=[IO.Directory]::CreateDirectory($stage)
if(-not (Copy-DynamicSkinLegacyStateToStage $legacy $InstallRoot $stage).Migrated){throw 'Legacy theme missing'}
$null=[IO.Directory]::CreateDirectory((Join-Path $InstallRoot 'media'))
if((Copy-DynamicSkinLegacyStateToStage $legacy $InstallRoot $stage).Migrated){throw 'Must preserve media'}

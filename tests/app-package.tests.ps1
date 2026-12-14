param([string]$SetupPath)
$ErrorActionPreference='Stop'
if(-not $SetupPath){$SetupPath=Join-Path $PSScriptRoot '../dist/CodexPage-Setup.exe'}
if(-not(Test-Path $SetupPath)){throw 'Windows application installer is missing'}
# installer/verify-setup.ps1 covers isolated upgrades and the exact download in a disposable hosted VM.
$sum=([IO.File]::ReadAllText(($SetupPath+'.sha256')) -split '\s+')[0]
if((Get-FileHash $SetupPath -Algorithm SHA256).Hash -ine $sum){throw 'Installer checksum mismatch'}
$app=Join-Path (Split-Path ([IO.Path]::GetFullPath($SetupPath)) -Parent) 'app-package/CodexSkinManager.exe'
if(-not(Test-Path $app)){throw 'Staged application launcher is missing'}
if([Diagnostics.FileVersionInfo]::GetVersionInfo($app).FileDescription -ne 'CodexPage'){throw 'Launcher application identity is incorrect'}
$repo=Split-Path $PSScriptRoot -Parent
$package=Split-Path $app -Parent
$node=Join-Path $package 'engine/runtime/node/node.exe'
$pin=Get-Content -LiteralPath (Join-Path $repo 'scripts/node-runtime.json') -Raw | ConvertFrom-Json
if((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ine $pin.nodeSha256){throw 'Unexpected staged Node runtime.'}
& $node (Join-Path $repo 'scripts/release-themes.mjs') verify (Join-Path $repo 'engine/minecodex') (Join-Path $package 'engine/minecodex')
if($LASTEXITCODE -ne 0){throw 'Packaged MineCodex themes failed release validation.'}
'PASS setup checksum, compiled application identity and bundled theme files'

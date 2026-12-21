$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/app-update.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
$env:TEMP=$env:TMP=$root
$folders=foreach($mode in 'old','active','other','recent','failed','nested','foreign'){
  $path=Join-Path $root ('skin-update-'+[guid]::NewGuid().ToString('N'))
  $null=[IO.Directory]::CreateDirectory($path)
  $file=Join-Path $path 'update.json'
  [IO.File]::WriteAllText($file,'{}')
  if($mode -eq 'active'){$lease=[IO.File]::Open($file,'Open','Read','None')}
  if($mode -eq 'other'){[IO.File]::WriteAllText((Join-Path $path 'keep.txt'),'keep')}
  if($mode -in 'failed','nested','foreign'){
    # A failed installation records why, next to the installer.
    [IO.File]::WriteAllText((Join-Path $path 'owner.json'),(@{InstallRoot=$root}|ConvertTo-Json))
    [IO.File]::WriteAllText((Join-Path $path 'setup.exe'),'installer')
    Write-DynamicUpdateFailure $path 'install' ([IO.IOException]::new('fixture'))
    if(![IO.File]::Exists((Join-Path $path 'logs/update-error.log'))){throw 'The failure was not recorded'}
    if($mode -eq 'nested'){[IO.File]::WriteAllText((Join-Path $path 'logs/keep.txt'),'keep')}
    if($mode -eq 'foreign'){$null=[IO.Directory]::CreateDirectory((Join-Path $path 'notes'))}
  }
  if($mode -ne 'recent'){[IO.Directory]::SetLastWriteTimeUtc($path,[datetime]::UtcNow.AddDays(-8))}
  $path
}
try { Remove-DynamicStaleUpdateStages $root } finally { $lease.Dispose() }
if((Test-Path -LiteralPath $folders[0]) -or @(Get-ChildItem -LiteralPath $root).Count -ne 5){throw 'Unsafe orphan cleanup'}
if(Test-Path -LiteralPath $folders[4]){throw 'A failed installation left its installer behind'}
foreach($kept in $folders[5,6]){if(!(Test-Path -LiteralPath (Join-Path $kept 'setup.exe'))){throw 'A folder with unknown files was cleaned'}}

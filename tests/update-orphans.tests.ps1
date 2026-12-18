$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/app-update.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
$env:TEMP=$env:TMP=$root
$folders=foreach($mode in 'old','active','other','recent'){
  $path=Join-Path $root ('skin-update-'+[guid]::NewGuid().ToString('N'))
  $null=[IO.Directory]::CreateDirectory($path)
  $file=Join-Path $path 'update.json'
  [IO.File]::WriteAllText($file,'{}')
  if($mode -eq 'active'){$lease=[IO.File]::Open($file,'Open','Read','None')}
  if($mode -eq 'other'){[IO.File]::WriteAllText((Join-Path $path 'keep.txt'),'keep')}
  if($mode -ne 'recent'){[IO.Directory]::SetLastWriteTimeUtc($path,[datetime]::UtcNow.AddDays(-8))}
  $path
}
try { Remove-DynamicStaleUpdateStages $root } finally { $lease.Dispose() }
if((Test-Path -LiteralPath $folders[0]) -or @(Get-ChildItem -LiteralPath $root).Count -ne 3){throw 'Unsafe orphan cleanup'}

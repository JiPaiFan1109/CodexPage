$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../prototypes/minecodex-host/workspace-view.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('work-lock-'+[guid]::NewGuid().ToString('N'))
$dir=Join-Path $root 'minecodex/works'
[void][IO.Directory]::CreateDirectory($dir)
$id='b'*32
$path=Join-Path $dir ($id+'.json')
$module=([uri](Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../engine/minecodex/work-store.mjs')).Path).AbsoluteUri
[IO.File]::WriteAllText($path,'{"revision":1,"createdAt":1,"work":{"v":1,"meta":{"name":"fixture"},"theme":{},"layers":[]}}')
$scriptText="import {createWorkStore} from '$module';console.log(JSON.stringify(await createWorkStore(process.argv[2]).list()))"
Set-MineCodexActiveWork $root $id
$lock=[IO.File]::Open($path,'Open','ReadWrite','None')
try {
  $rows=($scriptText | node --input-type=module - $root) | ConvertFrom-Json
  if($LASTEXITCODE -or $rows.Error -ne 'io-failed'){throw 'A locked work was marked invalid.'}
  if(!(Get-MineCodexActiveRow $rows $id)){throw 'A busy file must not clear the active selection.'}
} finally {$lock.Dispose()}
$rows=($scriptText | node --input-type=module - $root) | ConvertFrom-Json
if($LASTEXITCODE -or $rows.Name -ne 'fixture' -or !(Get-MineCodexActiveRow $rows $id)){throw 'Reading the unlocked file failed.'}
if((Get-MineCodexActiveWorkId $root) -ne $id){throw 'The original work should still be selected.'}

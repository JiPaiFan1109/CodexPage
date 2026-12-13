$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../prototypes/minecodex-host/workspace-view.ps1')

# The watcher in engine/minecodex/active-work.mjs accepts a single small JSON object.
# Exercise the manager without opening a window or using an installed state folder.
$root=Join-Path ([IO.Path]::GetTempPath()) ('minecodex-pointer-'+[guid]::NewGuid().ToString('N'))
$dir=Join-Path $root 'minecodex'
$path=Join-Path $dir 'active-work.json'
$id='0123456789abcdef0123456789abcdef'
$other='a'*32
$valid='{"v":1,"id":"'+$id+'"}'
$utf8=[Text.UTF8Encoding]::new($false)
function Assert-Selection($Expected,[string]$Case){
  $actual=Get-MineCodexActiveWorkId $root
  if($actual -cne $Expected){throw "Unexpected active work for $Case"}
}
try{
  $null=[IO.Directory]::CreateDirectory($dir)
  Assert-Selection $null 'absent marker'
  Set-MineCodexActiveWork $root $other
  Assert-Selection $other 'initial selection'
  Set-MineCodexActiveWork $root $id
  Assert-Selection $id 'replacement'
  $rejected=$false
  try{Set-MineCodexActiveWork $root ($id+[char]10)}catch{$rejected=$true}
  if(!$rejected){throw 'The writer accepted an id ending with a line break'}
  Assert-Selection $id 'invalid write preserves selection'
  foreach($text in @(
    $valid,
    ([char]0xfeff+$valid),
    (' { "id" : "'+$id+'" , "v" : 1.0 } '),
    ('{"\u0076":1e0,"id":"\u0030'+$id.Substring(1)+'"}'),
    $valid.PadRight(256)
  )){
    [IO.File]::WriteAllText($path,$text,$utf8)
    Assert-Selection $id 'valid JSON, UTF-8 BOM, escaped names, or exact byte limit'
  }
  foreach($text in @(
    '', '{', '{}', 'null', '[]', ('['+$valid+']'),
    ('{"v":1,"id":"'+$id+'","extra":true}'),
    $valid.Replace('"id"','"ID"'), $valid.Replace('"v"','"V"'),
    $valid.Replace(':1,',':"1",'), $valid.Replace(':1,',':true,'),
    $valid.Replace(':1,',':2,'), $valid.Replace(':1,',':01,'),
    $valid.Replace(':1,',':+1,'), $valid.Replace('"id"','id'),
    $valid.Replace('}',',}'), $valid.Replace($id,$id.ToUpperInvariant()),
    $valid.Replace($id,$id+'\n'), $valid.Replace($id,'123'),
    ('{"v":1,"id":["'+$id+'"]}'), ('{"v":1,"id":'+('1'*32)+'}'),
    $valid.PadRight(257), ([char]0xfeff+$valid.PadRight(254))
  )){
    [IO.File]::WriteAllText($path,$text,$utf8)
    Assert-Selection $null $text
    if(![IO.File]::Exists($path)){throw 'Reading the bad marker removed it'}
  }
  [IO.File]::WriteAllText($path,$valid,[Text.Encoding]::Unicode)
  Assert-Selection $null 'UTF-16 marker'
  Clear-MineCodexActiveWork $root
  Assert-Selection $null 'removed marker'
  if(@(Get-ChildItem -LiteralPath $dir -Force).Count){throw 'Active marker or temporary files were left behind'}
  'PASS manager accepts only the watcher-compatible MineCodex selection and preserves valid state on invalid writes'
}finally{
  if([IO.File]::Exists($path)){[IO.File]::Delete($path)}
  if([IO.Directory]::Exists($dir)){[IO.Directory]::Delete($dir)}
  if([IO.Directory]::Exists($root)){[IO.Directory]::Delete($root)}
}

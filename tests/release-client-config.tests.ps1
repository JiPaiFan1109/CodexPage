$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/release-client-config.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('release-config-'+[guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
$source=Join-Path $root 'input.json'
$out=Join-Path $root 'output.json'
try{
  $private=[guid]::NewGuid().ToString('N')
  $build=[guid]::NewGuid().ToString('N')
  $data=@{v=1;urls=@('https://example.test');key=$private;unknown=$private}
  [IO.File]::WriteAllText($source,($data|ConvertTo-Json))
  foreach($inject in @('',$build)){
    $reply=Write-DynamicReleaseClientConfig $source $out $inject
    $raw=[IO.File]::ReadAllText($out)
    $doc=$raw|ConvertFrom-Json
    if($reply -or $raw.Contains($private) -or $doc.v -ne 1 -or $doc.urls -isnot [array] -or $doc.urls[0] -cne $data.urls[0] -or [string]$doc.key -cne $inject){
      throw 'Local field included or build input lost'
    }
    [IO.File]::Delete($out)
  }
  foreach($url in @('http://example.test',('https://example.test/?k='+$private),('https://'+$private+'@example.test'),'')){
    $data.urls=@($url)
    $inputText=if($url){$data|ConvertTo-Json}else{'{'+$private}
    [IO.File]::WriteAllText($source,$inputText)
    $rejected=$false
    try{Write-DynamicReleaseClientConfig $source $out $build}
    catch{if($_.Exception.Message.Contains($private)){throw 'Parse error included input'};$rejected=$true}
    if(!$rejected -or (Test-Path -LiteralPath $out)){throw 'Bad endpoint or malformed file created output'}
  }
  'PASS release configuration allowlist, explicit injection and redacted rejection'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase)){Remove-Item -LiteralPath $root -Recurse -Force}
}

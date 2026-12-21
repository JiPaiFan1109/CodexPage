param([string]$NodeRuntime)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName WindowsBase
$source=Split-Path $PSScriptRoot -Parent
$hostDir=Join-Path $source 'prototypes/minecodex-host'
. (Join-Path $hostDir 'workspace-view.ps1')
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $hostDir 'run-probe.ps1'),[ref]$null,[ref]$null)
$startup=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Start-EditorWorker'},$true)
. ([scriptblock]::Create($startup.Extent.Text))
if(!$NodeRuntime){$NodeRuntime=(Get-Command node.exe -ErrorAction Stop|Select-Object -First 1).Source}
$repo=Join-Path ([IO.Path]::GetTempPath()) ('worker-proxy-'+[guid]::NewGuid().ToString('N'))
$WorkRoot=$repo;$WorkId='b'*32
$module=Join-Path $repo 'engine/minecodex'
$null=[IO.Directory]::CreateDirectory($module)
$workerFile=Join-Path $module 'editor-worker.mjs'
$oldProxy=$env:HTTPS_PROXY;$oldUse=$env:NODE_USE_ENV_PROXY;$oldNoProxy=$env:NO_PROXY
$script:lookups=0
# Stub the Windows proxy lookup without reading or changing the real proxy settings.
function Get-MineCodexSystemProxy {param([Uri]$Target)
  if($Target.Host -ne 'fixture.invalid'){throw 'Wrong PAC destination'}
  $script:lookups++
  return [Uri]'http://127.0.0.1:60107/'
}
function Assert-Proxy($Result,$Origin){
  if(!$Result.enabled -or !$Result.bypass -or $Result.selected -cne $Origin){throw "Worker did not use $Origin proxy settings and loopback exceptions"}
}
try{
  [IO.File]::WriteAllText((Join-Path $module 'cloud.json'),'{"urls":["https://fixture.invalid/"]}')
  [IO.File]::WriteAllText($workerFile,@'
const {NODE_USE_ENV_PROXY,HTTPS_PROXY,NO_PROXY}=process.env;
const bypass=['127.0.0.1','localhost','::1','existing.invalid'].every(n=>NO_PROXY?.split(',').includes(n));
const selected=HTTPS_PROXY==='http://127.0.0.1:60107'?'system':HTTPS_PROXY==='http://127.0.0.1:60108'?'explicit':'none';
console.log(JSON.stringify({ok:true,data:{enabled:NODE_USE_ENV_PROXY==='1',bypass,selected}}));
process.stdin.resume();
'@)
  $env:NODE_USE_ENV_PROXY=$null;$env:NO_PROXY='existing.invalid,localhost'
  foreach($mode in 'explicit','system'){
    $env:HTTPS_PROXY=if($mode -eq 'explicit'){'http://127.0.0.1:60108'}else{$null}
    $child=(Start-EditorWorker).Process
    try{
      $child.StandardInput.Close()
      $result=($child.StandardOutput.ReadLine()|ConvertFrom-Json).data
      Assert-Proxy $result $mode
    }finally{if(!$child.WaitForExit(15000)){$child.Kill()};$child.Dispose()}
    $gallery=Invoke-MineCodexWorkerAsync $NodeRuntime $workerFile $WorkRoot @{kind='theme.install'}
    Assert-Proxy $gallery $mode
    if($mode -eq 'explicit' -and $script:lookups){throw 'Explicit proxy must win without system discovery'}
    if($env:NODE_USE_ENV_PROXY -or $env:NO_PROXY -cne 'existing.invalid,localhost'){throw 'Proxy settings leaked to the parent'}
  }
  if($script:lookups -ne 2){throw 'Both workers must use the same Windows proxy resolution'}
  'PASS gallery and editor workers inherit explicit or system proxy with existing and loopback exceptions'
}finally{
  $env:HTTPS_PROXY=$oldProxy;$env:NODE_USE_ENV_PROXY=$oldUse;$env:NO_PROXY=$oldNoProxy
  if([IO.Path]::GetFullPath($repo).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'worker-proxy-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $repo -Recurse -Force
  }
}

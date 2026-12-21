$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
# PowerShell startup can exceed the decoder's ten-second limit before the
# fixture emits any bytes. Use the test runner's pinned Node for the child.
$script:consoleNode=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if(![IO.File]::Exists($script:consoleNode)){throw 'Test runner Node executable missing'}
function Get-DynamicMediaTool {param($Name,$Report);$script:consoleNode}
function Run-ConsoleFixture([string]$body,[string]$marker){
  $arguments=@('-e',$body)
  if($marker){$arguments+=$marker}
  Invoke-DynamicMediaTool ffprobe $arguments -TimeoutSeconds 10
}
$small=Run-ConsoleFixture "process.stdout.write('complete output')"
if($small -cne 'complete output'){throw 'Normal output changed'}
foreach($mode in @('Out','Error')){
  # Finite output safely reproduces the old unbounded acceptance without an OOM test.
  $count=17*1024;if($mode -eq 'Error'){$count=2*1024}
  $stream=if($mode -eq 'Out'){'stdout'}else{'stderr'}
  $body="process.$stream.write('x'.repeat(1024*$count))"
  $failure=$null
  try{$null=Run-ConsoleFixture $body}catch{$failure=$_}
  if(-not $failure){throw "Unbounded console output accepted: $mode"}
  if($failure.Exception.Message -notmatch 'output.*limit'){throw "Unexpected failure: $failure"}
}
'PASS normal output and bounded stdout/stderr rejection'
$pidPath=Join-Path ([IO.Path]::GetTempPath()) ('media-console-'+[guid]::NewGuid().ToString('N')+'.pid')
try{
  $body="require('node:fs').writeFileSync(process.argv[1],String(process.pid));process.stderr.write('x'.repeat(2048*1024));setTimeout(()=>{},60000)"
  $failure=$null;$watch=[Diagnostics.Stopwatch]::StartNew()
  try{$null=Run-ConsoleFixture $body $pidPath}catch{$failure=$_}
  if(-not $failure -or $failure.Exception.Message -notmatch 'output.*limit'){throw 'Streaming overflow did not stop the running decoder'}
  if($watch.Elapsed.TotalSeconds -ge 10){throw 'Output rejection waited for the process timeout'}
  $childId=[int][IO.File]::ReadAllText($pidPath)
  if(Get-Process -Id $childId -ErrorAction SilentlyContinue){throw 'Output overflow leaked a child process'}
  'PASS streaming overflow terminates the child before its timeout'
}finally{if(Test-Path -LiteralPath $pidPath){Remove-Item -LiteralPath $pidPath -Force}}

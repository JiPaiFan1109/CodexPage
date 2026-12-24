# The manager's cloud path: Invoke-MineCodexWorkerAsync runs the worker without blocking the window,
# reports upload and download progress, and returns the reply, against a local stand-in for the cloud.
param([string]$NodeRuntimePath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework,WindowsBase
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
# scripts/test.ps1 puts the pinned Node runtime first on PATH.
$node=if($NodeRuntimePath){(Resolve-Path -LiteralPath $NodeRuntimePath).Path}else{(Get-Command node.exe -ErrorAction Stop).Source}
$worker=Join-Path $repo 'engine/minecodex/editor-worker.mjs'
$from=Join-Path ([IO.Path]::GetTempPath()) ('minecodex-cloud-from-'+[guid]::NewGuid().ToString('N'))
$to=Join-Path ([IO.Path]::GetTempPath()) ('minecodex-cloud-to-'+[guid]::NewGuid().ToString('N'))
foreach($dir in @($from,$to)){[IO.Directory]::CreateDirectory((Join-Path $dir 'minecodex'))|Out-Null}
$info=[Diagnostics.ProcessStartInfo]::new()
$info.FileName=$node
$info.Arguments='"'+(Join-Path $repo 'tests/support/cloud-share-serve.mjs')+'" "'+$from+'"'
$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true
$server=[Diagnostics.Process]::Start($info)
try{
  $ready=$server.StandardOutput.ReadLine()|ConvertFrom-Json
  Assert ($ready.url -like 'http://127.0.0.1:*' -and $ready.workId) 'Local cloud did not start'
  foreach($dir in @($from,$to)){
    [IO.File]::WriteAllText((Join-Path $dir 'minecodex/cloud.json'),('{"v":1,"urls":["'+$ready.url+'"]}'),[Text.UTF8Encoding]::new($false))
  }
  # The dispatcher keeps running while the worker uploads: a timer ticks during the call.
  $ticks=@{count=0}
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $timer.Interval=[TimeSpan]::FromMilliseconds(20)
  $timer.Add_Tick({$ticks.count++}.GetNewClosure())
  $timer.Start()
  $seen=[Collections.Generic.List[object]]::new()
  $shared=Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $worker -StateRoot $from `
    -Request @{kind='share-cloud';id=$ready.workId;author='小王';key=$ready.key} -OnProgress {param($p) $seen.Add($p)}.GetNewClosure()
  Assert ($shared.code -cmatch '^CP-[0-9A-HJKMNP-TV-Z]{14}$' -and [int]$shared.files -eq 1) ('Cloud share failed: '+($shared|ConvertTo-Json -Compress))
  Assert ($seen.Count -ge 2 -and $seen[-1].done -eq $seen[-1].total -and [double]$seen[-1].total -gt 2MB) 'Upload progress was not reported'
  Assert ($ticks.count -gt 0) 'The window dispatcher was blocked during the upload'
  $seen.Clear()
  $adopted=Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $worker -StateRoot $to -Request @{kind='adopt';code=$shared.code.ToLower()} -OnProgress {param($p) $seen.Add($p)}.GetNewClosure()
  Assert ([int]$adopted.files -eq 1 -and $adopted.work.meta.name -ceq '云端测试作品' -and $adopted.work.meta.remixOf.author -ceq '小王') 'Cloud adopt returned the wrong work'
  Assert (@($seen|Where-Object {$_.stage -eq 'download'}).Count -ge 2) 'Download progress was not reported'
  Assert (@(Get-ChildItem -LiteralPath (Join-Path $to 'minecodex/assets') -Filter '*.png').Count -eq 1) 'The picture was not saved with the adopted work'
  $failed=$null
  try{$null=Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $worker -StateRoot $to -Request @{kind='adopt';code='CP-0000000000000Z'}}
  catch{$failed=$_.Exception.Message}
  Assert ($failed -ceq '这个 CodexPage 码不存在或已经失效。') ('A missing code was not explained: '+$failed)
  Assert ((Test-MineCodexCloudCode 'CP-7K2QX9M4ABCDEF') -and !(Test-MineCodexCloudCode 'MC1.H4sI')) 'Cloud codes were not recognized'
  $samples=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'support/cloud-code-samples.json'))|ConvertFrom-Json
  foreach($sample in $samples){Assert ("$(Get-MineCodexCloudCode $sample.text)" -ceq "$($sample.code)") ('Not read like the worker does: '+$sample.text)}
  $again=Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $worker -StateRoot $to -Request @{kind='adopt';code=('收到一件作品，码是 '+$shared.code+'。')}
  Assert ($again.work.meta.name -ceq '云端测试作品') 'A code inside a message was not imported'
  Assert ((Format-MineCodexBytes 5242880) -ceq '5.0 MB' -and (Format-MineCodexBytes 2048) -ceq '2 KB') 'Sizes are not readable'
  $timer.Stop()
  # Stopped in the moment in which the last part arrives: the manager looks, and only then the worker reports it.
  # Without that report the notice would say that nothing was shared.
  $late=Join-Path $to 'late.mjs'
  [IO.File]::WriteAllText($late,"import fs from 'node:fs'; const root = process.argv[2];`n"+
    "const tell = done => process.stdout.write(JSON.stringify({ progress: { stage: 'upload', done, total: 2 } }) + '\n');`n"+
    "tell(1); setInterval(() => { if (fs.existsSync(root + '/asked') && !fs.existsSync(root + '/told')) { tell(2); fs.writeFileSync(root + '/told', ''); } }, 5);`n")
  $seen.Clear();$stopped=$false
  $ask={
    if(!$seen.Count){return $false}
    [IO.File]::WriteAllText((Join-Path $to 'asked'),'')
    for($i=0;$i -lt 500 -and ![IO.File]::Exists((Join-Path $to 'told'));$i++){Start-Sleep -Milliseconds 10}
    return $true
  }.GetNewClosure()
  try{$null=Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $late -StateRoot $to -Request @{kind='share-cloud'} -OnProgress {param($p) $seen.Add($p)}.GetNewClosure() -ShouldStop $ask}
  catch [OperationCanceledException]{$stopped=$true}
  Assert ($stopped -and [IO.File]::Exists((Join-Path $to 'told'))) 'The worker was not stopped in the last moment'
  Assert ($seen[-1].done -eq 2) 'The last report of a stopped worker was lost'
  Write-Output 'PASS: cloud share and one-step import through the manager with progress and a live window, and the last report of a stopped worker'
}finally{
  try{$server.StandardInput.Close();if(!$server.WaitForExit(5000)){$server.Kill()}}catch{}
  $server.Dispose()
  foreach($dir in @($from,$to)){Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue}
}

$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-orphan-'+[guid]::NewGuid().ToString('N'))
$children=@()
. (Join-Path $PSScriptRoot 'support/wait-fixture-start.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
try{
  $scripts=Join-Path $root 'engine/scripts';$runtime=Join-Path $root 'engine/runtime/node'
  [IO.Directory]::CreateDirectory($scripts)|Out-Null;[IO.Directory]::CreateDirectory($runtime)|Out-Null
  foreach($file in @('multi-instance.ps1','common-windows.ps1','loopback-http.ps1','config-utf8.ps1')){Copy-Item (Join-Path $PSScriptRoot "../engine/scripts/$file") $scripts}
  # A tiny executable accepts the same command-line identity without opening Codex.
  $node=Join-Path $runtime 'node.exe'
  Add-Type -TypeDefinition 'using System.Threading; class OrphanFixture { static void Main(string[] args) { Thread.Sleep(120000); } }' -OutputAssembly $node -OutputType ConsoleApplication
  $injector=Join-Path $scripts 'injector.mjs';[IO.File]::WriteAllText($injector,'fixture')
  . (Join-Path $scripts 'common-windows.ps1');. (Join-Path $scripts 'multi-instance.ps1')
  foreach($endpoint in @('9345 --browser-id owned-browser','9345 --browser-id reused-pid','9346 --browser-id owned-browser','9345 --browser-id other-browser')){
    $child=Start-Process $node -ArgumentList ('"'+$injector+'" --watch --port '+$endpoint) -WindowStyle Hidden -PassThru
    $children+=,$child
  }
  $workers=@(
    @{Id=$children[0].Id;StartedAt=(Get-DreamSkinProcessStartedAt $children[0].Id);Port=9345;BrowserId='owned-browser'},
    @{Id=$children[1].Id;StartedAt='2000-01-01T00:00:00.0000000Z';Port=9345;BrowserId='owned-browser'},
    @{Id=$children[2].Id;StartedAt=(Get-DreamSkinProcessStartedAt $children[2].Id);Port=9346;BrowserId='owned-browser'},
    @{Id=$children[3].Id;StartedAt=(Get-DreamSkinProcessStartedAt $children[3].Id);Port=9345;BrowserId='other-browser'}
  )
  Write-DreamSkinUtf8FileAtomically (Join-Path $root 'multi-instance-status.json') (@{Workers=$workers}|ConvertTo-Json -Depth 4)
  Remove-DreamSkinOrphanWatchers $root -TargetPort 9345 -TargetBrowserId 'owned-browser'
  Assert ($children[0].WaitForExit(5000)) 'Apply must retire the recovery watcher on the verified endpoint'
  Assert (-not $children[1].HasExited) 'A reused PID must survive handoff'
  Assert (-not $children[2].HasExited) 'Handoff must leave a different port alone'
  Assert (-not $children[3].HasExited) 'Handoff must leave a different browser on the same port alone'
  Remove-DreamSkinOrphanWatchers $root
  Assert ($children[2].WaitForExit(5000) -and $children[3].WaitForExit(5000)) 'Monitor startup must still reap matching orphans'
  Assert (-not $children[1].HasExited) 'A reused PID must survive'
  # A destroyed state and status file leave no trusted PID. Recover only the
  # two exact command lines for this installation, never an unrelated Node.
  $active=Join-Path $root 'active-theme';$paused=Join-Path $root 'paused'
  $server=Join-Path $scripts 'video-server.mjs'
  $watch='"'+$injector+'" --watch --port 9345 --browser-id owned-browser --theme-dir "'+$active+'" --pause-file "'+$paused+'"'
  $video='"'+$server+'" --config "'+(Join-Path $root 'video-theme.json')+'" --ready "'+(Join-Path $root 'video-ready.json')+'"'
  foreach($argsText in $watch,$video,($watch.Replace('active-theme','another-theme')),($video.Replace('video-ready','other-ready')),($watch.Replace('9345','9346'))){
    $children+=,(Start-Process $node -ArgumentList $argsText -WindowStyle Hidden -PassThru)
  }
  $stateFile=Join-Path $root 'state.json'
  [IO.File]::WriteAllText($stateFile,'{"port":')
  [IO.File]::WriteAllText((Join-Path $root 'multi-instance-status.json'),'{"Workers":[')
  $null=Read-DreamSkinState $stateFile
  Remove-DreamSkinOrphanWatchers $root -TargetPort 9345 -TargetBrowserId 'owned-browser'
  Assert ($children[4].WaitForExit(5000) -and $children[5].WaitForExit(5000)) 'Owned orphan watcher or video survived state corruption'
  foreach($i in 1,6,7,8){Assert (!$children[$i].HasExited) 'Unrelated process or another endpoint was stopped'}
  Remove-DreamSkinOrphanWatchers $root
  Assert ($children[8].WaitForExit(5000)) 'Scoped cleanup lost remaining recovery work'
  foreach($i in 1,6,7){Assert (!$children[$i].HasExited) 'Ownership was not verified'}
  # A broken secondary record cannot override a valid primary. A watcher
  # started after the archive is also outside the old document's authority.
  foreach($argsText in $watch,$video){
    $children+=,(Start-Process $node -ArgumentList $argsText -WindowStyle Hidden -PassThru)
  }
  Write-DreamSkinState $stateFile @{
    port=9345;browserId='owned-browser';injectorPid=$children[9].Id;injectorStartedAt=(Get-DreamSkinProcessStartedAt $children[9].Id)
    videoPid=$children[10].Id;videoStartedAt=(Get-DreamSkinProcessStartedAt $children[10].Id)
  }
  $brokenStatus=Join-Path $root 'multi-instance-status.json'
  [IO.File]::WriteAllText($brokenStatus,'{"Workers":[')
  $null=Read-DreamSkinStateDocument $brokenStatus -InstanceStatus
  Start-Sleep -Milliseconds 40
  $children+=,(Start-Process $node -ArgumentList $watch -WindowStyle Hidden -PassThru)
  Resolve-DreamSkinArchivedHelpers -StateRoot $root
  foreach($i in 9,10,11){Assert (!$children[$i].HasExited) 'Active primary or newer process stopped while reconciling an older archive'}
  $gate=[IO.File]::Open((Join-Path $root '.update-gate'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  try{
    $driver=Join-Path $root 'probe.ps1'
    [IO.File]::WriteAllText($driver,@'
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'ready'),'1')
& (Join-Path $PSScriptRoot 'engine/scripts/multi-instance.ps1') -StateRoot $PSScriptRoot
exit $LASTEXITCODE
'@)
    $probe=Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList ('-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$driver+'"') -WindowStyle Hidden -PassThru
    Wait-FixtureStart $probe (Join-Path $root 'ready')
    Assert ($probe.WaitForExit(10000) -and $probe.ExitCode -eq 0) 'Scheduled retry during setup must exit quietly'
    Assert (-not (Test-Path (Join-Path $root 'logs'))) 'Blocked retry must not create monitor state'
  }finally{
    if($probe){if(!$probe.HasExited){$probe.Kill();$null=$probe.WaitForExit(5000)};$probe.Dispose()}
    $gate.Dispose()
  }
  'PASS: actual orphan termination, PID-reuse protection and setup-gate refusal'
}finally{
  foreach($child in $children){if(-not $child.HasExited){$child.Kill();$null=$child.WaitForExit(5000)};$child.Dispose()}
  $resolved=[IO.Path]::GetFullPath($root)
  if(-not $resolved.StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'skin-orphan-'),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
}

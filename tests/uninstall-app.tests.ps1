$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '../scripts/uninstall-app.ps1'
if(-not(Test-Path $path)){throw 'Application uninstall restore guard is missing'}
. $path
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-uninstall-'+[guid]::NewGuid().ToString('N'))
try{
  New-Item $root -ItemType Directory|Out-Null
  Assert (Invoke-DynamicUninstallRestore -InstallRoot $root -Silent) 'Unused installation should uninstall without prompting'
  Set-Content (Join-Path $root 'state.json') '{}'
  $rejected=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root -Silent}catch{$rejected=$true}
  Assert $rejected 'Silent uninstall must refuse an active skin instead of closing Codex'
  Assert (Test-Path (Join-Path $root 'state.json')) 'Refused uninstall removed state'
  function Initialize-DynamicMedia {}
  function Invoke-DynamicEngine { return $false }
  $rejected=$false
  $cancelled=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root}catch{$rejected=$true;$cancelled=$_.Exception -is [OperationCanceledException]}
  Assert $rejected 'Cancelled restore must abort uninstall'
  Assert $cancelled 'User cancellation must not be reported as an uninstall error'
  Assert (Test-Path (Join-Path $root 'state.json')) 'Cancelled restore removed active state'
  Assert (-not(Test-Path (Join-Path $root 'paused'))) 'Cancelled restore changed inactive marker'
  function Invoke-DynamicEngine { throw 'QA restore failure' }
  $failed=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root}catch{$failed=$_.Exception.Message -eq 'QA restore failure'}
  Assert $failed 'Failed restore must abort uninstall'
  Assert (Test-Path (Join-Path $root 'state.json')) 'Failed restore removed active state'
  Assert (-not(Test-Path (Join-Path $root 'paused'))) 'Failed restore changed inactive marker'
  New-Item (Join-Path $root 'active-theme') -ItemType Directory|Out-Null
  function Invoke-DynamicEngine {
    param([string]$StateRoot,[switch]$Restore)
    # Match the real engine contract: it removes both session and pause files.
    Remove-Item -LiteralPath (Join-Path $StateRoot 'state.json')
    if(Test-Path (Join-Path $StateRoot 'paused')){Remove-Item -LiteralPath (Join-Path $StateRoot 'paused')}
    return $true
  }
  Assert (Invoke-DynamicUninstallRestore -InstallRoot $root) 'Successful restore did not permit uninstall'
  Assert (-not(Test-Path (Join-Path $root 'state.json'))) 'Successful restore left active state'
  Assert (Test-Path (Join-Path $root 'paused')) 'Successful uninstall restore must persist inactive state for retained themes'
  function Invoke-DynamicEngine { throw 'Already restored appearance must not run the engine again' }
  Assert (Invoke-DynamicUninstallRestore -InstallRoot $root -Silent) 'Restored appearance with retained theme files should allow silent uninstall'
  # A start that failed afterwards can have left its Codex open. Only the process tells.
  function Test-DreamSkinWallpaperCodexOpen {param($StateRoot) return $StateRoot -eq $root}
  $rejected=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root -Silent}catch{$rejected=$_.Exception.Message -match '恢复原始外观'}
  Assert $rejected 'Silent uninstall removed the files of a Codex that is still open'
  function Test-DreamSkinWallpaperCodexOpen {throw 'Cannot look'}
  Assert (Invoke-DynamicUninstallRestore -InstallRoot $root -Silent) 'A restored installation could not be removed because Windows gave no answer'
  $null=New-Item (Join-Path $root 'cdp-profile') -ItemType Directory
  $rejected=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root -Silent}catch{$rejected=$_.Exception.Message -eq 'Cannot look'}
  Assert $rejected 'An unverified wallpaper profile must not be removed'
  & {
    function Initialize-DynamicMedia {throw 'Missing media scripts'}
    Assert (Invoke-DynamicUninstallRestore -InstallRoot $root -Silent) 'A leftover profile blocked uninstall of a damaged installation without active state'
  }
  Set-Content (Join-Path $root 'recovery-intent.json') '{}'
  $rejected=$false
  try{Invoke-DynamicUninstallRestore -InstallRoot $root -Silent}catch{$rejected=$true}
  Assert $rejected 'Recovery intent must block silent uninstall even when paused without state'
  $cache=Join-Path $root 'update-cache'
  $null=[IO.Directory]::CreateDirectory($cache)
  $file=Join-Path $cache 'fixture'
  [IO.File]::WriteAllText($file,'cache fixture')
  $valid=Join-Path $cache ((Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant()+'.exe')
  [IO.File]::Move($file,$valid)
  $other=Join-Path $cache 'keep.txt'
  [IO.File]::WriteAllText($other,'user fixture')
  $lease=[IO.File]::Open((Join-Path $cache '.lease'),'CreateNew','ReadWrite','None')
  try{
    Remove-DynamicUninstallUpdateCache $root
    Assert ([IO.File]::Exists($valid)) 'An active download lost its cache'
  }finally{$lease.Dispose()}
  Remove-DynamicUninstallUpdateCache $root
  Assert (![IO.File]::Exists($valid) -and [IO.File]::Exists($other)) 'Only cached setup bytes should be reclaimed'
  [IO.File]::Delete($other)
  Remove-DynamicUninstallUpdateCache $root
  Assert (![IO.Directory]::Exists($cache)) 'Empty update cache was left behind'
  $tools=Join-Path $root 'MediaTools'
  $owned=Join-Path $tools 'download-00000000000000000000000000000001'
  $unknown=Join-Path $tools 'download-00000000000000000000000000000002'
  $otherCache=Join-Path $tools 'download-notes'
  foreach($dir in $owned,$unknown,$otherCache){[void][IO.Directory]::CreateDirectory($dir)}
  [IO.File]::WriteAllText("$owned\runtime.zip",'partial')
  foreach($path in "$unknown\runtime.zip","$unknown\keep.txt","$otherCache\memo.txt","$tools\download-manual.zip"){
    [IO.File]::WriteAllText($path,'preserve')
  }
  $lease=[IO.File]::Open("$owned\runtime.zip",'Open','Read','None')
  try{
    Remove-DynamicUninstallMediaCache -ProfileRoot $root -WarningAction SilentlyContinue
    Assert ([IO.File]::Exists("$owned\runtime.zip")) 'Locked download was removed'
  }finally{$lease.Dispose()}
  Remove-DynamicUninstallMediaCache -ProfileRoot $root
  Assert (![IO.Directory]::Exists($owned)) 'Unclaimed download not removed'
  foreach($path in "$unknown\runtime.zip","$unknown\keep.txt","$otherCache\memo.txt","$tools\download-manual.zip"){
    Assert ([IO.File]::ReadAllText($path) -ceq 'preserve') 'Unrelated media download content was removed'
  }
  # Run the installer helper with a fake task and process list.
  $repo=Split-Path $PSScriptRoot -Parent
  $app=Join-Path $root 'app';$links=Join-Path $root 'links';$records=Join-Path $app 'backups/launch-entries'
  foreach($dir in "$app/engine",$links,$records){$null=[IO.Directory]::CreateDirectory($dir)}
  Copy-Item -LiteralPath (Join-Path $repo 'scripts') -Destination "$app/scripts" -Recurse
  Copy-Item -LiteralPath (Join-Path $repo 'engine/scripts') -Destination "$app/engine/scripts" -Recurse
  [IO.File]::WriteAllText("$app/engine/scripts/background-task.ps1","function Disable-DreamSkinBackgroundTask {throw 'fixture task failure'}")
  # The CIM fallback must let a restored installation go while standalone ChatGPT runs.
  $null=[IO.Directory]::CreateDirectory("$app/cdp-profile")
  [IO.File]::AppendAllText("$app/scripts/media.ps1",@'

function Get-CimInstance {throw 'Fixture offline'}
function Get-Process {
  param($Name)
  if($Name -eq 'ChatGPT'){
    [pscustomobject]@{SessionId=[Diagnostics.Process]::GetCurrentProcess().SessionId;Path='C:\ChatGPT\ChatGPT.exe'}
  }
}
'@)
  function Write-FixtureLinks {
    $entries=foreach($name in 'first','second'){
      $file=Join-Path $links "$name.lnk";$backup=[guid]::NewGuid().ToString('N')+'.lnk'
      [IO.File]::WriteAllText($file,"managed $name");[IO.File]::WriteAllText((Join-Path $records $backup),"original $name")
      @{Path=$file;Backup=$backup;Created=$false;ManagedHash=(Get-FileHash $file).Hash}
    }
    [IO.File]::WriteAllText("$records/entries.json",(ConvertTo-Json -InputObject @($entries)))
  }
  function Invoke-FixtureUninstall {
    $helper=Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList ('-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$app+'\scripts\uninstall-app.ps1"') -WindowStyle Hidden -PassThru
    try{
      $null=$helper.Handle
      if(-not $helper.WaitForExit(60000)){$helper.Kill();$null=$helper.WaitForExit(5000);throw 'Uninstall helper did not finish'}
      return $helper.ExitCode
    }finally{$helper.Dispose()}
  }
  Write-FixtureLinks
  $blocked=[IO.File]::Open((Join-Path $links 'first.lnk'),'Open','Read','Read')
  try{$code=Invoke-FixtureUninstall}finally{$blocked.Dispose()}
  Assert ($code -eq 3) "A shortcut or task problem must not stop the uninstall: $code"
  Assert ([IO.File]::ReadAllText("$links/second.lnk") -ceq 'original second') 'A blocked shortcut kept another one from being restored'
  Assert ([IO.File]::ReadAllText("$links/first.lnk") -ceq 'managed first') 'A blocked shortcut was damaged'
  Assert ((Invoke-FixtureUninstall) -eq 0) 'A second attempt must finish what was left'
  Assert ([IO.File]::ReadAllText("$links/first.lnk") -ceq 'original first') 'A second attempt forgot the remaining shortcut'
  [IO.File]::WriteAllText("$records/entries.json",'[{"Path":')
  Assert ((Invoke-FixtureUninstall) -eq 3) 'Damaged shortcut records must not stop the uninstall'
  [IO.File]::WriteAllText("$app/state.json",'{}')
  [IO.File]::WriteAllText("$app/scripts/media.ps1","function Initialize-DynamicMedia {}`nfunction Invoke-DynamicEngine {throw 'fixture restore failure'}")
  Assert ((Invoke-FixtureUninstall) -eq 1) 'A failed restore must still stop the uninstall'
  'PASS locked download, non-identifier names and unrelated media cache files preserved'
}finally{
  $resolved=[IO.Path]::GetFullPath($root)
  $expectedPrefix=Join-Path ([IO.Path]::GetFullPath([IO.Path]::GetTempPath())) 'skin-uninstall-'
  if(-not $resolved.StartsWith($expectedPrefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe test cleanup path'}
  if(Test-Path $root){Remove-Item -LiteralPath $root -Recurse -Force}
}
'PASS uninstall no-state, silent guard, cancellation and successful restore'

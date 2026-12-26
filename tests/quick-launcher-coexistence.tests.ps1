$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/launch-dream-skin.ps1')

$fixture=Join-Path ([IO.Path]::GetTempPath()) ('dream-skin-quick-'+[guid]::NewGuid().ToString('N'))
$scripts=Join-Path $fixture 'engine\scripts'
New-Item -ItemType Directory -Path $scripts -Force|Out-Null
try{
  # A missing theme module used to skip every assertion about the real
  # shortcut branch by falling straight into its outer recovery catch.
  [IO.File]::WriteAllText((Join-Path $scripts 'theme-windows.ps1'),'function Test-DreamSkinExternalSourceMissing {return $false}')
  $script:probes=0
  $script:enumerations=0
  $started=[datetime]'2026-10-02T01:02:03Z'
  $state=[ordered]@{
    schemaVersion=3;platform='windows';port=9345;browserId='browser-123'
    codexPackageFamilyName='OpenAI.Codex_2p2nqsd0c76g0';codexExe='C:\Codex\ChatGPT.exe'
    profilePath=(Join-Path $fixture 'cdp-profile');themeDir=(Join-Path $fixture 'active-theme');pauseFile=(Join-Path $fixture 'paused')
    nodePath=(Join-Path $fixture 'engine\runtime\node\node.exe');injectorPath=(Join-Path $fixture 'engine\scripts\injector.mjs')
    injectorPid=11;injectorStartedAt=$started.ToUniversalTime().ToString('o')
  }
  $state|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $fixture 'state.json') -Encoding UTF8
  function Invoke-DreamSkinLoopbackJson { $script:probes++;[pscustomobject]@{webSocketDebuggerUrl='ws://127.0.0.1:9345/devtools/browser/browser-123'} }
  function Get-Process { if($script:expired){return}; [pscustomobject]@{Id=11;Path=$state.nodePath;StartTime=$started} }
  function Get-CimInstance {
    param($ClassName,$Filter)
    if($Filter -cne "Name = 'ChatGPT.exe' AND SessionId = $([Diagnostics.Process]::GetCurrentProcess().SessionId)"){throw 'Wrong session'}
    $script:enumerations++
    $both=@(
      [pscustomobject]@{ProcessId=31;ParentProcessId=300;ExecutablePath=$state.codexExe;CommandLine='"C:\Codex\ChatGPT.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9345 "--user-data-dir='+$state.profilePath+'"'},
      [pscustomobject]@{ProcessId=41;ParentProcessId=400;ExecutablePath=$state.codexExe;CommandLine='"C:\Codex\ChatGPT.exe"'}
    )
    if($script:alone){return $both[0]}
    return $both
  }
  $backup=[pscustomobject]@{ProcessId=32;ParentProcessId=300;ExecutablePath=$state.codexExe;CommandLine='ChatGPT.exe --remote-debugging-address=127.0.0.1 --remote-debugging-port=9345 "--user-data-dir='+$state.profilePath+' backup"'}
  if(Test-DynamicQuickCodexState $state @($backup)){throw 'A different profile took over the click'}
  $script:activationAttempts=0
  $script:fullStarts=0
  function Initialize-DynamicQuickPackageLauncher {$script:activationAttempts++;throw 'Package activation must not be attempted.'}
  function Start-DynamicFullLauncher {param($ScriptRoot)$script:fullStarts++}

  $result=Invoke-DynamicQuickLauncher -ScriptRoot $scripts
  if($result-ne$false){throw 'FAIL: mixed profiles were accepted by the quick launcher'}
  if($script:activationAttempts-ne0){throw 'FAIL: package activation was attempted while an ordinary Codex instance was open'}
  if($script:fullStarts-ne1){throw 'FAIL: mixed profiles did not fall back to the guarded full launcher'}
  if($script:probes -ne 1 -or $script:enumerations -ne 1){throw 'Mixed profiles were never checked'}
  $script:expired=$true
  $result=Invoke-DynamicQuickLauncher -ScriptRoot $scripts
  if($result -or $script:fullStarts -ne 2 -or $script:probes -ne 1 -or $script:activationAttempts){throw 'Dead watcher incurred an HTTP timeout or started a window directly'}
  # Only the Codex with the wallpaper is open. Where Windows drops the arguments, an activation would open one without it.
  $script:expired=$false;$script:alone=$true
  $result=Invoke-DynamicQuickLauncher -ScriptRoot $scripts
  if($script:activationAttempts -ne 1){throw 'The window of the only Codex must be shown at once'}
  [IO.File]::WriteAllText((Join-Path $fixture 'activation-arguments-dropped.txt'),$state.codexExe)
  $result=Invoke-DynamicQuickLauncher -ScriptRoot $scripts
  if($result -or $script:activationAttempts -ne 1 -or $script:fullStarts -ne 4 -or $script:probes -ne 2){throw 'An activation that loses its arguments was requested'}
  'PASS: mixed profiles were checked before activation, a dead watcher bypassed the HTTP probe and lost arguments are left to the full start.'
}finally{
  if(Test-Path -LiteralPath $fixture){Remove-Item -LiteralPath $fixture -Recurse -Force}
}

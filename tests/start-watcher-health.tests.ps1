$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
# Another Codex (31) can be open beside the connected one (41). Only that one may come forward.
& {
  function Get-DreamSkinCodexProcesses {param($Codex) @{ProcessId=31};@{ProcessId=41}}
  # The port can pass to another program at any time. Only a process that was checked may come forward.
  function Get-DreamSkinPortListeners {param($Port) if($Port -eq 9345){$id=if($script:reads++){99}else{41};@{OwningProcess=[uint32]$id};@{OwningProcess=[uint32]$id}}}
  function Test-DreamSkinCodexPortOwner {param($Port,$Codex,$Listeners) if(($Listeners.OwningProcess -join ',') -ne '41,41'){throw 'Checked something else'};$script:owner}
  function New-Object {
    param($ComObject)
    [pscustomobject]@{Name=$ComObject}|Add-Member -MemberType ScriptMethod -Name AppActivate -PassThru -Value {param($id) $script:fronted+=@($id);return $script:accepts}
  }
  foreach($case in @(@{Owner=$true;Accepts=$true;Fronted='41';Result=$true},@{Owner=$true;Accepts=$false;Fronted='41';Result=$false},@{Owner=$false;Accepts=$true;Fronted='';Result=$false})){
    $script:owner=$case.Owner;$script:accepts=$case.Accepts;$script:fronted=@();$script:reads=0
    $result=Invoke-DreamSkinCodexWindowActivation -Codex @{} -Port 9345
    if(($script:fronted -join ',') -ne $case.Fronted -or $result -ne $case.Result){throw "Brought [$script:fronted] forward and returned $result"}
  }
}
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Startup script did not parse'}
$loop=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.WhileStatementAst] -and $n.Extent.Text.Contains('$verify = Invoke-DreamSkinNative')},$true))
if($loop.Count -ne 1){throw 'Expected one real startup verification loop'}
$rendered=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-DreamSkinRenderedVerificationOutput'},$true))
. ([scriptblock]::Create($rendered[0].Extent.Text))
$testRoot=Join-Path ([IO.Path]::GetTempPath()) ('skin-watcher-health-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot|Out-Null
$daemon=Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList '/c exit 0' -WindowStyle Hidden -PassThru
$daemon.WaitForExit();$daemon.Refresh()
try {
  # Replace only the external native probe/activation boundaries. Execute the
  # shipped verification loop against an actual exited Process object.
  function Invoke-DreamSkinNative {
    param($FilePath,$ArgumentList)
    if($ArgumentList -contains '--verify'){return [pscustomobject]@{ExitCode=$script:verifyExit;Output=@('{}')}}
    if($ArgumentList -contains '--once'){return [pscustomobject]@{ExitCode=0;Output=@('{}')}}
    throw 'Unexpected native operation'
  }
  $script:fronted=@()
  function Invoke-DreamSkinCodexWindowActivation {param($Codex,$Port) $script:fronted+=@("$Port");return $true}
  foreach($exit in @(0,2)) {
    $script:verifyExit=$exit
    $Injector='fixture-injector';$node=@{Path='fixture-node'};$Port=9345
    $cdpIdentity=@{BrowserId='fixture-browser'};$themePaths=@{Active='fixture-theme'}
    $injectorVideoArgs=@();$VerifyPath=Join-Path $testRoot 'verify.json'
    $StderrPath=Join-Path $testRoot 'error.log';$codex=@{}
    $forceInjectedAfterVerifyFailure=$false;$skinLooksRendered=$false
    $verifyDeadline=(Get-Date).AddSeconds(2)
    $failure=$null
    try { & ([scriptblock]::Create($loop[0].Extent.Text)) } catch {$failure=$_}
    if($null -eq $failure -or $failure.Exception.Message -notmatch 'injector exited during startup'){
      throw "FAIL: exited watcher accepted when initial verify exit was $exit"
    }
  }
  'PASS: neither successful verify nor successful one-shot apply can accept an exited watcher'
  # A slow video can span multiple verify calls. A second writer would replace
  # the upload token and discard the already transferred chunks.
  $daemon.Dispose()
  $daemon=[pscustomobject]@{HasExited=$false;Id=456}
  $StdoutPath=Join-Path $testRoot 'injector.log'
  [IO.File]::WriteAllText($StdoutPath,"@video:456:upload:50`n@video:123:upload:90`n")
  function Invoke-DreamSkinNative {
    param($FilePath,$ArgumentList)
    if($ArgumentList -contains '--once'){$script:onceCount++}
    if($ArgumentList -contains '--verify'){$script:verifyCount++}
    $code=if($script:verifyCount -ge 2 -or $script:onceCount){0}else{2}
    [pscustomobject]@{ExitCode=$code;Output=@('{"targets":[{"result":{"video":{"expected":true,"present":true,"ready":false}}}]}')}
  }
  $ResultToken='a'*32
  foreach($video in @($true,$false)){
    $injectorVideoArgs=@()
    $videoServer=$null
    if($video){$injectorVideoArgs=@('--video-state','fixture-ready.json');$videoServer=@{Ready=$true}}
    $forceInjectedAfterVerifyFailure=$false;$verifyDelayMs=1
    $verifyDeadline=(Get-Date).AddSeconds(5)
    $videoLimit=$verifyDeadline.AddSeconds(10);$lastTransfer=0
    $script:verifyCount=0;$script:onceCount=0
    . ([scriptblock]::Create($loop[0].Extent.Text))
    if($video -and ($script:onceCount -ne 0 -or $script:verifyCount -ne 2)){throw 'Slow video was reinjected instead of verified'}
    if($video -and ($verifyDeadline -ne $videoLimit -or $lastTransfer -ne 150)){throw 'A live upload did not receive bounded time to finish'}
    if(!$video -and $script:onceCount -ne 1){throw 'Static wallpaper lost its one-shot fallback'}
  }
  if(($script:fronted -join ',') -ne '9345,9345'){throw 'The window to bring forward was not looked up by its connection'}
  $videoServer=@{Ready=$true};$injectorVideoArgs=@('--video-state','fixture-ready.json')
  $verifyDeadline=(Get-Date).AddSeconds(-1);$videoLimit=$verifyDeadline.AddSeconds(60)
  $lastTransfer=150;$script:verifyCount=0;$script:onceCount=0
  $failure=$null
  try{. ([scriptblock]::Create($loop[0].Extent.Text))}catch{$failure=$_.Exception.Message}
  if($failure -notlike 'Dream Skin verification failed*'){throw 'An unchanged upload or a different PID prolonged a stalled apply'}
  'PASS: a slow video keeps one writer, static wallpaper still gets one repair'
} finally {
  if($daemon -is [Diagnostics.Process]){$daemon.Dispose()}
  $resolved=[IO.Path]::GetFullPath($testRoot)
  if(-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup path'}
  Remove-Item -LiteralPath $resolved -Recurse -Force
}

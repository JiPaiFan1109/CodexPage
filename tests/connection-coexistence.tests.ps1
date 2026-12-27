$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
function Assert($Condition,$Message){if(!$Condition){throw $Message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('connection-mixed-'+[guid]::NewGuid().ToString('N'))
$hostInstall=[pscustomobject]@{Version='26.1';Executable='C:\fixture\ChatGPT.exe'}
$script:controls=@{}
foreach($name in 'ConnectionBadge','ConnectionBadgeText','ConnectionLabel','ConnectionDetail','OpenButton'){
  $script:controls[$name]=[pscustomobject]@{Visibility='';Text='';Background=$null;ToolTip=''}
}
$script:SkinManager=@{Controls=$script:controls}
function Get-DreamSkinCodexInstall {$hostInstall}
function Read-DreamSkinState {
  if($script:caseName -eq 'unreadable'){throw 'unreadable'}
  if($script:caseName -eq 'intent'){return}
  [pscustomobject]@{port=9345;browserId='primary'}
}
function Read-DreamSkinRecoveryIntent {if($script:caseName -eq 'intent'){[pscustomobject]@{port=9345;browserId='primary'}}}
function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {
  if($script:caseName -eq 'primary'){[pscustomobject]@{Identity=@{BrowserId='primary'};Codex=$hostInstall}}
}
function Get-DreamSkinCodexProcesses {
  param($Codex)
  $script:scans++
  if($Codex -ne $hostInstall){throw 'unexpected install'}
  if($script:caseName -eq 'no-query'){throw 'denied'}
  $since=$script:codexStart
  $profile=Join-Path $root 'cdp-profile'
  if($script:caseName -eq 'different-profile'){$profile+='-other'}
  $port=if($script:caseName -eq 'primary'){9345}else{9456}
  $line='"C:\fixture\ChatGPT.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port='+$port+' "--user-data-dir='+$profile+'"'
  [pscustomobject]@{ProcessId=92;ParentProcessId=1;CreationDate=$since;CommandLine=$line;ExecutablePath=$Codex.Executable}
  if($script:caseName -eq 'gone'){return}
  $argsLine='"C:\fixture\ChatGPT.exe"'
  if($script:caseName -eq 'helper'){$argsLine+=' --type=renderer'}
  if($script:caseName -eq 'no-arguments'){$argsLine=''}
  if($script:caseName -eq 'second-port'){$argsLine+=' --remote-debugging-port=9321'}
  if($script:caseName -eq 'reused'){$since=[datetime]::Now.AddSeconds(5)}
  [pscustomobject]@{ProcessId=93;ParentProcessId=2;CreationDate=$since;CommandLine=$argsLine;ExecutablePath=$Codex.Executable}
}
function Get-DreamSkinPortListeners {
  param([int]$Port)
  $script:lookups++
  $owner=if($script:caseName -eq 'owner-changed' -or ($script:caseName -eq 'owner-switch' -and $script:lookups -le 2) -or
    ($script:caseName -eq 'after-identity' -and $script:checks.Count) -or ($script:caseName -eq 'after-targets' -and $script:targetReads)){555}else{92}
  [pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=$owner}
}
function Get-Process {
  param($Id,$ErrorAction)
  $path=$hostInstall.Executable
  $birth=$script:codexStart
  if($Id -eq 95){
    $birth=$script:workerStart
    $path=Join-Path $root 'engine/runtime/node/node.exe'
    if($script:caseName -eq 'worker-path'){$path='C:\fixture\other.exe'}
    if($script:caseName -eq 'worker-reused'){$birth=$birth.AddSeconds(1)}
  }elseif($script:caseName -eq 'owner-reused'){$birth=$birth.AddSeconds(1)}
  $p=[pscustomobject]@{Id=$Id;Path=$path;StartTime=$birth;SessionId=[Diagnostics.Process]::GetCurrentProcess().SessionId}
  $p|Add-Member ScriptMethod Dispose {}
  $p
}
function Get-DreamSkinCdpTargets {
  $script:targetReads++
  if($script:caseName -eq 'pause-during'){[IO.File]::WriteAllText((Join-Path $root 'paused'),'')}
  return ,@([pscustomobject]@{type='page'})
}
function Get-DreamSkinCdpBrowserIdentity {
  param([int]$Port)
  $script:checks+=@($Port)
  if($script:caseName -eq 'offline'){return}
  $id=if($script:caseName -eq 'browser-changed'){'different'}elseif($Port -eq 9345){'primary'}else{'secondary'}
  [pscustomobject]@{BrowserId=$id}
}
function Test-DreamSkinExternalSourceMissing {$false}
function Invoke-DynamicEngine {throw 'probe must not launch an engine'}
function Set-Notice($Scenario){
  $script:caseName=$Scenario
  $script:lookups=$script:targetReads=0
  $script:checks=@()
  $time=[datetime]::UtcNow
  $script:codexStart=$time.AddMinutes(-4)
  $script:workerStart=$time.AddSeconds(-2)
  if($Scenario -eq 'stale'){$time=$time.AddMinutes(-5)}
  $port=if($Scenario -eq 'primary'){9345}elseif($Scenario -eq 'forged-port'){24567}else{9456}
  $status=@{UpdatedAt=$time.ToString('o');Enabled=$true;RecoveryState='connection-required'
    VerifiedConnections=1;Ports=@($port);ProcessesWithoutConnection=@(93)
    Workers=@(@{Port=$port;BrowserId='secondary';Id=95;StartedAt=$time.AddSeconds(-2).ToString('o')})}
  if($Scenario -in 'primary','no-worker'){$status.Workers=@()}
  if($Scenario -eq 'no-verified'){$status.VerifiedConnections=0}
  if($Scenario -eq 'bad-worker'){$status.Workers[0].Remove('Id')}
  if($Scenario -eq 'bad-time'){$status.Workers[0].Remove('StartedAt')}
  if($Scenario -eq 'bad-id'){$status.ProcessesWithoutConnection=@('93')}
  [IO.File]::WriteAllText($statusPath,($status|ConvertTo-Json -Depth 5))
}
try{
  [void][IO.Directory]::CreateDirectory($root)
  $statePath=Join-Path $root 'state.json'
  $statusPath=Join-Path $root 'multi-instance-status.json'
  [IO.File]::WriteAllText($statePath,'original')
  $script:scans=0;$script:checks=@()
  foreach($name in 'primary','secondary','offline','secondary','gone','reused','different-profile','no-worker','browser-changed','owner-changed','owner-switch','after-identity','after-targets','owner-reused','worker-reused','worker-path','bad-worker','bad-time','no-verified','pause-during','forged-port','bad-id','helper','second-port','no-arguments','no-query','unreadable','stale'){
    Set-Notice $name
    $ui=$script:SkinManager
    $ui.Connection=Get-DynamicCodexConnection $root -ObservePrevious $ui.Connection
    Update-DynamicManagerConnectionBadge
    if($name -eq 'pause-during'){[IO.File]::Delete((Join-Path $root 'paused'))}
    if($name -in 'owner-changed','owner-switch','owner-reused','worker-reused','worker-path','bad-worker','bad-time','no-verified','forged-port'){
      Assert (!$script:checks.Count -and !$script:targetReads) "Contacted an unverified window for $name"
    }
    if($name -eq 'after-identity'){Assert ($script:checks.Count -eq 1 -and !$script:targetReads) 'Read targets after the listener changed'}
    if($name -eq 'after-targets'){Assert ($script:targetReads -eq 1) 'Late change fixture never read targets'}
    $expected=$name -in 'primary','secondary'
    Assert ([bool]$ui.Connection.Partial -eq $expected) "Wrong partial connection for $name"
    Assert ([bool]$ui.Connection.Connected -eq ($name -eq 'primary')) "A secondary window became the current session for $name"
    Assert (!$ui.Connection.RenderingVerified) "Inferred wallpaper display from a connection for $name"
    Assert (($controls.ConnectionDetail.Text -eq '另有窗口未连接') -eq $expected) "Wrong badge for $name"
    if($expected){
      Assert ($controls.ConnectionLabel.Text -eq '已连接 Codex' -and $controls.OpenButton.ToolTip -match '部分' -and $controls.ConnectionBadgeText.Text -ne [string][char]0x2713) "Unqualified success for $name"
    }
  }
  Assert ([IO.File]::ReadAllText($statePath) -ceq 'original') 'Coexistence changed the saved session'
  [IO.File]::Delete($statePath)
  [IO.File]::WriteAllText((Join-Path $root 'recovery-intent.json'),'original')
  Set-Notice 'intent'
  $result=Get-DynamicCodexConnection $root
  Assert ($result.Partial -and !$result.Connected -and ![IO.File]::Exists($statePath)) 'Recovery-only session became primary'
  [IO.File]::WriteAllText((Join-Path $root 'paused'),'')
  $count=$script:scans
  Assert (!(Get-DynamicCodexConnection $root).Partial -and $count -eq $script:scans) 'Checked other windows during pause'
  'PASS coexistence uses live registered window, managed profile, port owner, browser and process checks without promoting a session'
}finally{
  foreach($name in 'state.json','multi-instance-status.json','recovery-intent.json','paused'){[IO.File]::Delete((Join-Path $root $name))}
  if([IO.Directory]::Exists($root)){[IO.Directory]::Delete($root)}
}

$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
function Get-DreamSkinCodexInstall {if($script:scenario -eq 'install-error'){throw 'Appx failure'};[pscustomobject]@{Version='26.1013.4894.0';Executable='C:\fixture\ChatGPT.exe'}}
function Read-DreamSkinState {
  param($Path)
  if($script:scenario -eq 'missing'){return $null}
  if($script:scenario -eq 'state-error'){throw 'Unreadable state'}
  [pscustomobject]@{port=9345;browserId='saved-id'}
}
function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {
  param($Port)
  if($script:scenario -eq 'endpoint-error'){throw 'Owner query failed'}
  if($script:scenario -eq 'unavailable'){return $null}
  $id='saved-id';if($script:scenario -eq 'changed'){$id='new-id'}
  [pscustomobject]@{Identity=[pscustomobject]@{BrowserId=$id};Codex=[pscustomobject]@{Version='26.1013.4894.0'}}
}
foreach($scenario in @('state-error','endpoint-error')){
  $script:scenario=$scenario;$result=Get-DynamicCodexConnection
  Assert ($result.Available -and -not $result.Connected -and $result.Error) "$scenario must retain its diagnostic error without claiming Codex is missing"
  Assert (-not $result.Message.Contains($result.Error) -and $result.Message -match '请') "$scenario must explain its error in the connection details"
}
foreach($scenario in @('missing','unavailable','changed','healthy','install-error')){
  $script:scenario=$scenario;$result=Get-DynamicCodexConnection
  Assert (($scenario -eq 'healthy') -eq [bool]$result.Connected) "$scenario has an incorrect connected flag"
  Assert (($scenario -ne 'install-error') -eq [bool]$result.Available) "$scenario has an incorrect installation flag"
  Assert (-not [string]::IsNullOrWhiteSpace($result.Reason)) "$scenario needs a specific detection reason"
}
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$script:scenario='missing';$connection=Get-DynamicCodexConnection
$controls=@{}
foreach($name in @('ConnectionBadge','ConnectionBadgeText','ConnectionLabel','ConnectionDetail','OpenButton')){$controls[$name]=[pscustomobject]@{Visibility='';Text='';Background=$null;ToolTip=''}}
$script:SkinManager=@{Controls=$controls;Connection=$connection;PrepareOnly=$false}
Update-DynamicManagerConnectionBadge
Assert ($controls.ConnectionLabel.Text -eq '已找到 Codex' -and $controls.ConnectionDetail.Text -eq '连接未建立') 'Installed Codex must not be labelled as missing'
Assert ($controls.OpenButton.ToolTip -like '*点击图标建立连接*') 'Disconnected status must describe the actual connection action'
$script:SkinManager.Connection=[pscustomobject]@{Available=$false;Connected=$false;Message='未找到可用的 Codex。'}
Update-DynamicManagerConnectionBadge
Assert ($controls.ConnectionLabel.Text -replace "`n",'，' -eq '未找到 Codex，请点击图标' -and $controls.ConnectionDetail.Text -eq '手动指定 Codex') 'Missing Codex must explain that the icon opens manual selection'
# The last launch decision may belong to an earlier process, or a different
# window. Only known decisions for this specific disconnected process count.
$root=Join-Path ([IO.Path]::GetTempPath()) ('codex-guidance-'+[guid]::NewGuid().ToString('N'))
try{
  [void][IO.Directory]::CreateDirectory($root)
  [IO.File]::WriteAllText((Join-Path $root 'recovery-intent.json'),'{}')
  $statusPath=Join-Path $root 'multi-instance-status.json'
  function Get-DynamicCodexProcessStart {
    param([int]$ProcessId)
    if($ProcessId -eq 73){return $script:fixtureStart}
  }
  $script:fixtureStart=[datetime]::UtcNow.AddMinutes(-5)
  function Show-FixtureNotice($Decision,$ProcessId,$Unconnected,[int]$Age=0,[int]$DecisionAge=0){
    $stamp=[datetime]::UtcNow.AddSeconds(-$Age)
    $notice=@{Enabled=$true;UpdatedAt=$stamp.ToString('o');RecoveryState='connection-required'
      ProcessesWithoutConnection=$Unconnected;LaunchGuard=@{ProcessId=$ProcessId;Decision=$Decision;At=$stamp.AddSeconds(-$DecisionAge).ToString('o')}}
    [IO.File]::WriteAllText($statusPath,($notice|ConvertTo-Json -Depth 4))
    $ui=$script:SkinManager
    $ui.Connection=Get-DynamicCodexConnection $root -ObservePrevious $ui.Connection
    Update-DynamicManagerConnectionBadge
  }
  $script:scenario='unavailable'
  $expected=@{'updating'='更新';'source-missing'='原壁纸';'throttled'='短时间';'other-profile'='配置'}
  foreach($issue in $expected.Keys){
    Show-FixtureNotice $issue 73 @(73)
    Assert ($controls.ConnectionLabel.Text -ceq '当前窗口未连接' -and $controls.OpenButton.ToolTip -match $expected[$issue]) "Missing or cached guidance for $issue"
    Assert ($controls.OpenButton.ToolTip -match '确认' -and $controls.ConnectionDetail.Text -notmatch '下次启动再试') "Lost the manual choice for $issue"
  }
  foreach($other in 74,0,'73'){
    Show-FixtureNotice 'source-missing' $other @(73)
    Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸' -and $controls.ConnectionDetail.Text -ceq '完全退出后再打开') 'Used a different or invalid PID to explain this launch'
  }
  Show-FixtureNotice 'source-missing' 73 @(73) 0 65
  Assert ($script:SkinManager.Connection.Signal.HintUntil -lt [datetime]::UtcNow.AddSeconds(30) -and $controls.OpenButton.ToolTip -match '原壁纸') 'Used the heartbeat instead of decision time for expiration'
  Show-FixtureNotice 'source-missing' 73 @(73) 0 180
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Fresh heartbeat repeated an old decision'
  Show-FixtureNotice 'source-missing' 73 @(73) 0 -120
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Accepted an impossible decision time'
  Show-FixtureNotice 'source-missing' 73 @('73')
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Accepted a malformed process list'
  Show-FixtureNotice 'source-missing' 74 @(74)
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Attributed a decision to an exited process'
  $script:fixtureStart=[datetime]::UtcNow
  Show-FixtureNotice 'source-missing' 73 @(73) 0 20
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Accepted a decision for a previous occupant of this PID'
  Show-FixtureNotice 'source-missing' 73 @(73,74)
  Assert ($controls.OpenButton.ToolTip -notmatch '原壁纸') 'Ambiguous windows were given the same cause'
  Show-FixtureNotice 'unknown-message' 73 @(73)
  Assert ($controls.OpenButton.ToolTip -notmatch 'unknown-message' -and $controls.OpenButton.ToolTip -match '关闭窗口' -and $controls.OpenButton.ToolTip -match '任务') 'Generic guidance must leave current tasks alone'
  Show-FixtureNotice 'source-missing' 73 @(73) 125
  Assert (!$script:SkinManager.Connection.Automatic -and !$script:SkinManager.Connection.Connected -and $controls.OpenButton.ToolTip -notmatch '原壁纸') 'Stale monitor notice was used'
}finally{
  [IO.File]::Delete((Join-Path $root 'recovery-intent.json'))
  [IO.File]::Delete((Join-Path $root 'multi-instance-status.json'))
  if([IO.Directory]::Exists($root)){[IO.Directory]::Delete($root)}
}
'PASS installation/connection distinction, diagnostic errors, stale sessions, current launch guidance and badge copy'

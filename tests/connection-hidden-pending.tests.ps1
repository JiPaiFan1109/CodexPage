$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('connection-pending-'+[guid]::NewGuid().ToString('N'))
try{
  $token='a'*32
  Write-DreamSkinStartResult -StateRoot $fixture -Token $token -Outcome pending -Category none -AppearanceRecovery retained
  Assert ((Read-DreamSkinStartResult -StateRoot $fixture -Token $token).outcome -eq 'pending') 'Pending result failed roundtrip'
  $rejected=$false
  try{Write-DreamSkinStartResult -StateRoot $fixture -Token $token -Outcome pending -Category cancelled -AppearanceRecovery retained}catch{$rejected=$true}
  Assert $rejected 'Pending accepted a failure category'
  # Waiting for somebody to sign in is the one thing a pending wallpaper may say, and nothing else may say it.
  foreach($outcome in 'pending','success','failure'){
    $rejected=$false;$token=[guid]::NewGuid().ToString('N')
    try{Write-DreamSkinStartResult -StateRoot $fixture -Token $token -Outcome $outcome -Category sign-in-required -AppearanceRecovery retained}catch{$rejected=$true}
    Assert ($rejected -eq ($outcome -ne 'pending')) "Wrong answer to $outcome with sign-in-required"
    if($rejected){
      $file=Get-DreamSkinStartResultPath -StateRoot $fixture -Token $token
      [IO.File]::WriteAllText($file,(@{schemaVersion=1;token=$token;outcome=$outcome;category='sign-in-required';appearanceRecovery='retained'}|ConvertTo-Json))
      $read=$true;try{$null=Read-DreamSkinStartResult -StateRoot $fixture -Token $token}catch{$read=$false}
      Assert (-not $read) "$outcome with sign-in-required was believed"
    }else{Assert ((Read-DreamSkinStartResult -StateRoot $fixture -Token $token).category -eq 'sign-in-required') 'The reason got lost'}
  }
  function Get-DreamSkinCodexInstall {[pscustomobject]@{Version='fixture';Executable='fixture.exe'}}
  $script:state=[pscustomobject]@{port=9345;browserId='expected';renderingPending=$true;videoPid=42;themeDir='untrusted';videoReadyPath='untrusted'}
  function Read-DreamSkinState {param($Path);return $script:state}
  $script:identityCalls=0;$script:changeSession=$false
  function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {
    param($Port,$PreferredInstall)
    $script:identityCalls++
    if($script:verifyFault -eq 'identity' -and $script:identityCalls -gt 1){throw 'identity check failed'}
    $id=if($script:changeSession -and $script:identityCalls -gt 1){'different'}else{'expected'}
    [pscustomobject]@{Identity=[pscustomobject]@{BrowserId=$id};Codex=[pscustomobject]@{Version='fixture'}}
  }
  function Get-DreamSkinPortListeners {param($Port)
    if($script:verifyFault -eq 'port'){throw 'listener check failed'}
    [pscustomobject]@{OwningProcess=[uint32]77}
  }
  $script:trustedCalls=0
  function Get-DreamSkinNodeRuntime {$script:trustedCalls++;[pscustomobject]@{Path='trusted-node'}}
  $r=@{installed=$true;stylePresent=$true;version='1';expectedVersion='1';themeId='custom';expectedThemeId='custom';revision='abc';expectedRevision='abc';documentVisibility='hidden';documentHidden=$true;businessClassPollution=0;readiness=@{structurePass=$true;viewportPass=$true};video=@{playing=$false}}
  $script:probeOutput=@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8
  $script:probeExit=2
  function Invoke-DreamSkinNative {
    param($FilePath,$ArgumentList)
    Assert ($FilePath -eq 'trusted-node') 'Probe bypassed trusted runtime'
    Assert ($ArgumentList -contains '--verify' -and $ArgumentList -notcontains '--once' -and $ArgumentList -notcontains '--watch') 'Probe mutated the live renderer'
    Assert ($ArgumentList -notcontains 'untrusted' -and $ArgumentList -contains (Join-Path $fixture 'active-theme')) 'Probe trusted paths from state'
    [pscustomobject]@{ExitCode=$script:probeExit;Output=@($script:probeOutput)}
  }
  function Test-DreamSkinExternalSourceMissing {return $false}
  $script:paused=$false
  function Test-DreamSkinPaused {param($StateRoot);Assert ($StateRoot -eq $fixture) 'The pause of another place was asked for';return $script:paused}
  function Invoke-DynamicEngine {throw 'Connected hidden session must not restart or reapply'}
  $attempt=Connect-DynamicCodex -StateRoot $fixture
  Assert ($attempt.Connection.Connected -and $attempt.Connection.Reason -eq 'waiting-visible' -and -not $attempt.Error) 'Hidden connected session was reported as failure'
  Assert ($script:trustedCalls -eq 1) 'Runtime trust check missing'
  Assert ($attempt.Connection.Process -eq 77) 'The connection does not say whose window to look for'
  $script:probeExit=0
  $live=Get-DynamicCodexConnection -StateRoot $fixture
  Assert ($live.Connected -and $live.Reason -eq 'connected') 'Visible verification did not clear pending UI'
  $script:probeExit=2;$r.revision='wrong';$script:probeOutput=@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8
  $wrong=Get-DynamicCodexConnection -StateRoot $fixture
  Assert ($wrong.Reason -eq 'rendering-unverified') 'Wrong wallpaper revision was called hidden-ready'
  $script:probeOutput='invalid json'
  Assert ((Get-DynamicCodexConnection -StateRoot $fixture).Reason -eq 'rendering-unverified') 'Malformed probe accepted'
  foreach($hidden in $false,$true){
    $script:probeOutput=@{signIn=$true;targets=@(@{targetId='page';result=@{documentHidden=$hidden}})}|ConvertTo-Json -Depth 4
    $attempt=Connect-DynamicCodex -StateRoot $fixture
    Assert ($attempt.Connection.Connected -and $attempt.Connection.Reason -eq 'waiting-sign-in' -and $attempt.Connection.Message -match '登录.*自动显示' -and -not $attempt.Error) 'A Codex that waits for somebody to sign in was reported as failure'
  }
  Assert (([IO.File]::ReadAllLines((Join-Path $fixture 'verify-probe.log'))[-1]|ConvertFrom-Json).verdict -eq 'waiting-sign-in') 'The log does not say why there is no wallpaper'
  # During a pause no wallpaper is to be shown, so there is nothing to wait for.
  $script:paused=$true;$checks=$script:trustedCalls
  $waiting=Get-DynamicCodexConnection -StateRoot $fixture
  Assert ($waiting.Connected -and $waiting.Reason -eq 'connected' -and $script:trustedCalls -eq $checks) 'A paused wallpaper was looked for'
  $script:paused=$false
  $script:identityCalls=0;$script:changeSession=$true;$script:probeExit=0
  $changed=Get-DynamicCodexConnection -StateRoot $fixture
  Assert (-not $changed.Connected -and $changed.Reason -eq 'session-changed') 'Browser replaced during probe was reported successful'
  $script:changeSession=$false
  foreach($script:verifyFault in 'identity','port'){
    $script:identityCalls=0
    $fault=Get-DynamicCodexConnection -StateRoot $fixture
    Assert (!$fault.Connected -and $fault.Reason -eq 'rendering-unverified' -and $fault.Error -and !$fault.RenderingVerified) "Failed $script:verifyFault recheck confirmed a wallpaper"
    $script:identityCalls=0
    $attempt=Connect-DynamicCodex -StateRoot $fixture -Automatic
    Assert (!$attempt.Error -and !$attempt.Connection.Connected -and $attempt.Connection.Reason -eq 'rendering-unverified') 'An uncertain session was taken as permission to reconnect'
  }
  $script:verifyFault=$null
  Assert ($live.RenderingVerified -and !$waiting.RenderingVerified) 'Only a visible, twice verified result can confirm rendering'
  $tokens=$null;$errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../scripts/skin-manager.ps1'),[ref]$tokens,[ref]$errors)
  $binding=$ast.Find({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Expression.Extent.Text -eq '$sourceTimer' -and $n.Member.Value -eq 'Add_Tick'},$true)
  Assert ($null -ne $binding) 'Missing existing source timer binding'
  $tick=$binding.Arguments[0].ScriptBlock.GetScriptBlock()
  $binding=$ast.Find({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Expression.Extent.Text -eq '$window' -and $n.Member.Value -eq 'Add_Activated'},$true)
  $activated=$binding.Arguments[0].ScriptBlock.GetScriptBlock()
  function Start-DynamicManagerWork {param($Operation);$script:requested=$Operation}
  $script:SkinManager=@{StateRoot=$fixture;Busy=$false;PrepareOnly=$false;Items=@();Connection=@{Reason='waiting-visible'};ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(-1)}
  & $tick
  Assert ($script:requested -eq 'ConnectionProbe') 'Pending idle timer did not request read-only verification'
  $script:SkinManager.Controls=@{ConfirmationOverlay=@{Visibility='Visible'}}
  $script:SkinManager.PendingHandoff='queued-stage'
  $script:requested=$null
  & $tick
  Assert ($script:requested -eq 'ConnectionProbe' -and $script:SkinManager.PendingHandoff -eq 'queued-stage') 'Queued handoff blocked the probe that dismisses its prompt'
  $script:SkinManager.PendingHandoff=$null
  $script:SkinManager.Controls.ConfirmationOverlay.Visibility='Collapsed'
  foreach($guard in @('busy','preview','not-due','connected')){
    $script:requested=$null
    $script:SkinManager.Busy=$guard -eq 'busy';$script:SkinManager.PrepareOnly=$guard -eq 'preview'
    $script:SkinManager.Connection.Reason=if($guard -eq 'connected'){'connected'}else{'waiting-visible'}
    $script:SkinManager.ConnectionProbeAfter=if($guard -eq 'not-due'){[datetime]::UtcNow.AddSeconds(15)}else{[datetime]::UtcNow.AddSeconds(-1)}
    & $tick
    Assert (-not $script:requested) "Automatic probe ignored $guard guard"
  }
  # The wallpaper comes by itself after somebody signed in. The manager finds out by itself as well, but it does not look for one for ever.
  $script:SkinManager.Busy=$script:SkinManager.PrepareOnly=$false
  $now=[datetime]::UtcNow
  foreach($step in @(@('waiting-sign-in',$now.AddMinutes(-1),$true),@('rendering-unverified',$now.AddMinutes(1),$true),@('rendering-unverified',$now.AddSeconds(-1),$false),@('rendering-unverified',$null,$false),@('connected',$now.AddMinutes(5),$false))){
    $script:requested=$null
    $script:SkinManager.Connection.Reason=$step[0];$script:SkinManager.LookUntil=$step[1];$script:SkinManager.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(-1)
    & $tick
    Assert (($script:requested -eq 'ConnectionProbe') -eq $step[2]) "Wrong answer to $($step[0]), looked for until $($step[1])"
  }
  # A window of Codex that comes into view ends a pause, and so do the end of Codex and another record of a connection. Each does so once.
  Add-Type 'namespace DynamicSkin { public static class WindowCover { public static int Seen; public static int Look(int process) { return process == 77 ? Seen : -1; } } }'
  $ui=$script:SkinManager=@{StateRoot=$fixture;Busy=$false;PrepareOnly=$false;Items=@();ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(90);Connection=@{Reason='waiting-visible';Process=[uint32]77}}
  $record=Join-Path $fixture 'state.json'
  foreach($step in @(@(1,$false,'a hidden window'),@(2,$true,'a window that comes into view'),@(2,$false,'a window that was checked'),@(1,$false,'a window that hides'),
    @(2,$true,'a window that comes back'),@(0,$true,'the end of Codex'),@(0,$false,'an end that was checked'),
    @(1,$true,'a first record','1'),@(1,$false,'a record that was checked'),@(1,$true,'another record','2'),@(1,$false,'the same record'),@(1,$true,'a record that is gone',''),@(1,$false,'no record'))){
    if($step[3]){[IO.File]::WriteAllText($record,$step[3]);[IO.File]::SetLastWriteTimeUtc($record,[datetime]::UtcNow.AddMinutes($step[3]))}elseif($step[3] -eq ''){[IO.File]::Delete($record)}
    [DynamicSkin.WindowCover]::Seen=$step[0];$script:requested=$null;$ui.ProbePause=60
    & $tick
    Assert ([bool]$script:requested -eq $step[1] -and $ui.ProbePause -eq $(if($step[1]){0}else{60})) "Wrong answer to $($step[2])"
  }
  # Coming back to the manager ends any pause, a short one too.
  foreach($pause in 15,120){
    $ui.ProbePause=$pause;$ui.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds($pause-2);$script:requested=$null
    & $activated;& $tick
    Assert ($script:requested -eq 'ConnectionProbe' -and $ui.ProbePause -eq 15) "Coming back to the manager did not end a pause of $pause s"
  }
  $script:SkinManager=@{};& $activated
  Assert (!$script:SkinManager.Count) 'Opening the manager asked for a check before the first one'
  $script:SkinManager=$ui;$ui.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(90)
  # What changes while a check is running starts the next one.
  [DynamicSkin.WindowCover]::Seen=2;$script:requested=$null;$ui.ProbeWorker='running';& $tick
  Assert (!$script:requested) 'A second check began while one was running'
  $ui.ProbeWorker=$null;& $tick
  Assert ($script:requested -eq 'ConnectionProbe') 'A window that came into view during a check was forgotten'
  # Codex can stay hidden for hours: the pauses between two full checks grow, but not beyond two minutes.
  function Update-DynamicManagerConnectionBadge {}
  function Set-DynamicConnectionChecking {}
  function Show-DynamicManagerToast {param($Text,$Kind);$script:toast="$Kind $Text"}
  $ui=$script:SkinManager=@{WorkGeneration=1;ProbeGeneration=1;ProbePause=15;Controls=@{StatusText=@{};ConnectionProgress=@{}};ProbeTimer=[pscustomobject]@{}|Add-Member ScriptMethod Stop {} -PassThru}
  function Invoke-FixtureProbe([switch]$Manual) {
    $ui.ProbeFeedback=[bool]$Manual
    $ui.ProbeWorker=[PowerShell]::Create().AddScript('@{Connection=@{Reason="waiting-visible"}}');$ui.ProbeRunspace=$ui.ProbeWorker.Runspace
    $ui.ProbeAsync=$ui.ProbeWorker.BeginInvoke();$null=$ui.ProbeAsync.AsyncWaitHandle.WaitOne(15000)
    Complete-DynamicConnectionProbe
    $next=($ui.ConnectionProbeAfter-[datetime]::UtcNow).TotalSeconds
    Assert ($next -le $ui.ProbePause -and $next -gt $ui.ProbePause-10) 'The next check does not follow the pause'
    $ui.ProbePause
  }
  Assert ((@(1..4|ForEach-Object{Invoke-FixtureProbe}) -join ' ') -eq '30 60 120 120') 'Checks of a hidden Codex do not slow down'
  Assert ((Invoke-FixtureProbe -Manual) -eq 15) 'A check somebody asked for kept the long pauses'
  $ui.ProbePause=0
  Assert ((@(1..2|ForEach-Object{Invoke-FixtureProbe}) -join ' ') -eq '15 30') 'The pauses did not begin anew when the window came into view'
  # The prompt follows what the checks find, and goes away when the wallpaper is there.
  function Show-DynamicConnectionWaiting {$script:prompt=$ui.Connection.Reason}
  function Complete-DynamicManagerConfirmation {param($Accepted);$ui.Controls.ConfirmationOverlay.Visibility='Collapsed'}
  $ui.Controls.ConfirmationOverlay=@{Visibility='Visible'};$ui.Controls.ConfirmAcceptButton=@{Content='重新检查'};$ui.ConfirmationAction={Start-DynamicManagerWork ConnectionProbe Manual}
  $ui.Connection=@{Reason='waiting-sign-in'}
  function Complete-FixtureProbe([string]$Reason,[switch]$Paused,[switch]$Manual) {
    $script:prompt='';$script:toast='';$ui.ProbeFeedback=[bool]$Manual
    $ui.ProbeWorker=[PowerShell]::Create().AddScript('param($reason,$paused) @{Connection=@{Reason=$reason;Connected=$true;RenderingVerified=($reason -eq "connected");Message="look: $reason"};Paused=$paused}').AddArgument($Reason).AddArgument([bool]$Paused);$ui.ProbeRunspace=$ui.ProbeWorker.Runspace
    $ui.ProbeAsync=$ui.ProbeWorker.BeginInvoke();$null=$ui.ProbeAsync.AsyncWaitHandle.WaitOne(15000)
    Complete-DynamicConnectionProbe
  }
  # A background check that finishes after a new operation has lost its result and its place in the schedule.
  $ui.ProbeGeneration=0
  $due=$ui.ConnectionProbeAfter=[datetime]::UtcNow
  Complete-FixtureProbe 'connected'
  Assert ($ui.ConnectionProbeAfter -eq $due -and $ui.Connection.Reason -eq 'waiting-sign-in') 'An obsolete check postponed a pending one'
  $ui.ProbeGeneration=$ui.WorkGeneration
  # The five minutes begin when the wallpaper should be there, not with every check of it.
  foreach($step in @(@('waiting-sign-in',''),@('rendering-unverified','rendering-unverified','begin'),@('rendering-unverified','','go on'),@('waiting-visible','waiting-visible'),
    @('rendering-unverified','rendering-unverified','begin'),@('waiting-sign-in','waiting-sign-in'),@('connected',''))){
    $until=$ui.LookUntil=[datetime]::UtcNow.AddMinutes(1)
    Complete-FixtureProbe $step[0]
    Assert ($script:prompt -eq $step[1]) "Wrong prompt for $($step[0]): $($script:prompt)"
    if($step[2]){Assert (($ui.LookUntil -gt [datetime]::UtcNow.AddMinutes(4)) -eq ($step[2] -eq 'begin') -and $ui.LookUntil -ge $until) "The time for looking again should $($step[2]) with $($step[0])"}
    if($step[0] -ne 'connected'){Assert (!$script:toast) "A check nobody asked for said something: $($script:toast)"}
  }
  Assert ($ui.Controls.ConfirmationOverlay.Visibility -eq 'Collapsed' -and $script:toast -eq 'Success 已确认壁纸显示') 'The prompt stayed although the wallpaper is there'
  # The button of the prompt closes it. Whoever asked for a check hears what it found, also when nothing has changed.
  foreach($reason in 'waiting-sign-in','waiting-sign-in','rendering-unverified','rendering-unverified','waiting-visible'){
    $ui.LookUntil=$null
    Complete-FixtureProbe $reason -Manual
    Assert ($script:toast -ceq "Info look: $reason" -and !$script:prompt) "Checking again was not answered: $($script:toast) $($script:prompt)"
    Assert ($ui.LookUntil -gt [datetime]::UtcNow.AddMinutes(4)) 'A check that somebody asked for is not followed by others'
    Complete-FixtureProbe $reason
    Assert (!$script:toast -and !$script:prompt) "A check nobody asked for said something: $($script:toast) $($script:prompt)"
  }
  Complete-FixtureProbe 'connected' -Manual -Paused
  Assert (!$script:toast) "A paused wallpaper was called shown: $($script:toast)"
  $ui.Controls.ConfirmationOverlay.Visibility='Visible';$ui.ConfirmationAction={Start-DynamicUpdateWork Check -Manual}
  foreach($reason in 'waiting-sign-in','connected'){
    Complete-FixtureProbe $reason
    Assert ($ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -and !$script:prompt) "A check of the connection took the prompt about updates away: $reason"
  }
  foreach($reason in 'waiting-visible','waiting-sign-in'){
    $script:SkinManager=@{Busy=$false;PrepareOnly=$false;Connection=@{Available=$true;Connected=$true;Reason=$reason}}
    $script:requested=$null
    Start-DynamicCodexConnectionWork
    Assert ($script:requested -eq 'ConnectionProbe') 'Pending icon click must probe without reopening or reloading the gallery'
  }
  'PASS pending protocol, hidden/visible/invalid transitions, trusted read-only probe, its pauses and session replacement'
}finally{
  $full=[IO.Path]::GetFullPath($fixture)
  $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
  if(-not $full.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup'}
  if(Test-Path -LiteralPath $full){Remove-Item -LiteralPath $full -Recurse -Force}
}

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
  function Get-DreamSkinCodexInstall {[pscustomobject]@{Version='fixture';Executable='fixture.exe'}}
  $script:state=[pscustomobject]@{port=9345;browserId='expected';renderingPending=$true;videoPid=42;themeDir='untrusted';videoReadyPath='untrusted'}
  function Read-DreamSkinState {param($Path);return $script:state}
  $script:identityCalls=0;$script:changeSession=$false
  function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {
    param($Port,$PreferredInstall)
    $script:identityCalls++
    $id=if($script:changeSession -and $script:identityCalls -gt 1){'different'}else{'expected'}
    [pscustomobject]@{Identity=[pscustomobject]@{BrowserId=$id};Codex=[pscustomobject]@{Version='fixture'}}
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
  function Invoke-DynamicEngine {throw 'Connected hidden session must not restart or reapply'}
  $attempt=Connect-DynamicCodex -StateRoot $fixture
  Assert ($attempt.Connection.Connected -and $attempt.Connection.Reason -eq 'waiting-visible' -and -not $attempt.Error) 'Hidden connected session was reported as failure'
  Assert ($script:trustedCalls -eq 1) 'Runtime trust check missing'
  $script:probeExit=0
  $live=Get-DynamicCodexConnection -StateRoot $fixture
  Assert ($live.Connected -and $live.Reason -eq 'connected') 'Visible verification did not clear pending UI'
  $script:probeExit=2;$r.revision='wrong';$script:probeOutput=@{targets=@(@{result=$r})}|ConvertTo-Json -Depth 8
  $wrong=Get-DynamicCodexConnection -StateRoot $fixture
  Assert ($wrong.Reason -eq 'rendering-unverified') 'Wrong wallpaper revision was called hidden-ready'
  $script:probeOutput='invalid json'
  Assert ((Get-DynamicCodexConnection -StateRoot $fixture).Reason -eq 'rendering-unverified') 'Malformed probe accepted'
  $script:identityCalls=0;$script:changeSession=$true;$script:probeExit=0
  $changed=Get-DynamicCodexConnection -StateRoot $fixture
  Assert (-not $changed.Connected -and $changed.Reason -eq 'session-changed') 'Browser replaced during probe was reported successful'
  $tokens=$null;$errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../scripts/skin-manager.ps1'),[ref]$tokens,[ref]$errors)
  $binding=$ast.Find({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Expression.Extent.Text -eq '$sourceTimer' -and $n.Member.Value -eq 'Add_Tick'},$true)
  Assert ($null -ne $binding) 'Missing existing source timer binding'
  $tick=$binding.Arguments[0].ScriptBlock.GetScriptBlock()
  function Start-DynamicManagerWork {param($Operation);$script:requested=$Operation}
  $script:SkinManager=@{Busy=$false;PrepareOnly=$false;Items=@();Connection=@{Reason='waiting-visible'};ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(-1)}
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
  $script:SkinManager=@{Busy=$false;PrepareOnly=$false;Connection=@{Available=$true;Connected=$true;Reason='waiting-visible'}}
  $script:requested=$null
  Start-DynamicCodexConnectionWork
  Assert ($script:requested -eq 'ConnectionProbe') 'Pending icon click must probe without reopening or reloading the gallery'
  'PASS pending protocol, hidden/visible/invalid transitions, trusted read-only probe and session replacement'
}finally{
  $full=[IO.Path]::GetFullPath($fixture)
  $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
  if(-not $full.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup'}
  if(Test-Path -LiteralPath $full){Remove-Item -LiteralPath $full -Recurse -Force}
}

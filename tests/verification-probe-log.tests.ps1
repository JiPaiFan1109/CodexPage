$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')

function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
function Get-DreamSkinNodeRuntime {[pscustomobject]@{Path='fixture-node'}}
function Invoke-DreamSkinNative {
  param($FilePath,$ArgumentList)
  $script:probeArguments=@($ArgumentList)
  [pscustomobject]@{ExitCode=$script:exitCode;Output=$script:probeOutput}
}

$root=Join-Path ([IO.Path]::GetTempPath()) ('verify-probe-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$path=Join-Path $root 'verify-probe.log'
$previous=$path+'.previous'
$state=[pscustomobject]@{port=9345;browserId='fixture';videoPid=42;renderingPending=$true}
$result=@{
  installed=$true;stylePresent=$true;version='1';expectedVersion='1'
  themeId='fixture';expectedThemeId='fixture';revision='r';expectedRevision='r'
  documentVisibility='hidden';documentHidden=$true;businessClassPollution=0
  readiness=@{structurePass=$true;viewportPass=$true}
  failedChecks=@('documentPass','videoPass')
  scope=@{level='L1';state='home';baseState='home';overlay=$false;missingL1=@()}
  viewport=@{width=1000;height=700}
  video=@{expected=$true;present=$true;ready=$true;playing=$false;currentTime=1.25;width=1280;height=720}
  verifySamples=7;verifyElapsedMs=912;lastSampleErrorKind='private unknown sample error'
  suggestionLabels=@(@{text='private prompt'})
}
try{
  $script:exitCode=2
  $script:probeOutput=@((@{targets=@(@{result=$result},@{error='private target error';errorKind='target-closed'},@{error='private unexpected error';errorKind='private unknown target error'})} |
    ConvertTo-Json -Depth 8) -split '\r?\n')
  $actual=Get-DynamicPendingRenderingState -StateRoot $root -State $state
  Assert ($actual -eq 'rendering-unverified') 'Failed target changed the verdict'
  $timeoutAt=[array]::IndexOf($script:probeArguments,'--timeout-ms')
  $pollAt=[array]::IndexOf($script:probeArguments,'--poll-ms')
  Assert ($timeoutAt -ge 0 -and $script:probeArguments[$timeoutAt+1] -ceq '2500' -and
    $pollAt -ge 0 -and $script:probeArguments[$pollAt+1] -ceq '150') 'Expected the manager recheck polling window'
  Assert (Test-Path -LiteralPath $path -PathType Leaf) 'Probe log was not written'
  $record=Get-Content -LiteralPath $path -Encoding UTF8 | ConvertFrom-Json
  Assert ($record.timestamp -and $record.exitCode -eq 2 -and $record.verdict -eq $actual) 'Probe metadata is incomplete'
  Assert ($record.targets.Count -eq 3 -and $record.targets[1].hasError) 'Probe targets were not retained separately'
  Assert ($record.outputLines -eq $script:probeOutput.Count -and
    $record.outputBytes -eq [Text.Encoding]::UTF8.GetByteCount(($script:probeOutput -join "`n"))) 'Parsed output size was not recorded'
  Assert ($record.targets[1].errorKind -ceq 'target-closed' -and $record.targets[2].errorKind -ceq 'other') 'Target error kinds were not restricted to the allowlist'
  $target=$record.targets[0]
  Assert ($target.verifySamples -eq 7 -and $target.verifyElapsedMs -eq 912 -and $target.lastSampleErrorKind -ceq 'other') 'Sample diagnostics were not retained safely'
  Assert (($target.failedChecks -join ',') -eq 'documentPass,videoPass') 'Failed checks were lost'
  Assert ($target.documentVisibility -eq 'hidden' -and $target.scope.level -eq 'L1' -and
    $target.viewport.width -eq 1000 -and $target.video.ready -and -not $target.video.playing) 'Probe summary is incomplete'
  Assert (([IO.File]::ReadAllText($path)) -notmatch 'private|suggestionLabels|themeId') 'Raw probe content was logged'

  $script:probeOutput=@(@{targets=@(@{result=$result})} | ConvertTo-Json -Depth 8)
  Assert ((Get-DynamicPendingRenderingState -StateRoot $root -State $state) -eq 'waiting-visible') 'Hidden verdict changed'
  Assert (@(Get-Content -LiteralPath $path).Count -eq 2) 'Second probe did not append'

  $privateMarker=[string][char]0x79C1+[char]0x5BC6
  $script:probeOutput=@('invalid JSON',$privateMarker)
  Assert ((Get-DynamicPendingRenderingState -StateRoot $root -State $state) -eq 'rendering-unverified') 'Malformed output changed the verdict'
  $record=Get-Content -LiteralPath $path -Tail 1 -Encoding UTF8 | ConvertFrom-Json
  Assert ($record.outputStatus -eq 'invalid-json' -and $record.targets.Count -eq 0) 'Malformed probe was not recorded safely'
  Assert ($record.outputLines -eq 2 -and $record.outputBytes -eq 19) 'Malformed UTF-8 output size was not recorded'
  Assert (([IO.File]::ReadAllText($path)) -notmatch ($privateMarker+'|invalid JSON')) 'Malformed output leaked into the log'
  $script:probeOutput=@()
  $null=Get-DynamicPendingRenderingState -StateRoot $root -State $state
  $record=Get-Content -LiteralPath $path -Tail 1 -Encoding UTF8 | ConvertFrom-Json
  Assert ($record.outputStatus -eq 'empty' -and $record.outputLines -eq 0 -and $record.outputBytes -eq 0) 'Empty probe was not recorded'

  [IO.File]::WriteAllText($previous,'stale rotation')
  $oldLog='a' * (256KB)
  [IO.File]::WriteAllText($path,$oldLog)
  $result.failedChecks=@()
  $result.documentVisibility='visible';$result.documentHidden=$false;$result.video.playing=$true
  $script:exitCode=0
  $script:probeOutput=@(@{targets=@(@{result=$result})} | ConvertTo-Json -Depth 8)
  Assert ((Get-DynamicPendingRenderingState -StateRoot $root -State $state) -eq 'connected') 'Successful verdict changed'
  Assert ([IO.File]::ReadAllText($previous) -ceq $oldLog) 'Previous log was not rotated'
  Assert (@(Get-ChildItem -LiteralPath $root -Filter 'verify-probe.log*').Count -eq 2) 'More than one old log was retained'
  $record=Get-Content -LiteralPath $path -Encoding UTF8 | ConvertFrom-Json
  Assert ($record.verdict -eq 'connected' -and $record.targets[0].failedChecks -is [array] -and
    $record.targets[0].failedChecks.Count -eq 0) 'Current log lacks the successful probe'

  $lock=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  try{
    Assert ((Get-DynamicPendingRenderingState -StateRoot $root -State $state) -eq 'connected') 'Log write failure changed the verdict'
  }finally{$lock.Dispose()}
  'PASS probe JSON lines, malformed/empty output, rotation, and best-effort writes'
}finally{
  $full=[IO.Path]::GetFullPath($root)
  $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
  if(-not $full.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup'}
  Remove-Item -LiteralPath $full -Recurse -Force
}

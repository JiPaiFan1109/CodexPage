$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
# Load only the helper. The whole script needs the pinned archive, see media-download.tests.ps1.
$file=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'scripts/prepare-media-tools.ps1'),[ref]$null,[ref]$null)
$helper=$file.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Move-DynamicMediaRuntime'},$true)
if(!$helper){throw 'The converter folder is moved without waiting for scanners'}
. ([scriptblock]::Create($helper.Extent.Text))
. (Join-Path $repo 'scripts/user-messages.ps1')
$plain=@($file.FindAll({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Member.Extent.Text -eq 'Move'},$true)|Where-Object {
  $_.Extent.StartOffset -lt $helper.Extent.StartOffset -or $_.Extent.EndOffset -gt $helper.Extent.EndOffset
})
if($plain.Count){throw ('A converter folder move bypasses the wait: '+$plain[0].Extent.Text)}
$root=Join-Path ([IO.Path]::GetTempPath()) ('media-runtime-move-'+[guid]::NewGuid().ToString('N'))
$worker=$null;$held=$null
function New-Runtime([string]$Name){
  $path=Join-Path $root $Name;$null=[IO.Directory]::CreateDirectory((Join-Path $path 'bin'))
  [IO.File]::WriteAllText((Join-Path $path 'bin/codec.dll'),'codec');return $path
}
try{
  # A scanner holds one library for longer than the five seconds the old retry allowed.
  $from=New-Runtime 'scanned';$to=Join-Path $root 'ready'
  $held=[IO.File]::Open((Join-Path $from 'bin/codec.dll'),'Open','Read','ReadWrite')
  $worker=[PowerShell]::Create();$null=$worker.AddScript('param($handle) Start-Sleep -Milliseconds 6500;$handle.Dispose()').AddArgument($held)
  $clock=[Diagnostics.Stopwatch]::StartNew();$release=$worker.BeginInvoke()
  Move-DynamicMediaRuntime $from $to
  if($clock.Elapsed.TotalSeconds -lt 6){throw 'Fixture did not block the move'}
  $null=$worker.EndInvoke($release)
  if((Test-Path -LiteralPath $from) -or [IO.File]::ReadAllText((Join-Path $to 'bin/codec.dll')) -cne 'codec'){throw 'Converter was not moved after the scan'}

  # A file that stays open ends in advice about the converter, and nothing is lost.
  $from=New-Runtime 'busy';$to=Join-Path $root 'never'
  $held=[IO.File]::Open((Join-Path $from 'bin/codec.dll'),'Open','Read','ReadWrite')
  $failure=$null;try{Move-DynamicMediaRuntime $from $to -WaitSeconds 1}catch{$failure=$_.Exception}
  $held.Dispose()
  if(!$failure -or (Get-DynamicUserFailure $failure Import).Code -ne 'D13'){throw "Wrong advice for a busy converter: $((Get-DynamicUserFailure $failure Import).Message)"}
  if((Test-Path -LiteralPath $to) -or !(Test-Path -LiteralPath (Join-Path $from 'bin/codec.dll'))){throw 'Refused move changed the converter folder'}

  # Anything else is a real error and must not be retried.
  $clock.Restart();$failure=$null
  try{Move-DynamicMediaRuntime (Join-Path $root 'missing') $to}catch{$failure=$_.Exception}
  if(!$failure -or $clock.Elapsed.TotalSeconds -gt 3){throw 'A missing folder was retried'}
  'PASS converter folder waits for scanners, reports a lasting lock and does not retry other errors'
}finally{
  if($held){$held.Dispose()};if($worker){$worker.Dispose()}
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'media-runtime-move-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

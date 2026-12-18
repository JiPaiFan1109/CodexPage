$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
$codex=[pscustomobject]@{Executable=(Join-Path $env:TEMP 'fixture.exe')}
$then=[datetime]::UtcNow.AddMinutes(-1)
$a=[pscustomobject]@{ProcessId=211112;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then}
$b=[pscustomobject]@{ProcessId=211113;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(5)}
$recycled=[pscustomobject]@{ProcessId=$a.ProcessId;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(5)}
function Get-CimInstance {
  param($ClassName,$Filter)
  if ($Filter -like 'ProcessId*'){return $script:b}
  return $script:running
}
function Get-Process {
  param($Id)
  $proc=@($script:running|Where-Object ProcessId -eq $Id)[0]
  if(!$proc){return}
  $t=if($script:reuseAtPin){$script:recycled.CreationDate}else{$proc.CreationDate}
  $live=[pscustomobject]@{Id=$Id;Handle=999;Path=$proc.ExecutablePath;StartTime=$t;HasExited=$false}
  Add-Member -InputObject $live -MemberType ScriptMethod -Name CloseMainWindow -Value {
    $script:closed+=@($this.Id)
    if($script:changeOnClose){$script:running=@($script:changeOnClose);$this.HasExited=$true}
    return $true
  }
  Add-Member -InputObject $live -MemberType ScriptMethod -Name Dispose -Value {$script:disposed++}
  return $live
}
function Get-Date {
  $script:time++
  return $script:then.AddSeconds(20*$script:time)
}
function Start-Sleep {}
function Stop-Process {
  param($Id,$InputObject,[switch]$Force)
  if($InputObject){$script:pinnedStop=$true; $Id=$InputObject.Id; $InputObject.HasExited=$true}
  $script:killed+=@($Id);$script:running=@($script:running|Where-Object ProcessId -ne $Id)
}
function Initialize-Fixture {
  $script:time=0
  $script:running=@($script:a)
  $script:changeOnClose=$null
  $script:killed=@()
  $script:closed=@()
  $script:disposed=0
  $script:reuseAtPin=$false
  $script:pinnedStop=$false
}
# Another window opens during the graceful wait. The old approval must not
# transfer to it, even if the executable belongs to the same Store package.
Initialize-Fixture
$script:changeOnClose=$b
$blocked=$false
try{Stop-DreamSkinCodex -Codex $codex -AllowForce}catch{$blocked=$true}
if($killed.Count -or !$blocked -or $running[0].ProcessId -ne $b.ProcessId){throw 'Restart approval escaped to the new instance during shutdown'}
if($closed.Count -ne 1 -or $closed[0] -ne $a.ProcessId){throw 'The approved window never received a graceful close'}
Initialize-Fixture
$script:changeOnClose=$recycled
$blocked=$false
try{Stop-DreamSkinCodex -Codex $codex -AllowForce}catch{$blocked=$true}
if($killed.Count -or !$blocked){throw 'A re-used process ID inherited restart approval'}
foreach ($other in @($b,$recycled)){
  Initialize-Fixture
  $script:running=@($other)
  $blocked=$false
  try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($a) -AllowForce}catch{$blocked=$true}
  if($killed.Count -or $closed.Count -or !$blocked){throw 'Window changed during confirmation'}
}
Initialize-Fixture
$script:reuseAtPin=$true
$blocked=$false
try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($a) -AllowForce}catch{$blocked=$true}
if(!$blocked -or $closed.Count -or $killed.Count -or $disposed -ne 1){throw 'Handle identity was not rechecked'}
Initialize-Fixture
Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($a) -AllowForce
if(!$pinnedStop -or $killed.Count -ne 1 -or $killed[0] -ne $a.ProcessId -or $disposed -ne 1){throw 'No forced fallback for an approved, unchanged process'}
Initialize-Fixture
$blocked=$false
try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($a)}catch{$blocked=$true}
if(!$blocked -or !$closed.Count -or $killed.Count -or $disposed -ne 1){throw 'A graceful stop without forced permission became destructive'}
'PASS prompt snapshot, identity checks, exact process handles, new and recycled process IDs, unforced close'

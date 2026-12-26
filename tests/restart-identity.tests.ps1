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
  if ($script:unlisted){return}
  return $script:running
}
function Get-Process {
  param($Id)
  $proc=@($script:running|Where-Object ProcessId -eq $Id)[0]
  if(!$proc){return}
  $t=if($script:reuseAtPin){$script:recycled.CreationDate}else{$proc.CreationDate}
  $live=[pscustomobject]@{Id=$Id;Handle=999;Path=$proc.ExecutablePath;StartTime=$t;Row=$proc;MainWindowHandle=[IntPtr]::Zero}
  Add-Member -InputObject $live -MemberType ScriptProperty -Name HasExited -Value {$script:running -notcontains $this.Row}
  Add-Member -InputObject $live -MemberType ScriptMethod -Name Refresh -Value {$this.MainWindowHandle=[IntPtr]$(if($script:windows.Count){$script:windows[0]}else{0})}
  Add-Member -InputObject $live -MemberType ScriptMethod -Name CloseMainWindow -Value {
    $script:closed+=@($this.Id)
    $script:asked+=@($this.MainWindowHandle)
    if($script:changeOnClose){$script:running=@($script:changeOnClose)}
    return $true
  }
  Add-Member -InputObject $live -MemberType ScriptMethod -Name Dispose -Value {$script:disposed++}
  return $live
}
function Get-Date {
  if($script:tick){return $script:then.AddSeconds($script:slept)}
  $script:time++
  return $script:then.AddSeconds(20*$script:time)
}
function Start-Sleep {
  param($Milliseconds)
  $script:slept+=$Milliseconds/1000
  if($script:onSleep){& $script:onSleep}
}
function Stop-Process {
  param($Id,$InputObject,[switch]$Force)
  if($InputObject){$script:pinnedStop=$true; $Id=$InputObject.Id}
  $script:killed+=@($Id);$script:running=@($script:running|Where-Object ProcessId -ne $Id)
}
function Initialize-Fixture {
  $script:time=0
  $script:running=@($script:a)
  $script:changeOnClose=$null
  $script:killed=@()
  $script:closed=@()
  $script:windows=@(7)
  $script:asked=@()
  $script:disposed=0
  $script:reuseAtPin=$false
  $script:pinnedStop=$false
  $script:tick=$false
  $script:slept=0
  $script:onSleep=$null
  $script:unlisted=$false
  $script:looks=0
  $script:seenFrom=[int]::MaxValue
}
# Another window opens during the graceful wait. The old approval must not
# transfer to it, even if the executable belongs to the same Store package.
# The approved one has ended, so that is no failure either.
foreach($new in @($b,$recycled)){
  Initialize-Fixture
  $script:changeOnClose=$new
  Stop-DreamSkinCodex -Codex $codex -AllowForce
  if($killed.Count -or $running.Count -ne 1 -or $running[0] -ne $new){throw 'Restart approval escaped to the new instance during shutdown'}
  if($closed.Count -ne 1 -or $closed[0] -ne $a.ProcessId){throw 'The approved window never received a graceful close'}
}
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

# Codex 26.1215 only hides its last window when it is closed. $visible and $owned
# answer for the main process, $tick runs the clock on the time spent waiting.
function Test-DreamSkinProcessHasVisibleWindow {
  param($ProcessId)
  if($script:probeFails){throw 'No probe'}
  if($script:onceAtDeadline -and $script:slept -ge 15){
    $script:onceAtDeadline=$false
    if($script:seenAs -eq 'unknown'){throw 'No probe'}
    return $true
  }
  # $visible can be a number: only that process has a window on screen. From one look on, there is one in any case.
  if(++$script:looks -ge $script:seenFrom){if($script:seenAs -eq 'unknown'){throw 'No probe'};return $true}
  return $script:visible -eq $true -or ($script:visible -is [int] -and $script:visible -eq $ProcessId)
}
function Test-DreamSkinProcessOwnsWindow {param($ProcessId,$Unknown=$true);if($null -eq $script:owned){return $Unknown};return $script:owned}
$renderer=[pscustomobject]@{ProcessId=211114;ParentProcessId=$a.ProcessId;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(1);CommandLine='fixture.exe --type=renderer'}
$late=[pscustomobject]@{ProcessId=211115;ParentProcessId=$a.ProcessId;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(9);CommandLine='fixture.exe --type=utility --lang=en'}
function Invoke-CloseCase($Name,$Visible,$Owned,$Permission,$Steps,[scriptblock]$Check){
  Initialize-Fixture
  $script:tick=$true
  $script:running=@($script:a,$script:renderer)
  $script:visible=$Visible;$script:owned=$Owned;$script:onSleep=$Steps
  $failure=$null
  try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($script:a,$script:renderer) @Permission}catch{
    $failure="$_"
    if((Get-DreamSkinStartFailureCategory $_.Exception) -cne 'codex-close-failed'){throw "$Name has no reason for the user"}
  }
  if(!(& $Check $failure)){throw "$Name after $slept s, stopped [$killed], $failure"}
}
$force=@{AllowForce=$true};$whenHidden=@{AllowForceWhenHidden=$true};$none=@{}
$approved={param($failure) !$failure -and $slept -lt 5 -and ($killed -join ',') -eq '211112,211114'}
$waited={param($failure) $failure -match 'did not close within 15 seconds' -and $slept -ge 15 -and !$killed.Count}
$late15={param($failure) !$failure -and $slept -ge 15 -and $slept -lt 16 -and ($killed -join ',') -eq '211112,211114'}
$probeFails=$false
Invoke-CloseCase 'Hidden with force' $false $true $force $null $approved
Invoke-CloseCase 'Hidden with permission for it' $false $true $whenHidden $null $approved
Invoke-CloseCase 'Hidden without permission' $false $true $none $null $waited
Invoke-CloseCase 'Visible' $true $true $whenHidden $null $waited
# A Codex that only goes on with a queued task has no window, and neither has one that is still starting. Nothing can wait for an answer then.
Invoke-CloseCase 'No window at all' $false $false $whenHidden $null $late15
Invoke-CloseCase 'No window at all, without permission' $false $false $none $null $waited
Invoke-CloseCase 'Reopened again and again' $true $true $whenHidden {$script:visible=($script:slept%1) -eq 0} $waited
Invoke-CloseCase 'Unknown whether there is a hidden window' $false $null $whenHidden $null $late15
Invoke-CloseCase 'Hidden at the last moment' $true $true $whenHidden {if($script:slept -ge 14.5){$script:visible=$false}} {param($failure) !$failure -and $slept -ge 16 -and $slept -lt 17 -and ($killed -join ',') -eq '211112,211114'}
# Codex can have several windows, and its pet is one. Each of them is asked once.
Invoke-CloseCase 'Two windows' $true $true $whenHidden {
  $script:windows=@(7,8|Where-Object {$script:asked -notcontains [IntPtr]$_});$script:visible=[bool]$script:windows.Count
} {param($failure) (& $approved $failure) -and ($asked -join ',') -eq '7,8'}
Invoke-CloseCase 'A window that stays' $true $true $whenHidden $null {param($failure) (& $waited $failure) -and ($asked -join ',') -eq '7'}
$probeFails=$true
Invoke-CloseCase 'Unknown window state' $false $true $whenHidden $null $waited
$probeFails=$false
# The window can come back at any moment. Whichever look is the last one before a process is stopped, it saw no window.
foreach($seenAs in 'window','unknown'){
  $script:onceAtDeadline=$true
  Invoke-CloseCase "One $seenAs at the deadline" $false $false $whenHidden $null $waited
  foreach($from in 1..16){
    Initialize-Fixture
    $script:onSleep={if($script:slept -gt 2 -and $script:slept -lt 14){$script:slept=14}}
    $script:tick=$true;$script:running=@($script:a,$script:renderer);$script:visible=$false;$script:owned=$true
    $script:seenFrom=$from;$stoppedAfter=$null
    try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($script:a,$script:renderer) -AllowForceWhenHidden;$stoppedAfter=$looks}catch{}
    if($stoppedAfter -ge $from -or ($null -eq $stoppedAfter -and $killed.Count)){throw "The window was back at look $from ($seenAs), but Codex was stopped after look $stoppedAfter"}
    if($null -eq $stoppedAfter -and $slept -lt 15){throw "Look $from ($seenAs) gave up after $slept s"}
  }
  if($null -eq $stoppedAfter){throw 'Nothing was ever stopped'}
}
Invoke-CloseCase 'On screen all the time but for one wrong answer' $true $false $whenHidden {$script:visible=($script:slept -ne 15)} {param($failure) $failure -match 'did not close within 15 seconds' -and $slept -ge 15 -and $slept -lt 16 -and !$killed.Count}
Invoke-CloseCase 'Its last window went away late' $true $false $whenHidden {if($script:slept -ge 14.5){$script:visible=$false}} {param($failure) !$failure -and $slept -ge 16 -and $slept -lt 17 -and ($killed -join ',') -eq '211112,211114'}
# A second main process that one of them has started, or whose parent had that number earlier.
foreach($since in 1,-30){
  $second=[pscustomobject]@{ProcessId=211117;ParentProcessId=$a.ProcessId;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds($since);CommandLine='fixture.exe'}
  Initialize-Fixture
  $tick=$true;$visible=211117;$owned=$true;$running=@($a,$renderer,$second);$failure=$null
  try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses $running -AllowForceWhenHidden}catch{$failure="$_"}
  if($failure -notmatch 'did not close within 15 seconds' -or $killed.Count){throw "A window of the second one was closed by force, stopped [$killed], $failure"}
}
# An empty type is not proof that this process has no window of its own.
$typed=[pscustomobject]@{ProcessId=211118;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then;CommandLine='fixture.exe --type='}
Initialize-Fixture
$tick=$true;$visible=211118;$owned=$true;$running=@($typed);$failure=$null
try{Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses $running -AllowForceWhenHidden}catch{$failure="$_"}
if(!(& $waited $failure)){throw 'An unknown process type hid a visible window from the last check'}
# Windows does not always list every process. The handle tells whether it has ended.
Invoke-CloseCase 'Not listed for a moment' $false $true $whenHidden {$script:unlisted=$script:slept -lt 1} $approved
Invoke-CloseCase 'Not listed any more' $true $true $whenHidden {$script:unlisted=$true} $waited
Invoke-CloseCase 'Slow but normal exit' $false $false $force {if($script:slept -ge 6){$script:running=@()}} {param($failure) !$failure -and $slept -ge 6 -and !$killed.Count}
Invoke-CloseCase 'Second Codex' $false $true $force {if(!$script:killed.Count){$script:running=@($script:a,$script:renderer,$script:b)}} {param($failure) (& $approved $failure) -and ($running.ProcessId -join ',') -eq '211113'}
# Skydive, a component of Codex, opens an ordinary one a second or two after its own was ended.
Invoke-CloseCase 'Opened again' $false $true $whenHidden {if($script:killed.Count -and $script:running -notcontains $script:b){$script:running+=$script:b}} {param($failure) (& $approved $failure) -and ($running.ProcessId -join ',') -eq '211113'}
# The main process ended by itself and one of its helpers did not. It has no window that could wait for an answer.
$gone={$script:running=@($script:running|Where-Object ProcessId -ne $script:a.ProcessId)}
Invoke-CloseCase 'Only a helper is left' $false $false $whenHidden $gone {param($failure) !$failure -and $slept -ge 15 -and $slept -lt 16 -and ($killed -join ',') -eq '211114'}
Invoke-CloseCase 'Only a helper is left without permission' $false $false $none $gone $waited
# Codex starts another helper every now and then: while the user reads the prompt, or
# after the window was hidden. It ends together with the approved main process.
function Stop-Process {
  param($Id,$InputObject,[switch]$Force)
  $script:killed+=@($InputObject.Id)
  $script:running=@($script:running|Where-Object ProcessId -ne $InputObject.Id)
  if($script:killed -contains $script:a.ProcessId -and !$script:lingering){$script:running=@($script:running|Where-Object ParentProcessId -ne $script:a.ProcessId)}
}
$lingering=$false
Invoke-CloseCase 'New helper after closing' $false $true $whenHidden {if(!$script:killed.Count){$script:running=@($script:a,$script:renderer,$script:late)}} {param($failure) !$failure -and $slept -lt 5 -and ($killed -join ',') -eq '211112' -and !$running.Count}
Initialize-Fixture
$tick=$true;$visible=$false;$owned=$true
$running=@($a,$renderer,$late)
Stop-DreamSkinCodex -Codex $codex -ExpectedProcesses @($a,$renderer) -AllowForceWhenHidden
if($running.Count -or $killed -contains $late.ProcessId){throw 'A helper started during the prompt stopped the restart'}
# Windows can take a second to remove a large process, but not for ever.
$lingering=$true
Invoke-CloseCase 'Helper that ends late' $false $true $force {$script:running=@($script:running|Where-Object {$_.ProcessId -ne $script:late.ProcessId});if($script:slept -lt 3.2){$script:running+=$script:late}} {param($failure) !$failure -and $slept -ge 3.2 -and $killed.Count -eq 2}
Invoke-CloseCase 'Helper that never ends' $false $true $force {if($script:running -notcontains $script:late){$script:running+=$script:late}} {param($failure) $failure -match 'could not be stopped safely' -and $slept -lt 8 -and $killed -notcontains $script:late.ProcessId}
# Another Codex that is kept starts helpers as well. They are none of this restart, and neither is a new window of it.
$kept=[pscustomobject]@{ProcessId=211120;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then;CommandLine='fixture.exe'}
$keptHelper=[pscustomobject]@{ProcessId=211121;ParentProcessId=211120;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(9);CommandLine='fixture.exe --type=utility'}
$beside=@{AllowForceWhenHidden=$true;PreserveProcessIds=@(211120)}
Invoke-CloseCase 'New helper of another Codex' $false $true $beside {if(!$script:killed.Count){$script:running=@($script:a,$script:renderer,$script:kept,$script:keptHelper)}} {param($failure) (& $approved $failure) -and ($running.ProcessId -join ',') -eq '211120,211121'}
$keptHelper.CommandLine='fixture.exe --user-data-dir=x'
Invoke-CloseCase 'New window beside another Codex' $false $true $beside {if(!$script:killed.Count){$script:running=@($script:a,$script:renderer,$script:kept,$script:keptHelper)}} {param($failure) (& $approved $failure) -and ($running.ProcessId -join ',') -eq '211120,211121'}
# Nothing else inherits the approval, and nothing else is waited for.
$stranger=[pscustomobject]@{ProcessId=211116;ParentProcessId=5;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(9);CommandLine='fixture.exe --type=renderer'}
$window=[pscustomobject]@{ProcessId=211116;ParentProcessId=$a.ProcessId;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(9);CommandLine='fixture.exe --user-data-dir=x'}
$older=[pscustomobject]@{ProcessId=211116;ParentProcessId=$a.ProcessId;ExecutablePath=$codex.Executable;CreationDate=$then.AddSeconds(-9);CommandLine='fixture.exe --type=renderer'}
foreach($other in @($stranger,$window,$older)){
  Invoke-CloseCase 'Foreign process' $false $true $force {if(!$script:killed.Count){$script:running=@($script:a,$script:renderer,$script:other)}} {param($failure) (& $approved $failure) -and ($running.ProcessId -join ',') -eq '211116'}
}

'PASS prompt snapshot, identity checks, exact process handles, new and recycled process IDs, a Codex that opens again, unforced close, one request for each window'

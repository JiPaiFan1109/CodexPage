$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/existing-session.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
$codex=[pscustomobject]@{Executable='C:\Codex\ChatGPT.exe'}
function Process($id,$port,$path='C:\Codex\ChatGPT.exe'){
  [pscustomobject]@{ProcessId=$id;ParentProcessId=999;ExecutablePath=$path;CommandLine=('"'+$path+'" --remote-debugging-address=127.0.0.1 --remote-debugging-port='+$port)}
}
$script:verified=@(12910)
function Get-DreamSkinVerifiedCdpIdentity {param($Port,$Codex);if($Port -in $script:verified){[pscustomobject]@{BrowserId="browser-$Port"}}}
$found=Get-DreamSkinExistingEndpoint $codex @((Process 1 12910)) 9345
Assert ($found.Port -eq 12910) 'Must discover the actual third-party port'
Assert ((Get-DreamSkinExistingEndpoint $codex @((Process 1 12910)) 12910 -RequirePreferred).Port -eq 12910) 'Explicit matching port must attach without launching another profile'
Assert ($null -eq (Get-DreamSkinExistingEndpoint $codex @((Process 1 12910)) 12911 -RequirePreferred)) 'Explicit port must not adopt a different connection'
Assert ($null -eq (Get-DreamSkinExistingEndpoint $codex @((Process 1 12910 'C:\Other\ChatGPT.exe')) 9345)) 'Must reject unrelated executables'
Assert ($null -eq (Get-DreamSkinExistingEndpoint $codex @((Process 1 12911)) 9345)) 'Unverified listeners must not be adopted'
$script:verified=@(9345,12910)
Assert ((Get-DreamSkinExistingEndpoint $codex @((Process 1 9345),(Process 2 12910)) 9345).Port -eq 9345) 'Must keep a healthy existing connection'
$ambiguous=$false
try{$null=Get-DreamSkinExistingEndpoint $codex @((Process 1 9345),(Process 2 12910)) 9000}catch{$ambiguous=$true}
Assert $ambiguous 'Ambiguous sessions must not be restarted or guessed'
foreach($name in @('start-dream-skin.ps1','existing-session.ps1','fast-resume.ps1','launch-dream-skin.ps1')){
  $parseErrors=$null;$tokens=$null
  $null=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot ('../engine/scripts/'+$name)),[ref]$tokens,[ref]$parseErrors)
  Assert ($parseErrors.Count -eq 0) "Parse error in $name"
}
$script:attempts=0
function Get-DreamSkinVerifiedCdpIdentity {param($Port,$Codex);$script:attempts++;if($script:attempts -ge 2){[pscustomobject]@{BrowserId='recovered'}}}
$recovered=Wait-DreamSkinExistingEndpoint $codex @((Process 1 12910)) 9345 -WaitMilliseconds 1000
Assert ($recovered.Port -eq 12910 -and $script:attempts -eq 2) 'A transient third-party connection must recover without restart'
$plain=Process 1 12910;$plain.CommandLine='ChatGPT.exe'
$script:attempts=0
Assert ($null -eq (Wait-DreamSkinExistingEndpoint $codex @($plain) 9345)) 'No CDP launch must not invent a connection'
Assert ($script:attempts -eq 0) 'No CDP launch must not poll arbitrary ports'
function Get-DreamSkinVerifiedCdpIdentity {return $null}
Assert ($null -eq (Wait-DreamSkinExistingEndpoint $codex @((Process 1 12910)) 9345 -WaitMilliseconds 0)) 'Unavailable connection must remain unverified'
# The start checks a connection again that answered a moment before. The condition comes from the script itself.
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$parseErrors)
$checks=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item2.Extent.Text -match '现有 Codex 连接已关闭'},$true)|Sort-Object {$_.Extent.Text.Length})
$lost=[scriptblock]::Create($checks[1].Clauses[0].Item1.Extent.Text)
$Port=12910;$script:portFree=$false
function Test-DreamSkinPortAvailable {param($Port);$script:portFree}
function Get-DreamSkinVerifiedCdpIdentity {param($Port,$Codex);$script:attempts++;if($script:attempts -ge 3){[pscustomobject]@{BrowserId='late'}}}
$script:attempts=0;$debugReady=$true;$cdpIdentity=[pscustomobject]@{BrowserId='late'}
Assert (-not (& $lost)) 'One late answer of an open Codex must not count as a closed connection'
# The one that answered first has ended, and another one listens at the same port.
$script:attempts=0;$cdpIdentity=[pscustomobject]@{BrowserId='earlier'};$failure=$null
try{$null=& $lost}catch{$failure="$_";$category=Get-DreamSkinStartFailureCategory $_.Exception}
Assert ($category -eq 'cdp-endpoint-unavailable') "Nobody is told to try again: $category"
Assert ($failure -match '刚刚重新打开过' -and $script:attempts -eq 3) "Another Codex took over what was decided about the first one: $failure"
$script:attempts=0;$debugReady=$false;$cdpIdentity=$null
Assert ((& $lost) -and $script:attempts -eq 1) 'A start without a connection must not wait for one'
$script:attempts=0;$debugReady=$true;$script:portFree=$true
Assert ((& $lost) -and $script:attempts -eq 1) 'A Codex that was closed meanwhile must not be waited for'
# An open window whose connection is lost stays, and people are told to try again.
$attachExisting=$false;$WindowOpened=$false;$debugReady=$true;$script:portFree=$false
$category=$null
try{& ([scriptblock]::Create($checks[0].Extent.Text))}catch{$category=Get-DreamSkinStartFailureCategory $_.Exception}
Assert ($category -eq 'cdp-endpoint-unavailable') 'An occupied, previously verified port must not cause another launch'
$script:portFree=$true
& ([scriptblock]::Create($checks[0].Extent.Text))
$attachExisting=$true;$debugReady=$false
foreach($text in '现有 Codex 连接已关闭','现有 Codex 连接暂时不可用'){
  $stop=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item2.Extent.Text -match $text},$true)|Sort-Object {$_.Extent.Text.Length})[0]
  $category='nothing was thrown'
  try{& ([scriptblock]::Create($stop.Extent.Text))}catch{$category=Get-DreamSkinStartFailureCategory $_.Exception}
  Assert ($category -eq 'cdp-endpoint-unavailable') "$text`: $category"
}
# Closing the last window of Codex only hides it. Applying a wallpaper shows the window of the Codex with the wallpaper
# again. With an ordinary Codex open beside it, only when its window is not there. No other Codex is asked for a window.
. (Join-Path $PSScriptRoot '../engine/scripts/fast-resume.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
$branches=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.IfStatementAst]},$true)|Sort-Object {$_.Extent.Text.Length})
function Get-Step($Text,$Condition=''){
  $found=@($branches|Where-Object{$_.Extent.Text -match $Text -and $_.Clauses[0].Item1.Extent.Text -match $Condition})
  Assert $found.Count "Update this test: $Text"
  return [scriptblock]::Create($found[0].Extent.Text)
}
# A switched browser must not inherit the decision before or after window activation.
$debugReady=$true;$existingEndpoint=@{Identity=@{BrowserId='first'}};$reusedBrowserId='first'
foreach($condition in 'existingEndpoint\.Identity\.BrowserId','reusedBrowserId'){
  $guard=Get-Step '刚刚重新打开过' $condition
  $cdpIdentity=@{BrowserId='first'}
  & $guard
  $cdpIdentity=@{BrowserId='later'};$category=$null
  try{& $guard}catch{$category=Get-DreamSkinStartFailureCategory $_.Exception}
  Assert ($category -eq 'cdp-endpoint-unavailable') "A different browser was accepted by $condition"
}
$connect=Get-Step 'Wait-DreamSkinExistingEndpoint'
$open=Get-Step 'Opening the existing Earth background window'
$retry=Get-Step 'Invoke-DreamSkinCodexWindowActivation' 'LaunchGuard'
$fast=Get-Step 'preparing its background' 'fastState'
function Get-DreamSkinVerifiedCdpIdentity {param($Port,$Codex);if($Port -eq $script:answers){[pscustomobject]@{BrowserId="browser-$Port"}}}
function Start-DreamSkinCodex {param($Codex,$Arguments);$script:shown+=,($Arguments -join ' ');if($script:refused){throw 'fixture'}}
function Start-DreamSkinCodexDirect {param($Codex,$Arguments);$script:direct+=,($Arguments -join ' ');if($way -eq 'locked'){throw [UnauthorizedAccessException]::new()};if($script:refused){throw 'fixture'}}
function Invoke-DreamSkinCodexWindowActivation {
  param($Codex,$Port)
  $script:activations++
  if($script:exitOnActivation){$script:owners=@()}
  if('error' -eq $script:comes){throw 'fixture'}
  return $script:comes
}
function Get-DreamSkinPortListeners {
  param($Port)
  $script:listenerReads++
  if($Port -eq 12910){foreach($id in $script:owners){[pscustomobject]@{OwningProcess=[uint32]$id;LocalAddress='127.0.0.1'}}}
}
function Test-DreamSkinCodexPortOwner {param($Port,$Codex,$Listeners);return $Listeners.Count -gt 0}
function Get-DreamSkinCdpBrowserIdentity {
  param($Port)
  if($script:swapOnRead){$script:owners=@(2)}
  if($Port -eq 12910 -and $script:browser){return @{BrowserId=$script:browser}}
}
$script:owners=@(1);$script:browser='browser-12910'
# What the last check has seen. A window that is minimized can still count as visible in there.
$checks=@{
  'on the screen'='{"targets":[{"result":{"documentHidden":false,"nativeWindow":{"state":"normal"}}}]}'
  'hidden'='{"targets":[{"result":','{"installed":false,"documentHidden":true,"nativeWindow":{"state":"normal"}}}]}'
  'minimized'='{"targets":[{"result":{"documentHidden":false,"nativeWindow":{"state":"minimized"}}}]}'
  'one of two hidden'='{"targets":[{"result":{"documentHidden":true}},{"result":{"documentHidden":false,"nativeWindow":{"state":"maximized"}}}]}'
  'no answer'='{"targets":[{"error":"fixture"}]}'
  'nothing'='The endpoint does not answer'
}
function Get-DreamSkinCodexProcesses {param($Codex);return $currentProcesses}
$currentCodex=$codex;$ProfilePath='C:\Skin\cdp-profile';$forwardArguments=@()
$ours=Process 1 12910;$ours.CommandLine+=" --user-data-dir=$ProfilePath"
$ordinary=Process 2 1;$ordinary.CommandLine='"C:\Codex\ChatGPT.exe"'
$other=Process 3 8403
$request="--remote-debugging-address=127.0.0.1 --remote-debugging-port=12910 --user-data-dir=$ProfilePath"
$StateRoot=Join-Path ([IO.Path]::GetTempPath()) ('existing-session-'+[guid]::NewGuid().ToString('N'))
try{
  $null=New-Item -ItemType Directory -Path $StateRoot
  # Where Windows drops the arguments, an activation would open a Codex without the wallpaper, and the program itself is
  # started. Where that is not allowed either, the note is old: this Codex was opened by an activation with its arguments.
  foreach($way in 'activation','program','locked'){
    if($way -ne 'activation'){[IO.File]::WriteAllText((Join-Path $StateRoot 'activation-arguments-dropped.txt'),$codex.Executable)}
    function Assert-Asked($Times,$What,$Expected=$request){
      $started=if($way -eq 'activation'){0}else{$Times}
      $activated=if($way -eq 'program'){0}else{$Times}
      Assert ($script:direct.Count -eq $started -and $script:shown.Count -eq $activated) "$What, $way`: started $($script:direct.Count) times, activated $($script:shown.Count) times"
      Assert (-not @(@($script:direct)+@($script:shown)|Where-Object{$_ -cne $Expected}).Count) "$What, $way`: $($script:direct) $($script:shown)"
    }
    # The last two numbers: before the first check, and after it has failed because the window is not there.
    foreach($case in @(
      @('it is the only one',@($ours),12910,'',1,1),
      @('its icon was clicked alone',@($ours),12910,'FromShortcut',1,1),
      @('an ordinary one is open beside it',@($ours,$ordinary),12910,'',0,1),
      @('its icon was clicked beside an ordinary one',@($ours,$ordinary),12910,'FromShortcut',1,1),
      @('the launcher has just opened it',@($ours,$ordinary),12910,'WindowOpened',0,0),
      @('nobody asked for a window',@($ours,$ordinary),12910,'AutomaticConnection',0,0),
      @('the guard has just opened it',@($ours,$ordinary),12910,'LaunchGuard',0,0),
      @('another program opened the one that answers',@($other),8403,'',0,0),
      @('only the one of another program answers',@($ours,$other),8403,'FromShortcut',0,0)
    )){
      $what,$currentProcesses,$script:answers,$switch,$before,$more=$case;$currentProcesses=@($currentProcesses)
      $RestartExisting=$PortExplicit=$LaunchGuard=$WindowOpened=$AutomaticConnection=$FromShortcut=$false
      if($switch){Set-Variable $switch $true}
      $ResultToken=if(!$FromShortcut -and !$LaunchGuard -and !$WindowOpened){'a'*32}
      $Port=12910;$openingManaged=@();$debugReady=$true;$attachExisting=$false;$script:shown=@();$script:direct=@()
      $currentInstances=Get-DreamSkinCodexInstanceStatus -Processes $currentProcesses -Port $Port -ProfilePath $ProfilePath
      $applyConnection=$null
      . $connect 6>$null
      $cdpIdentity=[pscustomobject]@{BrowserId="browser-$Port"}
      $script:listenerReads=0
      . $open 6>$null
      Assert (!$script:listenerReads) "$what, extra port query before verification"
      Assert-Asked $before $what
      # Windows can refuse to ask for the window. A wallpaper may still be applied then. A click has not worked.
      $script:refused=$true;$failed=$false;$script:shown=@();$script:direct=@()
      try{. $open 3>$null 6>$null}catch{$failed=$true}
      Assert-Asked $before "$what, refused"
      Assert ($failed -eq ($before -gt 0 -and $FromShortcut)) "$what, refused: failed=$failed"
      # A window that comes needs nothing else. One that is hidden or minimized does not come. When it says that it came
      # and the page is still hidden, it was another window of this Codex. An error of any kind is no reason to give up.
      foreach($result in @($true,'on the screen',$false,0),@($false,'on the screen',$false,$more),@($true,'hidden',$false,$more),
        @($true,'minimized',$false,$more),@($true,'one of two hidden',$false,0),@($true,'no answer',$false,0),@($true,'nothing',$false,0),
        @('error','hidden',$false,$more),@($false,'hidden',$true,$more)){
        $script:comes,$seen,$script:refused,$times=$result;$verify=@{Output=@($checks[$seen])};$script:shown=@();$script:direct=@()
        . $retry
        Assert-Asked $times "$what, comes=$($result[0]), $seen, refused=$($result[2])"
      }
      $script:refused=$false
      if($attachOwn -and $more){
        # The watcher can outlive its browser. A click still means open.
        $verify=@{Output=@('{"targets":[{"errorKind":"target-closed"}]}')};$script:comes=$false
        foreach($change in 'still running','closed','other owner','mixed owners','other browser','no browser','swap during check','exit during activation'){
          $script:owners=@(1);$script:browser='browser-12910'
          $script:swapOnRead=$change -eq 'swap during check'
          $script:exitOnActivation=$change -eq 'exit during activation'
          switch($change){
            'closed' {$script:owners=@()}
            'other owner' {$script:owners=@(2)}
            'mixed owners' {$script:owners=@(1,2)}
            'other browser' {$script:browser='BROWSER-12910'}
            'no browser' {$script:browser=$null}
          }
          $script:shown=@();$script:direct=@();$script:activations=0
          . $retry
          $shouldShow=$FromShortcut -or $change -eq 'still running'
          Assert-Asked ([int]$shouldShow) "$what, retry, $change"
          Assert ($script:activations -eq [int]($shouldShow -or $script:exitOnActivation)) "$what, activated after $change"
        }
        $script:owners=@(1);$script:browser='browser-12910';$script:swapOnRead=$script:exitOnActivation=$false
      }
    }
    # A click on the icon, or a codex:// link, is answered before anything is prepared.
    $currentProcesses=@($ours);$forwardArguments=@('--single-argument','codex://threads/new');$openingPort=12910;$openingProfile=$ProfilePath
    $startupTimer=[Diagnostics.Stopwatch]::StartNew()
    $PortExplicit=$ProfilePathExplicit=$ForegroundInjector=$RestartExisting=$coexistingProfiles=$false
    foreach($fastState in [pscustomobject]@{port=12910;profilePath=$ProfilePath},$null){
      foreach($case in @('',$false,1),@(('a'*32),$false,0),@('',$true,0)){
        $ResultToken,$WindowOpened,$times=$case;$script:shown=@();$script:direct=@()
        . $fast 6>$null
        Assert-Asked $times "before preparing, recorded=$([bool]$fastState)" "$request $forwardArguments"
      }
    }
    $forwardArguments=@()
  }
}finally{Remove-Item -LiteralPath $StateRoot -Recurse -Force}
'PASS: port discovery, identity, ambiguity, transient recovery, one late answer, no-CDP, bounded failure and the window of our own Codex'

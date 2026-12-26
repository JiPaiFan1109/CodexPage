$ErrorActionPreference='Stop'
function Assert($ok,$message){if(-not $ok){throw $message}}
# What the editor window tells its page about being seen, without WebView2.
$editor=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../prototypes/minecodex-host/run-probe.ps1'),[ref]$null,[ref]$null)
$source=[scriptblock]::Create((@(foreach($name in '$pageSeen','$followWindow','$lookAgain'){
  $found=$editor.Find({param($node) $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq $name},$true)
  Assert $found "$name of the editor window is unavailable"
  $found.Extent.Text
})+@(
  # What calls them.
  foreach($call in '$appearanceTimer.Add_Tick($followWindow)','$layout.Add_Activated($lookAgain)','$layout.Add_StateChanged($lookAgain)'){
    Assert $editor.Find({param($node) $node -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $node.Extent.Text -eq $call},$true) "The editor window no longer calls $call"
    $call
  }) -join "`n"))
# The manager calls the script with &, so its variables are not global. They must not be found by chance here either.
function Invoke-EditorWindow([scriptblock]$Steps){
  $sent=[Collections.Generic.List[bool]]::new()
  $core=[pscustomobject]@{sent=$sent}
  $core|Add-Member ScriptMethod PostWebMessageAsJson {param($json) $message=$json|ConvertFrom-Json
    if($message.v -ne 1 -or $message.type -cne 'host.visibility'){throw "Unexpected message: $json"}
    $this.sent.Add($message.payload.visible)}
  $layout=[pscustomobject]@{activated=$null;changed=$null};$mount='the page';$appearanceTimer=[pscustomobject]@{tick=$null}
  $appearanceTimer|Add-Member ScriptMethod Add_Tick {param($handler) $this.tick=$handler}
  $layout|Add-Member ScriptMethod Add_Activated {param($handler) $this.activated=$handler}
  $layout|Add-Member ScriptMethod Add_StateChanged {param($handler) $this.changed=$handler}
  $cover=[pscustomobject]@{hidden=$false;resets=0;window=$layout}
  $cover|Add-Member ScriptMethod Hides {param($window,$elements) if($window -ne $this.window -or $elements -ne 'the page'){throw 'Looked at something else'};$this.hidden}
  $cover|Add-Member ScriptMethod Reset {$this.resets++;$this.hidden=$false}
  $report=@{adapterReady=$true;processFailed=$false;editorClosed=$false}
  . $source
  & $Steps
  $sent -join ' '
}
Assert ((Invoke-EditorWindow {& $appearanceTimer.tick;& $appearanceTimer.tick}) -eq '') 'A visible window reported itself'
Assert ((Invoke-EditorWindow {$cover.hidden=$true;& $appearanceTimer.tick;& $appearanceTimer.tick;$cover.hidden=$false;& $appearanceTimer.tick}) -eq 'False True') 'Each change must be reported once'
foreach($return in 'activated','changed'){
  Assert ((Invoke-EditorWindow {$cover.hidden=$true;& $appearanceTimer.tick;& $layout.$return;Assert ($cover.resets -eq 1) 'The return waits for the next look'}) -eq 'False True') "A window that comes back must say so at once: $return"
}
foreach($state in 'adapterReady','processFailed','editorClosed'){
  Assert ((Invoke-EditorWindow {$report[$state]=!$report[$state];$cover.hidden=$true;& $appearanceTimer.tick}) -eq '') "A page that cannot answer was told something: $state"
}
'PASS the editor window reports each change of being seen once'

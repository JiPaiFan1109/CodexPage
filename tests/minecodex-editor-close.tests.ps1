$ErrorActionPreference='Stop'
Add-Type -AssemblyName WindowsBase,PresentationFramework
# Answers the question of the editor window in place of a user.
Add-Type -ReferencedAssemblies PresentationFramework,PresentationCore,WindowsBase,System.Xaml -TypeDefinition @'
using System;
using System.Windows;
public static class CloseQuestion {
  public static string Answer;
  public static Func<int> Messages;
  public static int Asked, SentBefore;
  public static MessageBoxResult Show(object owner,string text,string title,MessageBoxButton buttons,MessageBoxImage image){
    return Show(owner,text,title,buttons,image,MessageBoxResult.None);
  }
  public static MessageBoxResult Show(object owner,string text,string title,MessageBoxButton buttons,MessageBoxImage image,MessageBoxResult initial){
    Asked++;
    SentBefore=Messages();
    if(Answer=="error")throw new InvalidOperationException("The window is gone.");
    return (MessageBoxResult)Enum.Parse(typeof(MessageBoxResult),Answer);
  }
}
'@
$editor=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../prototypes/minecodex-host/run-probe.ps1'),[ref]$null,[ref]$null)
$finish=$editor.Find({param($node) $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq '$finishWindowClose'},$true)
if(!$finish){throw 'The close handler of the editor window is unavailable.'}
$refuse=$editor.Find({param($node) $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq '$refuseRequest'},$true)
if(!$refuse){throw 'The editor window cannot turn a request down.'}
$source=[scriptblock]::Create($refuse.Extent.Text+"`n"+$finish.Extent.Text.Replace('[Windows.MessageBox]::','[CloseQuestion]::'))
$sent=[Collections.Generic.List[string]]::new()
[CloseQuestion]::Messages=[Func[int]]{$sent.Count}

# The manager calls the script with &, so its variables are not global. They must not be found by chance here either.
function Invoke-WindowClose([string]$Answer,[bool]$Saved,[bool]$Unconfirmed,[bool]$Importing,[bool]$Crashed,[string[]]$Waiting=@(),[string]$SaveId){
  $dispatcher=[Windows.Threading.Dispatcher]::CurrentDispatcher
  $sentMessages=$sent
  $layout=[pscustomobject]@{Dispatcher=$dispatcher;closed=0}
  $layout|Add-Member ScriptMethod Close {$this.closed++}
  $core=[pscustomobject]@{sent=$sentMessages}
  $core|Add-Member ScriptMethod PostWebMessageAsJson {param($json) $this.sent.Add($json)}
  $report=@{processFailed=$Crashed;workerFailed=$false;editorClosed=$false}
  $windowClose=@{token='close-1';renderer=$null;showingFailure=$false;failures=0;elapsedMs=$null}
  $replies=@{queue=[Collections.Generic.Queue[string]]::new();saveId=$SaveId}
  foreach($type in $Waiting){
    $message=@{v=1;id="waiting-$($replies.queue.Count)";type=$type;payload=@{}}|ConvertTo-Json -Compress
    $replies.queue.Enqueue((@{kind='web';message=$message}|ConvertTo-Json -Compress))
  }
  $closeTimer=[Windows.Threading.DispatcherTimer]::new()
  $rendererCheck=[Windows.Threading.DispatcherTimer]::new()
  $testingWindowClose=$false
  $watched=[Collections.Generic.List[int]]::new()
  $watchRenderer={param([int]$milliseconds) $watched.Add($milliseconds)}.GetNewClosure()
  . $source
  $sent.Clear()
  [CloseQuestion]::Answer=$Answer
  [CloseQuestion]::Asked=0
  & $finishWindowClose $Saved $Unconfirmed $Importing
  return @{layout=$layout;report=$report;state=$windowClose;watched=$watched;queue=$replies.queue;saveId=$replies.saveId}
}
function Assert-WindowClose([string]$Name,[hashtable]$Scene,[bool]$Closed,[int]$Asked){
  try{[Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::ApplicationIdle)}
  catch{if($Name -notlike '*error*'){throw}}
  if([CloseQuestion]::Asked -ne $Asked){throw "$Name asked $([CloseQuestion]::Asked) times."}
  if($Asked -and [CloseQuestion]::SentBefore){throw "$Name let the page save again before the answer."}
  if([bool]$Scene.layout.closed -ne $Closed -or $Scene.report.editorClosed -ne $Closed){throw "$Name did not lead to the chosen state."}
  $messages=@($sent)
  if($Closed){if($messages.Count){throw "$Name told a closing page to go on."}}
  elseif($messages.Count -ne 1){throw "$Name sent $($messages.Count) messages to the page."}
  else{
    $message=ConvertFrom-Json -InputObject $messages[0]
    if($message.v -ne 1 -or $message.type -cne 'host.closeCancelled'){throw "$Name did not tell the page that editing goes on."}
  }
  if($Scene.state.showingFailure -or $Scene.state.token){throw "$Name left the window unable to close."}
}
foreach($case in @(
  @{name='failed save';unconfirmed=$false;importing=$false},
  @{name='unconfirmed save';unconfirmed=$true;importing=$false},
  @{name='running import';unconfirmed=$false;importing=$true}
)){
  $stay=Invoke-WindowClose 'No' $false $case.unconfirmed $case.importing $false
  Assert-WindowClose ($case.name+', stay') $stay $false 1
  if("$($stay.watched)" -ne '1000'){throw 'The renderer was not watched again after staying.'}
  Assert-WindowClose ($case.name+', leave') (Invoke-WindowClose 'Yes' $false $case.unconfirmed $case.importing $false) $true 1
}
Assert-WindowClose 'saved work' (Invoke-WindowClose 'No' $true $false $false $false) $true 0
Assert-WindowClose 'crashed editor' (Invoke-WindowClose 'OK' $false $false $false $true) $true 1
Assert-WindowClose 'question with an error' (Invoke-WindowClose 'error' $false $false $false $false) $false 1
# While the cover is captured, requests wait. A save among them must not be written behind the open question.
$covered=Invoke-WindowClose 'Yes' $false $true $false $false @('editor.dirty','work.save','work.thumbnail','work.saveAsCopy')
$left=@($covered.queue.ToArray()|ForEach-Object {(ConvertFrom-Json -InputObject (ConvertFrom-Json -InputObject $_).message).type})
if("$left" -cne 'editor.dirty work.thumbnail'){throw "These requests are still waiting while the user is asked: $left"}
$refused=@($sent|ForEach-Object {ConvertFrom-Json -InputObject $_})
if("$($refused.re)" -cne 'waiting-1 waiting-3' -or @($refused|Where-Object {$_.ok -or $_.error.code -cne 'busy'}).Count){throw 'The page did not hear that a waiting save was held back.'}
[Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::ApplicationIdle)
if([CloseQuestion]::Asked -ne 1 -or !$covered.layout.closed){throw 'The question was not asked behind a waiting save.'}
# The next attempt to close waits for a save that is being written, but not for one that was held back.
foreach($case in @('waiting-1',$null),@('written','written')){
  $next=Invoke-WindowClose 'No' $false $true $false $false @('editor.dirty','work.save') $case[0]
  if($next.saveId -cne $case[1]){throw "After the question the window still waits for: $($next.saveId)"}
  [Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::ApplicationIdle)
}
# Saved work closes without a question, so nothing is held back.
if((Invoke-WindowClose 'No' $true $false $false $false @('work.save')).queue.Count -ne 1){throw 'A save was held back without a question.'}
[Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::ApplicationIdle)
# A save that waited for the previous one can reach the window while the question is open. It must not be written
# before the answer, and the page has to hear about it, so that it saves again when editing goes on.
$receive=$editor.Find({param($node) $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq '$onWebMessage'},$true)
if(!$receive){throw 'The message handler of the editor window is unavailable.'}
$receive=[scriptblock]::Create($refuse.Extent.Text+"`n"+$receive.Extent.Text)
function Send-EditorRequest([string]$Type,[bool]$Asking){
  $entryUrl='https://editor.minecodex.test/editor.html'
  $forwarded=[Collections.Generic.List[string]]::new()
  $replies=@{queue=[Collections.Queue]::new();outstanding=1;saveId=$null}
  $report=@{pickerOpen=$false}
  $windowClose=@{token=$null;showingFailure=$Asking;persisted=$false;sawSave=$false}
  $logRejectedMessage={param($type,$bytes,$reason) throw "Rejected as $reason."}
  $sendRequest={param($sender,$source,$message,$file) $forwarded.Add($message)}.GetNewClosure()
  . $receive
  $page=[pscustomobject]@{answers=[Collections.Generic.List[string]]::new()}
  $page|Add-Member ScriptMethod PostWebMessageAsJson {param($json) $this.answers.Add($json)}
  & $onWebMessage $page ([pscustomobject]@{Source=$entryUrl;WebMessageAsJson='{"v":1,"id":"request-7","type":"'+$Type+'","payload":{}}'})
  return @{forwarded=$forwarded.Count;answers=@($page.answers|ForEach-Object {ConvertFrom-Json -InputObject $_});saveId=$replies.saveId}
}
foreach($type in 'work.save','work.saveAsCopy'){
  $held=Send-EditorRequest $type $true
  if($held.forwarded -or $held.saveId){throw "$type was written while the user was asked."}
  if($held.answers.Count -ne 1 -or $held.answers[0].re -cne 'request-7' -or $held.answers[0].ok -or $held.answers[0].error.code -cne 'busy'){throw "$type was not answered while the user was asked."}
  $written=Send-EditorRequest $type $false
  if($written.forwarded -ne 1 -or $written.answers.Count -or $written.saveId -cne 'request-7'){throw "$type did not reach the worker."}
}
if((Send-EditorRequest 'work.thumbnail' $true).forwarded -ne 1){throw 'The question stopped a request that writes no work.'}
'PASS the page learns that editing goes on only after the user has answered, and nothing is saved before that'

$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=40){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/skin-manager.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-announce-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;Busy=$false;PrepareOnly=$true}
  # Hears what a screen reader would be told, through the system accessibility interface.
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  Add-Type -ReferencedAssemblies UIAutomationClient,UIAutomationTypes,WindowsBase -TypeDefinition @'
using System;
using System.Collections.Concurrent;
using System.Threading.Tasks;
using System.Windows.Automation;
public static class AnnouncementProbe {
  public static readonly ConcurrentQueue<string> Heard = new ConcurrentQueue<string>();
  public static Task Listen(IntPtr window) {
    return Task.Run(() => Automation.AddAutomationEventHandler(AutomationElementIdentifiers.LiveRegionChangedEvent,
      AutomationElement.FromHandle(window), TreeScope.Subtree,
      (sender, e) => Heard.Enqueue(((AutomationElement)sender).Current.Name)));
  }
  public static Task Stop() { return Task.Run(() => Automation.RemoveAllEventHandlers()); }
}
'@
  function Wait-Probe($Task){$watch=[Diagnostics.Stopwatch]::StartNew();while(!$Task.IsCompleted){Pump;Assert ($watch.ElapsedMilliseconds -lt 30000) 'The accessibility interface did not answer'};if($Task.IsFaulted){throw $Task.Exception}}
  function Wait-Heard([string]$Text){for($i=0;$i -lt 100 -and [AnnouncementProbe]::Heard -notcontains $Text;$i++){Pump};[AnnouncementProbe]::Heard -contains $Text}
  $window.Show();Pump
  # Without a screen reader nothing is prepared or raised.
  Show-DynamicManagerToast '没有读屏软件'
  Wait-Probe ([AnnouncementProbe]::Listen([Windows.Interop.WindowInteropHelper]::new($window).Handle))
  try{
    Show-DynamicManagerToast '已导入 3 张壁纸。'
    Assert (Wait-Heard '已导入 3 张壁纸。') 'A finished operation was not announced'
    Show-DynamicManagerToast '导入壁纸未完成。' Error
    Assert (Wait-Heard '导入壁纸未完成。') 'A failure was not announced'
    Assert ([AnnouncementProbe]::Heard -notcontains '没有读屏软件') 'An old message was announced'
  }finally{Wait-Probe ([AnnouncementProbe]::Stop())}
  # The question itself is read together with the focused button, also when one follows another.
  Show-DynamicManagerConfirmation -Title '删除“晨光”？' -Message '删除后无法恢复。' -Action {} -AcceptText '删除'
  Assert ([Windows.Automation.AutomationProperties]::GetHelpText($c.ConfirmCancelButton) -eq '删除“晨光”？ 删除后无法恢复。') 'The question was not attached to the focused button'
  Complete-DynamicManagerConfirmation $false
  Show-DynamicManagerConfirmation -Title '1 个文件未能导入' -Message '文件已损坏。' -Action {} -AcceptText '知道了' -NoticeOnly
  Assert ([Windows.Automation.AutomationProperties]::GetHelpText($c.ConfirmAcceptButton) -eq '1 个文件未能导入 文件已损坏。') 'The notice was not attached to its button'
  Complete-DynamicManagerConfirmation $false
  'PASS results, failures and questions reach screen readers'
}finally{
  if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}
  if($window){$window.Close()}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-announce-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

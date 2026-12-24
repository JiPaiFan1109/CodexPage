$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-mutex-'+[guid]::NewGuid().ToString('N'))
$mutexName='CodexDynamicSkinManager.Test.'+[guid]::NewGuid().ToString('N')
$exe=Join-Path $root 'Manager.exe'
$title='CodexPage.Test.'+[guid]::NewGuid().ToString('N')
$names='blocked','duplicate','reopen','after','manual','visible','minimized','dialog','editor','refused'
$windows=[Collections.Generic.List[object]]::new()
# Off screen, not in the taskbar and never activated.
function New-StandIn([string]$Name,$Owner){
  $w=[Windows.Window]::new()
  $w.Title=$Name;$w.WindowStyle='None';$w.ShowInTaskbar=$false;$w.ShowActivated=$false;$w.WindowStartupLocation='Manual'
  $w.Left=-30000;$w.Top=-30000;$w.Width=120;$w.Height=80
  if($Owner){$w.Owner=$Owner}
  $w.Show();$windows.Add($w)
  return $w
}
function Get-Handle($Window){return [Windows.Interop.WindowInteropHelper]::new($Window).Handle.ToInt64()}
function Update-Windows([int]$Milliseconds=150){
  $frame=[Windows.Threading.DispatcherFrame]::new()
  $timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($Milliseconds)
  $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start()
  [Windows.Threading.Dispatcher]::PushFrame($frame)
}
function Open-Again([string]$Name){
  $p=Start-Fixture $Name
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(!$p.HasExited){if($clock.Elapsed.TotalSeconds -gt 15){throw "A second start must end by itself: $Name"};Update-Windows 50}
  if($p.ExitCode){throw "A second start failed: $Name"}
  Update-Windows
  if([IO.File]::Exists((Join-Path $root ($Name+'.host')))){throw "More than one manager was launched: $Name"}
  $front=Join-Path $root ($Name+'.front')
  if([IO.File]::Exists($front)){return [long][IO.File]::ReadAllText($front)}
}
$processes=[Collections.Generic.List[Diagnostics.Process]]::new()
function Start-Fixture([string]$Name,[string]$Arguments=''){
  $info=[Diagnostics.ProcessStartInfo]::new($exe,$Arguments)
  $info.WorkingDirectory=$root;$info.UseShellExecute=$false;$info.CreateNoWindow=$true
  $info.EnvironmentVariables['FixtureName']=$Name
  $p=[Diagnostics.Process]::Start($info)
  $processes.Add($p)
  return $p
}
function Wait-File([string]$Name){
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(![IO.File]::Exists((Join-Path $root $Name))){
    if($clock.Elapsed.TotalSeconds -gt 45){throw "Timed out waiting for $Name"}
    Start-Sleep -Milliseconds 40
  }
}
function Assert-NoLauncherLock {
  $probe=$null
  try{$probe=[Threading.Mutex]::OpenExisting($mutexName)}catch [Threading.WaitHandleCannotBeOpenedException]{return}
  finally{if($probe){$probe.Dispose()}}
  throw 'A notice without an active manager kept the launcher mutex alive'
}
try{
  $null=[IO.Directory]::CreateDirectory((Join-Path $root 'scripts'))
  [IO.File]::WriteAllText((Join-Path $root 'scripts/manage-background.ps1'),'# isolated host')
  # Substitute only the child executable and the modal window. Both fixtures
  # signal entry and deliberately wait for a release without displaying a UI.
  $stub=@'
public static class Fixture {
  static string Name=Environment.GetEnvironmentVariable("FixtureName");
  static string Root=AppDomain.CurrentDomain.BaseDirectory;
  static string FileAt(string n){return Path.Combine(Root,n);}
  public static void Hold(string kind){
    File.WriteAllText(FileAt(Name+"."+kind),"ready");
    Stopwatch watch=Stopwatch.StartNew();
    while (!File.Exists(FileAt(Name+".release")) && watch.Elapsed.TotalSeconds<100) Thread.Sleep(40);
    File.WriteAllText(FileAt(Name+".done"),"done");
  }
  public static void Show(params object[] args){Hold("notice");}
  // Nothing may come to the front of the real desktop.
  public static bool Front(IntPtr window){File.WriteAllText(FileAt(Name+".front"),window.ToInt64().ToString());return !File.Exists(FileAt(Name+".refused"));}
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window,int command);
  public static void Restore(IntPtr window){ShowWindowAsync(window,4);}
}
'@
  $child=@'
using System;using System.IO;using System.Threading;using System.Diagnostics;
class Host {
  static int Main(string[] args){
    if(Array.IndexOf(args,"-File")<0){
      File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,Environment.GetEnvironmentVariable("FixtureName")+".text"),Environment.GetEnvironmentVariable("CodexPageLauncherMessage"));
      Fixture.Hold("notice");return 0;
    }
    string name=Environment.GetEnvironmentVariable("FixtureName");
    if(name=="blocked")return 23;
    if(name=="reopen" && Array.IndexOf(args,"-UpdateReadyToken")<0)return 42;
    Fixture.Hold("host");return 0;
  }
}
'@
  Add-Type -TypeDefinition ($child+$stub) -OutputAssembly (Join-Path $root 'Host.exe') -OutputType WindowsApplication
  $source=[IO.File]::ReadAllText((Join-Path $repo 'scripts/manager-launcher.cs'))
  $hostPath='Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe")'
  if(!$source.Contains($hostPath) -or !$source.Contains('"CodexDynamicSkinManager"')){throw 'Update the isolated launcher fixture'}
  $source=$source.Replace('"CodexDynamicSkinManager"','"'+$mutexName+'"').Replace($hostPath,'Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Host.exe")').Replace('MessageBox.Show(','LauncherFixture.Show(')
  $isolated=@{'text.ToString() != "CodexPage"'="text.ToString() != `"$title`"";'SetForegroundWindow(GetLastActivePopup(window))'='LauncherFixture.Front(GetLastActivePopup(window))';'ShowWindowAsync(window, 9)'='LauncherFixture.Restore(window)'}
  foreach($part in $isolated.Keys){if(!$source.Contains($part)){throw "Update the isolated launcher fixture: $part"};$source=$source.Replace($part,$isolated[$part])}
  if($source.Contains('powershell.exe') -or $source.Contains('MessageBox.Show(')){throw 'Unexpected unisolated host or prompt'}
  Add-Type -TypeDefinition ($source+$stub.Replace('class Fixture','class LauncherFixture')) -ReferencedAssemblies System.Windows.Forms,System -OutputAssembly $exe -OutputType WindowsApplication
  $blocked=Start-Fixture blocked
  Wait-File 'blocked.notice'
  if(!$blocked.WaitForExit(5000)){Assert-NoLauncherLock;throw 'The notice still keeps the launcher executable in use'}
  if($blocked.ExitCode -ne 23){throw 'Update gate exit code was lost'}
  Assert-NoLauncherLock
  $lease=[IO.File]::Open((Join-Path $root '.update-session'),'OpenOrCreate','ReadWrite','None')
  $manual=Start-Fixture manual
  Wait-File 'manual.notice'
  if(!$manual.WaitForExit(5000) -or $manual.ExitCode -ne 23 -or [IO.File]::Exists((Join-Path $root 'manual.host'))){throw 'Manual launch raced the update session'}
  Assert-NoLauncherLock
  $reopen=Start-Fixture reopen ('--update-ready '+[guid]::NewGuid().ToString('N'))
  Wait-File 'reopen.host'
  $lease.Dispose();$lease=$null
  $second=Start-Fixture duplicate
  Wait-File 'duplicate.notice'
  if($reopen.HasExited -or [IO.File]::Exists((Join-Path $root 'duplicate.host'))){throw 'More than one manager was launched'}
  # No window yet: say that, instead of sending people to a window that is not there.
  if([IO.File]::ReadAllText((Join-Path $root 'duplicate.text')) -notmatch '正在启动或退出' -or [IO.File]::Exists((Join-Path $root 'duplicate.front'))){throw 'A manager without a window must not be called open'}

  Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
  $null=New-StandIn "$title · 更新"
  $manager=New-StandIn $title
  if((Open-Again visible) -ne (Get-Handle $manager)){throw 'The open manager must come to the front'}
  $manager.WindowState='Minimized';Update-Windows
  if((Open-Again minimized) -ne (Get-Handle $manager) -or $manager.WindowState -ne 'Normal'){throw 'A minimized manager must be restored'}
  $dialog=New-StandIn '重命名壁纸' $manager
  if((Open-Again dialog) -notin (Get-Handle $dialog),(Get-Handle $manager)){throw 'An open dialog belongs to the manager'}
  $dialog.Close()
  # The editor replaces the hidden manager.
  $windows[0].Close();$manager.Hide();$editor=New-StandIn '编辑作品'
  if((Open-Again editor) -ne (Get-Handle $editor)){throw 'The editor stands for the hidden manager'}
  foreach($n in 'visible','minimized','dialog','editor'){if([IO.File]::Exists((Join-Path $root ($n+'.notice')))){throw "No message is needed: $n"}}
  # Windows can refuse. Then people have to know where the window is.
  [IO.File]::WriteAllText((Join-Path $root 'refused.refused'),'')
  $null=Open-Again refused
  Wait-File 'refused.notice'
  if([IO.File]::ReadAllText((Join-Path $root 'refused.text')) -notmatch '已打开。请从任务栏'){throw 'A refused switch must be explained'}
  [IO.File]::WriteAllText((Join-Path $root 'refused.release'),'')

  [IO.File]::WriteAllText((Join-Path $root 'reopen.release'),'')
  if(!$reopen.WaitForExit(15000) -or $reopen.ExitCode){throw 'Reopened manager did not release the mutex'}
  Assert-NoLauncherLock
  $after=Start-Fixture after
  Wait-File 'after.host'
  if([IO.File]::Exists((Join-Path $root 'blocked.done')) -or [IO.File]::Exists((Join-Path $root 'duplicate.done'))){throw 'The prompts did not overlap the successful relaunch'}
  'PASS pending update and duplicate notices release both the executable and mutex, with one live manager that a second start brings to the front'
}finally{
  if($lease){$lease.Dispose()}
  foreach($w in $windows){$w.Close()}
  foreach($n in $names){[IO.File]::WriteAllText((Join-Path $root ($n+'.release')),'')}
  foreach($p in $processes){try{$null=$p.WaitForExit(15000)}finally{$p.Dispose()}}
  foreach($n in $names){
    if([IO.File]::Exists((Join-Path $root ($n+'.notice')))){Wait-File ($n+'.done')}
  }
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-mutex-'),[StringComparison]::OrdinalIgnoreCase)){
    for($i=0;$i -lt 30;$i++){
      try{Remove-Item -LiteralPath $root -Recurse -Force;break}catch{if($i -eq 29){throw};Start-Sleep -Milliseconds 200}
    }
  }
}

$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/background-task.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
# Keep the scheduler deadline separate from the slow Windows PowerShell cold
# start and Add-Type in the child. A later periodic trigger cannot rescue a
# missed launch: the same task instance must produce the fixture PID.
function Wait-FixtureMonitor {
  param([int]$LaunchSeconds,[int]$PreviousLauncher=0,[int]$PreviousPid=0)
  $deadline=[datetime]::UtcNow.AddSeconds($LaunchSeconds)
  $name=[IO.Path]::GetFileNameWithoutExtension($spec.Executable)
  do {
    $running=@(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object {
      $_.Id -ne $PreviousLauncher -and $_.Path -ieq $spec.Executable
    })
    if($running.Count){break}
    Start-Sleep -Milliseconds 100
  } while([datetime]::UtcNow -lt $deadline)
  if($running.Count -ne 1){throw "Scheduler did not launch exactly one fixture within $LaunchSeconds seconds"}
  $launcher=$running[0]
  $null=$launcher.Handle
  $deadline=[datetime]::UtcNow.AddSeconds(120)
  $marker=Join-Path $root 'pid.txt'
  do {
    if($launcher.HasExited){throw 'Monitor launcher exited during fixture startup'}
    if([IO.File]::Exists($marker)){
      try{$value=[IO.File]::ReadAllText($marker).Trim()}catch [IO.IOException]{$value=''}
      if($value -match '^[1-9]\d*$' -and [int]$value -ne $PreviousPid){
        return @{Id=[int]$value;Launcher=$launcher.Id}
      }
    }
    Start-Sleep -Milliseconds 250
  } while([datetime]::UtcNow -lt $deadline)
  throw 'Monitor PowerShell fixture startup timed out'
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-task-'+[guid]::NewGuid().ToString('N'))
$spec=Get-DreamSkinBackgroundTaskSpec $root
try{
  $scripts=Join-Path $root 'engine/scripts';[IO.Directory]::CreateDirectory($scripts)|Out-Null
  # This fixture is deliberately independent of Codex and real wallpaper state.
  [IO.File]::WriteAllText((Join-Path $scripts 'multi-instance.ps1'),@'
param([string]$StateRoot)
Add-Type -Name FixtureConsole -Namespace CodexPage -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();'
[CodexPage.FixtureConsole]::GetConsoleWindow().ToInt64() | Set-Content (Join-Path $StateRoot 'console.txt')
$PID | Set-Content (Join-Path $StateRoot 'pid.txt')
while($true){Start-Sleep -Seconds 1}
'@)
  Assert ((Get-DreamSkinBackgroundTaskSpec ($root.ToUpperInvariant()+'\')).Name -eq $spec.Name) 'Task name must be canonical'
  [IO.Directory]::CreateDirectory((Split-Path $spec.Executable -Parent))|Out-Null
  $compiler=Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
  & $compiler /nologo /target:winexe "/out:$($spec.Executable)" (Join-Path $PSScriptRoot '../engine/scripts/quick-launcher.cs')
  if($LASTEXITCODE -ne 0){throw 'Fixture launcher compilation failed'}
  $name=Enable-DreamSkinBackgroundTask $root
  $service=New-Object -ComObject Schedule.Service;$service.Connect();$folder=$service.GetFolder('\')
  $legacy=$folder.GetTask($name).Definition
  $legacy.Actions.Item(1).Path=$spec.LegacyExecutable
  $legacy.Actions.Item(1).Arguments=$spec.LegacyArguments
  $null=$folder.RegisterTaskDefinition($name,$legacy,36,$spec.Sid,$null,3)
  $name=Enable-DreamSkinBackgroundTask $root -Start
  $service=New-Object -ComObject Schedule.Service;$service.Connect();$folder=$service.GetFolder('\')
  $task=$folder.GetTask($name);$definition=$task.Definition
  Assert (Test-DreamSkinOwnedBackgroundTask $task $spec) 'Task ownership must match'
  Assert ($definition.Settings.MultipleInstances -eq 2 -and $definition.Settings.ExecutionTimeLimit -eq 'PT0S') 'Single instance and unlimited lifetime required'
  Assert (-not $definition.Settings.DisallowStartIfOnBatteries -and -not $definition.Settings.StopIfGoingOnBatteries) 'Battery power must not stop recovery'
  Assert ($definition.Triggers.Count -eq 2 -and $definition.Triggers.Item(2).Repetition.Interval -eq 'PT1M') 'Logon and repeating recovery required'
  $startup=Wait-FixtureMonitor 15
  $first=$startup.Id
  Assert ([long](Get-Content (Join-Path $root 'console.txt')) -eq 0) 'Migrated task must start without a console'
  Assert ($task.Definition.Actions.Item(1).Arguments -ceq '--monitor') 'Task must use the GUI monitor launcher'
  $null=Enable-DreamSkinBackgroundTask $root -Start
  Start-Sleep -Seconds 2
  Assert ([int](Get-Content (Join-Path $root 'pid.txt')) -eq $first) 'Repeated enable must not duplicate the monitor'
  # Accelerate the scheduler trigger in this isolated task; production stays at one minute.
  $definition=$task.Definition
  $definition.Triggers.Item(2).StartBoundary=[datetime]::Now.AddSeconds(8).ToString('yyyy-MM-ddTHH:mm:ss')
  $null=$folder.RegisterTaskDefinition($name,$definition,6,$spec.Sid,$null,3)
  Stop-Process -Id $first -Force
  $restarted=Wait-FixtureMonitor 30 $startup.Launcher $first
  $next=$restarted.Id
  Assert ($next -ne $first -and (Get-Process -Id $next -ErrorAction SilentlyContinue)) 'Windows must restart the killed monitor without its parent'
  Disable-DreamSkinBackgroundTask $root
  $missing=$false;try{$null=$folder.GetTask($name)}catch{$missing=$true}
  Assert $missing 'Disable must remove the owned task'
  # Task Scheduler stop is asynchronous, especially on hosted Windows.
  $deadline=[datetime]::UtcNow.AddSeconds(15)
  while((Get-Process -Id $next -ErrorAction SilentlyContinue) -and [datetime]::UtcNow -lt $deadline){Start-Sleep -Milliseconds 100}
  Assert (-not (Get-Process -Id $next -ErrorAction SilentlyContinue)) 'Disable must stop the task process'
  $null=Enable-DreamSkinBackgroundTask $root
  $definition=$folder.GetTask($name).Definition;$definition.RegistrationInfo.Source='unrelated fixture'
  $null=$folder.RegisterTaskDefinition($name,$definition,6,$spec.Sid,$null,3)
  $rejected=$false;try{Disable-DreamSkinBackgroundTask $root}catch{$rejected=$true}
  Assert $rejected 'Unrelated task must not be deleted'
  'PASS: real scheduler registration, user ownership, logon, battery, repetition, duplicate prevention, killed-process recovery and removal'
}catch{Write-Host $_;throw}finally{
  # Only this generated fixture task and exact temp directory may be removed.
  if($folder){try{$folder.GetTask($spec.Name).Stop(0);$folder.DeleteTask($spec.Name,0)}catch{}}
  $resolved=[IO.Path]::GetFullPath($root)
  if(-not $resolved.StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'skin-task-'),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  for($attempt=0;$attempt -lt 20 -and (Test-Path -LiteralPath $resolved);$attempt++){
    try{Remove-Item -LiteralPath $resolved -Recurse -Force}catch{if($attempt -eq 19){throw};Start-Sleep -Milliseconds 250}
  }
}

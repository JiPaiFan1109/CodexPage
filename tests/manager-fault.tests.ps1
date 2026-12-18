$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
Add-Type -AssemblyName WindowsBase,PresentationFramework
$root=Join-Path ([IO.Path]::GetTempPath()) ('fault-'+[guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
$script:SkinManager=@{StateRoot=$root;Busy=$false}
$script:displayed=0
function Show-DynamicManagerFailure {
  param($ErrorObject,$Operation)
  if($Operation -ne 'Manager' -or $ErrorObject.Message -match 'sensitive'){throw 'An unsafe message reached the UI'}
  $script:displayed++
}
$dispatcher=[Windows.Threading.Dispatcher]::CurrentDispatcher
$handler=[Windows.Threading.DispatcherUnhandledExceptionEventHandler]{
  param($sender,$eventArgs)
  Invoke-DynamicManagerDispatcherFault $eventArgs
}
$dispatcher.Add_UnhandledException($handler)
try{
  $frame=[Windows.Threading.DispatcherFrame]::new()
  $null=$dispatcher.BeginInvoke([action]{ throw [IO.IOException]::new('sensitive-path') })
  $null=$dispatcher.BeginInvoke([action]{ $frame.Continue=$false })
  [Windows.Threading.Dispatcher]::PushFrame($frame)
  if($displayed -ne 1){throw 'Recoverable WPF fault did not reach the UI.'}
}finally{$dispatcher.Remove_UnhandledException($handler)}
foreach($busy in @($true,$false)){
  $script:SkinManager.Busy=$busy
  $ex=if($busy){[IO.IOException]::new('sensitive-write')}else{[Exception]::new('sensitive-unknown')}
  $eventData=[pscustomobject]@{Exception=$ex;Handled=$false}
  Invoke-DynamicManagerDispatcherFault $eventData
  if($eventData.Handled){throw 'Continued after an unknown or write failure'}
}
$dir=Join-Path $root 'scripts'
$null=[IO.Directory]::CreateDirectory($dir)
foreach($file in @('manage-background.ps1','user-messages.ps1')){
  Copy-Item -LiteralPath (Join-Path $repo ('scripts/'+$file)) -Destination $dir
}
$main=Join-Path $dir 'manage-background.ps1'
[IO.File]::WriteAllText((Join-Path $dir 'media.ps1'),"throw [FormatException]::new('sensitive-boot')")
$gate=[IO.File]::Open((Join-Path $root '.update-gate'),'OpenOrCreate','ReadWrite','None')
try{
  & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $main -InstallRoot $root -ManagerLaunch
  if($LASTEXITCODE -ne 23){throw 'Update gate was not distinguished.'}
}finally{$gate.Dispose()}
& powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $main -InstallRoot $root -ManagerLaunch
if($LASTEXITCODE -ne 24){throw 'Unexpected startup error was not handled.'}
$log=[IO.File]::ReadAllText((Join-Path $root 'logs/user-messages.log'))
if($log -match 'sensitive' -or $log -notmatch 'dispatcher' -or $log -notmatch 'update-gate' -or $log -notmatch 'startup' -or $log -notmatch 'IOException'){throw 'Startup/dispatcher diagnostics missing or unsafe'}
exit 0

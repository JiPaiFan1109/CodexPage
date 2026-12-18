$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$scriptPath=Join-Path $repo 'scripts/check-upgrade.ps1'
if(-not(Test-Path $scriptPath)){throw 'Upgrade needs a preflight before replacing active runtime files'}
. $scriptPath
$root='C:\Fixture Skin'
function Get-CimInstance {param($ClassName,$Filter);@([pscustomobject]@{ExecutablePath='C:\Other\node.exe';CommandLine='other program'})}
if(Get-DynamicUpgradeBlockReason $root){throw 'Unrelated Node process blocked setup'}
function Get-CimInstance {param($ClassName,$Filter);@([pscustomobject]@{ExecutablePath='C:\Fixture Skin\engine\runtime\node\node.exe';CommandLine='node injector'})}
if(-not(Get-DynamicUpgradeBlockReason $root)){throw 'Running skin runtime must block file replacement'}
function Get-CimInstance {param($ClassName,$Filter);@([pscustomobject]@{ExecutablePath='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe';CommandLine='powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\Fixture Skin\engine\scripts\multi-instance.ps1" -StateRoot "C:\Fixture Skin"'})}
if(-not(Get-DynamicUpgradeBlockReason $root)){throw 'Monitor appearing after preparation must block file replacement'}
function Get-CimInstance {param($ClassName,$Filter);@([pscustomobject]@{ExecutablePath='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe';CommandLine='powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:/Fixture Skin/engine/scripts/multi-instance.ps1" -StateRoot "C:\"'})}
if(-not(Get-DynamicUpgradeBlockReason $root)){throw 'Legacy wrong-root monitor must block the final occupancy check'}
function Get-CimInstance {param($ClassName,$Filter);throw 'Query unavailable'}
if(-not(Get-DynamicUpgradeBlockReason $root)){throw 'Discovery failure must not permit a partial upgrade'}
'PASS upgrade preflight protects active runtime without blocking unrelated processes'

$root=Join-Path ([IO.Path]::GetTempPath()) ('version-[test]-'+[guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
if(Get-DynamicVersionBlockReason $root '4.0.4'){throw 'First install rejected'}
$file=Join-Path $root 'VERSION'
foreach($older in @('3.9.99','4.0.3','4.0.4')){
  [IO.File]::WriteAllText($file,$older)
  if(Get-DynamicVersionBlockReason $root '4.0.4'){throw 'Upgrade or repair rejected'}
}
foreach($bad in @('4.0.10','4.1.0','5.0.0','4.0','a','')){
  [IO.File]::WriteAllText($file,$bad)
  if(!(Get-DynamicVersionBlockReason $root '4.0.4')){throw 'Downgrade or invalid version accepted'}
}
[IO.File]::WriteAllText($file,'4.0.10')
& powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $scriptPath -InstallRoot $root -TargetVersion 4.0.4 | Out-Null
if($LASTEXITCODE -ne 11 -or [IO.File]::ReadAllText($file) -ne '4.0.10'){throw 'Setup did not stop before preparation'}
$iss=[IO.File]::ReadAllText((Join-Path $repo 'installer/windows.iss'))
if(!$iss.Contains('-TargetVersion "{#AppVersion}"')){throw 'Setup did not supply its compiled version'}
exit 0

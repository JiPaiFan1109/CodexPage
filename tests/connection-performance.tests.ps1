$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
$script:discoveries=0;$script:checks=@();$script:live='current'
$current=[pscustomobject]@{PackageFullName='current';Executable='C:\Current\ChatGPT.exe'}
$older=[pscustomobject]@{PackageFullName='older';Executable='C:\Older\ChatGPT.exe'}
function Get-DreamSkinRegisteredCodexInstalls {$script:discoveries++;@($current,$older)}
function Get-DreamSkinVerifiedCdpIdentity {
  param($Port,$Codex)
  $script:checks+=@($Codex.PackageFullName)
  if($Codex.PackageFullName -eq $script:live){[pscustomobject]@{BrowserId='verified'}}
}
$result=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port 9345 -PreferredInstall $current
if(-not $result -or $script:discoveries -ne 0){throw 'Healthy known registered install must not repeat package discovery'}
$script:live='older';$script:checks=@()
$result=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port 9345 -PreferredInstall $current
if($result.Codex.PackageFullName -ne 'older' -or $script:discoveries -ne 1){throw 'Store-update fallback must discover and verify older registered hosts'}
if(($script:checks -join ',') -ne 'current,older'){throw 'Fallback must not verify the same install twice'}
$script:live='missing'
if(Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port 9345 -PreferredInstall $current){throw 'Unverified endpoints must stay disconnected'}
'PASS discovery reuse and verified Store-update fallback'

$script:discoveries=0
$current=[pscustomobject]@{PackageFullName='current';PackageFamilyName='family';PackageRoot='C:\Current';Executable='C:\Current\app\ChatGPT.exe'}
$older=[pscustomobject]@{PackageFullName='older';PackageFamilyName='family';PackageRoot='C:\Older';Executable='C:\Older\app\ChatGPT.exe'}
function StateFor($item) {
  [pscustomobject]@{codexExe=$item.Executable;codexPackageRoot=$item.PackageRoot;codexPackageFullName=$item.PackageFullName;codexPackageFamilyName=$item.PackageFamilyName}
}
if(Get-DreamSkinCodexInstallFromState -State $null -PreferredInstall $current){throw 'Missing state produced a registration'}
$saved=Get-DreamSkinCodexInstallFromState -State (StateFor $current) -PreferredInstall $current
if(-not $saved.RegisteredPackageVerified -or $script:discoveries){throw 'Redundant discovery for a matching verified registration'}
$saved=Get-DreamSkinCodexInstallFromState -State (StateFor $older) -PreferredInstall $current
if($saved.PackageFullName -ne 'older' -or $script:discoveries -ne 1){throw 'Older package must still be verified'}
$invalid=StateFor $current
$invalid.codexPackageFamilyName='different'
if(Get-DreamSkinCodexInstallFromState -State $invalid -PreferredInstall $current){throw 'Wrong package family accepted'}
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../engine/scripts/start-dream-skin.ps1'),[ref]$null,[ref]$null)
$branch=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.IfStatementAst] -and
  $n.Clauses[0].Item1.Extent.Text -like '*Test-DreamSkinPortAvailable*' -and $n.Extent.Text -match 'runningRegistered'},$true))
if($branch.Count -ne 1){throw 'Expected a cold-start listener check'}
$script:live='older';$script:discoveries=0;$Port=12345
function Test-DreamSkinPortAvailable {return $script:empty}
foreach($script:empty in @($true,$false)){
  $cdpIdentity=$null
  . ([scriptblock]::Create($branch[0].Extent.Text))
  if($script:empty -and ($cdpIdentity -or $script:discoveries)){throw 'An empty port triggered discovery'}
  if(-not $script:empty -and ($cdpIdentity.BrowserId -ne 'verified' -or $codex.PackageFullName -ne 'older')){throw 'Existing owner was ignored'}
}
'PASS cold launch skips redundant reads, preserving package family and listening process checks'

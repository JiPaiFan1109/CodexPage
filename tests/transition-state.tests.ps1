$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot '../installer/verify-update-transition.ps1'
$tree=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$null,[ref]$null)
$fn=$tree.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-InstalledPayload'},$true)
. ([scriptblock]::Create($fn.Extent.Text))
$root=Join-Path ([IO.Path]::GetTempPath()) ('transition-[fixture]-'+[guid]::NewGuid().ToString('N'))
$installed=Join-Path $root 'installed'
$package=Join-Path $root 'package'
foreach($dir in @($package,$installed)){
  $null=[IO.Directory]::CreateDirectory($dir)
  [IO.File]::WriteAllText((Join-Path $dir 'VERSION'),'4.0.4')
}
[IO.File]::WriteAllText((Join-Path $installed 'animation-quality.json'),'{}')
Assert-InstalledPayload $package
[IO.File]::WriteAllText((Join-Path $installed 'VERSION'),'4.0.3')
$rejected=$false
try{Assert-InstalledPayload $package}catch{$rejected=$_.Exception.Message -eq 'Installed bytes differ: VERSION'}
if(!$rejected){throw 'Payload drift should still be detected.'}

$recipe=[IO.File]::ReadAllText((Join-Path $PSScriptRoot '../installer/windows.iss'))
$entries=@($recipe -split '\r?\n' | Where-Object {$_ -like '*Check: IsRetiredFile*'})
if($entries.Count -ne 15){throw 'Missing 4.0.4 retirement entry'}
foreach($entry in $entries){
  if($entry -cnotmatch '^Type: files; Name: "\{app\}\\([^"*?]+)"; Check: IsRetiredFile\(''\1'', ''[0-9a-f]{64}''\)$'){throw 'Every retired file must match its exact path and digest'}
  if($Matches[1] -notmatch '^(appearance\\|engine\\minecodex\\previews\\|scripts\\)' -or $Matches[1].Contains('..')){throw 'Unsafe retirement target'}
}

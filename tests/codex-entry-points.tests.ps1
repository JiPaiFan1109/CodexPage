$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
# Codex 26.1215.5372 registers a second entry point, Skydive, on the program file
# of Codex. Taking that for an unknown package made every start fail.
$root=Join-Path ([IO.Path]::GetTempPath()) ('codex-entry-'+[guid]::NewGuid().ToString('N'))
function Assert($Value,$Message){if(-not $Value){throw $Message}}
try{
  [void][IO.Directory]::CreateDirectory((Join-Path $root 'app'))
  [IO.File]::WriteAllText((Join-Path $root 'app/ChatGPT.exe'),'fixture')
  function Test-DreamSkinPathWithin {return $true}
  $package=[pscustomobject]@{Name='OpenAI.Codex';PackageFamilyName='OpenAI.Codex_2p2nqsd0c76g0';PackageFullName='OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0'
    Version=[version]'26.1215.5372.0';InstallLocation=$root;SignatureKind='Store';IsDevelopmentMode=$false;Status='Ok';Publisher='CN=50BDFD77-8903-4850-9FFE-6E8522F64D5B'}
  function New-Entry($Id,$Parameters,$Program='app/ChatGPT.exe'){[pscustomobject]@{Id=$Id;Executable=$Program;Parameters=$Parameters;EntryPoint='Windows.FullTrustApplication'}}
  function Resolve-Entry([object[]]$Applications){
    $manifest=[pscustomobject]@{Package=[pscustomobject]@{Identity=[pscustomobject]@{Name='OpenAI.Codex';Publisher=$package.Publisher};Applications=[pscustomobject]@{Application=$Applications}}}
    return ConvertTo-DreamSkinCodexInstall -Package $package -Manifest $manifest
  }
  $helper=New-Entry 'CodexCoreCommandRunner' $null 'app/resources/codex-command-runner.exe'
  $single=Resolve-Entry @((New-Entry 'App' $null),$helper)
  Assert ($single.ApplicationId -ceq 'App') 'One entry point must still be recognized'
  $both=Resolve-Entry @((New-Entry 'App' $null),(New-Entry 'Skydive' '--open-skydive'),$helper)
  Assert ($both.ApplicationId -ceq 'App' -and $both.AppUserModelId -ceq ($package.PackageFamilyName+'!App')) 'Codex is the entry point without a fixed argument'
  Assert ((Resolve-Entry @((New-Entry 'Skydive' '--open-skydive'),(New-Entry 'Main' ''))).ApplicationId -ceq 'Main') 'Neither the order nor the name may matter while one entry is unambiguous'
  Assert ((Resolve-Entry @((New-Entry 'Other' $null),(New-Entry 'App' $null))).ApplicationId -ceq 'App') 'Of several plain entries only the known one may be opened'
  Assert (!(Resolve-Entry @((New-Entry 'One' $null),(New-Entry 'Two' $null)))) 'An ambiguous package must not be guessed'
  Assert (!(Resolve-Entry @((New-Entry 'Skydive' '--open-skydive'),(New-Entry 'Mini' '--mini')))) 'A package without a plain entry must not be opened'
  Assert (!(Resolve-Entry @((New-Entry 'Skydive' '--open-skydive'),$helper))) 'A sole fixed-argument entry is not the main Codex application'
  Assert (!(Resolve-Entry @((New-Entry 'App' '--special-mode')))) 'The usual id does not make a fixed-argument entry safe to open'
  'PASS: one, two, fixed-only and ambiguous entry points of the Codex package'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

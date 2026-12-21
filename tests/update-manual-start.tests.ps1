$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('update-manual-start-'+[guid]::NewGuid().ToString('N'))
try{
  $stage=Join-Path $root 'stage';$null=[IO.Directory]::CreateDirectory($stage)
  # The installed manager exits without confirming that it opened.
  Add-Type -TypeDefinition 'class QuickExit { static int Main() { return 3; } }' -OutputAssembly (Join-Path $root 'CodexSkinManager.exe') -OutputType ConsoleApplication
  foreach($name in 'app-update.ps1','user-messages.ps1','user-messages.json'){Copy-Item -LiteralPath (Join-Path $repo ('scripts/'+$name)) $stage}
  [IO.File]::WriteAllText((Join-Path $stage 'update-progress.ps1'),"function Show-DynamicUpdateInstallProgress {[pscustomobject]@{Success=`$true;Message=''}}",[Text.UTF8Encoding]::new($true))
  # Instead of a modal message, record whether a manual start would find the update locks free.
  $probe=Join-Path $root 'probe.txt'
  $source=[IO.File]::ReadAllText((Join-Path $repo 'scripts/finish-update.ps1'))
  $show="[Windows.MessageBox]::Show(`$message,'CodexPage')|Out-Null"
  Assert ($source.Contains($show)) 'The manual start message moved'
  $check='$free=foreach($file in (Join-Path $InstallRoot ".update-session"),(Join-Path $PSScriptRoot ".lease")){try{[IO.File]::Open($file,"Open","ReadWrite","None").Dispose();"free"}catch{"busy"}};[IO.File]::WriteAllText("'+$probe+'",($free -join ",")+"|"+$message)'
  $finish=Join-Path $stage 'finish-update.ps1'
  [IO.File]::WriteAllText($finish,$source.Replace($show,$check),[Text.UTF8Encoding]::new($true))
  & powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File $finish -InstallRoot $root -Version '0.4.0' -ManagerProcessId 0
  Assert ($LASTEXITCODE -eq 0) 'The update helper failed after the message'
  Assert (Test-Path -LiteralPath $probe) 'The manual start message was not reached'
  $result=[IO.File]::ReadAllText($probe)
  Assert ($result -match '^free,free\|.*手动打开') "Following the advice would be refused: $result"
  'PASS the update releases its locks before asking for a manual start'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'update-manual-start-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

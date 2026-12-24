$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'scripts/user-messages.ps1')
function Assert($Value,$Message){if(-not $Value){throw $Message}}
# The real start script in a folder of its own. Its lock has another name, and it can
# neither find nor open a Codex, so the installed CodexPage is never involved.
$root=Join-Path ([IO.Path]::GetTempPath()) ('start-busy-'+[guid]::NewGuid().ToString('N'))
$scripts=Join-Path $root 'engine/scripts'
$name='Local\CodexPage.StartBusyTest.'+[guid]::NewGuid().ToString('N')
$held=$null;$gate=$null
try{
  $null=[IO.Directory]::CreateDirectory($scripts)
  Copy-Item (Join-Path $repo 'engine/scripts/*.ps1') $scripts
  $common=Join-Path $scripts 'common-windows.ps1'
  $text=[IO.File]::ReadAllText($common);$lock='"Local\CodexDynamicSkin.$sid.Operation"'
  Assert ($text.IndexOf($lock) -gt 0 -and $text.IndexOf($lock) -eq $text.LastIndexOf($lock)) 'The lock of the start script was not found'
  $text=$text.Replace($lock,"'$name'")+"`r`nfunction Get-DreamSkinCodexInstall {throw 'No Codex in this test'}`r`nfunction Start-DreamSkinCodex {throw 'No Codex in this test'}`r`n"
  [IO.File]::WriteAllText($common,$text,[Text.UTF8Encoding]::new($true))
  function Invoke-BusyStart{
    $token=[guid]::NewGuid().ToString('N')
    $null=& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File (Join-Path $scripts 'start-dream-skin.ps1') -ConnectionOnly -ResultToken $token -OperationLockTimeoutMilliseconds 300 2>&1
    $result=Read-DreamSkinStartResult -StateRoot $root -Token $token
    Assert ($result.outcome -eq 'failure') 'A blocked start reported success'
    return $result.category
  }
  $ErrorActionPreference='Continue'
  # The operation in progress may be writing this very theme, so its source is judged afterwards.
  $theme=Join-Path $root 'active-theme/theme.json';$null=[IO.Directory]::CreateDirectory((Split-Path $theme))
  [IO.File]::WriteAllText($theme,'{"schemaVersion":1,"image":"external-image","externalSource":{"kind":"Image","path":"C:\\gone\\picture.png","size":10}}')
  $held=[Threading.Mutex]::new($true,$name)
  $busy=Invoke-BusyStart
  $pausedWhileBusy=Test-Path -LiteralPath (Join-Path $root 'paused')
  $held.ReleaseMutex();$held.Dispose();$held=$null
  $gate=[IO.File]::Open((Join-Path $root '.update-gate'),'OpenOrCreate','ReadWrite','None')
  $updating=Invoke-BusyStart
  $gate.Dispose();$gate=$null
  $other=Invoke-BusyStart
  $ErrorActionPreference='Stop'
  Assert (!$pausedWhileBusy) 'The wallpaper was paused while another operation was still changing it'
  Assert (Test-Path -LiteralPath (Join-Path $root 'paused')) 'A missing source did not pause the wallpaper'
  foreach($case in @($busy,'operation-busy','A20'),@($updating,'update-busy','A03'),@($other,'internal-start-failure','A17')){
    $shown=(Get-DynamicUserFailure ([Exception]::new('应用失败：'+$case[0])) Open).Code
    Assert ($case[0] -ceq $case[1] -and $shown -ceq $case[2]) "Expected $($case[1]) and $($case[2]), got $($case[0]) and $shown"
  }
  # Codex was updated while the older one is still open. Only closing it helps, so the message has to say how.
  $tokens=$null;$errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
  $older=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.ThrowStatementAst] -and $n.Extent.Text -match 'The saved Codex |Multiple registered Codex'},$true))
  Assert ($older.Count -eq 3) 'The checks for an older Codex that is still open were not found'
  foreach($statement in $older){
    $category=try{& ([scriptblock]::Create($statement.Extent.Text))}catch{Get-DreamSkinStartFailureCategory $_.Exception}
    $shown=(Get-DynamicUserFailure ([Exception]::new('应用失败：'+$category)) Open).Code
    Assert ($shown -ceq 'B10') "An older Codex that is still open leads to $shown ($category)"
  }
  'PASS a start that meets another operation, an update or an older Codex says so, other failures keep their message'
}finally{
  if($gate){$gate.Dispose()};if($held){$held.Dispose()}
  if(Test-Path -LiteralPath $root){Remove-Item -LiteralPath $root -Recurse -Force}
}

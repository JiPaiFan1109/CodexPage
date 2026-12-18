$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
if($errors){throw 'Startup parse failed'}
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-cancel-'+[guid]::NewGuid().ToString('N'))
try{
  New-Item $root -ItemType Directory|Out-Null
  function Get-DreamSkinText {param($Key,$Language);return $Key}
  foreach($condition in @('$coexistenceAction -ceq ''cancel''','-not $restartAuthorized')){
    $branch=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq $condition -and $n.Extent.Text -match '\bexit\s+0'},$true))
    if($branch.Count -ne 1){throw "Expected one cancellation branch: $condition"}
    $StateRoot=$root;$ResultToken=[guid]::NewGuid().ToString('N');$coexistenceAction='cancel';$restartAuthorized=$false;$language='en'
    # Run only the actual cancellation branch; return in place of process exit keeps assertions alive.
    & ([scriptblock]::Create($branch[0].Extent.Text.Replace('exit 0','return')))
    $result=Read-DreamSkinStartResult -StateRoot $root -Token $ResultToken
    if($result.outcome -ne 'failure' -or $result.category -ne 'cancelled'){throw 'Cancellation must return a bounded cancelled result'}
  }
  # Windows PowerShell 5.1 unwraps a single CIM row, whose .Count is null.
  # Run the real detection, selection and restart decision without starting an app.
  function Get-DreamSkinCodexProcesses {param($Codex);$script:liveRows}
  function Stop-DreamSkinCodex {throw 'Unexpected close'}
  function Confirm-DreamSkinRestart {param($Message);$script:asked++;return $false}
  function Read-TestAssignment($Name,$Fragment) {
    $match=@($ast.FindAll({param($n)
      $n -is [Management.Automation.Language.AssignmentStatementAst] -and
        $n.Left.Extent.Text -eq ('$'+$Name) -and $n.Right.Extent.Text.Contains($Fragment)
    },$true))
    if($match.Count -ne 1){throw "Unexpected process selection: $Name"}
    [scriptblock]::Create($match[0].Extent.Text)
  }
  $selectCurrent=Read-TestAssignment currentProcesses 'Get-DreamSkinCodexProcesses'
  $selectSaved=Read-TestAssignment savedProcesses 'Get-DreamSkinCodexProcesses'
  $selectActive=Read-TestAssignment codexProcesses 'codexToStop'
  $checkOther=Read-TestAssignment unverifiedSavedRunning 'Get-DreamSkinCodexProcesses'
  $decision=$ast.Find({param($n)
    $n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -like '-not $debugReady -and $codexProcesses.Count*'
  },$true)
  $restartCheck=[scriptblock]::Create($decision.Extent.Text.Replace('exit 0','return'))
  $currentCodex=@{Executable=(Join-Path $root 'current.exe')}
  $savedPathCandidate=$savedCodex=@{Executable=(Join-Path $root 'prior.exe')}
  $debugReady=$false;$attachExisting=$false;$PromptRestart=$true;$RestartExisting=$false
  $Port=9345
  $asked=0
  foreach($codexToStop in @($currentCodex,$savedCodex)){
    foreach($count in 0,1,2){
      $script:liveRows=@(for($i=0;$i -lt $count;$i++){[pscustomobject]@{ProcessId=90+$i;ParentProcessId=1}})
      . $selectCurrent
      . $selectSaved
      . $selectActive
      . $checkOther
      if($currentProcesses.Count -ne $count -or $savedProcesses.Count -ne $count -or
         $codexProcesses.Count -ne $count -or $unverifiedSavedRunning -ne ($count -gt 0)){throw "Wrong process count for $count"}
      foreach($AutomaticConnection in @($true,$false)){
        $ResultToken=[guid]::NewGuid().ToString('N')
        $before=$asked
        & $restartCheck
        if(!$count){if($asked -ne $before){throw 'Spurious restart prompt'};continue}
        $result=Read-DreamSkinStartResult -StateRoot $root -Token $ResultToken
        $expected=if($AutomaticConnection){'restart-required'}else{'cancelled'}
        if($result.category -ne $expected -or $result.appearanceRecovery -ne 'retained' -or
           ($asked-$before) -ne [int](!$AutomaticConnection)){throw 'Wrong automatic/manual restart decision'}
      }
    }
  }
  'PASS zero, one and two current/older processes preserve automatic and manual restart decisions.'
  'PASS both real startup cancellation branches emit cancelled results'
}finally{if(Test-Path $root){Remove-Item -LiteralPath $root -Recurse -Force}}

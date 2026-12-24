$ErrorActionPreference='Stop'
# Recording which methods a start needs lets Windows prepare them on another processor core next
# time. It is an optional speed-up: it has to begin before the window code loads, must never stop
# the manager from opening, and its file has to go when CodexPage is removed.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
$errors=$null
$script=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'scripts/manage-background.ps1'),[ref]$null,[ref]$errors)
Assert (!$errors.Count) 'The start script does not parse'
$calls=@($script.FindAll({param($node) $node -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $node.Member.Value -eq 'StartProfile'},$true))
Assert ($calls.Count -eq 1) 'The start is not recorded exactly once'
$first=@($script.FindAll({param($node) $node -is [Management.Automation.Language.CommandAst] -and $node.InvocationOperator -eq 'Dot'},$true))|Sort-Object {$_.Extent.StartOffset}|Select-Object -First 1
Assert ($calls[0].Extent.StartOffset -lt $first.Extent.StartOffset) 'Recording begins after the modules were loaded'
$block=$calls[0];while($block -and $block -isnot [Management.Automation.Language.IfStatementAst]){$block=$block.Parent}
Assert $block 'Recording is not limited to the manager window'

# Run the real statement, for the window and for the command line, with a runtime that refuses it.
$calls=0
$text=$block.Extent.Text.Replace('[Runtime.ProfileOptimization]::StartProfile','Start-Refused ')
function Start-Refused {param($Name)$script:started+=@($Name);throw 'not supported here'}
function Invoke-Statement {param([ValidateSet('Gui','Image')]$Set)
  $runner=[scriptblock]::Create("[CmdletBinding(DefaultParameterSetName='Gui')]param([Parameter(ParameterSetName='Image',Mandatory)][string]`$ImagePath)`n"+$text)
  if($Set -eq 'Gui'){& $runner}else{& $runner -ImagePath 'a.png'}
}
$script:started=@();Invoke-Statement Image;Assert (!$script:started.Count) 'A command-line import replaced the recording of the window'
Invoke-Statement Gui;Assert ($script:started.Count -eq 1) 'The window start was not recorded'

. (Join-Path $repo 'scripts/uninstall-app.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-profile-'+[guid]::NewGuid().ToString('N'))
try{
  $folder=Join-Path $root 'Microsoft/Windows/PowerShell';$null=[IO.Directory]::CreateDirectory($folder)
  $own=Join-Path $folder $script:started[0];$other=Join-Path $folder 'StartupProfileData-NonInteractive'
  foreach($file in $own,$other){[IO.File]::WriteAllText($file,'profile')}
  Remove-DynamicStartupProfile $root
  Assert (![IO.File]::Exists($own) -and [IO.File]::Exists($other)) 'Uninstalling left the recording or removed a file of PowerShell'
  Remove-DynamicStartupProfile $root;Remove-DynamicStartupProfile (Join-Path $root 'missing')
  'PASS recorded window start, harmless refusal, removal with the application'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-profile-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

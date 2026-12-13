$ErrorActionPreference='Stop'
Add-Type -AssemblyName WindowsBase
$scriptPath=Join-Path $PSScriptRoot '../prototypes/minecodex-host/run-probe.ps1'
if(!(Test-Path -LiteralPath $scriptPath -PathType Leaf)){throw 'MineCodex editor source is unavailable.'}
$editor=[Management.Automation.Language.Parser]::ParseFile($scriptPath,[ref]$null,[ref]$null)
$placement=$editor.Find({
  param($node)
  $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-EditorPlacement'
},$true)
if(!$placement){throw 'MineCodex editor placement function is unavailable.'}
. ([scriptblock]::Create($placement.Extent.Text))

$cases=@(
  @{name='small';work=[Windows.Rect]::new(0,0,1280,680);width=1280;height=680},
  @{name='150 percent work area in DIPs';work=[Windows.Rect]::new(0,0,1707,1067);width=1440;height=840},
  @{name='negative origin and below minimum';work=[Windows.Rect]::new(-1024,-30,1024,600);width=1024;height=600},
  @{name='offset monitor work area';work=[Windows.Rect]::new(1920,40,1600,900);width=1440;height=840}
)
foreach($case in $cases){
  $area=$case.work
  $result=Get-EditorPlacement $area
  if($result.Width -ne $case.width -or $result.Height -ne $case.height -or
    $result.MinWidth -gt $result.Width -or $result.MinHeight -gt $result.Height){throw "Unexpected editor size for $($case.name)."}
  if($result.Left -ne ($area.Left+($area.Width-$result.Width)/2) -or
    $result.Top -ne ($area.Top+($area.Height-$result.Height)/2)){throw "Editor did not center in $($case.name)."}
}
'PASS editor sizing and centering within four supplied work areas'

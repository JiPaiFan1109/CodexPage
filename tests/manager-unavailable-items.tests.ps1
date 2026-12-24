param([string]$NodeRuntimePath)
$ErrorActionPreference='Stop'
# An item that cannot be opened must say why, and a damaged work must not stay in the list forever.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-unavailable-'+[guid]::NewGuid().ToString('N'));$works=Join-Path $root 'minecodex/works';$null=[IO.Directory]::CreateDirectory($works)
$node=if($NodeRuntimePath){(Resolve-Path -LiteralPath $NodeRuntimePath).Path}else{(Get-Command node.exe -ErrorAction Stop).Source}
$window=$held=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $damaged='d'*32;$busy='b'*32;$content='{"revision":3,"work":{"me'
  [IO.File]::WriteAllText((Join-Path $works ($damaged+'.json')),$content)
  [IO.File]::WriteAllText((Join-Path $works ($busy+'.json')),'{}')
  # Another program holds this one, so the reader cannot tell whether it is fine.
  $held=[IO.File]::Open((Join-Path $works ($busy+'.json')),'Open','ReadWrite','None')
  $workspace=Initialize-MineCodexWorkspace -Window $window -StateRoot $root -NodeRuntime $node -SdkDirectory $root
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;InstallRoot=$repo;Items=@();Filter='All';Source='Mine';Section='Creations';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$null;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$true};Workspace=$workspace}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $c.DeleteButton.Add_Click({Request-DynamicStudioDelete})
  Import-DynamicWorkCatalog ('work:'+$damaged)
  $held.Dispose();$held=$null
  Assert ($ui.Selected.Error -eq 'validation-failed' -and @($ui.WorkItems|Where-Object Error -eq 'io-failed').Count -eq 1) 'The fixture works were not listed as expected'

  function Open-Selected {$c.ToastMessage.Text='';Open-DynamicStudioSelection;return $c.ToastMessage.Text}
  Assert ((Open-Selected) -match '损坏.*更新') 'A damaged work gave no reason'
  Assert ($c.DeleteButton.IsEnabled -and $c.DeleteButton.ToolTip -eq '从库中删除') 'A damaged work cannot be removed'
  Update-DynamicManagerList ('work:'+$busy)
  Assert ((Open-Selected) -match '暂时无法读取.*F5') 'An occupied work gave no reason'
  Assert (!$c.DeleteButton.IsEnabled -and $c.DeleteButton.ToolTip -match '暂时无法读取') 'An occupied work may be deleted or blames the current wallpaper'
  # The work in use stays protected even when its file is damaged.
  Update-DynamicManagerList ('work:'+$damaged)
  $ui.ActiveWork=$damaged;Update-DynamicManagerButtons
  Assert (!$c.DeleteButton.IsEnabled -and $c.DeleteButton.ToolTip -match '取消应用作品') 'The damaged work in use may be removed'
  $ui.ActiveWork=$null;Update-DynamicManagerButtons

  # Removing asks first, takes it off the list and keeps its content.
  Request-DynamicStudioDelete
  Assert ($c.ConfirmationOverlay.Visibility -eq 'Visible' -and $c.ConfirmationMessage.Text -match '保留' -and $c.ConfirmationMessage.Text -notmatch '无法恢复') 'The prompt describes a permanent deletion'
  Complete-DynamicManagerConfirmation $true
  Assert (!@($ui.WorkItems|Where-Object Id -eq ('work:'+$damaged)).Count -and $c.ToastMessage.Text -match '保留') ('The damaged work stayed listed: '+$c.ToastMessage.Text)
  $kept=@(Get-ChildItem -LiteralPath $works -Filter ($damaged+'*'))
  Assert ($kept.Count -eq 1 -and [IO.File]::ReadAllText($kept[0].FullName) -ceq $content) 'The content of the damaged work was lost'

  # Online items explain the missing step for a double-click and on the delete button.
  Set-DynamicStudioLocation Themes
  $online=@($ui.WorkItems|Where-Object IsCloud)[0];Update-DynamicManagerList $online.Id
  Assert ((Open-Selected) -match '还没有下载' -and $c.PreviewOverlay.Visibility -ne 'Visible') 'An online item gave no reason'
  Assert (!$c.DeleteButton.IsEnabled -and $c.DeleteButton.ToolTip -match '下载') ('Wrong reason on the delete button: '+$c.DeleteButton.ToolTip)
  $ui.CloudProgress=@{$online.Id=10};Assert ((Open-Selected) -match '正在下载') 'A running download was called missing'
  'PASS reasons for online, damaged and occupied items, removing a damaged work without losing its file'
}finally{
  if($held){$held.Dispose()}
  if($ui){foreach($name in 'ToastTimer','ProgressDismiss','DropTimer','SearchTimer'){if($ui.$name){$ui.$name.Stop()}}}
  if($window){$window.Close()}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-unavailable-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

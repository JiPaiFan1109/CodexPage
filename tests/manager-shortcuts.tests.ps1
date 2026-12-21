$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=40){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'scripts/update-ui.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-keys-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($root)
$window=$null
try{
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000;$window.Width=1200;$window.Height=700
  $thumb=Join-Path $repo 'engine/assets/demo-background.png'
  $items=@(0..19|ForEach-Object{[pscustomobject]@{Id=('{0:x32}' -f ($_+1));Name="壁纸$_";Kind='Image';Sources=@('Local');IsAvailable=$true;Size=1000;PreviewLevel=50;ThumbnailPath=$thumb;MediaPath=$thumb;ImportedAtUtc=[datetime]::UtcNow.AddDays(-$_)}})
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;InstallRoot=$repo;ModuleRoot=(Join-Path $repo 'scripts');Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$items[0].Id;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$false}}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $window.Show();Update-DynamicManagerList $items[2].Id;Pump
  $script:calls=@()
  function Start-DynamicManagerWork {param([string]$Operation,[string]$Argument,[string]$Name,[string[]]$Files)$script:calls+="$Operation $Argument $Name".Trim()}
  function Show-DynamicWallpaperRename {$script:calls+='rename '+$ui.Selected.Name}
  function Invoke-DynamicManagerPaste {$script:calls+='paste';return $true}
  function Invoke-DynamicWorkAction {param($Action)$script:calls+="work $Action"}

  # Keys that change an item act only while the keyboard is in the gallery.
  Assert (Invoke-DynamicStudioShortcut 'F2' 'None' $false $true) 'F2 was ignored'
  Assert ($script:calls -join ',' -eq 'rename 壁纸2') ('F2: '+($script:calls -join ','));$script:calls=@()
  foreach($case in @('F2','None',$false,$false),@('Delete','None',$false,$false),@('Delete','None',$true,$true),@('Delete','Shift',$false,$true),@('V','Control',$true,$false),@('V','None',$false,$true)){
    Assert (!(Invoke-DynamicStudioShortcut @case) -and !$script:calls.Count -and !$c.ConfirmationOverlay.IsVisible) ("Unexpected shortcut: "+($case -join ' '))
  }
  # Deleting always asks first, and never offers the wallpaper in use.
  Assert (Invoke-DynamicStudioShortcut 'Delete' 'None' $false $true) 'Delete was ignored'
  Assert ($c.ConfirmationOverlay.IsVisible -and $c.ConfirmationTitle.Text -match '壁纸2' -and !$script:calls.Count) 'Delete did not ask first'
  Complete-DynamicManagerConfirmation $true
  Assert ($script:calls -join ',' -eq ('Delete '+$items[2].Id)) ('Delete: '+($script:calls -join ','));$script:calls=@()
  Update-DynamicManagerList $items[0].Id
  Assert (Invoke-DynamicStudioShortcut 'Delete' 'None' $false $true) 'The key should still be handled'
  Assert (!$c.ConfirmationOverlay.IsVisible -and !$script:calls.Count) 'The wallpaper in use was offered for deletion'
  Assert ((Invoke-DynamicStudioShortcut 'V' 'Control' $false $false) -and ($script:calls -join ',') -eq 'paste') 'Ctrl+V did not import';$script:calls=@()
  Assert ((Invoke-DynamicStudioShortcut 'F5' 'None' $true $false) -and ($script:calls -join ',') -eq 'LibrarySync' -and $ui.ManualSync) 'F5 did not reload the library';$script:calls=@()
  $ui.Section='Creations';Assert ((Invoke-DynamicStudioShortcut 'F5' 'None' $false $true) -and ($script:calls -join ',') -eq 'work Refresh') 'F5 did not reload the works';$ui.Section='Themes'
  Assert (Invoke-DynamicStudioShortcut 'F' 'Control' $false $false) 'Ctrl+F was ignored'

  # New cards replace the old ones. The selected card takes over the keyboard.
  function Get-Focused {[Windows.Input.FocusManager]::GetFocusedElement($window)}
  Update-DynamicManagerList $items[7].Id;Set-DynamicListFocus
  Assert ((Get-Focused).Content.Id -eq $items[7].Id) 'The selected card did not take the focus'
  Move-DynamicStudioSelection 1;Set-DynamicListFocus
  Assert ($ui.PageIndex -eq 1 -and $ui.Selected.Id -eq $items[8].Id -and (Get-Focused).Content.Id -eq $items[8].Id) 'The focus was lost on the next page'
  $c.WallpaperList.IsEnabled=$false;$before=Get-Focused;Set-DynamicListFocus
  Assert ((Get-Focused) -eq $before) 'A disabled gallery took the focus'
  $c.WallpaperList.IsEnabled=$true

  # A name that can be typed can also be saved.
  $dialog=New-DynamicRenameWindow -Name 'x'
  try{Assert ($dialog.Tag.MaxLength -eq 120 -and (Assert-DynamicWallpaperName ('名'*120)).Length -eq 120) 'The rename box accepts names that cannot be saved'}finally{$dialog.Close()}
  Assert ($c.RenameButton.InputGestureText -eq 'F2' -and $c.DeleteButton.InputGestureText -eq 'Delete') 'The menu does not show the shortcuts'
  'PASS shortcuts in and outside the gallery, confirmation before deletion, keyboard focus across pages and name length'
}finally{
  if($window){$window.Close()}
  foreach($name in 'ToastTimer','ProgressDismiss','DropTimer'){if($ui.$name){$ui.$name.Stop()}}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-keys-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

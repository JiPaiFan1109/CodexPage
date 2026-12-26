# The manager itself runs in ShowDialog until the editor hides it. Only child dialogs should pause the source timer.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
Add-Type -AssemblyName WindowsBase
$binding=${function:Show-DynamicSkinManager}.Ast.Find({param($n)
  $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Expression.Extent.Text -eq '$sourceTimer' -and $n.Member.Value -eq 'Add_Tick'
},$true)
$tick=$binding.Arguments[0].ScriptBlock.GetScriptBlock()
$root=Join-Path ([IO.Path]::GetTempPath()) ('dialog-timer-'+[guid]::NewGuid().ToString('N'))
$ui=$script:SkinManager=@{StateRoot=$root;Window='owner';Workspace=@{State=@{}};Controls=@{};PrepareOnly=$true
  Items=@(@{External=$true;MediaPath=(Join-Path $root 'missing.jpg')})
  Selected=@{Name='old';IsAvailable=$true;Work=@{Id='item'}}}
function Test-DynamicManagerDraftSaved {$true}
function Start-DynamicManagerWork {param($Operation);$script:started+=$Operation}
function Start-DynamicManagerImport {$script:started+='Import'}
function Resolve-DreamSkinCodexManualSelection {throw 'Unexpected Codex selection'}
function Show-DynamicManagerFailure {throw 'Unexpected dialog failure'}
function Show-DynamicManagerProgress {throw 'An operation started despite the change while the dialog was open'}
function Show-DynamicManagerToast {param($Message,$Kind);$script:notice=$Message}
function New-DynamicWorkDialog {$dialog}
function New-DynamicRenameWindow {$dialog}
function New-Object($TypeName){
  if($TypeName -ne 'Microsoft.Win32.OpenFileDialog'){throw "Unexpected object $TypeName"}
  $dialog
}
$dialog=[pscustomobject]@{Tag=@{Text='confirmed'};Title='';Filter='';Multiselect=$false;FileNames=@('file')
  CheckFileExists=$false;DereferenceLinks=$true;InitialDirectory='';FileName='file'}
$dialog|Add-Member ScriptMethod ShowDialog {
  param($Owner)
  if(($action -in 'Files','Locate') -ne ($Owner -eq 'owner')){throw 'Wrong dialog owner'}
  & $tick
  if($change -eq 'throw'){throw 'dialog failed'}
  if($change -eq 'cancel'){return $false}
  $ui[$change]=$true
  $ui.PendingOperation='LibrarySync'
  return $true
}
# Exercise the same timer inside and outside the main window's modal loop without opening native UI.
foreach($modal in $true,$false){
  if($modal){[Windows.Interop.ComponentDispatcher]::PushModal()}
  try{
    foreach($action in 'Adopt','Rename','Wallpaper','Files','Locate'){
      foreach($change in 'cancel','Busy','UpdateClosing','throw'){
        $ui.Busy=$ui.UpdateClosing=$false
        $script:notice=$script:started=$ui.PendingOperation=''
        try{
          switch($action){
            'Files' {Show-DynamicStudioImport Image}
            'Locate' {Select-DynamicCodexFile}
            'Wallpaper' {Show-DynamicWallpaperRename}
            default {Invoke-DynamicWorkAction $action}
          }
          if($change -eq 'throw'){throw 'Dialog exception was swallowed'}
        }catch{if($change -ne 'throw' -or $_.Exception.Message -notmatch 'dialog failed'){throw}}
        if($script:started){throw "$action/$change started $script:started during the dialog"}
        if($change -in 'Busy','UpdateClosing'){
          if(!$ui[$change] -or $ui.PendingOperation -ne 'LibrarySync' -or $script:notice -cne '正在处理上一项操作，请稍后再试一次。'){throw "$action ignored $change"}
        }elseif($script:notice){throw 'Cancellation or error showed a busy message'}
        $ui.Busy=$ui.UpdateClosing=$false
        if(!(Test-DynamicDialogReady)){throw 'A ready manager refused new input'}
        & $tick
        if($script:started -cne 'LibrarySync'){throw "$action/$change left the timer paused (modal=$modal)"}
      }
    }
  }finally{if($modal){[Windows.Interop.ComponentDispatcher]::PopModal()}}
}
'PASS child dialogs pause the source timer and recheck busy and closing before accepting input'

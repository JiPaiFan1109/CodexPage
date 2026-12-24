# Host interaction stays on the WPF dispatcher. The packaged host runs the actual
# file and network operations in a private Node process with a framed reply.
function Import-DynamicWorkCatalog {
  param([string]$SelectedId,[switch]$SkipView)
  $ui=$script:SkinManager
  if(!$ui.Workspace){return}
  try{
    $rows=@(& $ui.Workspace.ListWorks)
    $ui.WorkItems=@(ConvertTo-DynamicWorkItems $rows $ui.StateRoot $ui.InstallRoot)
    $ui.ActiveWork=Get-MineCodexActiveWorkId $ui.StateRoot
    $ui.WorkError=$false
  }catch{
    # A transient read error must neither clear the active pointer nor discard a good list.
    $ui.WorkError=$true
    $ui.Workspace.State.lastError='暂时无法读取作品，请稍后重试。'
    Show-DynamicManagerToast $ui.Workspace.State.lastError Error
  }
  if(!$SkipView){Update-DynamicManagerList $SelectedId}
}

function New-DynamicWorkDialog {
  param([string]$Action,$Item,[string]$Prefill)
  $ui=$script:SkinManager
  $name=if($Action -eq 'Rename'){$Item.Name}else{$Prefill}
  $dialog=New-DynamicRenameWindow -Owner $ui.Window -Name $name
  $dialog.Title=if($Action -eq 'Rename'){'重命名作品'}else{'导入 CodexPage 码'}
  $dialog.Content.Children[0].Text=$dialog.Title
  $dialog.Content.Children[1].Content=if($Action -eq 'Rename'){'作品名称'}else{'CodexPage 码'}
  if($Action -eq 'Adopt'){$dialog.Content.Children[3].Children[1].Content='导入作品';$dialog.Tag.MaxLength=65536}
  else{$dialog.Tag.MaxLength=60}
  return $dialog
}

function Get-DynamicWorkDialogInput {
  param([string]$Action,$Item,[string]$Prefill)
  $dialog=New-DynamicWorkDialog $Action $Item $Prefill
  if($dialog.ShowDialog() -eq $true){return $dialog.Tag.Text.Trim()}
}

function Invoke-DynamicWorkAction {
  param([ValidateSet('New','Edit','Adopt','Rename','Delete','Download','Share','Refresh','Copy')][string]$Action,
        $Item,[string]$InputText,[string]$Prefill)
  $ui=$script:SkinManager
  $hostView=$ui.Workspace
  if($ui.Busy -or $ui.UpdateClosing -or !$hostView -or !(Test-DynamicManagerDraftSaved)){return}
  if(!$Item){$Item=$ui.Selected}
  if($Action -eq 'Download' -and (!$Item.IsCloud -or !$Item.PresetKey)){return}
  if($Action -in 'Edit','Rename','Delete','Share' -and !$Item.Work){return}
  if($Action -in 'Edit','Rename','Share' -and !$Item.IsAvailable){return}
  if($Action -eq 'Delete' -and !$Item.IsAvailable -and $Item.Error -ne 'validation-failed'){return}
  if($Action -eq 'Copy' -and !$Item.IsAvailable){return}
  if($Action -eq 'Delete' -and $Item.Work.Id -eq (Get-MineCodexActiveWorkId $ui.StateRoot)){
    Show-DynamicManagerToast '请先在管理与更新中取消应用这件作品。' Info
    return
  }
  Close-DynamicStudioMenus
  if($Action -in 'Adopt','Rename' -and !$InputText){
    $InputText=Get-DynamicWorkDialogInput $Action $Item $Prefill
    if(!$InputText){return}
  }
  $c=$ui.Controls
  $card=$c.WallpaperList.SelectedItem
  $ui.Busy=$true
  $ui.PendingOperation='Studio'+$Action
  $caption=switch($Action){
    'Adopt'{'正在导入作品…'}
    'Share'{'正在读取分享信息…'}
    'Download'{'正在下载主题…'}
    'Edit'{'正在打开编辑器…'}
    'Delete'{'正在删除作品…'}
    'Rename'{'正在保存名称…'}
    'Refresh'{'正在读取作品…'}
    default{'正在新建作品…'}
  }
  Show-DynamicManagerProgress $caption
  $hostView.State.lastError=$null
  $focusId=$Item.Id
  $workId=$Item.Work.Id
  $failure=$message=$applyWorkId=$null
  $reopen=$runtime=$cancelled=$false
  $refresh=$false
  try{
    Update-DynamicManagerButtons
    # At this point the selection and the requested action have passed validation.
    # Tasks with byte counts report those directly, starting at zero.
    if($Action -notin 'Download','Adopt'){Set-DynamicManagerProgress 10}
    $progress={
      param($report)
      if([double]$report.done -ge [double]$report.total){
        if($report.stage -eq 'upload'){Set-DynamicWorkConfirming;return}
        Complete-DynamicWorkTransfer
      }
      if([double]$report.total -le 0){return}
      $pct=[Math]::Min(100,[Math]::Floor(100.0*[double]$report.done/[double]$report.total))
      $c.WorkProgress.Value=[Math]::Max([int]$c.WorkProgress.Value,[Math]::Min(99,[int]$pct))
      if($ui.WorkTransfer.Cancel -and $ui.WorkTransfer.CanCancel){return}
      $c.StatusText.Text=if($pct -ge 100){'正在校验…'}elseif($report.stage -eq 'upload'){'正在上传素材…'}else{'正在下载素材…'}
    }.GetNewClosure()
    # A download that has just received its last byte finishes normally.
    $shouldStop={
      # Closing the window leaves no place for a notice, so a longer wait tells beforehand what that means.
      if(!$ui.WorkTransfer.Cancel -and $ui.WorkTransfer.Confirming.ElapsedMilliseconds -ge 3000){
        $c.StatusText.Text="正在等待云端确认…`n现在停止或关窗，分享可能仍会生成，但不会复制 CodexPage 码。"
      }
      $ui.WorkTransfer.Cancel -and $ui.WorkTransfer.CanCancel
    }.GetNewClosure()
    switch($Action){
      'Download'{
        $card.DownloadVisibility='Collapsed'
        Show-DynamicWorkTransfer '取消下载'
        $result=& $hostView.DownloadTheme $Item.PresetKey $progress $shouldStop
        $focusId='work:'+$result.Id
        $message='主题已下载，可直接应用或在「我的创作」中编辑。'
        $refresh=$true
      }
      'Adopt'{
        if((Test-Path function:Test-MineCodexCloudCode) -and !(Test-MineCodexCloudCode $InputText)){Set-DynamicManagerProgress 20}
        else{Show-DynamicWorkTransfer '取消导入'}
        $work=& $hostView.AdoptWork $InputText $progress $shouldStop
        $focusId='work:'+$work.Id
        Reset-DynamicStudioLocation Creations
        $refresh=$true
        $message='已导入到「我的创作」。'
        if($work.todoAdjusted){$message+=' 已调整待办层以避开输入框，最多保留一张清单，移除关键帧并限制缩放和透明度。'}
      }
      'Share'{
        $info=& $hostView.ShareInfo $Item.Work
        Close-DynamicManagerProgress $false
        $choice=Show-MineCodexShareDialog -Owner $ui.Window -Name $Item.Name -Info $info
        # Leave the switch so cancellation also drains queued notices and handoff.
        if(!$choice){$cancelled=$true;break}
        Show-DynamicManagerProgress '正在生成分享码…'
        $refresh=$true
        Show-DynamicWorkTransfer '取消上传'
        $result=& $hostView.ShareWork $Item.Work $choice $progress $shouldStop
        # The code can arrive right after the user stopped waiting for it. The clipboard is not touched then.
        if($ui.WorkTransfer.Cancel){throw [OperationCanceledException]::new('已取消。')}
        Complete-DynamicWorkTransfer
        Set-MineCodexClipboardText ([string]$result.code)
        $message='CodexPage 码已复制。对方可从「导入」菜单导入作品。'
      }
      'Rename'{
        $null=& $hostView.RenameWork $Item.Work $InputText
        $refresh=$true
        $message='已保存新名称。'
      }
      'Delete'{
        $null=& $hostView.DeleteWork $Item.Work
        if($ui.Favorites.ContainsKey($Item.Id)){
          try{$ui.Favorites=Set-DynamicStudioFavorite $ui.StateRoot $Item.Id $false}catch{}
        }
        $refresh=$true
        $focusId=$null
        $message=if($Item.Error){'已从列表移除，原文件仍保留在本机。'}else{'已删除作品。'}
      }
      'Refresh'{$refresh=$true}
      default{
        if($Action -ne 'Edit'){
          $new=if($Action -eq 'Copy'){& $hostView.CopyWork $Item}else{& $hostView.CreateWork}
          $workId=$new.Id
          $focusId='work:'+$workId
          Reset-DynamicStudioLocation Creations
        }
        $refresh=$true
        $reopen=$true
        Set-DynamicManagerProgress 20 '正在打开编辑器…'
        $opened=& $hostView.OpenEditor $workId
        if($opened.ApplyWorkId -is [string] -and $opened.ApplyWorkId -cmatch '\A[a-f0-9]{32}\z'){
          $applyWorkId=$opened.ApplyWorkId
          $focusId='work:'+$applyWorkId
        }
        $reopen=$false
        Show-DynamicManagerProgress '正在读取作品…'
      }
    }
  }catch{
    $why=$_.Exception
    $runtime=[bool]$why.Data['MineCodexRuntime']
    $cancelled=$why -is [OperationCanceledException] -and $ui.WorkTransfer.Cancel
    # Read the works again even so: the last step can have finished in the same moment.
    if($cancelled){
      $refresh=$true
      $message=switch($Action){
        'Download'{'已取消下载。'}
        'Adopt'{'已取消导入。'}
        default{
          if($ui.WorkTransfer.Confirming){'已停止等待。分享可能已经生成，但没有复制 CodexPage 码。需要时请重新生成。'}
          else{'已取消上传，没有生成 CodexPage 码。'}
        }
      }
    }else{$failure=if($runtime -or $why.Message -like '编辑器*'){$why.Message}
      elseif($reopen){'暂时无法打开编辑器，作品已保留，请重试。'}
      elseif($why.Data['MineCodexErrorCode'] -eq 'disk-full'){'磁盘空间不足，请释放空间后重试。'}
      elseif($why.Data['MineCodexErrorCode'] -eq 'media-too-large'){'素材超过 128 MiB，请缩小文件后重试。'}
      elseif($Action -eq 'Copy'){'无法用这项内容新建作品。请检查文件是否可用和格式是否受支持。'}
      elseif($why.Data['MineCodexUserMessage']){$why.Message}
      elseif($Action -eq 'Download'){'主题下载未完成，请稍后重试。'}
      else{'操作未完成，请按 F5 刷新后重试。'}}
    $hostView.State.lastError=$failure
  }finally{
    $transfer=$ui.WorkTransfer
    $ui.WorkTransfer=$null
    if($Action -eq 'Download'){
      if(!$refresh){$card.DownloadVisibility='Visible'}
    }
    try{
      if($refresh -and !$transfer.Close){
        Set-DynamicManagerProgress 80 '正在读取作品…'
        Import-DynamicWorkCatalog $focusId
      }
    }finally{
      $success=(!$failure -and !$cancelled -and !$ui.WorkError)
      if($success){$c.StatusText.Text='已完成'}
      Close-DynamicManagerProgress $success
      $ui.Busy=$false;$ui.PendingOperation=$null;Update-DynamicManagerButtons
    }
  }
  if($transfer.Close){$ui.Window.Close();return}
  if($failure){
    if($runtime){
      Show-DynamicManagerConfirmation -Title '需要 WebView2' -Message $failure -AcceptText '打开官方下载页' -Action {Start-Process 'https://developer.microsoft.com/microsoft-edge/webview2/'}
    }elseif($reopen){
      $target=@($ui.WorkItems|Where-Object Id -eq $focusId|Select-Object -First 1)[0]
      Show-DynamicManagerConfirmation -Title '未能打开作品' -Message $failure -AcceptText '重试' -Action {Invoke-DynamicWorkAction Edit $target}.GetNewClosure()
    }else{Show-DynamicManagerToast $failure Error}
  }elseif($applyWorkId){
    if($ui.PrepareOnly){Show-DynamicManagerToast '预览模式下不会更换 Codex 的背景。' Info}
    else{Start-DynamicManagerWork ApplyWork $applyWorkId}
  }elseif($message -and !$ui.WorkError){Show-DynamicManagerToast $message $(if($cancelled){'Info'}else{'Success'})}
  Invoke-DynamicManagerPending
}

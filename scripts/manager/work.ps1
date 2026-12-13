function Register-DynamicManagerClosingGuard {
  param([Windows.Window]$Window)
  $Window.Add_Closing({
    param($sender,$eventArgs)
    $ui=$script:SkinManager
    if($ui.Busy -and -not $ui.UpdateClosing -and $ui.PendingOperation -notin @('LibraryLoad','Refresh','ConnectionProbe','EngineLocate')){$eventArgs.Cancel=$true
    $ui.Controls.StatusText.Text='正在保存或应用更改，请完成后再关闭。你可以先最小化窗口。'
    return}
    if(-not (Test-DynamicManagerDraftSaved)){
      $ui.UpdateClosing=$false
      $eventArgs.Cancel=$true
      Show-DynamicManagerConfirmation -Title '调整尚未保存' -Message '背景强度尚未保存。返回后可再次尝试保存；放弃后，本次调整不会保留，原有壁纸和已保存设置会保留。' -AcceptText '放弃调整并关闭' -Action {
        $script:SkinManager.PendingOpacity=$null
        $script:SkinManager.Window.Close()
      }
      $ui.Controls.ConfirmCancelButton.Content='返回重试'
    }
  })
}

function Stop-DynamicManagerWorkers {
  $ui=$script:SkinManager
  if(Get-Command Stop-DynamicCloudWork -ErrorAction SilentlyContinue){Stop-DynamicCloudWork}
  if($ui.UpdateCancellation){
    $ui.UpdateCancellation.Cancel=$true
    if($ui.UpdateCancellation.Request){try{$ui.UpdateCancellation.Request.Abort()}catch{}}
  }
  foreach($names in @(@('UpdateWorker','UpdateRunspace','UpdateAsync'),@('Worker','Runspace','Async'))){
    $worker=$ui[$names[0]]
    $space=$ui[$names[1]]
    $async=$ui[$names[2]]
    if($worker){
      if($async -and -not $async.IsCompleted){
        # Stop on the worker thread. Synchronous Stop/Dispose can freeze Closing.
        try{$null=$worker.BeginStop($null,$null)}catch{}
        $ui.ExitAfterWorkerStop=$true
      }else{$worker.Dispose()
      if($space){$space.Dispose()}}
    }elseif($space){$space.Dispose()}
    $ui[$names[0]]=$null
    $ui[$names[1]]=$null
    $ui[$names[2]]=$null
  }
}

function Start-DynamicManagerWork {
  param([string]$Operation,[string]$Argument,[string]$Name)
  $ui=$script:SkinManager
  if($ui.Busy){
    # A confirmed user action must not vanish silently while a background check or sync is running.
    if($Operation -in @('Apply','Delete','Rename','Restore','Import','EngineImport')){
      Show-DynamicManagerToast '正在处理上一项操作，请稍后再试一次。' Info
    }
    return
  }
  if($Operation -ne 'ConnectionProbe' -and -not (Test-DynamicManagerDraftSaved)){return}
  if($Operation -ne 'ConnectionProbe'){Stop-DynamicManagerPreview}
  $ui.Busy=$true
  $ui.Controls.WorkProgress.Visibility='Visible'
  $ui.Controls.StatusText.Text='正在'+(Get-DynamicOperationLabel $Operation)+'…'
  if($Operation -eq 'ConnectionProbe'){$ui.Controls.StatusText.Text='正在检查壁纸是否显示…'}
  $ui.Controls.StatusText.Visibility='Visible'
  $ui.PendingOperation=$Operation
  if($Operation -eq 'LibraryLoad'){
    $count=$ui.Window.FindName('GalleryCount')
    if($count){$count.Text='加载中'}
    $ui.Controls.EmptyState.Visibility='Visible'
    $ui.Controls.EmptyTitle.Text='正在读取壁纸库…'
    $hint=$ui.Window.FindName('EmptyHint')
    if($hint){$hint.Text='读取完成后会显示已保存的壁纸'}
  }
  if($Operation -in @('Refresh','Open')){Set-DynamicConnectionChecking $true}
  if($Operation -in @('EngineLocate','EngineImport','EngineRefresh','EngineConvert')){Set-DynamicEngineSearchState -Searching $true}
  Update-DynamicManagerButtons
  $queue=New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
  $worker=[PowerShell]::Create()
  $runspace=[RunspaceFactory]::CreateRunspace()
  $runspace.ApartmentState='STA'
  $runspace.ThreadOptions='ReuseThread'
  $runspace.Open()
  $worker.Runspace=$runspace
  $body={
    param($InstallRoot,$StateRoot,$ModuleRoot,$Operation,$Argument,$Name,$PrepareOnly,$Queue,$PreviousConnection,$KnownEngineRoots)
    $ErrorActionPreference='Stop'
    . (Join-Path $ModuleRoot 'media.ps1')
    Initialize-DynamicMedia -InstallRoot $InstallRoot
    . (Join-Path $ModuleRoot 'wallpaper-library.ps1')
    $cloudModule=Join-Path $ModuleRoot 'cloud-catalog.ps1'
    if(Test-Path -LiteralPath $cloudModule){. $cloudModule}
    . (Join-Path $ModuleRoot 'skin-manager.ps1')
    $report={param($message)$Queue.Enqueue([string]$message)}
    if($Operation -eq 'ConnectionProbe'){
      return [pscustomobject]@{Connection=(Get-DynamicCodexConnection -StateRoot $StateRoot)}
    }
    if($PrepareOnly -and $Operation -in @('Apply','Open','Restore')){throw '预览模式不能更改真实 Codex。'}
    # Detection is read-only, including in preview mode. Apply/open/restore remain blocked there.
    $connection=$PreviousConnection
    if($Operation -ne 'LibraryLoad' -and (-not $connection -or $Operation -in @('Refresh','Apply','Restore'))){$connection=Get-DynamicCodexConnection -StateRoot $StateRoot}
    if($Operation -eq 'Apply' -and -not $connection.Available){throw $connection.Message}
    $selected=$null
    $message='壁纸库已加载。'
    $engineReport=$null
    $engineRoots=$null
    $conversionPrompt=$null
    $cancelled=$false
    $connectionError=$null
    try { switch($Operation){
      'Import' {
        $kind='Video'
        if([IO.Path]::GetExtension($Argument).ToLowerInvariant() -in @('.png','.jpg','.jpeg','.webp','.bmp','.tif','.tiff','.avif')){$kind='Image'}
        $result=Import-DynamicWallpaper $Argument $kind $StateRoot $report
        $selected=$result.Item.Id
        $message='已导入壁纸。选中后点击“应用壁纸”即可使用。'
        if($result.AlreadyExists){$message='这张壁纸已在库中，已为你选中。'}
      }
      'EngineLocate' {$engineRoots=@(Get-DynamicWallpaperEngineRoots)
      $message='壁纸文件夹查找完成。'}
      {$_ -in @('EngineImport','EngineRefresh','EngineConvert')} {
        $roots=@($KnownEngineRoots)
        if($Argument -and $Operation -ne 'EngineConvert'){$roots=@($Argument)}
        if($roots.Count){$roots=@($roots|Where-Object {Test-Path -LiteralPath $_ -PathType Container})
        if(-not $roots.Count){throw '已定位的目录不可用，请重新选择壁纸目录。'}}
        if($Operation -eq 'EngineConvert'){
          $projects=ConvertFrom-Json -InputObject $Argument
          $batch=Import-DynamicWallpaperEngine -Roots $roots -StateRoot $StateRoot -Report $report -ProjectDirectories $projects
        }else{
          $batch=Import-DynamicWallpaperEngine -Roots $roots -StateRoot $StateRoot -Report $report -DeferConversion
          if($batch.PendingProjects.Count){
            $download=$batch.NeedsConverter -and -not (Get-DynamicMediaTool ffmpeg -Optional)
            $conversionPrompt=[pscustomobject]@{Projects=@($batch.PendingProjects)
            NeedsDownload=$download
            Imported=$batch.Imported
            Existing=$batch.Existing}
          }
        }
        $selected=$batch.SelectedId
        if($Operation -eq 'EngineRefresh'){$selected=$null}
        $engineRoots=@($batch.Roots)
        $message=('本次导入完成：新增 {0} 张，已有 {1} 张，暂不支持 {2} 张，未能导入 {3} 张。' -f $batch.Imported,$batch.Existing,$batch.Skipped,$batch.Failed)
        if($batch.Converted){$batch.Details=@(('已自动转换 '+$batch.Converted+' 项，原文件保留。'))+$batch.Details}
        if($batch.Previews){$message+=(' 其中仅为预览素材的有 '+$batch.Previews+' 项。')}
        if(-not $batch.Roots.Count){$message='未找到本机的 Wallpaper Engine 壁纸。请点击“选择壁纸目录”，选择已下载壁纸所在的文件夹。'}
        if($Operation -in @('EngineImport','EngineConvert')){$engineReport=$message+"`n"+($batch.Details -join "`n")}
      }
      'Swap' {Switch-DynamicWallpaperOrder $StateRoot $Argument $Name
      $selected=$Argument
      $message='壁纸位置已交换。'}
      'Apply' {Use-DynamicWallpaper $StateRoot $Argument {Invoke-DynamicEngine -StateRoot $StateRoot}|Out-Null
      $selected=$Argument
      $message='壁纸已应用。'}
      'Rename' {Rename-DynamicWallpaper $StateRoot $Argument $Name|Out-Null
      $selected=$Argument
      $message='名称已保存。'}
      'Delete' {Remove-DynamicWallpaper $StateRoot $Argument
      $message='壁纸已从库中删除。'}
      'SaveCurrent' {$result=Save-DynamicCurrentWallpaper $StateRoot $report
      $selected=$result.Item.Id
      Set-DynamicCurrentImportPromptDismissed $StateRoot
      $message='当前壁纸已保存到壁纸库。'}
      'DismissPrompt' {Set-DynamicCurrentImportPromptDismissed $StateRoot}
      'Open' {
        $attempt=Connect-DynamicCodex -StateRoot $StateRoot
        $connection=$attempt.Connection
        $cancelled=$attempt.Cancelled
        $connectionError=$attempt.Error
        $message=$connection.Message
        if($cancelled){$message='已取消连接。'}
      }
      'Restore' {
        $restored=Restore-DynamicWallpaperAppearance $StateRoot {Invoke-DynamicEngine -StateRoot $StateRoot -Restore}
        $message='已恢复原始外观，壁纸库已保留。'
        if($restored -eq $false){$message='已取消恢复。'
        $cancelled=$true}
      }
      'Refresh' {$message=$connection.Message}
      'LibraryLoad' { Initialize-DynamicDefaultWallpapers -StateRoot $StateRoot -InstallRoot $InstallRoot }
      'LibrarySync' { if($Argument -cmatch '^[0-9a-f]{32}$'){$selected=$Argument} }
      default {throw '未知管理操作。'}
    }}catch{
      if(-not (Test-DynamicOperationCancelled $_.Exception)){throw}
      $selected=$Argument
      $message='已取消操作。'
      $cancelled=$true
    }
    $items=@(Get-DynamicWallpaperItems $StateRoot)
    $status=Get-DynamicWallpaperStatus $StateRoot -Items $items
    if($Operation -in @('Apply','Restore')){$connection=Get-DynamicCodexConnection -StateRoot $StateRoot}
    if($status.Error){$message=Get-DynamicUserErrorMessage ('读取当前背景失败：'+$status.Error) LibraryLoad}
    if($PrepareOnly){$message='预览模式 · '+$message}
    $cloudEntries=$null
    # Test-Path on the function drive writes no error records (the worker treats any as a failure).
    if($Operation -in @('LibraryLoad','LibrarySync') -and (Test-Path function:Get-DynamicCloudEntries) -and (Test-Path function:Ensure-DreamSkinManagedDirectory)){
      try{$cloudEntries=@(Get-DynamicCloudEntries -StateRoot $StateRoot -InstallRoot $InstallRoot)}catch{$cloudEntries=$null}
    }
    [pscustomobject]@{Items=$items
    Status=$status
    Connection=$connection
    SelectedId=$selected
    Message=$message
    EngineReport=$engineReport
    EngineRoots=$engineRoots
    ConversionPrompt=$conversionPrompt
    Cancelled=$cancelled
    ConnectionError=$connectionError
    CloudEntries=$cloudEntries}
  }
  $null=$worker.AddScript($body.ToString()).AddArgument($ui.InstallRoot).AddArgument($ui.StateRoot).AddArgument($ui.ModuleRoot).AddArgument($Operation).AddArgument($Argument).AddArgument($Name).AddArgument($ui.PrepareOnly).AddArgument($queue).AddArgument($ui.Connection).AddArgument(@($ui.EngineRoots))
  $ui.Worker=$worker
  $ui.Runspace=$runspace
  $ui.Queue=$queue
  $ui.Async=$worker.BeginInvoke()
  $ui.Timer.Start()
}

function Complete-DynamicManagerWork {
  $ui=$script:SkinManager
  $message=$null
  while($ui.Queue.TryDequeue([ref]$message)){$ui.Controls.StatusText.Text=$message}
  if(-not $ui.Async.IsCompleted){return}
  $ui.Timer.Stop()
  $importReport=$null
  $conversionPrompt=$null
  $connectionFailure=$null
  $workFailure=$null
  $startupNext=$null
  $showWaiting=$false
  try {
    $results=$ui.Worker.EndInvoke($ui.Async)
    if($ui.Worker.HadErrors){throw $ui.Worker.Streams.Error[0].Exception}
    $result=$results|Select-Object -Last 1
    if(-not $result){throw '后台操作未返回结果。'}
    if($ui.PendingOperation -eq 'ConnectionProbe'){
      $ui.Connection=$result.Connection
      $ui.Controls.StatusText.Text=$ui.Connection.Message
      Update-DynamicManagerConnectionBadge
      if($ui.Connection.Reason -notin @('waiting-visible','rendering-unverified')){
        if($ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -and $ui.Controls.ConfirmAcceptButton.Content -eq '重新检查'){Complete-DynamicManagerConfirmation $false}
        if($ui.Connection.Connected){Show-DynamicManagerToast '已确认壁纸显示' Success}
      }
      return
    }
    if($ui.PendingOperation -in @('EngineLocate','EngineImport','EngineRefresh','EngineConvert')){$ui.EngineLocated=$true
    Set-DynamicEngineSearchState -Roots @($result.EngineRoots)}
    $conversionPrompt=$result.ConversionPrompt
    $ui.Items=@($result.Items)
    $ui.Status=$result.Status
    $ui.Controls.StatusText.Text=$result.Message
    if($null -ne $result.CloudEntries){$ui.CloudEntries=@($result.CloudEntries)}
    if($null -ne $result.EngineReport){$importReport=$result.EngineReport
    $ui.Controls.StatusText.Text=''
    $ui.Controls.StatusText.Visibility='Collapsed'}
     $ui.Connection=$result.Connection
    Update-DynamicManagerConnectionBadge
    if($ui.PendingOperation -in @('Import','SaveCurrent')){$ui.Source='Local'}
    if($ui.PendingOperation -in @('EngineImport','EngineRefresh','EngineConvert')){$ui.Source='WallpaperEngine'}
    Update-DynamicManagerList $result.SelectedId
    if($ui.PendingOperation -eq 'EngineRefresh'){Show-DynamicManagerToast $result.Message Info}
    if($result.Cancelled){Show-DynamicManagerToast $result.Message Info}
    elseif($ui.PendingOperation -eq 'Open'){
      if($result.ConnectionError){$connectionFailure=$result.ConnectionError}
      elseif($ui.Connection.Reason -in @('waiting-visible','rendering-unverified')){$showWaiting=$true}
      elseif($ui.Connection.Connected){Show-DynamicManagerToast ('连接成功 · Codex '+$ui.Connection.Version) Success}
    }
    elseif($ui.PendingOperation -eq 'Apply' -and -not $result.Status.Error){Show-DynamicManagerToast '壁纸已应用' Success}
    if($ui.PendingOperation -eq 'Refresh' -and $ui.HasCheckedConnection){
      if($ui.Connection.Reason -in @('waiting-visible','rendering-unverified')){Show-DynamicManagerToast $ui.Connection.Message Info}
      elseif($ui.Connection.Connected){Show-DynamicManagerToast ('连接成功 · Codex '+$ui.Connection.Version) Success}else{Show-DynamicManagerToast '连接失败，请重试' Error}
    }
    if($ui.PendingOperation -eq 'Refresh'){$ui.HasCheckedConnection=$true}
    if($ui.PendingOperation -eq 'LibraryLoad' -and $ui.StartupConnectionPending){
      $ui.StartupConnectionPending=$false
      $startupNext=if($ui.PrepareOnly){'Refresh'}else{'Open'}
    }
  }catch{
    if($ui.PendingOperation -eq 'LibraryLoad'){
      $ui.StartupConnectionPending=$false
      $count=$ui.Window.FindName('GalleryCount')
      if($count){$count.Text='未加载'}
      $ui.Controls.EmptyState.Visibility='Visible'
      $ui.Controls.EmptyTitle.Text='暂时无法读取壁纸库'
      $hint=$ui.Window.FindName('EmptyHint')
      if($hint){$hint.Text='请关闭并重新打开 CodexPage 后再试'}
    }
    if($ui.PendingOperation -in @('EngineLocate','EngineImport','EngineRefresh','EngineConvert')){Set-DynamicEngineSearchState}
    $workFailure=$_.Exception
  }finally{
    $ui.ConnectionProbeAfter=[datetime]::UtcNow.AddSeconds(15)
    Set-DynamicConnectionChecking $false
    $ui.Worker.Dispose()
    $ui.Runspace.Dispose()
    $ui.Worker=$null
    $ui.Runspace=$null
    $ui.Async=$null
    $ui.Busy=$false
    $ui.Controls.WorkProgress.Visibility='Collapsed'
    Update-DynamicManagerButtons
  }
  if($conversionPrompt){Show-DynamicSteamConversionConfirmation $conversionPrompt $importReport}
  elseif($null -ne $importReport){Show-DynamicImportResult $importReport}
  if($connectionFailure){Show-DynamicManagerFailure $connectionFailure Open}
  elseif($workFailure){Show-DynamicManagerFailure $workFailure $ui.PendingOperation}
  elseif($showWaiting){Show-DynamicConnectionWaiting}
  # Preview mode (tests, isolated previews) reaches the cloud only through an explicit local override.
  $cloudAllowed=(-not $ui.PrepareOnly) -or (Test-Path -LiteralPath (Join-Path $ui.StateRoot 'cloud-service.override.json') -PathType Leaf)
  if($ui.PendingOperation -eq 'LibraryLoad' -and -not $workFailure -and -not $ui.CloudRefreshed -and $ui.CloudTimer -and $cloudAllowed){
    $ui.CloudRefreshed=$true
    Start-DynamicCloudJob Refresh
  }
  if($startupNext){Start-DynamicManagerWork $startupNext}
  elseif($ui.CloudSyncId -and -not $ui.Busy){
    $id=$ui.CloudSyncId
    $ui.CloudSyncId=$null
    Start-DynamicManagerWork LibrarySync $id
  }
}

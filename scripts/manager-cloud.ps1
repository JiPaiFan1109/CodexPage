# The title row holds the download button so the cover stays unobstructed. Show
# the file size. Downloads run in their own background job, one at a time, so the
# gallery stays usable; a finished download becomes an ordinary library item.

function Initialize-DynamicCloudUI {
  $ui = $script:SkinManager
  $ui.CloudEntries = @()
  $ui.CloudProgress = @{}
  $ui.CloudQueue = New-Object 'System.Collections.Generic.List[string]'
  $ui.CloudReady = New-Object 'System.Collections.Generic.Queue[object]'
  $ui.CloudJob = $null
  $ui.CloudSyncId = $null
  $timer = New-Object Windows.Threading.DispatcherTimer
  $timer.Interval = [timespan]::FromMilliseconds(200)
  $timer.Add_Tick({ Complete-DynamicCloudWork })
  $ui.CloudTimer = $timer
  $handler = [Windows.RoutedEventHandler]{
    param($sender, $eventArgs)
    $button = $eventArgs.OriginalSource
    if ($button -is [Windows.Controls.Button] -and "$($button.Tag)" -ceq 'cloud-download' -and $button.DataContext -and !$button.DataContext.IsRemoteTheme) {
      $eventArgs.Handled = $true
      Request-DynamicCloudDownload ([string]$button.DataContext.Id)
    }
  }
  $ui.Controls.WallpaperList.AddHandler([Windows.Controls.Primitives.ButtonBase]::ClickEvent, $handler)
}

function Request-DynamicCloudDownload {
  param([string]$Id)
  $ui = $script:SkinManager
  if ($Id -cnotmatch '^[0-9a-f]{32}$' -or $ui.CloudProgress.ContainsKey($Id)) { return }
  $ui.CloudProgress[$Id] = -1
  $ui.CloudQueue.Add($Id)
  Update-DynamicCloudCards
  if (-not $ui.CloudJob) { Start-DynamicCloudJob Download }
}

function Start-DynamicCloudJob {
  param([ValidateSet('Refresh', 'Download')][string]$Kind)
  $ui = $script:SkinManager
  if ($ui.CloudJob) { return }
  $id = $null
  if ($Kind -eq 'Download') {
    if ($ui.CloudQueue.Count -eq 0) { return }
    $id = $ui.CloudQueue[0]; $ui.CloudQueue.RemoveAt(0)
    $ui.CloudProgress[$id] = 0
    Update-DynamicCloudCards
  }
  $body = {
    param($InstallRoot, $StateRoot, $ModuleRoot, $Kind, $Id, $Queue, $Cancellation)
    $script:DynamicCloudCancellation = $Cancellation
    $ErrorActionPreference = 'Stop'
    . (Join-Path $ModuleRoot 'media.ps1'); Initialize-DynamicMedia -InstallRoot $InstallRoot
    . (Join-Path $ModuleRoot 'wallpaper-library.ps1')
    . (Join-Path $ModuleRoot 'cloud-catalog.ps1')
    $report = { param($message) $Queue.Enqueue([string]$message) }
    if ($Kind -eq 'Download') {
      Save-DynamicCloudWallpaper -StateRoot $StateRoot -InstallRoot $InstallRoot -Id $Id -Report $report
      $item = Get-DynamicWallpaperItem $StateRoot $Id
      if (!$item.IsAvailable) { throw '下载的壁纸暂时无法读取，请重试。' }
      return [pscustomobject]@{ Kind = $Kind; Id = $Id; Item = $item }
    }
    [pscustomobject]@{ Kind = $Kind; Id = $Id; Entries = @(Get-DynamicCloudEntries -StateRoot $StateRoot -InstallRoot $InstallRoot -Refresh) }
  }
  $worker = $runspace = $null
  try {
    $queue = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
    $cancel = [hashtable]::Synchronized(@{ Cancel = $false; Request = $null })
    $worker = [PowerShell]::Create()
    $runspace = [RunspaceFactory]::CreateRunspace(); $runspace.ApartmentState = 'STA'; $runspace.Open()
    $worker.Runspace = $runspace
    $null = $worker.AddScript($body.ToString()).AddArgument($ui.InstallRoot).AddArgument($ui.StateRoot).AddArgument($ui.ModuleRoot).AddArgument($Kind).AddArgument($id).AddArgument($queue).AddArgument($cancel)
    $ui.CloudJob = @{ Cancellation = $cancel; Worker = $worker; Runspace = $runspace; Queue = $queue; Async = $worker.BeginInvoke(); Kind = $Kind; Id = $id }
  } catch {
    if ($worker) { $worker.Dispose() }
    if ($runspace) { $runspace.Dispose() }
    if ($id) {
      $ui.CloudProgress.Remove($id)
      Update-DynamicCloudCards
      Show-DynamicManagerToast '未能开始下载，请重试。' Error
    }
    if ($ui.CloudQueue.Count) { $ui.CloudTimer.Start() }
    return
  }
  $ui.CloudTimer.Start()
}

function Publish-DynamicCloudDownloads {
  $ui = $script:SkinManager
  if (!$ui.CloudReady.Count -or $ui.Busy -or $ui.PendingOpacity -or
      $ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible' -or $ui.Controls.PreviewOverlay.Visibility -eq 'Visible') { return }
  # Leave the last frame on the card. Merge only the verified item so the user
  # can keep browsing, without another modal loading cycle or a selection jump.
  $changed = $false
  while ($ui.CloudReady.Count -and $ui.CloudReady.Peek().Elapsed.ElapsedMilliseconds -ge 240) {
    $item = $ui.CloudReady.Dequeue().Item
    $ui.CloudProgress.Remove($item.Id)
    if ($ui.Items.Id -notcontains $item.Id) { $ui.Items = @($item) + @($ui.Items) }
    $changed = $true
  }
  if ($changed) {
    Update-DynamicManagerList $ui.Selected.Id
    Show-DynamicManagerToast '下载完成，可以应用了' Success
  }
}

function Complete-DynamicCloudWork {
  $ui = $script:SkinManager
  Publish-DynamicCloudDownloads
  $job = $ui.CloudJob
  if (-not $job) {
    if ($ui.CloudQueue.Count) { Start-DynamicCloudJob Download } elseif (!$ui.CloudReady.Count) { $ui.CloudTimer.Stop() }
    return
  }
  $message = $null; $changed = $false
  while ($job.Queue.TryDequeue([ref]$message)) {
    $match = [regex]::Match($message, '^@cloud-progress:([0-9a-f]{32}):(\d{1,3})$')
    if ($match.Success) { $ui.CloudProgress[$match.Groups[1].Value] = [Math]::Min(99,[int]$match.Groups[2].Value); $changed = $true }
  }
  if ($changed) { Update-DynamicCloudCards }
  if (-not $job.Async.IsCompleted) { return }
  $failure = $null; $result = $null
  try {
    # Retried network errors are recorded even when the job succeeds, so the
    # outcome is the returned result; a real failure surfaces from EndInvoke.
    $results = $job.Worker.EndInvoke($job.Async)
    $result = $results | Select-Object -Last 1
    if (-not $result) { throw '云端操作没有返回结果。' }
  } catch { $failure = $_.Exception }
  finally {
    $job.Worker.Dispose(); $job.Runspace.Dispose(); $ui.CloudJob = $null
  }
  if ($job.Kind -eq 'Download') {
    if ($failure) {
      $ui.CloudProgress.Remove($job.Id)
      Update-DynamicCloudCards
      # Localized system errors can still contain URLs, account names or file paths.
      $diagnosis = Get-DynamicUserFailure $failure CloudDownload
      $text = switch -Regex ($diagnosis.Code) {
        '^unknown$' { '壁纸下载未完成，请稍后重试。' }
        '^(network|G11(-404|-500)?)$' { '暂时无法连接云端，已下载的部分会保留，请稍后重试。' }
        default { $diagnosis.Message }
      }
      Show-DynamicManagerToast $text Error
    } else {
      $ui.CloudProgress[$job.Id] = 100
      Update-DynamicCloudCards
      $ui.CloudReady.Enqueue(@{ Item = $result.Item; Elapsed = [Diagnostics.Stopwatch]::StartNew() })
    }
  } elseif ($result -and $result.Entries) {
    $ui.CloudEntries = @($result.Entries)
    # The new catalog is in memory. Showing it needs no second scan of the library.
    if (Test-DynamicManagerBrowsable) { Update-DynamicManagerList $ui.Selected.Id } else { $ui.CloudListPending = $true }
  }
  if ($ui.CloudQueue.Count) { Start-DynamicCloudJob Download } elseif (!$ui.CloudReady.Count) { $ui.CloudTimer.Stop() }
}

# Updates progress on the visible cards without rebuilding the gallery.
function Update-DynamicCloudCards {
  $ui = $script:SkinManager
  foreach ($card in @($ui.Controls.WallpaperList.ItemsSource)) {
    if (-not $card -or $card.IsRemoteTheme -or -not $card.Item -or -not $card.Item.IsCloud) { continue }
    $wasPending = $card.ProgressVisibility -eq 'Visible'
    Set-DynamicCloudCardState $card
    # The user may have selected a different, queued or not-yet-downloaded item.
    # Never overwrite an idle button with the empty progress of that selection.
    if ($ui.Controls.DownloadLabel -and $card.Id -eq $ui.Selected.Id -and ($wasPending -or $card.ProgressText)) {
      Update-DynamicCloudDownloadLabel $card
      if (!$card.ProgressText) { Update-DynamicManagerButtons }
    }
  }
}

function Update-DynamicCloudDownloadLabel {
  param($Card)
  $c=$script:SkinManager.Controls
  $kind=if($Card.Item.Kind -eq 'Video'){'视频'}else{'图片'}
  $total=$kind+'   ·   '+$Card.SizeText
  if ($Card.ProgressText) {
    $state=if($Card.ProgressValue -eq 100){'下载完成'}elseif($Card.ProgressText -eq '等待下载'){'等待下载'}else{'下载中'}
    $c.DownloadButton.IsEnabled=$false
    $c.DownloadLabel.Text=$state
    $c.HeroMeta.Text=$total
    $c.SelectedStatus.Text=$state
  } else {
    $c.DownloadLabel.Text='下载'+$kind
    $c.HeroMeta.Text=$total+'   ·   未下载'
    $c.SelectedStatus.Text='未下载'
  }
  [Windows.Automation.AutomationProperties]::SetName($c.DownloadButton,$c.DownloadLabel.Text)
}

function Set-DynamicCloudCardState {
  param($Card)
  $ui = $script:SkinManager
  $progress = $null
  if ($ui.CloudProgress -and $ui.CloudProgress.ContainsKey($Card.Id)) { $progress = [int]$ui.CloudProgress[$Card.Id] }
  $Card.DownloadVisibility = if ($null -eq $progress) { 'Visible' } else { 'Collapsed' }
  $Card.ProgressVisibility = if ($null -eq $progress) { 'Collapsed' } else { 'Visible' }
  $Card.ProgressValue = [Math]::Max(0, [int]$progress)
  $Card.ProgressText = if ($null -eq $progress) { '' } elseif ($progress -lt 0) { '等待下载' } elseif ($progress -eq 100) { '下载完成' } else { '下载中 ' + $progress + '%' }
}

function Stop-DynamicCloudWork {
  $ui = $script:SkinManager
  if ($ui.CloudTimer) { $ui.CloudTimer.Stop() }
  if ($ui.CloudReady) { $ui.CloudReady.Clear() }
  $job = $ui.CloudJob
  if (-not $job) { return }
  # Stop the HTTP call itself. BeginStop alone cannot interrupt GetResponse or Read.
  if ($job.Cancellation) {
    $job.Cancellation.Cancel = $true
    $request = $job.Cancellation.Request
    if ($request) {
      # Only a network read can be abandoned here, never an in-progress library commit.
      $ui.ExitAfterWorkerStop = $true
      try { $request.Abort() } catch { }
    }
  }
  try {
    if (-not $job.Async.IsCompleted) { $null = $job.Worker.BeginStop($null, $null) }
    else { $job.Worker.Dispose(); $job.Runspace.Dispose() }
  } catch { }
  $ui.CloudJob = $null
}

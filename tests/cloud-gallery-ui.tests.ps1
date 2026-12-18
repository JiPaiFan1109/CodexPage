param([string]$PreviewDirectory)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($ok, $message) { if (-not $ok) { throw $message } }
function Pump([int]$ms = 100) { $frame = [Windows.Threading.DispatcherFrame]::new(); $timer = [Windows.Threading.DispatcherTimer]::new(); $timer.Interval = [timespan]::FromMilliseconds($ms); $timer.Add_Tick({ $timer.Stop(); $frame.Continue = $false }.GetNewClosure()); $timer.Start(); [Windows.Threading.Dispatcher]::PushFrame($frame) }
function Find-Named($element, [string]$name) {
  if ($element -is [Windows.Controls.Button] -and [Windows.Automation.AutomationProperties]::GetName($element) -eq $name) { $element }
  for ($i = 0; $i -lt [Windows.Media.VisualTreeHelper]::GetChildrenCount($element); $i++) { Find-Named ([Windows.Media.VisualTreeHelper]::GetChild($element, $i)) $name }
}
$state = Join-Path ([IO.Path]::GetTempPath()) ('cloud-ui-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($state)
$window = New-DynamicSkinManagerWindow -StateRoot $state
try {
  $controls = @{}; [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')), 'x:Name="([^"]+)"') | ForEach-Object { $controls[$_.Groups[1].Value] = $window.FindName($_.Groups[1].Value) }
  $catalog = Get-Content (Join-Path $repo 'engine/assets/default-wallpapers/manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $entries = @(foreach ($entry in $catalog.items) {
      [pscustomobject]@{ Id = $entry.id; Kind = 'Video'; Name = $entry.name; Size = [long]$entry.size; Sha256 = $entry.sha256; ThumbnailSha256 = $entry.thumbnailSha256; ThumbnailSize = 0; Extension = 'mp4'; ImportedAtUtc = [datetime]'2026-11-09'; Bundled = $true; ThumbnailPath = (Join-Path $repo ('engine/assets/default-wallpapers/' + $entry.id + '/thumbnail.png')) }
    })
  $script:SkinManager = @{ Window = $window; Controls = $controls; Items = @(); Filter = 'All'; Source = 'Local'; Status = @{ CurrentId = $null }; Busy = $false; PrepareOnly = $true; Connection = @{ Available = $false }; PageIndex = 0; PageCount = 1; InstallRoot = $repo; StateRoot = $state; ModuleRoot = (Join-Path $repo 'scripts') }
  Initialize-DynamicCloudUI
  $script:SkinManager.CloudEntries = $entries
  $script:requested = @()
  function Start-DynamicCloudJob { param($Kind) $script:requested += $Kind }
  $window.ShowActivated = $false; $window.ShowInTaskbar = $false; $window.WindowStartupLocation = 'Manual'; $window.Left = -10000; $window.Top = -10000; $window.Show(); Pump
  Update-DynamicManagerList; Pump 800
  $cards = @($controls.WallpaperList.ItemsSource)
  Assert ($cards.Count -eq 3 -and @($cards | Where-Object { $_.CloudVisibility -eq 'Visible' -and $_.DownloadVisibility -eq 'Visible' -and $_.PlayVisibility -eq 'Collapsed' -and $_.SizeText }).Count -eq 3) 'Cloud video cards need download and size, without a play badge'
  Assert ($cards[0].SizeText -eq (Format-DynamicWallpaperSize $entries[0].Size)) 'Size badge must show the file size'
  if ($PreviewDirectory) { [IO.Directory]::CreateDirectory($PreviewDirectory) | Out-Null }
  $buttons = @(Find-Named $controls.WallpaperList '下载壁纸')
  Assert ($buttons.Count -eq 3) "Expected three download buttons, found $($buttons.Count)"
  # Selecting a cloud card shows its thumbnail and keeps apply, rename and delete unavailable.
  $controls.WallpaperList.SelectedItem = $cards[1]; Update-DynamicManagerSelection; Pump 200
  Assert ($controls.SelectedStatus.Text -eq '未下载' -and $controls.PreviewImage.Source) 'A cloud card must show its thumbnail and status'
  $state = Get-DynamicManagerActionState $script:SkinManager.Selected $script:SkinManager.Status $false $false $true
  Assert (-not $state.Apply -and -not $state.Rename -and -not $state.Delete) 'Cloud cards cannot be applied, renamed or deleted before download'
  # Clicking the card's download button queues that wallpaper and shows progress on the card.
  $peer = [Windows.Automation.Peers.ButtonAutomationPeer]::new($buttons[1])
  $peer.GetPattern([Windows.Automation.Peers.PatternInterface]::Invoke).Invoke(); Pump 300
  Assert ($script:requested -contains 'Download') 'Clicking download must start a download job'
  Assert ($script:SkinManager.CloudQueue -contains $cards[1].Id) 'The clicked wallpaper must be queued'
  Assert ($cards[1].DownloadVisibility -eq 'Collapsed' -and $cards[1].ProgressVisibility -eq 'Visible' -and $cards[1].ProgressText -eq '等待下载') 'The card must switch from button to progress'
  $script:SkinManager.CloudProgress[$cards[1].Id] = 42; Update-DynamicCloudCards; Pump 200
  Assert ($cards[1].ProgressText -eq '下载中 42%') 'Progress must update in place'
  if ($PreviewDirectory) {
    $target = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int]$window.ActualWidth), ([int]$window.ActualHeight), 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
    $target.Render($window.Content); $encoder = New-Object Windows.Media.Imaging.PngBitmapEncoder; $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($target))
    $stream = [IO.File]::Create((Join-Path $PreviewDirectory 'cloud-gallery.png')); try { $encoder.Save($stream) } finally { $stream.Dispose() }
  }
  Assert (!$controls.DownloadButton.IsEnabled -and $controls.DownloadLabel.Text -eq '下载中' -and $cards[1].ProgressValue -eq 42) 'The downloading card needs a numeric progress value'
  Assert ($controls.HeroDownloadProgress.Visibility -eq 'Visible' -and $controls.HeroDownloadProgress.Value -eq 42 -and $controls.DownloadGlyph.Visibility -eq 'Collapsed') 'Hero must mirror the selected download'
  Assert ($controls.HeroMeta.Text -notmatch '未下载' -and $controls.SelectedStatus.Text -eq '下载中') 'Conflicting state during download'
  $meter=[Windows.Media.VisualTreeHelper]::GetChild($controls.HeroDownloadProgress,0)
  Assert ($meter -is [DynamicSkin.IconProgress] -and $meter.Children[1].Text -eq '42%') 'Hero icon and percentage must be rendered together'
  Assert ($meter.Children[0].Source -and $meter.Children[1].TranslatePoint([Windows.Point]::new(0,$meter.Children[1].ActualHeight),$controls.DownloadButton).Y -le $controls.DownloadButton.ActualHeight) 'Hero icon or number clipped'
  $controls.WallpaperList.SelectedItem = $cards[0]; Update-DynamicManagerSelection; Pump 150
  $script:SkinManager.CloudProgress[$cards[1].Id] = 55; Update-DynamicCloudCards
  Assert ($controls.DownloadButton.IsEnabled -and $controls.DownloadLabel.Text -eq '下载视频') 'A background download disabled another video'
  Assert ($controls.HeroDownloadProgress.Visibility -eq 'Collapsed' -and $controls.DownloadGlyph.Visibility -eq 'Visible') 'A different selection inherited another download'
  Assert ($cards[1].ProgressText -eq '下载中 55%') 'Background progress stalled'
  Request-DynamicCloudDownload $cards[0].Id
  Request-DynamicCloudDownload $cards[0].Id
  Assert (!$controls.DownloadButton.IsEnabled -and $controls.DownloadLabel.Text -eq '等待下载' -and $script:SkinManager.CloudQueue.Count -eq 2) 'Queued request lost or duplicated'
  Assert ($controls.HeroDownloadProgress.Value -eq 0 -and $cards[1].ProgressValue -eq 55) 'Queued downloads must begin grey without changing the running transfer'
  $controls.WallpaperList.SelectedItem=$cards[1];Update-DynamicManagerSelection;Pump 250
  Assert ($controls.HeroDownloadProgress.Value -eq 55) 'Returning to a download lost its live value'
  $script:SkinManager.CloudProgress.Remove($cards[1].Id);Update-DynamicCloudCards;Pump 100
  Assert ($controls.DownloadButton.IsEnabled -and $controls.HeroDownloadProgress.Visibility -eq 'Collapsed' -and $cards[1].ProgressVisibility -eq 'Collapsed') 'Failed download did not restore retry controls'
  # Finishing a background download must not open a second progress overlay,
  # jump back to its card, or replace the gallery while another operation owns it.
  $ui=$script:SkinManager
  $finished=ConvertTo-DynamicCloudItem $entries[0]
  $finished.IsCloud=$false; $finished.IsAvailable=$true
  $finished.MediaPath=Join-Path (Split-Path $finished.ThumbnailPath -Parent) 'wallpaper.mp4'
  $ui.CloudQueue.Clear()
  $ui.CloudProgress[$finished.Id]=100; Update-DynamicCloudCards
  $ui.CloudReady.Enqueue(@{ Item=$finished; Elapsed=[Diagnostics.Stopwatch]::StartNew() })
  Publish-DynamicCloudDownloads
  Assert ($cards[0].ProgressValue -eq 100 -and $ui.CloudReady.Count -eq 1) 'Full-color final frame disappeared early'
  $ui.Busy=$true; Pump 300; Publish-DynamicCloudDownloads
  Assert ($ui.Items.Count -eq 0 -and $ui.CloudReady.Count -eq 1) 'Download completion overwrote an active task'
  $ui.Busy=$false; Publish-DynamicCloudDownloads; Pump 100
  $local=@($controls.WallpaperList.ItemsSource | Where-Object Id -eq $finished.Id)
  Assert ($ui.Selected.Id -eq $cards[1].Id -and $controls.WallpaperList.IsEnabled -and $controls.WorkOverlay.Visibility -eq 'Collapsed') 'Completion blocked browsing or changed the selection'
  Assert ($local.Count -eq 1 -and $local[0].PlayVisibility -eq 'Visible' -and !$ui.CloudReady.Count -and !$ui.CloudProgress.ContainsKey($finished.Id)) 'Finished transfer left duplicate or stale card state'
  'PASS cloud card downloads, progress isolation, deduplication, non-blocking completion and play state'
} finally { if($script:SkinManager.ToastTimer){$script:SkinManager.ToastTimer.Stop()}; $window.Close(); $script:SkinManager = $null }

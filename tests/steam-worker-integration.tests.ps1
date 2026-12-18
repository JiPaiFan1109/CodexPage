$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $PSScriptRoot 'support/legacy-media-fixture.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('steam-worker-'+[guid]::NewGuid().ToString('N'))
$script:qa=@{Step=0;Error=$null;Deadline=[datetime]::UtcNow.AddSeconds(180)}
$factory=${function:New-DynamicSkinManagerWindow}
try{
  Add-Type -AssemblyName System.Drawing
  foreach($ext in @('png','bmp')){
    $dir=Join-Path $root ('steam/'+$ext);[void][IO.Directory]::CreateDirectory($dir)
    $bitmap=[Drawing.Bitmap]::new(32,32)
    try{$format=[Drawing.Imaging.ImageFormat]::Png;if($ext -eq 'bmp'){$format=[Drawing.Imaging.ImageFormat]::Bmp};$bitmap.Save((Join-Path $dir ('image.'+$ext)),$format)}finally{$bitmap.Dispose()}
    [IO.File]::WriteAllText((Join-Path $dir 'project.json'),(@{type='image';file=('image.'+$ext);title=$ext}|ConvertTo-Json))
  }
  $caseRoot=[IO.Path]::GetFullPath($root)
  Assert-LegacyFixtureRoot $caseRoot
  $script:qa.Library=Join-Path $caseRoot 'steam'
  $script:qa.Offline=Join-Path $caseRoot 'offline'
  $script:qa.State=Join-Path $caseRoot 'state'
  $batch=New-LegacyMediaFixture @($script:qa.Library) $script:qa.State
  Assert ($batch.Imported -eq 2) 'Could not prepare legacy records'
  $script:qa.Cache=(@(Get-DynamicWallpaperItems $script:qa.State|Where-Object SourceBound)[0]).MediaPath
  function New-DynamicSkinManagerWindow {
    $window=& $factory
    $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-30000;$window.Top=-30000
    $window.Add_ContentRendered({
      $timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds(100)
      $timer.Add_Tick({
        $ui=$script:SkinManager
        try{
          if([datetime]::UtcNow -gt $script:qa.Deadline){throw 'Worker integration timed out'}
          if($ui.Busy){return}
          switch($script:qa.Step){
            0 {
              Assert (@($ui.Items|Where-Object {$_.SourceBound -or $_.External}).Count -eq 2) 'Legacy records not visible'
              Assert (!$ui.Window.FindName('EngineNavButton')) 'Retired sidebar present'
              Assert-LegacyFixtureRoot $script:qa.Library
              Assert-LegacyFixtureRoot $script:qa.Offline
              [IO.Directory]::Move($script:qa.Library,$script:qa.Offline)
              Start-DynamicManagerWork LibrarySync
              $worker=$ui.Worker
              Start-DynamicManagerWork LibrarySync
              Assert ([object]::ReferenceEquals($worker,$ui.Worker)) 'Repeated sync started another worker'
              $script:qa.Step=1
            }
            1 {
              Assert (@($ui.Items|Where-Object {$_.SourceBound -or $_.External}).Count -eq 0) 'Offline records still visible'
              Assert (Test-Path -LiteralPath $script:qa.Cache) 'Offline cache deleted'
              Assert-LegacyFixtureRoot $script:qa.Library
              Assert-LegacyFixtureRoot $script:qa.Offline
              [IO.Directory]::Move($script:qa.Offline,$script:qa.Library)
              Start-DynamicManagerWork LibrarySync
              $script:qa.Step=2
            }
            2 {
              Assert (@($ui.Items|Where-Object {$_.SourceBound -or $_.External}).Count -eq 2) 'Legacy records did not recover'
              $script:qa.Before=$ui.Items.Count
              Start-DynamicManagerWork Import (Join-Path $script:qa.Library 'png/image.png')
              $script:qa.Step=3
            }
            3 {
              Assert ($ui.Items.Count -eq ($script:qa.Before+1)) ('Local import did not produce an independent copy. '+$ui.Controls.StatusText.Text)
              Start-DynamicManagerWork LibrarySync
              $script:qa.Step=4
            }
            4 {
              Assert ($ui.Items.Count -eq ($script:qa.Before+1) -and $ui.Controls.ConfirmationOverlay.Visibility -eq 'Collapsed') 'Refresh duplicated items or prompted for conversion'
              $script:qa.Step=5
              $script:qa.Timer.Stop()
              $ui.Window.Close()
            }
          }
        }catch{$script:qa.Error=$_.Exception.ToString();$script:qa.Timer.Stop();if(-not $ui.Busy){$ui.Window.Close()}}
      })
      $script:qa.Timer=$timer;$timer.Start()
    })
    return $window
  }
  Show-DynamicSkinManager -InstallRoot $repo -StateRoot (Join-Path $root 'state') -PrepareOnly
  if($script:qa.Error){throw $script:qa.Error}
  Assert ($script:qa.Step -eq 5) 'Integration ended early'
  'PASS real offscreen WPF worker, overlapping sync, offline recovery and independent local media'
}finally{
  Set-Item Function:New-DynamicSkinManagerWindow $factory
  if($script:qa.Timer){$script:qa.Timer.Stop()}
  if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase)){Remove-Item -LiteralPath $root -Recurse -Force}
}

param(
  [string]$SdkPackage,
  [string]$SdkDirectory,
  [Parameter(Mandatory=$true)][string]$NodeRuntime,
  [Parameter(Mandatory=$true)][string]$StateRoot,
  [switch]$Smoke,
  [switch]$FixtureRendererRecovery,
  [ValidateRange(1,20)][int]$Cycles=1,
  [string]$EvidenceDirectory
)
$ErrorActionPreference='Stop'
if([bool]$SdkPackage -eq [bool]$SdkDirectory){throw 'Pass either the WebView2 SDK package or an extracted SDK directory.'}
$StateRoot=[IO.Path]::GetFullPath($StateRoot)
if(Test-Path -LiteralPath $StateRoot){throw 'Use a fresh workspace directory.'}
$repo=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $PSScriptRoot 'workspace-view.ps1')
$null=[IO.Directory]::CreateDirectory($StateRoot)
. (Join-Path $repo 'scripts/media.ps1')
Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')

# Always enter the same manager, worker and card projection as the installed
# application. PrepareOnly prevents connection / wallpaper changes.
$editorEvidence=if($EvidenceDirectory){Join-Path $EvidenceDirectory 'editor'}
$script:workspaceTest=@{Deadline=[datetime]::UtcNow.AddMinutes(2)}
function Save-WorkspaceEvidence {
  if(!$EvidenceDirectory){return}
  $null=[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($EvidenceDirectory))
  $theme=$window.Resources['ManagerThemeController']
  $theme.ReduceMotion=$true
  foreach($mode in 'day','night'){
    $window.FindName('ThemeToggle').IsChecked=($mode -eq 'night')
    foreach($size in @(@(1440,840),@(900,525))){
      $window.Width=$size[0];$window.Height=$size[1];$window.UpdateLayout()
      $surface=$window.Content
      $surface.Measure([Windows.Size]::new($size[0],$size[1]))
      $surface.Arrange([Windows.Rect]::new(0,0,$size[0],$size[1]))
      $surface.UpdateLayout()
      $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($size[0],$size[1],96,96,[Windows.Media.PixelFormats]::Pbgra32)
      $bitmap.Render($surface)
      $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
      $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
      $stream=[IO.File]::Create((Join-Path $EvidenceDirectory ("works-$mode-"+$size[0]+'.png')))
      try{$encoder.Save($stream)}finally{$stream.Dispose()}
    }
  }
}
function Test-MineCodexWorkspaceCycle {
  param($manager,$view)
  $window=$manager.Window
  $results=$view.Editor
  if(!$manager.StartupStarted -or $manager.Busy -or $manager.WorkError){throw 'Works did not load.'}
  if(@($manager.WorkItems|Where-Object PresetKey).Count -ne 13){throw 'Expected the 13 built-in themes.'}
  if($manager.PageCount -lt 2){throw 'Gallery did not paginate.'}
  $manager.Controls.NextPageButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  if($manager.PageIndex -ne 1){throw 'Next page did not open.'}
  $click=[Windows.Controls.Button]::ClickEvent
  $view.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.Panel.Visibility -ne 'Visible' -or $view.List.Items.Count -ne 0){throw 'Works view did not open empty.'}
  if($window.FindName('GalleryFilterPanel').Visibility -ne 'Collapsed'){throw 'Works view displayed wallpaper filters.'}
  $view.Create.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($results.count -ne 1 -or $view.List.Items.Count -ne 1 -or $null -eq $view.List.SelectedItem){
    throw "Create and return did not restore the selected work (opened=$($results.count), works=$($view.List.Items.Count)): $($view.State.lastError)"
  }
  $selection=$view.List.SelectedItem.Item.Work.Id
  if($view.List.SelectedItem.Id -cne ('work:'+$selection)){throw 'Selected card ID did not match its work.'}
  $thumbnailPath=Join-Path $StateRoot ('minecodex/works/'+$selection+'.png')
  if(!(Test-Path -LiteralPath $thumbnailPath -PathType Leaf)){throw 'Saved work did not produce a static thumbnail.'}
  $image=$view.List.SelectedItem.ThumbnailImage
  if(!$image -or $image.PixelWidth -ne 384 -or $image.PixelHeight -ne 240){throw 'The selected card did not load the saved 384×240 thumbnail.'}
  $pixels=[Windows.Media.Imaging.FormatConvertedBitmap]::new($image,[Windows.Media.PixelFormats]::Bgra32,$null,0)
  $pixel=[byte[]]::new(4)
  $pixels.CopyPixels([Windows.Int32Rect]::new(192,120,1,1),$pixel,4,0)
  if($pixel[2] -lt 215 -or $pixel[1] -gt 35 -or $pixel[0] -gt 65){throw ('Thumbnail did not show the day layer: '+($pixel -join ','))}
  if($FixtureRendererRecovery){
    $recordPath=Join-Path $StateRoot ('minecodex/works/'+$selection+'.json')
    $recordBefore=[Convert]::ToBase64String([IO.File]::ReadAllBytes($recordPath))
    $revisionBefore=(Get-Content -LiteralPath $recordPath -Raw -Encoding UTF8|ConvertFrom-Json).revision
    $view.Edit.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if(!$results.rendererExitAttempted -or $results.count -ne 1 -or $manager.Controls.ConfirmationOverlay.Visibility -ne 'Visible' -or
      $manager.Controls.ConfirmationMessage.Text -notlike '编辑器意外退出*' -or $view.List.SelectedItem.Item.Work.Id -cne $selection -or
      !$window.IsEnabled -or !$window.IsVisible -or [Convert]::ToBase64String([IO.File]::ReadAllBytes($recordPath)) -cne $recordBefore){
      throw ('Renderer exit did not restore the workspace and preserve the saved work: '+$view.State.lastError)
    }
    $manager.Controls.ConfirmAcceptButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    $revisionAfter=(Get-Content -LiteralPath $recordPath -Raw -Encoding UTF8|ConvertFrom-Json).revision
    if($results.count -ne 2 -or $manager.Controls.ConfirmationOverlay.Visibility -ne 'Collapsed' -or $view.List.SelectedItem.Item.Work.Id -cne $selection -or
      $revisionAfter -le $revisionBefore -or ($results.last|ConvertFrom-Json).savedRevision -ne $revisionAfter){throw ('Retry did not reopen and save the selected work: '+$view.State.lastError)}
  }
  $completed=$results.count
  for($i=1;$i -lt $Cycles;$i++){
    $view.Edit.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($results.count -ne ($completed+$i) -or $view.List.SelectedItem.Item.Work.Id -ne $selection){
      throw "Workspace did not reopen and restore selection on cycle $($i+1): $($view.State.lastError)"
    }
    $editorResult=$results.last|ConvertFrom-Json
    if(!$editorResult.thumbnailSaved -or $editorResult.thumbnailError){throw ('Thumbnail replacement failed: '+$editorResult.thumbnailError)}
  }
  Save-WorkspaceEvidence
  $window.FindName('ThemesTab').RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.Panel.Visibility -ne 'Collapsed' -or $window.FindName('GalleryFilterPanel').Visibility -ne 'Visible'){
    throw 'Leaving Works did not restore the wallpaper controls.'
  }
  $view.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.List.SelectedItem.Item.Work.Id -ne $selection -or !$view.List.SelectedItem.ThumbnailImage){throw 'Returning to Works did not restore the saved thumbnail.'}
  if($EvidenceDirectory){
    [IO.File]::WriteAllText((Join-Path $EvidenceDirectory 'exits.json'),(ConvertTo-Json -InputObject $results.resources.ToArray() -Depth 6),[Text.UTF8Encoding]::new($false))
  }
  if(@($results.resources|Where-Object {!$_.processGroupExited}).Count){throw 'A WebView2 group remained active after closing.'}
  [ordered]@{
    cycles=$results.count;created=$view.List.Items.Count;selected=$selection
    editor=($results.last|ConvertFrom-Json);resources=$results.resources.ToArray();paging=$true;thumbnail=$true
    rendererRecovery=[bool]$FixtureRendererRecovery
  }
}
$initializer={
  param($window)
  $view=Initialize-MineCodexWorkspace -Window $window -StateRoot $StateRoot -SdkPackage $SdkPackage -SdkDirectory $SdkDirectory -NodeRuntime $NodeRuntime -Smoke:$Smoke -EditorEvidenceDirectory $editorEvidence -FixtureRendererRecovery:$FixtureRendererRecovery
  if(!$Smoke){return}
  $window.ShowActivated=$false
  $window.ShowInTaskbar=$false
  $window.WindowStartupLocation='Manual'
  $window.Left=-10000
  $window.Top=-10000
  $script:workspaceTest.Timer=[Windows.Threading.DispatcherTimer]::new()
  $script:workspaceTest.Timer.Interval=[timespan]::FromMilliseconds(100)
  $script:workspaceTest.Timer.Add_Tick({
    $manager=$script:SkinManager
    $test=$script:workspaceTest
    if((!$manager.StartupStarted -or $manager.Busy) -and [DateTime]::UtcNow -lt $test.Deadline){return}
    $test.Timer.Stop()
    try{$test.Output=Test-MineCodexWorkspaceCycle $manager $manager.Workspace}
    catch{$test.Error=$_.Exception.Message+' '+$manager.Workspace.Editor.probeFailure+' '+$_.ScriptStackTrace}
    finally{$manager.Window.Close()}
  })
  $script:workspaceTest.Timer.Start()
}
try{
  Show-DynamicSkinManager -InstallRoot $repo -StateRoot $StateRoot -PrepareOnly -WindowInitializer $initializer
  if(!$Smoke){return}
  if($script:workspaceTest.Error){throw $script:workspaceTest.Error}
  if(!$script:workspaceTest.Output){throw 'Workspace closed before the test finished.'}
  $script:workspaceTest.Output|ConvertTo-Json -Depth 8
}finally{if($script:workspaceTest.Timer){$script:workspaceTest.Timer.Stop()}}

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
$window=New-DynamicSkinManagerWindow -StateRoot $StateRoot
$editorEvidence=if($EvidenceDirectory){Join-Path $EvidenceDirectory 'editor'}
$view=Initialize-MineCodexWorkspace -Window $window -StateRoot $StateRoot -SdkPackage $SdkPackage -SdkDirectory $SdkDirectory -NodeRuntime $NodeRuntime -Smoke:$Smoke -EditorEvidenceDirectory $editorEvidence -FixtureRendererRecovery:$FixtureRendererRecovery
$results=$view.Editor
if(!$Smoke){$null=$window.ShowDialog();return}
$window.ShowActivated=$false
$window.ShowInTaskbar=$false
$window.WindowStartupLocation='Manual'
$window.Left=-10000
$window.Top=-10000
function Test-WorkspacePaging {
  $fixtureRows=@(for($i=1;$i -le 14;$i++){[pscustomobject]@{Id=[string]$i;Name=('作品 '+$i)}})
  $readRows={ $fixtureRows }.GetNewClosure()
  $pagingWindow=New-DynamicSkinManagerWindow -StateRoot $StateRoot
  try{
    $pagingView=Add-MineCodexWorkspaceView $pagingWindow $readRows {} {} {} {} {}
    $click=[Windows.Controls.Button]::ClickEvent
    $pagingView.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($pagingView.List.Items.Count -ne 12 -or !$pagingView.Next.IsEnabled){throw 'Works first page is incorrect.'}
    if($pagingView.List.Items[0].ThumbnailImage -or $pagingView.List.Items[0].Placeholder -cne '作品预览'){
      throw 'Works without a thumbnail did not show the preview placeholder.'
    }
    $pagingView.Next.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($pagingView.List.Items.Count -ne 2 -or $pagingView.List.Items[0].Id -ne '13'){throw 'Works second page is incorrect.'}
    $pagingView.List.SelectedIndex=1
    $pagingWindow.FindName('LocalNavButton').RaiseEvent([Windows.RoutedEventArgs]::new($click))
    $pagingView.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($pagingView.List.SelectedItem.Id -ne '14'){throw 'Works navigation lost the second-page selection.'}
  }finally{$pagingWindow.Close()}
}
function Test-WorkspaceRecovery {
  $testWindow=New-DynamicSkinManagerWindow -StateRoot $StateRoot
  $rows={ [pscustomobject]@{Id='one';Name='隔离作品'} }
  $attempt=@{count=0}
  $simulate={
    param($id)
    if($id -cne 'one'){throw 'Retry did not target the selected work.'}
    $attempt.count++
    if($attempt.count -eq 1){
      $failure=[InvalidOperationException]::new('需要安装或更新 Microsoft Edge WebView2 运行时。')
      $failure.Data['MineCodexRuntime']=$true
      throw $failure
    }
  }.GetNewClosure()
  try{
    $testView=Add-MineCodexWorkspaceView $testWindow $rows {} $simulate {} {} {}
    $click=[Windows.Controls.Button]::ClickEvent
    $testView.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    $testView.List.SelectedIndex=0
    $testView.Edit.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($testView.Retry.Visibility -ne 'Visible' -or $testView.Retry.Content -cne '重新检测' -or
      $testView.RuntimeDownload.Visibility -ne 'Visible' -or $testView.Status.Text -notlike '*WebView2*'){
      throw 'Workspace did not expose WebView2 recovery actions.'
    }
    $testView.Retry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($attempt.count -ne 2 -or $testView.Retry.Visibility -ne 'Collapsed' -or
      $testView.RuntimeDownload.Visibility -ne 'Collapsed' -or $testView.List.SelectedItem.Id -cne 'one'){
      throw 'Workspace did not restore the selected work after a successful retry.'
    }
  }finally{$testWindow.Close()}
}
function Test-WorkspaceActiveWork {
  $root=Join-Path $StateRoot 'active-work-fixture'
  $file=Join-Path $root 'minecodex/active-work.json'
  $first='a'*32;$second='b'*32
  $rows={ [pscustomobject]@{Id=$first;Name='作品甲'};[pscustomobject]@{Id=$second;Name='作品乙'} }.GetNewClosure()
  $testWindow=New-DynamicSkinManagerWindow -StateRoot $StateRoot
  try{
    $null=New-Item -ItemType Directory -Path (Join-Path $root 'minecodex') -Force
    [IO.File]::WriteAllText($file,'{"v":1,"id":"'+('c'*32)+'"}')
    $testView=Add-MineCodexWorkspaceView $testWindow $rows {} {} {} {} {} {} $root
    $click=[Windows.Controls.Button]::ClickEvent
    $testView.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if(Test-Path -LiteralPath $file){throw 'A selection for a missing work was not cleared.'}
    if($testView.ApplyWork.IsEnabled -or $testView.RemoveWork.Visibility -ne 'Collapsed'){throw 'Apply controls were active without a selection.'}
    $testView.List.SelectedIndex=0
    if(!$testView.ApplyWork.IsEnabled){throw 'Apply was unavailable for a selected work.'}
    $testView.ApplyWork.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if(([IO.File]::ReadAllText($file)) -cne ('{"v":1,"id":"'+$first+'"}')){throw 'Apply did not write the selected work.'}
    if($testView.ApplyWork.IsEnabled -or $testView.RemoveWork.Visibility -ne 'Visible' -or $testView.Status.Text -notlike '已应用*'){
      throw 'Apply did not update the workspace controls.'
    }
    $testView.List.SelectedIndex=1
    if(!$testView.ApplyWork.IsEnabled){throw 'Apply was unavailable for another work.'}
    $testView.ApplyWork.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if(([IO.File]::ReadAllText($file)) -cne ('{"v":1,"id":"'+$second+'"}')){throw 'Apply did not replace the selected work.'}
    if(@(Get-ChildItem -LiteralPath (Join-Path $root 'minecodex') -Filter '*.tmp').Count){throw 'Atomic apply left a temporary file.'}
    $testView.RemoveWork.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if((Test-Path -LiteralPath $file) -or $testView.RemoveWork.Visibility -ne 'Collapsed' -or !$testView.ApplyWork.IsEnabled){
      throw 'Remove did not clear the applied work.'
    }
  }finally{$testWindow.Close()}
}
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
try{
  $window.Show()
  $click=[Windows.Controls.Button]::ClickEvent
  $view.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.Panel.Visibility -ne 'Visible' -or $view.List.Items.Count -ne 0){throw 'Works view did not open empty.'}
  if($window.FindName('GalleryFilterPanel').Visibility -ne 'Collapsed'){throw 'Works view displayed wallpaper filters.'}
  $view.Create.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($results.count -ne 1 -or $view.List.Items.Count -ne 1 -or $null -eq $view.List.SelectedItem){
    throw "Create and return did not restore the selected work (opened=$($results.count), works=$($view.List.Items.Count)): $($view.State.lastError)"
  }
  $selection=$view.List.SelectedItem.Id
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
    if(!$results.rendererExitAttempted -or $results.count -ne 1 -or $view.Retry.Visibility -ne 'Visible' -or
      $view.Status.Text -notlike '编辑器意外退出*' -or $view.List.SelectedItem.Id -cne $selection -or
      !$window.IsEnabled -or !$window.IsVisible -or [Convert]::ToBase64String([IO.File]::ReadAllBytes($recordPath)) -cne $recordBefore){
      throw ('Renderer exit did not restore the workspace and preserve the saved work: '+$view.State.lastError)
    }
    $view.Retry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    $revisionAfter=(Get-Content -LiteralPath $recordPath -Raw -Encoding UTF8|ConvertFrom-Json).revision
    if($results.count -ne 2 -or $view.Retry.Visibility -ne 'Collapsed' -or $view.List.SelectedItem.Id -cne $selection -or
      $revisionAfter -le $revisionBefore -or ($results.last|ConvertFrom-Json).savedRevision -ne $revisionAfter){throw ('Retry did not reopen and save the selected work: '+$view.State.lastError)}
  }
  $completed=$results.count
  for($i=1;$i -lt $Cycles;$i++){
    $view.Edit.RaiseEvent([Windows.RoutedEventArgs]::new($click))
    if($results.count -ne ($completed+$i) -or $view.List.SelectedItem.Id -ne $selection){
      throw "Workspace did not reopen and restore selection on cycle $($i+1): $($view.State.lastError)"
    }
    $editorResult=$results.last|ConvertFrom-Json
    if(!$editorResult.thumbnailSaved -or $editorResult.thumbnailError){throw ('Thumbnail replacement failed: '+$editorResult.thumbnailError)}
  }
  Save-WorkspaceEvidence
  Test-WorkspacePaging
  Test-WorkspaceRecovery
  Test-WorkspaceActiveWork
  $window.FindName('LocalNavButton').RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.Panel.Visibility -ne 'Collapsed' -or $window.FindName('GalleryFilterPanel').Visibility -ne 'Visible'){
    throw 'Leaving Works did not restore the wallpaper controls.'
  }
  $view.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
  if($view.List.SelectedItem.Id -ne $selection -or !$view.List.SelectedItem.ThumbnailImage){throw 'Returning to Works did not restore the saved thumbnail.'}
  [ordered]@{
    cycles=$results.count;created=$view.List.Items.Count;selected=$view.List.SelectedItem.Id
    editor=($results.last|ConvertFrom-Json);resources=$results.resources.ToArray();paging=$true;runtimeRetry=$true;thumbnail=$true;activeWorkControls=$true
    rendererRecovery=[bool]$FixtureRendererRecovery
  }|
    ConvertTo-Json -Depth 8
}finally{$window.Close()}

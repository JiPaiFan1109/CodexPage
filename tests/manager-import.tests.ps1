param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=60){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/cloud-catalog.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'scripts/update-ui.ps1');. (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-import-'+[guid]::NewGuid().ToString('N'))
$state=Join-Path $root 'state';$source=Join-Path $root '来源 文件'
$null=[IO.Directory]::CreateDirectory($state);$null=[IO.Directory]::CreateDirectory((Join-Path $source '子目录'))
function New-Picture([string]$Path,[string]$Color){
  # Small, but different enough to be recognised as separate wallpapers.
  $bitmap=[Drawing.Bitmap]::new(96,54);$graphics=[Drawing.Graphics]::FromImage($bitmap)
  try{$graphics.Clear([Drawing.ColorTranslator]::FromHtml($Color));$bitmap.Save($Path,[Drawing.Imaging.ImageFormat]::Png)}finally{$graphics.Dispose();$bitmap.Dispose()}
}
function Save-Scene([string]$Name){
  if(!$PreviewDirectory){return}
  $window.UpdateLayout();$pixels=[Windows.Media.Imaging.RenderTargetBitmap]::new([int]$window.ActualWidth,[int]$window.ActualHeight,96,96,[Windows.Media.PixelFormats]::Pbgra32);$pixels.Render($window)
  $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($pixels))
  $null=New-Item $PreviewDirectory -ItemType Directory -Force;$stream=[IO.File]::Create((Join-Path $PreviewDirectory ($Name+'.png')));try{$encoder.Save($stream)}finally{$stream.Dispose()}
}
function Wait-Import([scriptblock]$During){
  $watch=[Diagnostics.Stopwatch]::StartNew()
  while($ui.Busy -and $watch.Elapsed.TotalSeconds -lt 120){Pump 40;if($During){& $During};Complete-DynamicManagerWork}
  Assert (!$ui.Busy) 'Import did not finish'
}
Add-Type -AssemblyName System.Drawing
$window=$null
try{
  $one=Join-Path $source 'a 晨光.png';$two=Join-Path $source 'b.png';$three=Join-Path $source 'c.PNG'
  New-Picture $one '#336699';New-Picture $two '#993366';New-Picture $three '#669933'
  $broken=Join-Path $source 'd 损坏.jpg';[IO.File]::WriteAllText($broken,'not a picture')
  $note=Join-Path $source 'readme.txt';[IO.File]::WriteAllText($note,'text')
  New-Picture (Join-Path $source '子目录/nested.png') '#000000'
  $system=Join-Path $source 'desktop.ini';[IO.File]::WriteAllText($system,'x');[IO.File]::SetAttributes($system,'Hidden,System')

  # One list of formats drives the dialogs, dropping and the worker.
  Assert ((Get-DynamicImportKind 'X.JPEG') -eq 'Image' -and (Get-DynamicImportKind 'x.GIF') -eq 'Video' -and (Get-DynamicImportKind 'x.mkv') -eq 'Video' -and !(Get-DynamicImportKind 'x.txt') -and !(Get-DynamicImportKind 'folder')) 'Wrong import kind'
  Assert ((Get-DynamicStudioImportFilter Image) -match '^图片\|\*\.png;.*\*\.avif$' -and (Get-DynamicStudioImportFilter Video) -match '^动图和视频\|\*\.gif;.*\*\.ogv$') 'Dialog filters changed'
  $picked=Get-DynamicImportFiles @($two,$note,$source,$two)
  Assert (($picked.Files|ForEach-Object {[IO.Path]::GetFileName($_)}) -join ',' -ceq 'b.png,a 晨光.png,c.PNG,d 损坏.jpg') ('Wrong files: '+($picked.Files -join ','))
  Assert ($picked.Ignored -eq 2) ('The text file was selected and is in the folder. Hidden files of Windows do not count: '+$picked.Ignored)
  # The scan runs in the window. It ends with the first file beyond the limit.
  $crowd=Join-Path $root 'crowd';$null=[IO.Directory]::CreateDirectory($crowd)
  foreach($n in 1..140){[IO.File]::Create((Join-Path $crowd "$n.jpg")).Dispose()}
  $picked=Get-DynamicImportFiles @($crowd,$one) 100
  Assert ($picked.Exceeded -and $picked.Files.Count -eq 101) "The scan went on after the limit: $($picked.Files.Count)"
  $picked=Get-DynamicImportFiles ([IO.Directory]::GetFiles($crowd)) 100
  Assert ($picked.Exceeded -and $picked.Files.Count -eq 101) "Selected files were read after the limit: $($picked.Files.Count)"
  Assert (!(Get-DynamicImportFiles @($source) 4).Exceeded) 'A folder within the limit was refused'

  $window=New-DynamicSkinManagerWindow -StateRoot $state;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000;$window.Width=1200;$window.Height=700
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$state;InstallRoot=$repo;ModuleRoot=(Join-Path $repo 'scripts');Items=@();Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$null;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$false};Timer=$timer}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls;Initialize-DynamicManagerDrag;Register-DynamicManagerClosingGuard $window
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $window.Show();Update-DynamicManagerList;Pump

  # Use the real menu and file filters without opening a native picker.
  $showDialog=${function:Show-DynamicManagerDialog}
  $seenPickers=[Collections.Generic.List[string]]::new()
  function Show-DynamicManagerDialog {
    param($Dialog,[switch]$FilePicker)
    Assert ($FilePicker -and $Dialog.Multiselect -and !$c.ImportPanel.IsVisible) 'The import menu must close before the file picker'
    $seenPickers.Add($Dialog.Title+'|'+$Dialog.Filter)
    return $false
  }
  try{
    foreach($kind in 'Image','Video'){
      $c.ImportButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
      $window.UpdateLayout()
      $button=$c['Import'+$kind+'Button']
      Assert ($button.IsVisible -and $button.IsEnabled -and $button.IsTabStop -and $button.Focusable) "Missing keyboard action: $kind"
      $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
      $title=if($kind -eq 'Image'){'导入图片'}else{'导入视频'}
      Assert ($seenPickers.Count -eq 1 -and $seenPickers[0] -ceq ($title+'|'+(Get-DynamicStudioImportFilter $kind))) "Wrong picker: $kind"
      $seenPickers.Clear()
    }
  }finally{${function:Show-DynamicManagerDialog}=$showDialog}

  # A drag shows what would happen and starts nothing by itself.
  $drop=[Windows.DataObject]::new([Windows.DataFormats]::FileDrop,[string[]]@($one,$two,$note))
  Assert ((Update-DynamicDropHint $drop) -eq [Windows.DragDropEffects]::Copy -and $c.DropHint.IsVisible -and $c.DropHintTitle.Text -match '2 个') ('Wrong drop hint: '+$c.DropHintTitle.Text)
  Save-Scene 'drop-hint'
  Hide-DynamicDropHint
  Assert (!$c.DropHint.IsVisible -and !$ui.Busy) 'The drop hint stayed open'
  $text=[Windows.DataObject]::new([Windows.DataFormats]::FileDrop,[string[]]@($note))
  Assert ((Update-DynamicDropHint $text) -eq [Windows.DragDropEffects]::None -and $c.DropHintTitle.Text -match '不能') 'Unsupported files look importable'
  Hide-DynamicDropHint
  $ui.Busy=$true
  Assert ((Update-DynamicDropHint $drop) -eq [Windows.DragDropEffects]::None -and $c.DropHintTitle.Text -match '现在还不能') 'A busy manager accepts files'
  Hide-DynamicDropHint;$ui.Busy=$false
  $drop=[Windows.DataObject]::new([Windows.DataFormats]::FileDrop,[IO.Directory]::GetFiles($crowd))
  Assert ((Update-DynamicDropHint $drop) -eq [Windows.DragDropEffects]::None -and $c.DropHintTitle.Text -match '最多导入 100 个') ('Too many dragged files look importable: '+$c.DropHintTitle.Text)
  Hide-DynamicDropHint
  Assert (!(Start-DynamicManagerImport @($note)) -and !$ui.Busy -and $c.ToastMessage.Text -match '没有可以导入.*跳过了 1 个') 'Unsupported files started an import'
  Assert (!(Start-DynamicManagerImport @($crowd)) -and !$ui.Busy -and $c.ToastMessage.Text -match '超过 100 个.*分批') ('A crowded folder: '+$c.ToastMessage.Text)
  Assert (!(Start-DynamicManagerImport @(1..101|ForEach-Object {Join-Path $source "$_.png"})) -and $c.ToastMessage.Text -match '100') 'An oversized batch was accepted'

  # One damaged file must not cost the others, and the reason is shown.
  Assert (Start-DynamicManagerImport @($one,$broken,$two,$note)) 'Batch did not start'
  Assert ($c.CancelMediaDownloadButton.IsVisible -and $c.CancelMediaDownloadButton.Content -eq '停止导入') 'A batch cannot be stopped'
  Save-Scene 'batch-progress'
  $captions=[Collections.Generic.List[string]]::new();Wait-Import {$captions.Add($c.StatusText.Text)}
  Assert (@($captions|Where-Object {$_ -match '（\d/3）'}).Count) ('Batch progress is missing: '+(($captions|Select-Object -Unique) -join ' | '))
  Assert (@($ui.Items).Count -eq 2 -and @($ui.Items|Where-Object IsAvailable).Count -eq 2) "Expected two wallpapers, got $(@($ui.Items).Count)"
  Assert ($c.ConfirmationOverlay.IsVisible -and $c.ConfirmationTitle.Text -eq '1 个文件未能导入' -and $c.ConfirmationMessage.Text -match '已导入 2 张壁纸' -and $c.ConfirmationMessage.Text -match 'd 损坏\.jpg：.*确认文件能正常打开' -and $c.ConfirmationMessage.Text -match '跳过了 1 个格式不支持的文件') ('Unclear result: '+$c.ConfirmationMessage.Text)
  Assert (!$c.CancelMediaDownloadButton.IsVisible -and $ui.Selected.Name -eq 'a 晨光') 'The first imported wallpaper is not selected'
  Save-Scene 'batch-result'
  Complete-DynamicManagerConfirmation $false

  # One usable file among unsupported ones: the skipped files are named with it, also when it fails.
  Assert (Start-DynamicManagerImport @($one,$note,$note)) 'Mixed selection did not start';Wait-Import
  Assert ($c.ToastMessage.Text -match '1 张已在库中，跳过了 2 个格式不支持的文件。$') ('Skipped files were not mentioned: '+$c.ToastMessage.Text)
  Assert (Start-DynamicManagerImport @($broken,$note)) 'Damaged selection did not start';Wait-Import
  Assert ($c.ConfirmationTitle.Text -eq '1 个文件未能导入' -and $c.ConfirmationMessage.Text -match '没有导入新的壁纸，跳过了 1 个格式不支持的文件。' -and $c.ConfirmationMessage.Text -match 'd 损坏\.jpg：') ('Skipped files were lost: '+$c.ConfirmationMessage.Text)
  Complete-DynamicManagerConfirmation $false

  # Known files are recognised. Nothing is imported twice.
  Assert (Start-DynamicManagerImport @($one,$two,$three)) 'Second batch did not start';Wait-Import
  Assert (@($ui.Items).Count -eq 3 -and !$c.ConfirmationOverlay.IsVisible -and $c.ToastMessage.Text -eq '预览模式 · 已导入 1 张壁纸，2 张已在库中。') ('Wrong summary: '+$c.ToastMessage.Text)

  # Stopping keeps finished files and leaves the rest untouched.
  foreach($n in 1..6){New-Picture (Join-Path $source "stop$n.png") ('#10{0}0{0}0' -f $n)}
  Assert (Start-DynamicManagerImport @(1..6|ForEach-Object {Join-Path $source "stop$_.png"})) 'Third batch did not start'
  $script:stopped=$false
  Wait-Import {if(!$script:stopped -and $c.StatusText.Text -match '（[12]/6）'){$script:stopped=$true;$c.CancelMediaDownloadButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))}}
  Assert ($script:stopped -and @($ui.Items).Count -lt 9 -and $c.ToastMessage.Text -match '未处理') ("Stop was ignored: $(@($ui.Items).Count) "+$c.ToastMessage.Text)

  # Pasting: files as they are, a copied picture as a new file that is removed afterwards.
  New-Picture (Join-Path $source 'paste.png') '#445566'
  Assert (Invoke-DynamicManagerPaste ([Windows.DataObject]::new([Windows.DataFormats]::FileDrop,[string[]]@((Join-Path $source 'paste.png'))))) 'Copied files were not imported';Wait-Import
  Assert ($ui.Selected.Name -eq 'paste') 'Copied file is not selected'
  $bitmap=[Windows.Media.Imaging.BitmapSource]::Create(64,36,96,96,[Windows.Media.PixelFormats]::Bgra32,$null,[byte[]](1..(64*36*4)|ForEach-Object {if($_%4){200}else{0}}),256)
  $data=[Windows.DataObject]::new();$data.SetImage($bitmap)
  Assert (Invoke-DynamicManagerPaste $data) 'Copied picture was not imported';Wait-Import
  Assert ($ui.Selected.Name -match '^粘贴的图片 \d+-\d+ \d\d\.\d\d\.\d\d$' -and $ui.Selected.IsAvailable) ('Pasted picture: '+$ui.Selected.Name)
  $check=[Drawing.Bitmap]::FromFile($ui.Selected.MediaPath)
  try{Assert ($check.GetPixel(5,5).A -eq 255 -and $check.GetPixel(5,5).R -eq 200) 'An empty alpha channel made the pasted picture invisible'}finally{$check.Dispose()}
  Assert (@(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'codexpage-paste-*'|Where-Object CreationTimeUtc -gt ([datetime]::UtcNow.AddMinutes(-3))).Count -eq 0) 'The temporary copy of a pasted picture was left behind'
  # A large photo exceeds the 10 MB limit as PNG. It is stored as JPEG instead of being refused.
  $noise=[byte[]]::new(2200*1600*3);[Random]::new(7).NextBytes($noise)
  $large=[Windows.Media.Imaging.BitmapSource]::Create(2200,1600,96,96,[Windows.Media.PixelFormats]::Bgr24,$null,$noise,2200*3)
  $stream=[IO.MemoryStream]::new();$encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($large));$encoder.Save($stream)
  Assert ($stream.Length -gt 10MB) 'The large picture fixture is too small'
  foreach($format in 'PNG','Bitmap'){
    $data=[Windows.DataObject]::new();if($format -eq 'PNG'){$data.SetData('PNG',$stream)}else{$data.SetData([Windows.DataFormats]::Bitmap,$large)}
    $file=Save-DynamicPastedImage $data
    try{
      Assert ([IO.Path]::GetExtension($file) -eq '.jpg' -and (Get-Item -LiteralPath $file).Length -lt 10MB -and @(Get-ChildItem -LiteralPath (Split-Path $file)).Count -eq 1) "Large $format picture: $file"
      $check=[Drawing.Bitmap]::FromFile($file);try{Assert ($check.Width -eq 2200 -and $check.Height -eq 1600) 'The large picture was cut'}finally{$check.Dispose()}
    }finally{Remove-DynamicPastedFile $file}
    Assert (!(Test-Path -LiteralPath (Split-Path $file))) 'A temporary picture was left behind'
  }
  Assert (!(Invoke-DynamicManagerPaste ([Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,'words'))) -and $c.ToastMessage.Text -match '没有图片.*CodexPage 码') 'Pasted text was not explained'
  # A message with a code opens the import prompt with that code. Nothing is imported unasked.
  $prompted=[Collections.Generic.List[string]]::new()
  $prompt=${function:Invoke-DynamicWorkAction};$previous=$ui.Workspace
  function Invoke-DynamicWorkAction {param($Action,$Item,$InputText,$Prefill)$prompted.Add("$Action|$InputText|$Prefill")}
  try{
    $ui.Workspace=[pscustomobject]@{State=@{}}
    foreach($text in '送你一件作品：cp-7k2qx9m4abcdef。',' MC1.abc_-1 '){Assert (Invoke-DynamicManagerPaste ([Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,$text))) ('Code ignored: '+$text)}
    Assert (($prompted -join ' ') -ceq 'Adopt||CP-7K2QX9M4ABCDEF Adopt||MC1.abc_-1') ('Wrong prompts: '+($prompted -join ' '))
    Assert (!(Invoke-DynamicManagerPaste ([Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,'words'))) -and $prompted.Count -eq 2) 'Any text opened the prompt'
    foreach($text in 'private text','CP-7K2QX9M4ABCDEF CP-7K2QX9M4ABCDEG',('MC1.'+('x'*65533))){
      Assert (!(Get-DynamicClipboardCode ([Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,$text)))) 'Unrelated, ambiguous or oversize clipboard contents were prefilled'
    }
    $legacy='MC1.abc-CP-7K2QX9M4ABCDEF-xyz'
    Assert ((Get-DynamicClipboardCode ([Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,$legacy))) -ceq $legacy) 'Extracted a nested cloud code from a legacy code'
    # This fits on the clipboard. Comparing every pair used to take several seconds.
    $many=(1..3600|ForEach-Object {'CP-{0:D14}' -f $_}) -join ' '
    $elapsed=Measure-Command {$result=Get-MineCodexCloudCode $many}
    Assert (!$result -and $elapsed.TotalSeconds -lt 2) "Slow or ambiguous recognition: $elapsed"
    $dialog=New-DynamicWorkDialog Adopt $null 'CP-7K2QX9M4ABCDEF'
    try{
      $field=$dialog.Tag;$ok=$dialog.Content.Children[3].Children[1]
      Assert ($field.Text -ceq 'CP-7K2QX9M4ABCDEF' -and $field.Name -eq 'CodeInput') 'The code was not filled in'
      Assert (!$field.AcceptsReturn -and $ok.IsDefault) 'Enter must confirm the import'
      $first='CP-7K2QX9M4ABCDEF';$second='CP-7K2QX9M4ABCDEG'
      foreach($sample in @(
        @("送你一件作品`r`ncp7k2qx9m4abcdef。",$first),@(" `n$legacy`r`n",$legacy),
        @("$first`ncp7k2qx9m4abcdef",$first),@("a`rb`nc`r`nd",'a b c d'),
        @("$first`r`n$second","$first $second"),@("$legacy`n$second","$legacy $second"),@("MC1.abc`nMC1.def",'MC1.abc MC1.def')
      )){
        $data=[Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,$sample[0])
        $paste=[Windows.DataObjectPastingEventArgs]::new($data,$false,[Windows.DataFormats]::UnicodeText)
        $field.RaiseEvent($paste)
        # WPF inserts this text after Pasting, with its usual selection, length limit and undo.
        $value=$paste.DataObject.GetData($paste.FormatToApply)
        Assert (!$paste.CommandCancelled -and $value -ceq $sample[1]) "Wrong paste: $value"
        $field.Text=$value
        if($value -in "$first $second","$legacy $second",'MC1.abc MC1.def'){
          $ok.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
          Assert ($null -eq $dialog.DialogResult -and $field.Text -ceq $value -and !$ok.IsEnabled -and $dialog.Content.Children[2].Children[1].Text -match '好几个码.*只留下一个') 'Multiple codes must stay editable with a clear explanation'
          $field.Text=$first
          Assert ($ok.IsEnabled -and $dialog.Content.Children[2].Children[1].Text -ceq '码格式正确') 'Warning remained after editing'
        }
      }
      $field.Text='CP-123'
      Assert (!$ok.IsEnabled -and [Windows.Automation.AutomationProperties]::GetItemStatus($field) -eq '格式有误') 'Incomplete code is not identified'
      $clear=$dialog.Content.Children[2].Children[0].Children[1]
      $clear.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
      Assert (!$field.Text -and !$ok.IsEnabled -and $clear.Visibility -eq 'Collapsed') 'Clearing the code did not reset the form'
      $field.Text=' ';Assert (!$ok.IsEnabled) 'Empty code can be accepted'
      $field.Text='MC1.'+('a'*65532)
      $field.Measure([Windows.Size]::new(420,500));$field.Arrange([Windows.Rect]::new(0,0,420,136));$field.UpdateLayout()
      Assert ($field.MaxLength -eq 65536 -and $field.Text.Length -eq 65536 -and $field.TextWrapping -eq 'Wrap' -and
        $field.VerticalScrollBarVisibility -eq 'Auto' -and $field.ActualHeight -eq 112 -and $ok.IsEnabled -and $ok.IsDefault) 'Long code field or default action'
    }finally{$dialog.Close()}

    # Exercise title-bar import and cover sharing without accessing the system clipboard.
    $readCode=${function:Get-DynamicClipboardCode}
    function Get-DynamicClipboardCode {return 'CP-7K2QX9M4ABCDEF'}
    try{
      $ui.Selected=@{Kind='Theme';Work=@{Id='ticket'};IsAvailable=$true}
      Update-DynamicManagerButtons
      $window.UpdateLayout()
      foreach($button in $c.HeaderImportCodeButton,$c.HeroShareButton){
        Assert ($button.IsTabStop -and $button.Focusable -and $button.IsEnabled -and $button.IsVisible -and $button.ToolTip) ('Inaccessible ticket '+$button.Name)
        $expect=if($button -eq $c.HeroShareButton){'Share||'}else{'Adopt||CP-7K2QX9M4ABCDEF'}
        foreach($key in 'Return','Space'){
          $prompted.Clear()
          foreach($eventType in [Windows.Input.Keyboard]::KeyDownEvent,[Windows.Input.Keyboard]::KeyUpEvent){
            $eventArgs=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($button),0,[Windows.Input.Key]$key)
            $eventArgs.RoutedEvent=$eventType;$button.RaiseEvent($eventArgs)
          }
          Assert ($prompted.Count -eq 1 -and $prompted[0] -ceq $expect) ($button.Name+' '+$key+' action: '+($prompted -join ','))
        }
      }
      $prompted.Clear()
      $c.ContextShareButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
      Assert ($prompted.Count -eq 1 -and $prompted[0] -ceq 'Share||') 'Cover and menu actions diverge'
    }finally{
      ${function:Get-DynamicClipboardCode}=$readCode
      Close-DynamicStudioMenus
      $ui.Selected=$c.WallpaperList.SelectedItem.Item
    }
  }finally{${function:Invoke-DynamicWorkAction}=$prompt;$ui.Workspace=$previous}

  # A choice made while something else runs is explained instead of disappearing.
  $count=@($ui.Items).Count;$c.ToastPanel.Visibility='Collapsed';$ui.Busy=$true
  try{Assert (!(Start-DynamicManagerImport (Join-Path $source 'paste.png')) -and $c.ToastPanel.IsVisible -and $c.ToastMessage.Text -match '没有导入') 'A selection was dropped without a word'}finally{$ui.Busy=$false}
  Assert (@($ui.Items).Count -eq $count) 'An import started although the manager was busy'

  # Closing during a batch waits for the current file, then closes.
  foreach($n in 1..5){New-Picture (Join-Path $source "close$n.png") ('#{0}02040' -f $n)}
  Assert (Start-DynamicManagerImport @(1..5|ForEach-Object {Join-Path $source "close$_.png"})) 'Last batch did not start'
  Pump 200;$window.Close();Assert $window.IsVisible 'The window closed during an import'
  Wait-Import;Assert (!$window.IsVisible) 'The window stayed open after the import stopped'
  'PASS dropping, selecting and pasting several files, partial failures, stopping, duplicates and closing'
}finally{
  if($window -and $window.IsVisible){if($ui){$ui.Busy=$false;$ui.MediaDownload=$null};$window.Close()}
  foreach($name in 'ToastTimer','ProgressDismiss','DropTimer'){if($ui.$name){$ui.$name.Stop()}}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-import-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}

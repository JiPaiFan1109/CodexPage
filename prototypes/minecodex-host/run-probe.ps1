param(
  [string]$SdkPackage,
  [string]$SdkDirectory,
  [Parameter(Mandatory=$true)][string]$StateRoot,
  [switch]$Smoke,
  [switch]$InManager,
  [string]$NodeRuntime,
  [string]$WorkRoot,
  [string]$WorkId,
  $ManagerWindow,
  [hashtable]$ManagerResult,
  [switch]$ReuseEditorFiles,
  [ValidateRange(0,20000)][int]$FixturePickerDelayMs,
  [switch]$FixtureSaveConflict,
  [switch]$FixtureNativeLibrary,
  [switch]$FixtureRendererExit,
  [switch]$FixtureKeyboard,
  [switch]$FixtureMessageSize,
  [switch]$FixtureStartupFrames,
  [switch]$FixturePresetCatalog,
  [switch]$FixtureBlockedDownload,
  [switch]$FixtureManagerApply,
  [switch]$FixtureFileDrop,
  [switch]$FixtureUnseen,
  [switch]$StartPresetGallery,
  [ValidateSet('gallery-giyu','gallery-shinobu','gallery-rengoku','gallery-mitsuri','gallery-muichiro',
    'gallery-obanai','gallery-sanemi','gallery-tengen','gallery-gyomei','bit','term','fortune','gallery-paddock',
    'giyu','paddock')][string]$GalleryTheme='gallery-giyu',
  [string]$CaptureScenes,
  [ValidateSet('none','saved','failed','late','duplicate','crash','worker-exit')][string]$FixtureWindowClose='none',
  [switch]$FixtureReadyTimeout,
  [string]$FixtureRuntime,
  [string]$EditorEvidenceDirectory,
  [hashtable]$ExitTrace
)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'worker-proxy.ps1')
if([bool]$SdkPackage -eq [bool]$SdkDirectory){throw 'Pass either the WebView2 SDK package or an extracted SDK directory.'}
if($WorkId -and $WorkId -cnotmatch '^[a-f0-9]{32}$'){throw 'Invalid editor work ID.'}
if([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA'){throw 'Run with Windows PowerShell -STA.'}
$StateRoot=[IO.Path]::GetFullPath($StateRoot)
if((Test-Path -LiteralPath $StateRoot) -and !$ReuseEditorFiles){throw 'Use a fresh directory for this prototype.'}
if($FixtureRendererExit -and (!$Smoke -or !$NodeRuntime -or $ReuseEditorFiles)){
  throw 'Renderer exit fixture requires a fresh editor smoke directory.'
}
if($FixtureReadyTimeout -and (!$Smoke -or !$NodeRuntime)){throw 'Ready timeout fixtures require an editor smoke run.'}
if($FixtureKeyboard -and (!$Smoke -or !$NodeRuntime -or $FixtureSaveConflict)){throw 'Keyboard fixture requires an editor smoke run without a save conflict.'}
if($FixtureMessageSize -and (!$Smoke -or !$NodeRuntime)){throw 'Message size fixture requires an editor smoke run.'}
if($FixtureStartupFrames -and (!$Smoke -or !$NodeRuntime -or $InManager -or $ManagerWindow)){throw 'Startup frames require a standalone editor smoke run.'}
if($CaptureScenes -and (!$Smoke -or !$NodeRuntime)){throw 'Captures require an editor smoke run.'}
if($FixturePresetCatalog -and (!$Smoke -or !$NodeRuntime -or $InManager -or $ManagerWindow)){throw 'Preset catalog fixtures require a standalone editor smoke run.'}
if($StartPresetGallery -and ($Smoke -or !$NodeRuntime -or $InManager -or $ManagerWindow)){throw 'The preset gallery starts in a visible standalone editor.'}
$testingWindowClose=$FixtureWindowClose -ne 'none'
if($testingWindowClose -and (!$Smoke -or !$NodeRuntime)){throw 'Window close fixture requires an editor smoke run.'}
if($FixtureManagerApply){
  if(!$Smoke -or !$NodeRuntime -or $WorkRoot -or $ReuseEditorFiles){throw 'Use a fresh managed-apply fixture.'}
  $ManagerResult=@{}
}
if($FixtureFileDrop -and (!$Smoke -or !$NodeRuntime -or $WorkRoot -or $ReuseEditorFiles)){throw 'Use a fresh editor smoke run for dropped files.'}
if($FixtureBlockedDownload -and ($FixtureWindowClose -ne 'saved' -or $WorkRoot -or $ReuseEditorFiles)){throw 'Use the saved window-close fixture with a fresh profile.'}
if($FixtureUnseen -and ($FixtureWindowClose -ne 'saved' -or $FixtureBlockedDownload -or $InManager -or $ManagerWindow)){throw 'Use the saved window-close fixture of a standalone editor.'}
if($FixtureRuntime -and (!$Smoke -or $FixtureRuntime -cnotin 'missing','old')){throw 'Use missing or old runtime fixtures in a smoke run.'}
if($FixtureSaveConflict -and (!$Smoke -or !$NodeRuntime -or $WorkId)){throw 'Conflict injection requires a fresh fixture work.'}
$repo=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$page=Join-Path $PSScriptRoot 'editor.html'
if(!(Test-Path -LiteralPath $page -PathType Leaf)){
  $page=Join-Path $repo 'previews/minecodex-20261113/index.html'
}
$app=Join-Path $StateRoot 'editor';$store=Join-Path $StateRoot 'files'
$dll=if($SdkDirectory){(Resolve-Path -LiteralPath $SdkDirectory).Path}else{Join-Path $StateRoot 'sdk'}
foreach($path in $app,$store){$null=New-Item -ItemType Directory -Path $path -Force}
if(!$SdkDirectory){$null=New-Item -ItemType Directory -Path $dll -Force}
Add-Type -AssemblyName System.IO.Compression.FileSystem,System.Drawing,System.Windows.Forms,PresentationFramework,PresentationCore,WindowsBase
if(-not ('DynamicSkin.WindowCover' -as [type])){
  # The manager has this type already. Only a standalone editor compiles it.
  Add-Type -Path (Join-Path $repo 'scripts/manager-thumbnails.cs') -ReferencedAssemblies @([Windows.Controls.MediaElement].Assembly.Location,
    [Windows.Media.ImageSource].Assembly.Location,[Windows.DependencyObject].Assembly.Location,[Windows.Markup.IQueryAmbient].Assembly.Location)
}
$palette=Get-Content -LiteralPath (Join-Path $repo 'scripts/manager-theme-palette.json') -Raw -Encoding UTF8|ConvertFrom-Json
$tokens=@{bg='ThemeBrush37';card='ThemeSurface';line='ThemeFieldBorder';line2='ThemeField';ink='ThemeText';mute='MutedBrush';blue='ThemeBrush1';'blue-soft'='ThemeField'}
$readAppearance={
  $appearance=@{kind='appearance';theme='day';reducedMotion=![Windows.SystemParameters]::ClientAreaAnimation;palette=@{}}
  if($FixtureStartupFrames -or ($ManagerWindow -and $ManagerWindow.Resources['ManagerThemeController'].IsNight)){$appearance.theme='night'}
  foreach($key in $tokens.Keys){
    $entry=$palette|Where-Object key -eq $tokens[$key]|Select-Object -First 1
    if($entry){
      $value=$entry.($appearance.theme)
      if($value -cmatch '^#[0-9a-fA-F]{6}$'){$appearance.palette[$key]=$value}
    }
  }
  $appearance
}
$initialAppearance=& $readAppearance
$background=$initialAppearance.palette.bg
if(!$background){$background='#EEF3FA'}
$html=[IO.File]::ReadAllText($page)
$previewDirectory=Join-Path $repo 'engine/minecodex/previews'
if(Test-Path -LiteralPath (Join-Path $previewDirectory 'bit.png') -PathType Leaf){
  $html=$html.Replace('<html ','<html data-illustrated-covers ')
}
$head=[regex]::new('<head>',[Text.RegularExpressions.RegexOptions]::IgnoreCase)
$variables=($initialAppearance.palette.GetEnumerator()|ForEach-Object {'--'+$_.Key+':'+$_.Value}) -join ';'
$scheme=if($initialAppearance.theme -eq 'night'){'dark'}else{'light'}
if($scheme -eq 'dark'){$html=$html.Replace('<html ','<html data-host-night ')}
$initialStyle=@"
html:root{color-scheme:$scheme;$variables}
[data-host-night] :is(.btn:not(.pri), .seg button.on, .pop, .pitem:hover, .acard, .tcard, input, select, textarea, dialog){background:var(--card);color:var(--ink)}
[data-host-night] :is(.btn.pri, .bar.sel){color:var(--line2)}
[data-host-night] .btn.pri:hover{background:var(--blue);border-color:var(--ink)}
[data-host-night] .toast{color:var(--card)}
[data-host-night] .btn:not(.pri):hover{background:var(--blue-soft)}
"@
$html=$head.Replace($html,('<head><style>'+ $initialStyle + '</style>'),1)
[IO.File]::WriteAllText((Join-Path $app 'index.html'),$html,[Text.UTF8Encoding]::new($false))
Copy-Item -LiteralPath (Join-Path $repo 'engine/minecodex/icon-progress.cjs') -Destination (Join-Path $app 'icon-progress.js')
Copy-Item -LiteralPath (Join-Path $repo 'appearance/skin-manager.ico') -Destination (Join-Path $app 'skin-manager.ico')
Copy-Item -LiteralPath (Join-Path $repo 'engine/minecodex/work-summary.cjs') -Destination (Join-Path $app 'work-summary.js')
Copy-Item -LiteralPath (Join-Path $repo 'engine/minecodex/fortune-cards.cjs') -Destination (Join-Path $app 'fortune-cards.js')
Copy-Item -LiteralPath (Join-Path $repo 'engine/minecodex/todo-view.cjs') -Destination (Join-Path $app 'todo-view.js')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'community-launch-assets.js') -Destination (Join-Path $app 'community-launch-assets.js')
Copy-Item -LiteralPath (Join-Path $repo 'engine/minecodex/buddy-sheet.cjs') -Destination (Join-Path $app 'buddy-sheet.js')
foreach ($script in 'buddy-library.js','buddy-art.js','buddy-play.js','buddy-controls.js','live-buddy.js') {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $script) -Destination (Join-Path $app $script)
}
# Show only lightweight previews in the chooser until the user requests a theme.
if(Test-Path -LiteralPath $previewDirectory -PathType Container){
  $previewTarget=Join-Path $app 'previews'
  [void][IO.Directory]::CreateDirectory($previewTarget)
  Get-ChildItem -LiteralPath $previewDirectory -File|Where-Object {$_.Extension -in '.jpg','.png'}|ForEach-Object{
    $output=Join-Path $previewTarget $_.Name
    if(!(Test-Path -LiteralPath $output) -or (Get-Item -LiteralPath $output).LastWriteTimeUtc -ne $_.LastWriteTimeUtc){
      Copy-Item -LiteralPath $_.FullName -Destination $output -Force
    }
  }
}
$worker=$null
$replyTimer=$null
$appearanceTimer=$null
$core=$null
$openingProgress=if($ManagerWindow){$ManagerWindow.FindName('WorkProgress')}
if($openingProgress){$openingProgress.Value=40}
function Start-EditorWorker {
  if(!$WorkRoot){$WorkRoot=$StateRoot}
  $WorkRoot=[IO.Path]::GetFullPath($WorkRoot)
  if($WorkRoot.Length -le [IO.Path]::GetPathRoot($WorkRoot).Length){throw 'Use an isolated directory below the drive root.'}
  $WorkRoot=$WorkRoot.TrimEnd('\','/')
  $workerFile=Join-Path $repo 'engine/minecodex/editor-worker.mjs'
  $psi=[Diagnostics.ProcessStartInfo]::new()
  $psi.FileName=(Resolve-Path -LiteralPath $NodeRuntime).Path
  $psi.Arguments='"'+$workerFile+'" "'+$WorkRoot+'"'
  $psi.UseShellExecute=$false
  $psi.CreateNoWindow=$true
  $psi.RedirectStandardInput=$true
  $psi.RedirectStandardOutput=$true
  $psi.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
  if(!$WorkId){
    $creation=[Diagnostics.Process]::Start($psi)
    try{
      $creation.StandardInput.WriteLine('{"kind":"create","work":{"v":1,"meta":{"name":"Fixture"},"theme":{},"layers":[]}}')
      $created=$creation.StandardOutput.ReadLine()|ConvertFrom-Json
      if(!$created.ok -or $created.data.id -cnotmatch '^[a-f0-9]{32}$'){throw 'Could not create the editor fixture.'}
      $WorkId=$created.data.id
    }finally{$creation.StandardInput.Close();$creation.Dispose()}
  }
  Set-MineCodexWorkerProxy $psi $workerFile $WorkRoot
  $psi.Arguments+=' '+$WorkId
  if($FixtureBlockedDownload){
    $stub=Join-Path $repo 'tests/fixtures/blocked-preset.mjs'
    $psi.Arguments='--import "'+([Uri]$stub).AbsoluteUri+'" '+$psi.Arguments
  }
  if($Smoke -and $FixturePresetCatalog -and (Test-Path -LiteralPath (Join-Path $repo 'engine/minecodex/themes') -PathType Container)){
    $psi.Arguments+=' --fixture-source-themes'
  }
  return [pscustomobject]@{WorkId=$WorkId;Process=[Diagnostics.Process]::Start($psi)}
}
if($SdkDirectory){
  foreach($name in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll'){
    if(!(Test-Path -LiteralPath (Join-Path $dll $name) -PathType Leaf)){throw ('WebView2 SDK file missing: '+$name)}
  }
}else{
$archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $SdkPackage).Path)
try{
  foreach($entry in 'lib/net45/Microsoft.Web.WebView2.Core.dll','lib/net45/Microsoft.Web.WebView2.Wpf.dll','runtimes/win-x64/native/WebView2Loader.dll'){
    $assemblyPath=Join-Path $dll ([IO.Path]::GetFileName($entry))
    if(!(Test-Path -LiteralPath $assemblyPath)){
      [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($entry),$assemblyPath)
    }
  }
}finally{$archive.Dispose()}
}
if(($env:Path -split ';') -notcontains $dll){$env:Path=$dll+';'+$env:Path}
Add-Type -Path (Join-Path $dll 'Microsoft.Web.WebView2.Core.dll'),(Join-Path $dll 'Microsoft.Web.WebView2.Wpf.dll')
$runtime=try{
  if($FixtureRuntime -eq 'old'){'117.0.2045.60'}
  elseif(!$FixtureRuntime){[Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString()}
}catch{
  if(!$_.Exception.InnerException -or $_.Exception.InnerException.GetType().Name -ne 'WebView2RuntimeNotFoundException'){throw}
}
if(!$runtime -or [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::CompareBrowserVersions($runtime,'118.0.2088.41') -lt 0){
  $runtimeError=[InvalidOperationException]::new('需要安装或更新 Microsoft Edge WebView2 运行时。')
  $runtimeError.Data['MineCodexRuntime']=$true
  throw $runtimeError
}

function Wait-UI($Condition,[int]$Milliseconds=15000){
  $watch=[Diagnostics.Stopwatch]::StartNew()
  while(-not (& $Condition)){
    if($watch.ElapsedMilliseconds -ge $Milliseconds){throw 'Timed out waiting for the embedded editor.'}
    $frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[TimeSpan]::FromMilliseconds(25)
    $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)
  }
}
$origin='https://minecodex.test'
$entryUrl=$origin+'/index.html'
$fixture=Join-Path $repo 'engine/assets/demo-background.png'
$videoFixture=Join-Path $repo 'docs/media/earth-demo.mp4'
if($Smoke){Copy-Item -LiteralPath $videoFixture -Destination (Join-Path $app 'probe-video.mp4')}
if($FixtureNativeLibrary){
  if(!$Smoke -or !$NodeRuntime -or $WorkRoot -or $ReuseEditorFiles){throw 'Native library fixtures require a fresh standalone smoke workspace.'}
  $WorkRoot=$StateRoot
  . (Join-Path $repo 'scripts/media.ps1')
  Initialize-DynamicMedia -InstallRoot $repo
  . (Join-Path $repo 'scripts/wallpaper-library.ps1')
  $fixtureItem=(Import-DynamicWallpaper $fixture Image $WorkRoot).Item
  $fixture=$fixtureItem.MediaPath
}
$report=[ordered]@{
  runtime=$runtime
  navigation=$false
  requests=@()
  resourceBlocked=0
  navigationBlocked=0
  frameBlocked=0
  popupBlocked=0
  downloadBlocked=0
  initializationMs=$null
  library=@()
  pickerOpen=$false
  editorClosed=$false
}
if($InManager){
  . (Join-Path $repo 'scripts/skin-manager.ps1')
  $layout=New-DynamicSkinManagerWindow -StateRoot (Join-Path $StateRoot 'manager-state')
  $layout.ShowActivated=$false
  $layout.ShowInTaskbar=$false
  $layout.WindowStartupLocation='Manual'
  $mount=$layout.FindName('GalleryViewport')
  $report.transparentManager=$layout.AllowsTransparency
}else{
  $layout=[Windows.Markup.XamlReader]::Parse('<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="1200" Height="770" MinWidth="1040" MinHeight="640" ShowActivated="False" ShowInTaskbar="False" WindowStartupLocation="Manual" Title="MineCodex"><Grid/></Window>')
  $mount=$layout.Content
}
if($StartPresetGallery){$layout.Title='MineCodex 4.0.0 主题套装审阅'}
function Get-EditorPlacement([Windows.Rect]$WorkArea) {
  $width=[Math]::Min(1440,$WorkArea.Width)
  $height=[Math]::Min(840,$WorkArea.Height)
  [pscustomobject]@{
    MinWidth=[Math]::Min(1040,$WorkArea.Width);MinHeight=[Math]::Min(640,$WorkArea.Height)
    Width=$width;Height=$height
    Left=$WorkArea.Left+($WorkArea.Width-$width)/2
    Top=$WorkArea.Top+($WorkArea.Height-$height)/2
  }
}
$placement=$null
if($ManagerWindow){
  if($Smoke){
    $layout.Left=-10000;$layout.Top=-10000
    $layout.Width=[Math]::Max($layout.MinWidth,$ManagerWindow.ActualWidth)
    $layout.Height=[Math]::Max($layout.MinHeight,$ManagerWindow.ActualHeight)
  }
  else{
    $handle=[Windows.Interop.WindowInteropHelper]::new($ManagerWindow).Handle
    $screen=[Windows.Forms.Screen]::FromHandle($handle)
    $area=$screen.WorkingArea
    $origin=$ManagerWindow.PointToScreen([Windows.Point]::new(0,0))
    $source=[Windows.PresentationSource]::FromVisual($ManagerWindow)
    $fromDevice=$source.CompositionTarget.TransformFromDevice
    $offset=$fromDevice.Transform([Windows.Vector]::new($area.Left-$origin.X,$area.Top-$origin.Y))
    $size=$fromDevice.Transform([Windows.Vector]::new($area.Width,$area.Height))
    $placement=Get-EditorPlacement ([Windows.Rect]::new($ManagerWindow.Left+$offset.X,$ManagerWindow.Top+$offset.Y,$size.X,$size.Y))
    foreach($property in 'MinWidth','MinHeight','Width','Height'){$layout.$property=$placement.$property}
  }
}elseif($Smoke){$layout.Left=-10000;$layout.Top=-10000}
if($NodeRuntime -and !$InManager){
  if(!$placement -and !$Smoke){
    $placement=Get-EditorPlacement ([Windows.SystemParameters]::WorkArea)
    foreach($property in 'MinWidth','MinHeight','Width','Height'){$layout.$property=$placement.$property}
  }
  $layout.Left=-10000;$layout.Top=-10000
  $layout.ShowInTaskbar=$false
}
$view=[Microsoft.Web.WebView2.Wpf.WebView2]::new()
if(!$InManager){
  $layout.Background=[Windows.Media.BrushConverter]::new().ConvertFromString($background)
  $view.DefaultBackgroundColor=[Drawing.ColorTranslator]::FromHtml($background)
}
$null=$mount.Children.Add($view)
$watch=[Diagnostics.Stopwatch]::StartNew()
$sync=[Windows.Threading.DispatcherSynchronizationContext]::new($layout.Dispatcher)
$previousSync=[Threading.SynchronizationContext]::Current
[Threading.SynchronizationContext]::SetSynchronizationContext($sync)
$frameTimer=$null
if($FixtureStartupFrames){
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;

public static class MineCodexStartupCapture {
    [DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);

    public static double Measure(IntPtr window, Bitmap bitmap) {
        using (var graphics = Graphics.FromImage(bitmap)) {
            graphics.Clear(Color.Magenta);
            var dc = graphics.GetHdc();
            bool captured;
            try { captured = PrintWindow(window, dc, 2); }
            finally { graphics.ReleaseHdc(dc); }
            if (!captured) return -1;
        }

        int white = 0, black = 0, unwritten = 0, pixels = 0;
        for (int y = bitmap.Height / 8; y < bitmap.Height * 7 / 8; y += 8) {
            for (int x = bitmap.Width / 8; x < bitmap.Width * 7 / 8; x += 8) {
                var color = bitmap.GetPixel(x, y);
                if (color.R >= 240 && color.G >= 240 && color.B >= 240) white++;
                if (color.R == 0 && color.G == 0 && color.B == 0) black++;
                if (color.R == 255 && color.G == 0 && color.B == 255) unwritten++;
                pixels++;
            }
        }
        if (black + unwritten > pixels * 0.9) return -1;
        return (double)white / pixels;
    }
}
'@
  $frames=[Collections.Generic.List[object]]::new()
  $frameSurface=@{bitmap=$null;handle=[IntPtr]::Zero}
  $sampleFrame={
    param([string]$phase)
    if(!$frameSurface.bitmap){
      $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($layout)
      $frameSurface.bitmap=[Drawing.Bitmap]::new([int][Math]::Ceiling($layout.ActualWidth*$dpi.DpiScaleX),[int][Math]::Ceiling($layout.ActualHeight*$dpi.DpiScaleY))
      $frameSurface.handle=[Windows.Interop.WindowInteropHelper]::new($layout).Handle
    }
    $white=[MineCodexStartupCapture]::Measure($frameSurface.handle,$frameSurface.bitmap)
    $frames.Add([pscustomobject]@{phase=$phase;elapsedMs=$watch.ElapsedMilliseconds;whiteFraction=$white})
    if($phase -in 'shown','ready'){$frameSurface.bitmap.Save((Join-Path $StateRoot ('startup-'+$phase+'.png')),[Drawing.Imaging.ImageFormat]::Png)}
  }.GetNewClosure()
  $frameTimer=[Windows.Threading.DispatcherTimer]::new()
  $frameTimer.Interval=[TimeSpan]::FromMilliseconds(16)
  $frameTimer.Add_Tick({& $sampleFrame 'loading'}.GetNewClosure())
}
$layout.Show()
try{
  if($frameTimer){& $sampleFrame 'shown';$frameTimer.Start()}
  if($NodeRuntime){
    if(!$WorkRoot){$WorkRoot=$StateRoot}
    $WorkRoot=[IO.Path]::GetFullPath($WorkRoot).TrimEnd('\','/')
    $started=Start-EditorWorker
    $WorkId=$started.WorkId
    $worker=$started.Process
    $workerInput=[IO.StreamWriter]::new($worker.StandardInput.BaseStream,[Text.UTF8Encoding]::new($false),1024,$true)
    $workerInput.AutoFlush=$true
  }
  $environment=[Microsoft.Web.WebView2.Core.CoreWebView2Environment]::CreateAsync($null,(Join-Path $StateRoot 'profile'))
  Wait-UI {$environment.IsCompleted}
  $init=$view.EnsureCoreWebView2Async($environment.GetAwaiter().GetResult());Wait-UI {$init.IsCompleted} 45000;$null=$init.GetAwaiter().GetResult()
  if($openingProgress){$openingProgress.Value=60}
  $core=$view.CoreWebView2
  $report.browserPid=[int]$core.BrowserProcessId
  $core.Settings.AreDevToolsEnabled=$false;$core.Settings.AreDefaultContextMenusEnabled=$false;$core.Settings.AreHostObjectsAllowed=$false
  $core.Settings.AreBrowserAcceleratorKeysEnabled=$false
  $core.SetVirtualHostNameToFolderMapping('minecodex.test',$app,[Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Deny)
  $core.AddWebResourceRequestedFilter('*',[Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext]::All)
  $core.add_WebResourceRequested({param($sender,$eventArgs)
    $uri=[Uri]$eventArgs.Request.Uri
    if($uri.Scheme -in 'data','blob' -or ($uri.Scheme -eq 'https' -and $uri.Authority -ceq 'minecodex.test')){return}
    if($worker -and $uri.Scheme -eq 'https' -and $uri.Authority -ceq 'media.minecodex.test' -and !$uri.Query -and
      $uri.AbsolutePath -cmatch '^/[a-f0-9]{64}\.(png|jpg|gif|webp|avif|mp4|webm)$'){return}
    $eventArgs.Response=$sender.Environment.CreateWebResourceResponse($null,403,'Blocked','');$report.resourceBlocked++
  })
  $core.add_NavigationStarting({
    param($sender,$eventArgs)
    if($eventArgs.Uri -cne $entryUrl -or ($worker -and $report.navigation)){
      $eventArgs.Cancel=$true
      $report.navigationBlocked++
    }
  })
  $core.add_FrameNavigationStarting({
    param($sender,$eventArgs)
    $eventArgs.Cancel=$true
    $report.frameBlocked++
  }.GetNewClosure())
  $core.add_NewWindowRequested({
    param($sender,$eventArgs)
    $eventArgs.Handled=$true
    $report.popupBlocked++
  }.GetNewClosure())
  $core.add_DownloadStarting({
    param($sender,$eventArgs)
    $eventArgs.Cancel=$true
    $report.downloadBlocked++
  }.GetNewClosure())
  $core.add_NavigationCompleted({param($sender,$eventArgs)
    if(!$report.navigation){$report.navigation=$eventArgs.IsSuccess;$report.navigationError=[string]$eventArgs.WebErrorStatus}
  })
  if($worker){
    $assetDirectory=Join-Path $WorkRoot 'minecodex/assets'
    $null=[IO.Directory]::CreateDirectory($assetDirectory)
    $core.SetVirtualHostNameToFolderMapping('media.minecodex.test',$assetDirectory,[Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::DenyCors)
    $libraryItems=@()
    if($Smoke -and !$FixtureNativeLibrary){
      $libraryItems=@(@{
        id='sample-png';name='示例图片';kind='image';size=(Get-Item -LiteralPath $fixture).Length;path=$fixture
      })
    }elseif($ManagerWindow -or $FixtureNativeLibrary){
      . (Join-Path $repo 'scripts/wallpaper-library.ps1')
      if(Test-Path -LiteralPath (Join-Path $WorkRoot 'wallpaper-library/items') -PathType Container){
        $libraryItems=@(Get-DynamicWallpaperItems -StateRoot $WorkRoot | Where-Object {
          $_.IsAvailable -and !$_.External -and !$_.SourceBound
        } | ForEach-Object {
          @{id=$_.Id;name=$_.Name;kind=$_.Kind.ToLowerInvariant();size=$_.Size;path=$_.MediaPath}
        })
      }
    }
    $workerInput.WriteLine((@{kind='library.items';items=$libraryItems}|ConvertTo-Json -Depth 6 -Compress))
    $null=$worker.StandardOutput.ReadLine()
    $appearance=$initialAppearance
    $workerInput.WriteLine(($appearance|ConvertTo-Json -Depth 4 -Compress))
    $null=$worker.StandardOutput.ReadLine()
    $lastAppearance=@{theme=$appearance.theme;reducedMotion=$appearance.reducedMotion}
    $readAppearance=$readAppearance.GetNewClosure()
    $appearanceTimer=[Windows.Threading.DispatcherTimer]::new()
    $appearanceTimer.Interval=[TimeSpan]::FromMilliseconds(250)
    $appearanceTimer.Add_Tick({
      if(!$report.navigation -or $report.editorClosed){return}
      $nextTheme=if($FixtureStartupFrames -or ($ManagerWindow -and $ManagerWindow.Resources['ManagerThemeController'].IsNight)){'night'}else{'day'}
      $reduced=![Windows.SystemParameters]::ClientAreaAnimation
      if($lastAppearance.theme -ne $nextTheme){
        $lastAppearance.theme=$nextTheme
        $nextAppearance=& $readAppearance
        if(!$InManager -and $nextAppearance.palette.bg){
          $layout.Background=[Windows.Media.BrushConverter]::new().ConvertFromString($nextAppearance.palette.bg)
          $view.DefaultBackgroundColor=[Drawing.ColorTranslator]::FromHtml($nextAppearance.palette.bg)
        }
        $core.PostWebMessageAsJson((@{v=1;type='host.theme';payload=$nextAppearance}|ConvertTo-Json -Depth 5 -Compress))
      }
      if($lastAppearance.reducedMotion -ne $reduced){
        $lastAppearance.reducedMotion=$reduced
        $core.PostWebMessageAsJson((@{v=1;type='host.reducedMotion';payload=@{reducedMotion=$reduced}}|ConvertTo-Json -Depth 4 -Compress))
      }
    }.GetNewClosure())
    $appearanceTimer.Start()
    if(!$FixtureReadyTimeout){
      if($testingWindowClose -and $FixtureWindowClose -ne 'saved'){
        $delay=if($FixtureWindowClose -in 'late','crash','worker-exit'){2500}else{300}
        $saved=if($FixtureWindowClose -eq 'late'){'true'}else{'false'}
        $setup=$core.AddScriptToExecuteOnDocumentCreatedAsync(@"
chrome.webview.addEventListener('message', event => {
  if(event.data.type!=='host.requestClose')return;
  event.stopImmediatePropagation();
  setTimeout(() => {
    chrome.webview.postMessage({v:1,id:event.data.payload.token,type:'editor.closeResult',payload:{saved:$saved}});
  }, $delay);
});
"@)
        Wait-UI {$setup.IsCompleted}
        $null=$setup.GetAwaiter().GetResult()
      }
      $adapter=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'editor-adapter.js'))
      $setup=$core.AddScriptToExecuteOnDocumentCreatedAsync($adapter);Wait-UI {$setup.IsCompleted};$null=$setup.GetAwaiter().GetResult()
    }
    $replies=@{read=$null;write=$null;capture=$null;saveId=$null;outstanding=0;queue=[Collections.Generic.Queue[string]]::new()}
    $thumbnailRoot=Join-Path $WorkRoot 'minecodex/works'
    $saveThumbnail={
      param($result,$id)
      $data=(ConvertFrom-Json -InputObject $result).data
      if(!$data -or $data.Length -gt 4MB){throw 'Thumbnail capture size is invalid.'}
      $target=Join-Path $thumbnailRoot ($id+'.png')
      if((Get-Item -LiteralPath $thumbnailRoot -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Invalid thumbnail directory.'}
      $temporary=Join-Path $thumbnailRoot ([guid]::NewGuid().ToString('N')+'.tmp')
      $memory=[IO.MemoryStream]::new([Convert]::FromBase64String($data))
      try{
        $image=[Windows.Media.Imaging.PngBitmapDecoder]::new($memory,'PreservePixelFormat','OnLoad').Frames[0]
        if($image.PixelWidth -ne 384 -or $image.PixelHeight -ne 240){throw ('Unexpected thumbnail geometry: '+$image.PixelWidth+'x'+$image.PixelHeight)}
        $stream=[IO.File]::Open($temporary,'CreateNew','Write','None')
        try{$memory.Position=0;$memory.CopyTo($stream);$stream.Flush($true)}finally{$stream.Dispose()}
        if([IO.File]::Exists($target)){
          if((Get-Item -LiteralPath $target -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Invalid thumbnail destination.'}
          for($attempt=0;;$attempt++){
            try{[IO.File]::Replace($temporary,$target,[NullString]::Value);break}
            catch [IO.IOException]{
              $reason=$_.Exception
              while($reason.InnerException){$reason=$reason.InnerException}
              if($attempt -ge 4 -or ($reason.HResult -band 0xffff) -notin 32,33,1175 -or ![IO.File]::Exists($temporary)){throw}
              Start-Sleep -Milliseconds (25*($attempt+1))
            }
          }
        }else{[IO.File]::Move($temporary,$target)}
      }finally{$memory.Dispose();[IO.File]::Delete($temporary)}
    }.GetNewClosure()
    $replyTimer=[Windows.Threading.DispatcherTimer]::new()
    $replyTimer.Interval=[TimeSpan]::FromMilliseconds(25)
    $startNext={
      # StreamWriter supports one write at a time. The pending stdout read
      # may belong to a long-running download and must never gate a save.
      if($replies.queue.Count -and (!$replies.write -or $replies.write.Status -eq 'RanToCompletion')){
        $replies.write=$workerInput.WriteLineAsync($replies.queue.Dequeue())
        $replies.outstanding++
      }
      if(!$replies.outstanding){
        if(!$replies.queue.Count){$replyTimer.Stop()}
        return
      }
      if(!$replies.read){$replies.read=$worker.StandardOutput.ReadLineAsync()}
      $replyTimer.Start()
    }.GetNewClosure()
    $replyTimer.Add_Tick({
      if($replies.capture){
        $pendingCapture=$replies.capture
        # Explicit Done/Back can wait for a busy renderer. A native window-close
        # acknowledgement has its own short budget and bypasses the reply queue.
        if(!$pendingCapture.task.IsCompleted -and $pendingCapture.clock.ElapsedMilliseconds -lt 5500){return}
        $report.thumbnailCaptureMs=$pendingCapture.clock.ElapsedMilliseconds
        $replies.capture=$null
        try{
          if(!$pendingCapture.task.IsCompleted){throw 'Thumbnail capture timed out.'}
          & $saveThumbnail $pendingCapture.task.GetAwaiter().GetResult() $pendingCapture.id
          $report.thumbnailSaved=$true
          $report.Remove('thumbnailError')
        }catch{
          $report.thumbnailError=$_.Exception.Message
          $response=ConvertFrom-Json -InputObject $pendingCapture.reply
          $pendingCapture.reply=@{v=1;re=$response.re;ok=$false;error=@{code='io-failed';message='作品已保存，封面会在下次编辑时更新。'}} | ConvertTo-Json -Compress
        }
        $core.PostWebMessageAsJson($pendingCapture.reply)
        & $startNext
        return
      }
      if($replies.queue.Count){& $startNext}
      if(!$replies.read -and !$replies.write.IsFaulted -and !$replies.write.IsCanceled){return}
      if(!$replies.read.IsCompleted -and !$replies.write.IsFaulted -and !$replies.write.IsCanceled){return}
      $line=try{
        if($replies.write.IsCompleted){$null=$replies.write.GetAwaiter().GetResult()}
        $replies.read.GetAwaiter().GetResult()
      }catch{$null}
      $replies.read=$null
      if($null -eq $line){
        $replyTimer.Stop()
        $replies.queue.Clear()
        $report.workerFailed=$true
        $core.PostWebMessageAsJson('{"v":1,"type":"host.failed","payload":{}}')
        return
      }
      $answer=ConvertFrom-Json -InputObject $line
      if($answer.progress){
        # Keep reading this request until its terminal reply. Progress is never an acknowledgement.
        $replies.read=$worker.StandardOutput.ReadLineAsync()
        $core.PostWebMessageAsJson((@{v=1;type='host.progress';payload=$answer.progress}|ConvertTo-Json -Compress -Depth 3))
        return
      }
      $replies.outstanding--
      # Saves are serialized by the editor. A concurrent download's reply
      # must not clear the save that was in progress when the user closed.
      if($replies.saveId -and $answer.post -and (ConvertFrom-Json -InputObject $answer.post).re -ceq $replies.saveId){
        $replies.saveId=$null
      }
      if($answer.thumbnail.workId -cmatch '^[a-f0-9]{32}$'){
        $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($view).DpiScaleX
        $clip=@{x=0;y=[int]$answer.thumbnail.top;width=384;height=240;scale=(1/$dpi)}
        $options=@{format='png';fromSurface=$true;captureBeyondViewport=$true;clip=$clip}|ConvertTo-Json -Compress
        $replies.capture=@{
          task=$core.CallDevToolsProtocolMethodAsync('Page.captureScreenshot',$options)
          id=$answer.thumbnail.workId;reply=$answer.post;clock=[Diagnostics.Stopwatch]::StartNew()
        }
        return
      }
      & $startNext
      if(!$answer.ok -or !$answer.post){return}
      $core.PostWebMessageAsJson($answer.post)
      if($answer.closed){
        if($null -ne $ManagerResult -and $answer.applyWorkId -is [string] -and $answer.applyWorkId -cmatch '\A[a-f0-9]{32}\z'){
          $ManagerResult.ApplyWorkId=$answer.applyWorkId
        }
        $report.editorClosed=$true
        if(!$Smoke){$layout.Close()}
      }
    }.GetNewClosure())
    $windowClose=@{token=$null;renderer=$null;sawSave=$false;extended=$false;persisted=$false;showingFailure=$false;requests=0;failures=0;elapsedMs=$null;clock=[Diagnostics.Stopwatch]::new()}
    $closeTimer=[Windows.Threading.DispatcherTimer]::new()
    $closeTimer.Interval=[TimeSpan]::FromSeconds(2)
    # WebView2 can deliver ProcessFailed late. Resolve only this editor's
    # single renderer once, then check the cached process without rescanning.
    $rendererCheck=[Windows.Threading.DispatcherTimer]::new()
    $watchRenderer={param([int]$milliseconds)
      if($report.processFailed -or $report.editorClosed){return}
      try{
        if(!$windowClose.renderer){
          $renderers=@($core.Environment.GetProcessInfos()|Where-Object Kind -eq 'Renderer')
          if($renderers.Count -ne 1){return}
          $windowClose.renderer=[Diagnostics.Process]::GetProcessById([int]$renderers[0].ProcessId)
        }
        $rendererCheck.Interval=[TimeSpan]::FromMilliseconds($milliseconds)
        $rendererCheck.Start()
      }catch{
        # Process information is optional. The WebView2 event and close deadline remain in force.
      }
    }.GetNewClosure()
    $refuseRequest={param($page,[string]$id)
      $busy=@{v=1;re=$id;ok=$false;error=@{code='busy';message='编辑器正在处理请求。'}}
      $page.PostWebMessageAsJson(($busy|ConvertTo-Json -Depth 4 -Compress))
    }
    $finishWindowClose={param([bool]$saved,[bool]$unconfirmed=$false,[bool]$importing=$false)
      # GetNewClosure() only captures this block's own locals. When run-probe.ps1 is called with & from the
      # manager (workspace-view.ps1), $layout, $report and $windowClose are not locals here, so the inner
      # closures below would see $null. Copy them first.
      $layout=$layout;$report=$report;$windowClose=$windowClose;$watchRenderer=$watchRenderer;$core=$core
      $closeTimer.Stop()
      $rendererCheck.Stop()
      if($windowClose.renderer){$windowClose.renderer.Dispose();$windowClose.renderer=$null}
      $windowClose.token=$null
      if($saved){
        $report.editorClosed=$true
        $closeSavedWindow={$layout.Close()}.GetNewClosure()
        $null=$layout.Dispatcher.BeginInvoke([Action]$closeSavedWindow)
        return
      }
      if($windowClose.showingFailure){return}
      if($testingWindowClose){
        $windowClose.failures++
        $windowClose.elapsedMs=$windowClose.clock.ElapsedMilliseconds
        return
      }
      $windowClose.showingFailure=$true
      # A save can still wait until the cover has been captured. It must not answer the question either.
      $waiting=$replies.queue.ToArray()
      $replies.queue.Clear()
      foreach($line in $waiting){
        $request=ConvertFrom-Json -InputObject (ConvertFrom-Json -InputObject $line).message
        if($request.type -cin 'work.save','work.saveAsCopy'){
          & $refuseRequest $core $request.id
          # Nobody answers it any more, so the next attempt to close does not wait for it.
          if($replies.saveId -ceq $request.id){$replies.saveId=$null}
        }else{$replies.queue.Enqueue($line)}
      }
      $showFailure={
        try{
          if($report.processFailed -or $report.workerFailed){
            $null=[Windows.MessageBox]::Show($layout,'编辑器意外退出。重新打开作品后可以继续编辑已保存的版本。','保存失败',
              [Windows.MessageBoxButton]::OK,[Windows.MessageBoxImage]::Warning)
            $report.editorClosed=$true
            $layout.Close()
            return
          }
          $title=if($importing){'素材仍在导入'}elseif($unconfirmed){'尚未确认保存'}else{'保存失败'}
          $message=if($importing){'作品已保存，但素材还没有导入完成。选择“否”继续等待，选择“是”放弃这个素材并关闭。'}
                   elseif($unconfirmed){'尚未收到保存确认。选择“否”返回编辑器查看保存状态，选择“是”关闭窗口，未保存的更改可能丢失。'}
                   else{'未能保存作品。选择“否”继续编辑，选择“是”放弃更改并关闭。'}
          $choice=[Windows.MessageBox]::Show($layout,$message,$title,
            [Windows.MessageBoxButton]::YesNo,[Windows.MessageBoxImage]::Warning,[Windows.MessageBoxResult]::No)
          if($choice -eq 'Yes'){$report.editorClosed=$true;$layout.Close()}
          else{& $watchRenderer 1000}
        }finally{
          $windowClose.showingFailure=$false
          # The page saves nothing on its own until it knows that editing goes on.
          if(!$report.editorClosed){try{$core.PostWebMessageAsJson('{"v":1,"type":"host.closeCancelled","payload":{}}')}catch{}}
        }
      }.GetNewClosure()
      $null=$layout.Dispatcher.BeginInvoke([Action]$showFailure)
    }.GetNewClosure()
    # Never fail an acknowledged save just because the optional cover is
    # still being captured. New edits invalidate the early acknowledgement.
    $closeTimer.Add_Tick({
      # Allow a single extra tick for an actual save and its acknowledgement.
      # Neither a stalled download nor repeated requests can renew the deadline.
      if(!$windowClose.persisted -and $windowClose.sawSave -and !$windowClose.extended){
        $windowClose.extended=$true
        return
      }
      & $finishWindowClose ([bool]$windowClose.persisted) $true
    }.GetNewClosure())
    $rendererCheck.Add_Tick({
      if(!$windowClose.renderer -or $report.processFailed -or $report.editorClosed){$rendererCheck.Stop();return}
      try{$exited=$windowClose.renderer.HasExited}catch{$rendererCheck.Stop();return}
      if($exited){
        $rendererCheck.Stop()
        $report.processFailed=$true
        if($windowClose.token){& $finishWindowClose $false}
        else{$report.editorClosed=$true}
      }
    }.GetNewClosure())
    $sendRequest={param($sender,$source,$message,$file)
      if($worker.HasExited){
        $report.workerFailed=$true
        if($windowClose.token){& $finishWindowClose $false}
        $sender.PostWebMessageAsJson('{"v":1,"type":"host.failed","payload":{}}')
        return
      }
      $command=@{kind='web';source=$source;message=$message;selectedFile=$file;reportProgress=$true;concurrentDownloads=$true;managerApplies=($null -ne $ManagerResult)}
      $replies.queue.Enqueue(($command|ConvertTo-Json -Compress))
      if(!$replies.capture){& $startNext}
    }.GetNewClosure()
    $messageDiagnostics=@{last=[long]-1000;suppressed=0;clock=[Diagnostics.Stopwatch]::StartNew()}
    $messageLog=Join-Path $StateRoot 'editor-message-rejections.log'
    $writeMessageLog={param([string]$line)
      try{
        $file=Get-Item -LiteralPath $messageLog -Force -ErrorAction SilentlyContinue
        if($file -and ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint))){return}
        if($file -and $file.Length -ge 64KB){[IO.File]::Delete($messageLog)}
        [IO.File]::AppendAllText($messageLog,($line+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
      }catch{Write-Warning 'MineCodex message diagnostic could not be saved.'}
    }.GetNewClosure()
    $logRejectedMessage={param([string]$type,[int]$bytes,[string]$reason)
      $time=$messageDiagnostics.clock.ElapsedMilliseconds
      if($time-$messageDiagnostics.last -lt 1000){$messageDiagnostics.suppressed++;return}
      $skipped=$messageDiagnostics.suppressed
      $messageDiagnostics.last=$time
      $messageDiagnostics.suppressed=0
      $line="MineCodex message rejected: type=$type bytes=$bytes reason=$reason suppressed=$skipped"
      & $writeMessageLog $line
      Write-Warning $line
    }.GetNewClosure()
    $onWebMessage={param($sender,$eventArgs)
      $source=$eventArgs.Source
      $message=$eventArgs.WebMessageAsJson
      if($source -cne $entryUrl){return}
      $messageBytes=[Text.Encoding]::UTF8.GetByteCount($message)
      if($message.Length -gt 2MB){& $logRejectedMessage 'unknown' $messageBytes 'too-large';return}
      try{$request=ConvertFrom-Json -InputObject $message -ErrorAction Stop}catch{& $logRejectedMessage 'unknown' $messageBytes 'malformed';return}
      $validId=$request.id -is [string] -and $request.id -cmatch '^[a-z0-9-]{1,48}$'
      $messageType=if($request.type -cin 'editor.ready','editor.dirty','editor.close','editor.closeResult','work.save','work.saveAsCopy','work.thumbnail','asset.import','theme.install','library.list','library.use'){$request.type}else{'unknown'}
      if($messageBytes -gt 1MB){
        & $logRejectedMessage $messageType $messageBytes 'too-large'
        if($validId){
          $rejection=@{v=1;re=$request.id;ok=$false;error=@{code='too-large';message='请求超过 1 MiB。'}}
          $sender.PostWebMessageAsJson(($rejection|ConvertTo-Json -Depth 4 -Compress))
        }
        return
      }
      if(!$validId -or $request.v -ne 1 -or $request.type -isnot [string] -or $request.payload -isnot [pscustomobject]){
        & $logRejectedMessage $messageType $messageBytes 'malformed'
        return
      }
      if($request.type -ceq 'editor.closeResult'){
        if($request.id -ceq $windowClose.token -and $request.payload.saved -is [bool]){
          if($request.payload.saved -and $request.payload.pendingThumbnail -is [bool] -and $request.payload.pendingThumbnail){
            $windowClose.persisted=$true
          }else{
            $importing=$request.payload.importing -is [bool] -and $request.payload.importing
            & $finishWindowClose $request.payload.saved $false $importing
          }
        }
        else{& $logRejectedMessage $messageType $messageBytes 'stale-close-result'}
        return
      }
      if($request.type -cin 'editor.dirty','work.save','work.saveAsCopy'){$windowClose.persisted=$false}
      $opensPicker=$request.type -ceq 'asset.import'
      # The question whether to give the changes up is open. A save that still waited for the previous one
      # must not answer it. The page saves again as soon as the user goes on editing.
      $asking=$windowClose.showingFailure -and $request.type -cin 'work.save','work.saveAsCopy'
      if($asking -or ($replies.queue.Count + $replies.outstanding) -ge 20 -or ($opensPicker -and $report.pickerOpen)){
        & $refuseRequest $sender $request.id
        return
      }
      if($request.type -cin 'work.save','work.saveAsCopy'){
        $replies.saveId=$request.id
        if($windowClose.token){$windowClose.sawSave=$true}
      }
      $kinds=$request.payload.kinds
      $validKinds=$kinds -is [array] -and $kinds.Count -in 1,2 -and @($kinds|Where-Object {$_ -cnotin 'image','video'}).Count -eq 0
      if($opensPicker -and $validKinds -and $request.payload.dropped -is [bool] -and $request.payload.dropped){
        # WebView2 attaches the file that the user dropped. The page never names a path,
        # and a File made by a script has none.
        $dropped=@(try{$eventArgs.AdditionalObjects|ForEach-Object {if($_ -is [Microsoft.Web.WebView2.Core.CoreWebView2File]){[string]$_.Path}}}catch{})
        if($dropped.Count -ne 1 -or !$dropped[0] -or ![IO.File]::Exists($dropped[0])){
          $missing=@{v=1;re=$request.id;ok=$false;error=@{code='invalid';message='读不到原文件。请先把它保存到电脑上，再拖进来或点「导入素材」。'}}
          $sender.PostWebMessageAsJson(($missing|ConvertTo-Json -Depth 4 -Compress))
          return
        }
        $sender.PostWebMessageAsJson((@{v=1;type='host.progress';payload=@{id=$request.id;percent=50}}|ConvertTo-Json -Compress -Depth 3))
        & $sendRequest $sender $source $message $dropped[0]
        return
      }
      if($request.v -eq 1 -and $opensPicker -and $validKinds){
        $report.pickerOpen=$true
        $pickerState=$report
        $pickerOwner=$layout
        $pickerFixture=if($Smoke){$fixture}
        $pickerFilter=if($request.payload.purpose -ceq 'companion'){'PNG 精灵图|*.png'}
          elseif($kinds -cnotcontains 'video'){'图片|*.png;*.jpg;*.jpeg;*.gif;*.webp'}
          elseif($kinds -cnotcontains 'image'){'视频|*.mp4;*.webm'}
          else{'图片和视频|*.png;*.jpg;*.jpeg;*.gif;*.webp;*.mp4;*.webm'}
        $replyToPicker=$sendRequest
        $pickedRequest=[string]$request.id
        $callback={
          try{
            $file=$pickerFixture
            if(!$file){
              $dialog=[Microsoft.Win32.OpenFileDialog]::new()
              $dialog.Filter=$pickerFilter
              $dialog.DereferenceLinks=$false
              if($dialog.ShowDialog($pickerOwner)){$file=$dialog.FileName}
            }
            # Until now the editor only waited for a choice. Copying starts here.
            if($file){$sender.PostWebMessageAsJson((@{v=1;type='host.progress';payload=@{id=$pickedRequest;percent=50}}|ConvertTo-Json -Compress -Depth 3))}
            & $replyToPicker $sender $source $message $file
          }finally{$pickerState.pickerOpen=$false}
        }.GetNewClosure()
        if($Smoke -and $FixturePickerDelayMs){
          $pickerDelay=[Windows.Threading.DispatcherTimer]::new()
          $pickerDelay.Interval=[TimeSpan]::FromMilliseconds($FixturePickerDelayMs)
          $onPickerDelay={
            $pickerDelay.Stop()
            & $callback
          }.GetNewClosure()
          $pickerDelay.Add_Tick($onPickerDelay)
          $pickerDelay.Start()
        }else{$null=$layout.Dispatcher.BeginInvoke([Action]$callback)}
        return
      }
      & $sendRequest $sender $source $message $null
    }.GetNewClosure()
    $core.add_WebMessageReceived($onWebMessage)
    # WebView2 does not notice that its window is minimized or lies below others, and the page
    # would go on drawing 60 times a second there. Tell it when nobody can see it.
    $cover=[DynamicSkin.WindowCover]::new()
    $pageSeen=@{now=$true}
    $followWindow={
      if(!$report.adapterReady -or $report.processFailed -or $report.editorClosed){return}
      $visible=!$cover.Hides($layout,$mount)
      if($pageSeen.now -eq $visible){return}
      $pageSeen.now=$visible
      $core.PostWebMessageAsJson((@{v=1;type='host.visibility';payload=@{visible=$visible}}|ConvertTo-Json -Compress))
    }.GetNewClosure()
    $appearanceTimer.Add_Tick($followWindow)
    # Somebody comes back. Do not wait for the next look.
    $lookAgain={$cover.Reset();& $followWindow}.GetNewClosure()
    $layout.Add_Activated($lookAgain)
    $layout.Add_StateChanged($lookAgain)
    if(!$Smoke -or $testingWindowClose){
      $layout.Add_Closing({
        param($sender,$eventArgs)
        if($report.editorClosed -or !$report.navigation){return}
        $eventArgs.Cancel=$true
        if($windowClose.token -or $windowClose.showingFailure){return}
        if($report.processFailed -or $worker.HasExited){
          if($worker.HasExited){$report.workerFailed=$true}
          & $finishWindowClose $false
          return
        }
        $windowClose.persisted=$false
        $windowClose.sawSave=[bool]$replies.saveId
        $windowClose.extended=$false
        $windowClose.token='close-'+[guid]::NewGuid().ToString('N')
        $windowClose.requests++
        $windowClose.clock.Restart()
        $closeTimer.Start()
        try{
          $core.PostWebMessageAsJson((@{v=1;type='host.requestClose';payload=@{token=$windowClose.token}}|ConvertTo-Json -Compress))
        }catch{& $finishWindowClose $false;return}
        if($windowClose.token){& $watchRenderer 100}
      }.GetNewClosure())
    }
    $core.add_ProcessFailed({
      param($sender,$eventArgs)
      if([string]$eventArgs.ProcessFailedKind -in 'BrowserProcessExited','RenderProcessExited'){
        if($report.processFailed){return}
        $report.processFailed=$true
        if($windowClose.token){& $finishWindowClose $false}
        else{$report.editorClosed=$true}
      }
    }.GetNewClosure())
  }
  $handleRequest={param($sender,$request)
    try{
      $reply=[ordered]@{id=$request.id;ok=$true}
      switch -CaseSensitive ($request.kind){
        'save' {
          if($request.work.v -ne 1 -or $null -eq $request.work.meta -or $request.work.layers -isnot [array]){throw 'Invalid prototype work.'}
          [IO.File]::WriteAllText((Join-Path $store 'work.json'),(ConvertTo-Json -InputObject $request.work -Depth 30 -Compress));break
        }
        'import' {
          $choice=$fixture
          if(-not $Smoke){
            $dialog=[Microsoft.Win32.OpenFileDialog]::new();$dialog.Filter='PNG|*.png';$dialog.Multiselect=$false
            if(!$dialog.ShowDialog($layout)){throw 'Selection cancelled.'};$choice=$dialog.FileName
          }
          $inputFile=Get-Item -LiteralPath $choice
          if($inputFile.Length -gt 4194304 -or $inputFile.Extension -ine '.png'){throw 'Unsupported image.'}
          $id='a'+[guid]::NewGuid().ToString('N').Substring(0,16)
          $bytes=[IO.File]::ReadAllBytes($inputFile.FullName)
          if($bytes.Length -lt 8 -or $bytes.Length -gt 4194304 -or [BitConverter]::ToString($bytes,0,8) -cne '89-50-4E-47-0D-0A-1A-0A'){throw 'Invalid PNG.'}
          [IO.File]::WriteAllBytes((Join-Path $store ($id+'.png')),$bytes)
          $report.library+=@{id=$id;kind='image'};$reply.asset=@{id=$id;kind='image'};break
        }
        'list' { $reply.items=$report.library;break }
        default { throw 'Unsupported request.' }
      }
      $report.requests+=@($request.kind)
      $sender.PostWebMessageAsJson((ConvertTo-Json -InputObject $reply -Depth 6 -Compress))
    }catch{$report.bridgeError=$_.Exception.Message;$sender.PostWebMessageAsJson((@{id=$request.id;ok=$false}|ConvertTo-Json -Compress))}
  }.GetNewClosure()
  if(!$worker){$core.add_WebMessageReceived({param($sender,$eventArgs)
    if($eventArgs.Source -cne $entryUrl -or $eventArgs.WebMessageAsJson.Length -gt 524288){return}
    try{$request=ConvertFrom-Json -InputObject $eventArgs.WebMessageAsJson -ErrorAction Stop}catch{return}
    if($request.id -isnot [string] -or $request.id -cnotmatch '^[a-z0-9-]{1,40}$' -or $request.kind -isnot [string]){return}
    # A native dialog pumps the dispatcher. Open it after WebMessageReceived returns.
    $callback={& $handleRequest $sender $request}.GetNewClosure()
    $null=$layout.Dispatcher.BeginInvoke([Action]$callback)
  })}
  if(!$Smoke -and !$worker){
    $bridgeControls=@'
(() => {
 const panel=document.createElement('aside');
 panel.style.cssText='position:fixed;z-index:100000;right:16px;bottom:16px;padding:8px;background:#fff;color:#172842;border:1px solid #ccd7e7;border-radius:8px';
 const status=document.createElement('output');
 const pending=new Map();
 chrome.webview.addEventListener('message',e=>{const callback=pending.get(e.data.id);if(callback){pending.delete(e.data.id);callback(e.data)}});
 function ask(kind,fields){const id=crypto.randomUUID();pending.set(id,r=>status.textContent=r.ok?(r.asset?.id??(r.items?`${r.items.length} 项`:'已保存')):'操作未完成');chrome.webview.postMessage({id,kind,...fields})}
 for(const [kind,label] of [['save','保存作品'],['import','导入 PNG'],['list','读取测试图库']]){
   const button=document.createElement('button');button.textContent=label;
   button.addEventListener('click',()=>ask(kind,kind==='save'?{work:typeof W==='function'?W():null}:{}));panel.append(button);
 }
 panel.append(status);window.addEventListener('DOMContentLoaded',()=>document.body.append(panel),{once:true});
})()
'@
    $setup=$core.AddScriptToExecuteOnDocumentCreatedAsync($bridgeControls);Wait-UI {$setup.IsCompleted};$null=$setup.GetAwaiter().GetResult()
  }
  $core.Navigate($entryUrl);Wait-UI {$report.navigation}
  if($openingProgress){$openingProgress.Value=80}
  $report.initializationMs=$watch.ElapsedMilliseconds
  if($worker){
    $ready=$false
    $loadFailed=$false
    # Match the initial theme import budget in editor-adapter.js. A missing adapter still fails fast.
    $readyLimit=10000
    $readyWatch=[Diagnostics.Stopwatch]::StartNew()
    do{
      $call=$core.ExecuteScriptAsync("window.minecodexHostReady === true ? 'ready' : window.minecodexHostReadyTimeout ? 'timeout' : window.minecodexHostLoadError === true ? 'failed' : window.minecodexHostLoading ? 'loading' : null")
      Wait-UI {$call.IsCompleted}
      $result=$call.GetAwaiter().GetResult()
      if($result -ceq '"loading"'){$readyLimit=62000}
      $ready=$result -ceq '"ready"'
      $loadFailed=$result -ceq '"failed"'
      if($result -ceq '"timeout"'){throw '加载作品和主题超时，请稍后重试。'}
    }while(!$ready -and !$loadFailed -and !$report.editorClosed -and $readyWatch.ElapsedMilliseconds -lt $readyLimit)
    $report.editorReadyMs=$readyWatch.ElapsedMilliseconds
    if($loadFailed){throw '编辑器未能加载作品，请重新打开后再试。'}
    if(!$ready -and !$report.editorClosed){throw '编辑器没有响应，请重试。'}
    $report.adapterReady=$ready
    if($ready){
      if($StartPresetGallery){
        $selectGallery=@'
((key) => {
  S.qopen = 'theme';
  renderQuick();
  const theme = document.querySelector('#quick [data-look="' + key + '"]');
  if (!theme) return 'theme-unavailable';
  theme.click();
  if (W().theme.look !== key) return 'theme-not-applied';
  return 'ready';
})('__THEME__')
'@
        $lookKey=if($GalleryTheme -in 'giyu','paddock'){'gallery-'+$GalleryTheme}else{$GalleryTheme}
        $call=$core.ExecuteScriptAsync($selectGallery.Replace('__THEME__',$lookKey))
        Wait-UI {$call.IsCompleted}
        $selection=$call.GetAwaiter().GetResult()
        if($selection -cne '"ready"'){throw ('Could not open the '+$GalleryTheme+' preset: '+$selection)}
      }
      if(!$Smoke){
        if($placement){
          $layout.ShowInTaskbar=$true
          $layout.Left=$placement.Left;$layout.Top=$placement.Top
        }
        $null=$layout.Activate();$null=$view.Focus()
      }
      if($openingProgress){$openingProgress.Value=100}
      if($ManagerWindow){$ManagerWindow.Hide()}
      $report.managerHidden=(!$ManagerWindow -or !$ManagerWindow.IsVisible)
      if(!$Smoke -or $FixtureRendererExit -or $testingWindowClose){& $watchRenderer 1000}
    }
  }
  # Review captures (2026-11-17): run each scene's script, wait, and save the editor as PNG.
  if($worker -and $CaptureScenes){
    if(!$ready -or !$EditorEvidenceDirectory){throw 'Captures need a ready editor and an evidence directory.'}
    $null=[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($EditorEvidenceDirectory))
    $layout.Width=1440;$layout.Height=840;$layout.UpdateLayout()
    $motion=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[{"name":"prefers-reduced-motion","value":"no-preference"}]}')
    Wait-UI {$motion.IsCompleted}
    $core.PostWebMessageAsJson('{"v":1,"type":"host.reducedMotion","payload":{"reducedMotion":false}}')
    $report.captures=@(foreach($scene in (Get-Content -LiteralPath $CaptureScenes -Raw -Encoding UTF8|ConvertFrom-Json)){
      $call=$core.ExecuteScriptAsync('(()=>{try{'+$scene.js+';return "ok"}catch(e){return "error: "+e.message}})()')
      Wait-UI {$call.IsCompleted}
      $result=$call.GetAwaiter().GetResult()
      $settle=[Diagnostics.Stopwatch]::StartNew()
      $wait=if($scene.wait){[int]$scene.wait}else{250}
      Wait-UI {$settle.ElapsedMilliseconds -ge $wait}
      $file=$scene.name+'.png'
      $stream=[IO.File]::Create((Join-Path $EditorEvidenceDirectory $file))
      try{
        $capture=$core.CapturePreviewAsync([Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat]::Png,$stream)
        Wait-UI {$capture.IsCompleted}
        $null=$capture.GetAwaiter().GetResult()
      }finally{$stream.Dispose()}
      [ordered]@{file=$file;result=$result}
    })
  }
  if($worker -and $FixturePresetCatalog){
    if(!$ready){throw 'Editor closed before the catalog was ready.'}
    $motion=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[{"name":"prefers-reduced-motion","value":"no-preference"}]}')
    Wait-UI {$motion.IsCompleted}
    $null=$motion.GetAwaiter().GetResult()
    $core.PostWebMessageAsJson('{"v":1,"type":"host.reducedMotion","payload":{"reducedMotion":false}}')
    $fixtureCode=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'preset-catalog-smoke.js'))
    $call=$core.ExecuteScriptAsync($fixtureCode)
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Could not start the preset catalog fixture.'}
    $catalog=$null
    $catalogClock=[Diagnostics.Stopwatch]::StartNew()
    do{
      $call=$core.ExecuteScriptAsync('window.minecodexPresetCatalogFixture ?? null')
      Wait-UI {$call.IsCompleted}
      $catalog=$call.GetAwaiter().GetResult()|ConvertFrom-Json
    }while(!$catalog -and $catalogClock.ElapsedMilliseconds -lt 60000)
    $report.presetCatalog=$catalog
    if(!$catalog){throw 'Preset catalog fixture timed out.'}
    if(!$catalog.passed){throw ('Preset catalog failed: '+$catalog.error)}
    if($EditorEvidenceDirectory){
      $null=[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($EditorEvidenceDirectory))
      # $CaptureScenes is the string parameter for a separate JSON-driven run.
      $sharedPresetScenes=[ordered]@{
        'theme-catalog'="setScene('home');S.qopen='theme';renderQuick();"
        'launch-catalog'="setScene('home');S.qopen='launch';renderQuick();"
        'fortune-opening'="chooseLaunch('fortune');stopPlay();S.t=1.25;draw({insp:true});"
      }
      $report.presetCaptures=@(foreach($size in @(@(1440,840),@(1040,640))){
        $layout.Width=$size[0];$layout.Height=$size[1];$layout.UpdateLayout()
        $scenes=[ordered]@{}
        foreach($scene in $sharedPresetScenes.Keys){$scenes[$scene]=$sharedPresetScenes[$scene]}
        if($size[0] -eq 1440){
          foreach($theme in $catalog.themes){
            if($theme.key -cnotmatch '^(?:gallery-[a-z]+|term|bit|fortune)$'){throw 'Unexpected theme key in catalog fixture.'}
            $scenes[$theme.key]="applyLook('$($theme.key)');setScene('chat');"
          }
          foreach($opening in $catalog.launches){
            if($opening.id -cnotmatch '^[a-z-]+$'){throw 'Unexpected opening key in catalog fixture.'}
            $scenes['opening-'+$opening.id]="S.qopen='launch';chooseLaunch('$($opening.id)');stopPlay();S.t=1.12;draw({insp:true});"
          }
          $scenes['send-module']="applyLook('gallery-giyu');setScene('chat');S.qopen='send';renderQuick();"
        }
        foreach($scene in $scenes.Keys){
          $call=$core.ExecuteScriptAsync('(()=>{'+$scenes[$scene]+'const r=document.querySelector("#stage").getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,innerWidth,innerHeight]})()')
          Wait-UI {$call.IsCompleted}
          $stageRect=$call.GetAwaiter().GetResult()|ConvertFrom-Json
          if($stageRect.Count -ne 6 -or $stageRect[2] -le $stageRect[0] -or $stageRect[3] -le $stageRect[1]){
            throw ('Missing editor stage in preset scene: '+$scene)
          }
          $settle=[Diagnostics.Stopwatch]::StartNew()
          Wait-UI {$settle.ElapsedMilliseconds -ge 200}
          $file=$scene+'-'+$size[0]+'.png'
          $stream=[IO.File]::Create((Join-Path $EditorEvidenceDirectory $file))
          try{
            $capture=$core.CapturePreviewAsync([Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat]::Png,$stream)
            Wait-UI {$capture.IsCompleted}
            $null=$capture.GetAwaiter().GetResult()
            if(!$stream.Length){throw ('Empty preset catalog screenshot: '+$file)}
          }finally{$stream.Dispose()}
          [ordered]@{file=$file;window=$size;view=@($view.ActualWidth,$view.ActualHeight);dpi=[Windows.Media.VisualTreeHelper]::GetDpi($view).PixelsPerInchX;stage=$stageRect}
        }
        $call=$core.ExecuteScriptAsync("S.state='idle';if(W().theme.look!=='gallery-giyu')applyLook('gallery-giyu');chooseLaunch('fortune');setScene('home');S.qopen='launch';renderQuick();null")
        Wait-UI {$call.IsCompleted}
        $null=$call.GetAwaiter().GetResult()
      })
      # Three shared scenes at each size. The large layout also covers every
      # theme and opening, plus the send module.
      $expectedCaptures=2*3+$catalog.themes.Count+$catalog.launches.Count+1
      if(@($report.presetCaptures.file|Sort-Object -Unique).Count -ne $expectedCaptures){
        throw 'Incomplete preset screenshot coverage.'
      }
    }
    $motion=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[{"name":"prefers-reduced-motion","value":"reduce"}]}')
    Wait-UI {$motion.IsCompleted}
    $null=$motion.GetAwaiter().GetResult()
    $core.PostWebMessageAsJson('{"v":1,"type":"host.reducedMotion","payload":{"reducedMotion":true}}')
    $reduced=$false
    $reduceClock=[Diagnostics.Stopwatch]::StartNew()
    do{
      $call=$core.ExecuteScriptAsync("matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.hasAttribute('data-host-reduced-motion') && !S.loopPlay && !S.playing")
      Wait-UI {$call.IsCompleted}
      $reduced=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$reduced -and $reduceClock.ElapsedMilliseconds -lt 2500)
    if(!$reduced){throw 'Editor did not pause ambient motion for reduced motion.'}
    $call=$core.ExecuteScriptAsync(@'
(() => {
  setScene('home');
  const play = document.querySelector('[data-launch-play]');
  if (!play) return false;
  play.click();
  return S.scene === 'home' && !S.playing && !document.querySelector('#stage.is-launch');
})()
'@)
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Reduced motion did not bypass the opening.'}
    $report.presetReducedMotion=$true
    $finishClock=[Diagnostics.Stopwatch]::StartNew()
    $call=$core.ExecuteScriptAsync("document.querySelector('#bDone').click();null")
    Wait-UI {$call.IsCompleted}
    try {
      # The full fixture edits all thirteen templates before flushing and capturing.
      # On a busy software renderer the pending autosave may still be writing.
      Wait-UI {$report.editorClosed -or $report.workerFailed -or $report.processFailed} 45000
      if(!$report.editorClosed){ throw 'The editor stopped before closing the test work.' }
    } catch {
      $check=$core.ExecuteScriptAsync("({status:document.querySelector('#saved')?.textContent,dialog:!!document.querySelector('dialog[open]'),button:document.querySelector('#bDone')?.disabled,thumbnail:!!document.querySelector('[data-work-thumbnail]')})")
      Wait-UI {$check.IsCompleted}
      $report.closeStatus=$check.GetAwaiter().GetResult()|ConvertFrom-Json
      throw
    } finally { $report.presetCloseMs=$finishClock.ElapsedMilliseconds }
    $saved=[IO.File]::ReadAllText((Join-Path $WorkRoot ('minecodex/works/'+$WorkId+'.json')))|ConvertFrom-Json
    $active=[IO.File]::ReadAllText((Join-Path $WorkRoot 'minecodex/active-work.json'))|ConvertFrom-Json
    if($saved.revision -lt 2 -or $saved.work.theme.look -cne 'gallery-giyu' -or $saved.work.launch.style -cne 'fortune' -or $active.id -cne $WorkId){
      throw 'The water pillar theme and fortune opening were not saved and applied to the isolated workspace.'
    }
    if(!$report.thumbnailSaved -or $report.thumbnailError){throw ('Preset thumbnail was not saved: '+$report.thumbnailError)}
    $report.presetSaved=@{revision=$saved.revision;theme=$saved.work.theme.look;opening=$saved.work.launch.style;applied=$true}
    $report|ConvertTo-Json -Depth 9
    return
  }elseif($worker -and $Smoke){
    if($ExitTrace){
      $exitHandler=[EventHandler[Microsoft.Web.WebView2.Core.CoreWebView2BrowserProcessExitedEventArgs]]{
        param($sender,$eventArgs)
        $ExitTrace.browserExits.Add([ordered]@{
          pid=[int]$eventArgs.BrowserProcessId;kind=[string]$eventArgs.BrowserProcessExitKind
          elapsedMs=$ExitTrace.clock.ElapsedMilliseconds
        })
      }.GetNewClosure()
      $core.Environment.add_BrowserProcessExited($exitHandler)
      $ExitTrace.environment=$core.Environment
      $ExitTrace.handler=$exitHandler
    }
    if(!$ready){throw 'Editor closed before the adapter was ready.'}
    if($frameTimer){
      $frameTimer.Stop()
      if($layout.Left -ne -10000 -or $layout.Top -ne -10000 -or $layout.ShowInTaskbar){throw 'The editor was exposed during the off-screen startup fixture.'}
      & $sampleFrame 'ready'
      $settling=[Diagnostics.Stopwatch]::StartNew()
      $postReadyTimer=[Windows.Threading.DispatcherTimer]::new()
      $postReadyTimer.Interval=[TimeSpan]::FromMilliseconds(16)
      $postReadyTimer.Add_Tick({& $sampleFrame 'settling'}.GetNewClosure())
      $postReadyTimer.Start()
      $previousCount=$frames.Count
      try{Wait-UI {$settling.ElapsedMilliseconds -ge 300 -and $frames.Count -ge ($previousCount+2)} 2500}finally{$postReadyTimer.Stop()}
      $color=$core.ExecuteScriptAsync("getComputedStyle(document.querySelector('.top')).backgroundColor")
      Wait-UI {$color.IsCompleted}
      $card=[Drawing.ColorTranslator]::FromHtml($initialAppearance.palette.card)
      if(($color.GetAwaiter().GetResult()|ConvertFrom-Json) -cne "rgb($($card.R), $($card.G), $($card.B))"){throw 'Ready editor header did not use the night theme surface.'}
      $frames.ToArray() | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $StateRoot 'startup-frames.json') -Encoding UTF8
      $readyFrames=@($frames|Where-Object {$_.phase -in 'ready','settling'})
      if($readyFrames.Count -lt 3 -or @($readyFrames|Where-Object {$_.whiteFraction -lt 0 -or $_.whiteFraction -ge 0.01}).Count){
        throw 'Startup capture contained an unreadable or near-white frame. See startup-frames.json.'
      }
      $gate=$core.ExecuteScriptAsync('window.minecodexHostPaintGate')
      Wait-UI {$gate.IsCompleted}
      $gateMode=$gate.GetAwaiter().GetResult()|ConvertFrom-Json
      if($gateMode -cnotin 'two-frames','timeout'){throw 'Editor paint gate did not report how it resolved.'}
      [pscustomobject]@{startupFrames=$frames.Count;readyFrames=$readyFrames.Count;maximumWhiteFraction=($readyFrames|Measure-Object whiteFraction -Maximum).Maximum;paintGate=$gateMode}|ConvertTo-Json
      return
    }
    if($FixtureManagerApply){
      $call=$core.ExecuteScriptAsync("document.querySelector('#bDone').click();null")
      Wait-UI {$call.IsCompleted -and $report.editorClosed} 30000
      if($ManagerResult.ApplyWorkId -cne $WorkId -or (Test-Path -LiteralPath (Join-Path $WorkRoot 'minecodex/active-work.json'))){
        throw 'Managed apply must hand off the saved work without changing the active pointer.'
      }
      [pscustomobject]@{managedApply=$true;editorClosed=$report.editorClosed}|ConvertTo-Json
      return
    }
    if($FixtureFileDrop){
      # The browser performs these drops, so the page holds genuine files and the
      # host has to find their real paths.
      $ask={param([string]$Script)
        $call=$core.ExecuteScriptAsync($Script);Wait-UI {$call.IsCompleted}
        $call.GetAwaiter().GetResult()|ConvertFrom-Json
      }
      $drop={param([string[]]$Files)
        foreach($type in 'dragEnter','dragOver','drop'){
          $event=@{type=$type;x=480;y=360;data=@{items=@();files=@($Files);dragOperationsMask=1}}|ConvertTo-Json -Depth 4 -Compress
          $call=$core.CallDevToolsProtocolMethodAsync('Input.dispatchDragEvent',$event);Wait-UI {$call.IsCompleted};$null=$call.GetAwaiter().GetResult()
          if($type -eq 'dragOver'){& $ask "document.querySelector('.filedrop')?.textContent??''"}
        }
      }
      $await={param([string]$Script,[string]$Why)
        $clock=[Diagnostics.Stopwatch]::StartNew()
        while(!(& $ask $Script)){if($clock.ElapsedMilliseconds -gt 15000){throw $Why};Wait-UI {$clock.ElapsedMilliseconds % 100 -lt 60}}
      }
      $picture=Join-Path $StateRoot '拖入的 图片.png';Copy-Item -LiteralPath $fixture -Destination $picture
      $movie=Join-Path $StateRoot 'moving.mp4';Copy-Item -LiteralPath $videoFixture -Destination $movie
      $notes=Join-Path $StateRoot 'notes.txt';[IO.File]::WriteAllText($notes,'not a picture')
      $before=& $ask 'W().assets.length'
      $hint=& $drop @($picture)
      if($hint -notmatch '换成背景'){throw "The drop hint is missing: $hint"}
      & $await "W().layers.some(l=>l.part==='bg'&&l.name==='我的背景'&&W().assets.some(a=>a.id===l.props.asset&&a.name.includes('拖入的 图片')))" 'The dropped picture did not become the background.'
      if(& $ask "!!document.querySelector('.filedrop')"){throw 'The drop hint stayed after the drop.'}
      $hint=& $drop @($notes)
      if($hint -notmatch '暂不支持' -or (& $ask 'W().assets.length') -ne ($before+1)){throw "An unsupported file was not refused: $hint"}
      # In the workspace every file goes to the asset list.
      $null=& $ask "FEAT.add('layers');setDepth(5);true"
      $null=& $drop @($movie,$picture)
      & $await "S.left==='assets'&&W().assets.some(a=>a.kind==='video'&&a.name.includes('moving'))&&/已导入 2 个素材/.test(document.querySelector('#toast').textContent)" 'Several dropped files were not collected.'
      # Neither a made-up file nor a bare request may reach the disk or open a dialog.
      $null=& $ask @'
(()=>{window.refused=[];
chrome.webview.addEventListener('message',({data})=>{if(/^fake-/.test(data.re??''))window.refused.push(data.error?.code)});
const message=id=>({v:1,id,type:'asset.import',payload:{kinds:['image','video'],dropped:true}});
try{chrome.webview.postMessageWithAdditionalObjects(message('fake-file'),[new File(['x'],'C:\\Windows\\win.ini.png')])}catch(error){window.refused.push('threw '+error.message)}
chrome.webview.postMessage(message('fake-none'));return true})()
'@
      & $await 'window.refused.length===2' 'An import without a real file was not answered.'
      if((& $ask 'window.refused.join()') -cnotmatch '^threw .*not a file on the disk.*,invalid$' -or $report.pickerOpen){throw 'An import without a real file was accepted.'}
      & $await "/已自动保存|保存/.test(document.querySelector('#saved').textContent)&&!document.querySelector('.topl .pending-asset')" 'The work did not settle.'
      $recordPath=Join-Path $StateRoot ('minecodex/works/'+$WorkId+'.json')
      Wait-UI {$record=[IO.File]::ReadAllText($recordPath)|ConvertFrom-Json;@($record.work.assets|Where-Object kind -eq 'video').Count -ge 1} 15000
      $record=[IO.File]::ReadAllText($recordPath)|ConvertFrom-Json
      if($record.work.assets.Count -ne (& $ask 'W().assets.length')){throw 'Dropped files did not reach the saved work.'}
      $stored=@(Get-ChildItem -LiteralPath (Join-Path $StateRoot 'minecodex/assets') -File|Where-Object Extension -in '.png','.mp4')
      foreach($file in $picture,$movie){
        $hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
        if(!@($stored|Where-Object {$_.BaseName -ieq $hash}).Count){throw "The copy of a dropped file is missing: $file"}
      }
      [pscustomobject]@{fileDrop=$true;assets=$record.work.assets.Count}|ConvertTo-Json
      return
    }
    if($testingWindowClose){
      if($FixtureBlockedDownload){
        $call=$core.ExecuteScriptAsync(@'
(() => {
  S.qopen='theme'; renderQuick();
  document.querySelector('#quick [data-download]').click();
  return true;
})()
'@)
        Wait-UI {$call.IsCompleted}
        if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Could not start the stalled download.'}
        Wait-UI {Test-Path -LiteralPath (Join-Path $StateRoot 'download-started')} 10000
        $editText=$core.ExecuteScriptAsync(@'
(() => {
  addLayer('text',{name:'Fixture',region:'main',x:10,y:40,w:80,h:16,props:{text:'Before'}});
  inlineEdit(selL());
  const field=document.querySelector('textarea.inl');
  field.value='Saved during download';
  return field===document.activeElement;
})()
'@)
        Wait-UI {$editText.IsCompleted}
        if($editText.GetAwaiter().GetResult() -cne 'true'){throw 'No active inline editor during the stalled download.'}
      }
      if($FixtureUnseen){
        $ask={param([string]$Script) $call=$core.ExecuteScriptAsync($Script);Wait-UI {$call.IsCompleted};$call.GetAwaiter().GetResult()}
        $motion=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[{"name":"prefers-reduced-motion","value":"no-preference"}]}')
        Wait-UI {$motion.IsCompleted}
        $core.PostWebMessageAsJson('{"v":1,"type":"host.reducedMotion","payload":{"reducedMotion":false}}')
        # Count what the page draws, next to a playing video.
        $null=& $ask @'
(() => {
  const next = window.requestAnimationFrame;
  window.drawn = 0;
  window.requestAnimationFrame = step => { window.drawn += 1; return next(step); };
  window.clip = Object.assign(document.createElement('video'), { src: '/probe-video.mp4', muted: true, loop: true, autoplay: true });
  const spinner = Object.assign(document.createElement('i'), { style: 'animation:probeSpin 1s linear infinite' });
  document.querySelector('#stage').append(window.clip, spinner,
    Object.assign(document.createElement('style'), { textContent: '@keyframes probeSpin{to{rotate:1turn}}' }));
})()
'@
        $sample={@(& $ask '[drawn, clip.currentTime, document.getAnimations().filter(a=>a.playState==="running").length]'|ConvertFrom-Json|ForEach-Object {$_})}
        $expectMotion={param([bool]$Expected,[string]$Message)
          $clock=[Diagnostics.Stopwatch]::StartNew()
          do{
            $before=& $sample
            $rest=[Diagnostics.Stopwatch]::StartNew();Wait-UI {$rest.ElapsedMilliseconds -ge 400}
            $after=& $sample
            $drawn=$after[0]-$before[0];$played=$after[1] -ne $before[1]
            $reached=if($Expected){$drawn -gt 5 -and $played -and $after[2]}else{!$drawn -and !$played -and !$after[2]}
          }while(!$reached -and $clock.ElapsedMilliseconds -lt 7000)
          if(!$reached){throw "$Message Frames: $drawn. Video moved: $played. Animations: $($after[2])."}
          [int]$clock.ElapsedMilliseconds
        }
        # Neither command activates the window, so the fixture leaves the keyboard to whoever uses this computer.
        $native=Add-Type -PassThru -Namespace MineCodexFixture -Name Placement -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);'
        $editorHandle=[Windows.Interop.WindowInteropHelper]::new($layout).Handle
        $minimize={$null=$native::ShowWindow($editorHandle,7);if($layout.WindowState -ne 'Minimized'){throw 'The fixture could not minimize the editor.'}}
        $restore={$null=$native::ShowWindow($editorHandle,4);if($layout.WindowState -ne 'Normal'){throw 'The fixture could not restore the editor.'}}
        $null=& $expectMotion $true 'The visible editor does not move.'
        & $minimize
        $report.restedAfterMs=& $expectMotion $false 'The minimized editor keeps drawing.'
        # What starts by itself meanwhile, such as a redrawn stage, waits as well.
        $null=& $ask 'clip.play().catch(()=>{});null'
        $null=& $expectMotion $false 'A video started in the minimized editor.'
        if($report.restedAfterMs -lt 2500){throw 'The editor must not stop during a short look elsewhere.'}
        & $restore
        $report.wokeAfterMs=& $expectMotion $true 'The restored editor stands still.'
        if($report.wokeAfterMs -gt 1500){throw "The restored editor stood still for $($report.wokeAfterMs) ms."}
        $above=[Windows.Window]::new()
        $above.WindowStyle='None';$above.ShowInTaskbar=$false;$above.ShowActivated=$false;$above.Topmost=$true;$above.WindowStartupLocation='Manual'
        $above.Left=$layout.Left-20;$above.Top=$layout.Top-20;$above.Width=$layout.ActualWidth+40;$above.Height=$layout.ActualHeight+40
        $above.Show()
        try{$null=& $expectMotion $false 'The covered editor keeps drawing.'}finally{$above.Close()}
        $null=& $expectMotion $true 'The uncovered editor stands still.'
        # Closed from the taskbar while it is minimized: the work and its cover are saved all the same.
        $null=& $ask "addLayer('text',{name:'Fixture',region:'main',x:10,y:40,w:80,h:16,props:{text:'Saved while minimized'}});null"
        & $minimize
        $null=& $expectMotion $false 'The minimized editor keeps drawing before it closes.'
      }
      $layout.Close()
      if($FixtureWindowClose -eq 'duplicate'){$layout.Close()}
      if($FixtureWindowClose -eq 'crash'){
        $renderer=@($core.Environment.GetProcessInfos()|Where-Object Kind -eq 'Renderer')
        if($renderer.Count -ne 1){throw 'Expected exactly one renderer in the isolated editor profile.'}
        Stop-Process -Id $renderer[0].ProcessId -ErrorAction Stop
      }
      if($FixtureWindowClose -eq 'worker-exit'){
        $worker.Kill()
        $null=$core.ExecuteScriptAsync("chrome.webview.postMessage({v:1,id:'worker-exit-probe',type:'library.list',payload:{page:0}});null")
      }
      if($FixtureWindowClose -eq 'saved'){
        Wait-UI {($report.editorClosed -and !$layout.IsVisible) -or $windowClose.failures} 4500
        if($windowClose.failures){throw "Window save failed after $($windowClose.elapsedMs) ms with $($replies.outstanding) requests outstanding."}
        if($windowClose.failures -or $windowClose.requests -ne 1){throw 'Saved window close did not resolve exactly once.'}
        if($FixtureBlockedDownload){
          $record=[IO.File]::ReadAllText((Join-Path $StateRoot ('minecodex/works/'+$WorkId+'.json')))|ConvertFrom-Json
          if($record.work.layers[-1].props.text -cne 'Saved during download'){throw 'Window closed before the inline edit reached disk.'}
        }
        if($FixtureUnseen){
          $record=[IO.File]::ReadAllText((Join-Path $StateRoot ('minecodex/works/'+$WorkId+'.json')))|ConvertFrom-Json
          if($record.work.layers[-1].props.text -cne 'Saved while minimized'){throw 'The minimized editor lost the last edit.'}
          if(!$report.thumbnailSaved){throw "The minimized editor closed without a cover: $($report.thumbnailError)"}
        }
      }else{
        Wait-UI {$windowClose.failures -ge 1} 4500
        if($FixtureWindowClose -eq 'late'){
          Wait-UI {$windowClose.clock.ElapsedMilliseconds -ge 2750}
          if($windowClose.elapsedMs -lt 1800 -or $windowClose.elapsedMs -gt 2200){throw 'Close deadline outside tolerance.'}
        }elseif($windowClose.elapsedMs -gt 1800){throw 'Save failure did not report before timeout.'}
        if($FixtureWindowClose -eq 'crash' -and !$report.processFailed){throw 'Renderer failure did not interrupt the pending close.'}
        if($FixtureWindowClose -eq 'worker-exit' -and !$report.workerFailed){throw 'Worker failure did not interrupt the pending close.'}
        if($report.editorClosed -or $windowClose.failures -ne 1 -or $windowClose.requests -ne 1){throw 'Failed close did not keep the editor open.'}
      }
      if($rendererCheck.IsEnabled -or $windowClose.renderer -or $closeTimer.IsEnabled){throw 'Close monitoring was not released.'}
      [pscustomobject]@{fixture=$FixtureWindowClose;closeRequests=$windowClose.requests;failureDialogs=$windowClose.failures;failureMs=$windowClose.elapsedMs;closed=$report.editorClosed}|ConvertTo-Json
      return
    }
    if($FixtureMessageSize){
      $call=$core.ExecuteScriptAsync(@'
(() => {
  const id='oversized-fixture';
  window.oversizedFixtureCode=null;
  const receive=({data})=>{
    if(data?.re!==id)return;
    chrome.webview.removeEventListener('message',receive);
    window.oversizedFixtureCode=data.error?.code;
  };
  chrome.webview.addEventListener('message',receive);
  const message={v:1,id,type:'library.list',payload:{padding:''}};
  message.payload.padding='x'.repeat(1048577-JSON.stringify(message).length);
  chrome.webview.postMessage(message);
})()
'@)
      Wait-UI {$call.IsCompleted}
      $messageWatch=[Diagnostics.Stopwatch]::StartNew()
      do{
        $call=$core.ExecuteScriptAsync("window.oversizedFixtureCode==='too-large'")
        Wait-UI {$call.IsCompleted}
        $tooLarge=$call.GetAwaiter().GetResult() -ceq 'true'
      }while(!$tooLarge -and $messageWatch.ElapsedMilliseconds -lt 3000)
      if(!$tooLarge){throw 'Oversized editor message did not return too-large.'}
      $logged=@(Get-Content -LiteralPath $messageLog -Encoding UTF8)
      if($logged.Count -ne 1 -or $logged[0] -cne 'MineCodex message rejected: type=library.list bytes=1048577 reason=too-large suppressed=0'){
        throw 'Oversized editor message diagnostic did not match the bounded metadata.'
      }
      $report.oversizedMessageRejected=$true
    }
    if($FixtureRendererExit){
      $renderer=@($core.Environment.GetProcessInfos()|Where-Object Kind -eq 'Renderer')
      if($renderer.Count -ne 1){throw 'Expected exactly one renderer in the isolated editor profile.'}
      Stop-Process -Id $renderer[0].ProcessId -ErrorAction Stop
      Wait-UI {$report.processFailed -and $report.editorClosed} 5000
      if($ManagerWindow){throw '编辑器意外退出。可重新打开作品，继续编辑已保存的版本。'}
      $report|ConvertTo-Json -Depth 6
      return
    }
    if($FixtureKeyboard){
      $call=$core.ExecuteScriptAsync(@'
(() => {
  const back=document.querySelector('#bBack');
  back.focus();
  const name=W().meta.name;
  edit(()=>W().meta.name='Keyboard fixture');
  window.keyboardFixtureName=name;
  return document.activeElement===back && back.getAttribute('aria-label')==='返回作品库';
})()
'@)
      Wait-UI {$call.IsCompleted}
      if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Return to Works cannot receive keyboard focus.'}
      foreach($direction in @(@{modifiers=0;back=$false},@{modifiers=8;back=$true})){
        foreach($keyType in 'rawKeyDown','keyUp'){
          $key=(@{type=$keyType;key='Tab';code='Tab';modifiers=$direction.modifiers;windowsVirtualKeyCode=9}|ConvertTo-Json -Compress)
          $call=$core.CallDevToolsProtocolMethodAsync('Input.dispatchKeyEvent',$key)
          Wait-UI {$call.IsCompleted}
          $null=$call.GetAwaiter().GetResult()
        }
        $call=$core.ExecuteScriptAsync("document.activeElement?.id === 'bBack'")
        Wait-UI {$call.IsCompleted}
        $focused=$call.GetAwaiter().GetResult() -ceq 'true'
        if($focused -ne $direction.back){throw 'Tab did not move focus away from or back to Return to Works.'}
      }
      $report.editorTabRoundTrip=$true
      # Tab past the last stop and Shift+Tab before the first must stay inside the editor:
      # the window hosts only the WebView2, so focus leaving it would strand keyboard users.
      $tabbable="[...document.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')].filter(n=>n.tabIndex>=0&&!n.disabled&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden'&&!n.closest('[inert],dialog:not([open])'))"
      $report.editorTabWrap=@()
      foreach($edge in @(@{pick='at(-1)';modifiers=0},@{pick='at(0)';modifiers=8})){
        $call=$core.ExecuteScriptAsync("(() => {const t=$tabbable;const n=t.$($edge.pick);n.focus();return document.activeElement===n;})()")
        Wait-UI {$call.IsCompleted}
        if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Edge tab stop cannot receive keyboard focus.'}
        foreach($keyType in 'rawKeyDown','keyUp'){
          $key=(@{type=$keyType;key='Tab';code='Tab';modifiers=$edge.modifiers;windowsVirtualKeyCode=9}|ConvertTo-Json -Compress)
          $call=$core.CallDevToolsProtocolMethodAsync('Input.dispatchKeyEvent',$key)
          Wait-UI {$call.IsCompleted}
          $null=$call.GetAwaiter().GetResult()
        }
        $settle=[Diagnostics.Stopwatch]::StartNew()
        Wait-UI {$settle.ElapsedMilliseconds -ge 600} 2000
        $call=$core.ExecuteScriptAsync("(() => {const t=$tabbable;const a=document.activeElement;return JSON.stringify({index:t.indexOf(a),count:t.length,body:a===document.body||!a,hasFocus:document.hasFocus()});})()")
        Wait-UI {$call.IsCompleted}
        $state=$call.GetAwaiter().GetResult()|ConvertFrom-Json|ConvertFrom-Json
        $state|Add-Member -NotePropertyName shift -NotePropertyValue ($edge.modifiers -eq 8)
        $report.editorTabWrap+=$state
        if($state.body -or $state.index -lt 0){throw ('Keyboard focus left the editor at a tab edge: '+($state|ConvertTo-Json -Compress))}
      }
      foreach($keyType in 'rawKeyDown','keyUp'){
        $key=(@{type=$keyType;key='z';code='KeyZ';modifiers=2;windowsVirtualKeyCode=90}|ConvertTo-Json -Compress)
        $call=$core.CallDevToolsProtocolMethodAsync('Input.dispatchKeyEvent',$key)
        Wait-UI {$call.IsCompleted}
        $null=$call.GetAwaiter().GetResult()
      }
      $call=$core.ExecuteScriptAsync("W().meta.name===window.keyboardFixtureName && document.querySelector('#saved').getAttribute('role')==='status'")
      Wait-UI {$call.IsCompleted}
      if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Editor keyboard undo or accessible save status did not work.'}
      $report.editorKeyboardUndo=$true
    }
    # 2026-11-16: the primary button saves, applies the work to Codex and returns to the library; renaming stays in the library.
    $call=$core.ExecuteScriptAsync("!document.querySelector('#bApply,#wname') && document.querySelector('#bDone').textContent.trim() === '应用到 Codex'")
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'The editor primary button must be “应用到 Codex”, and renaming stays in the library.'}
    $report.applyInLibrary=$true
    $disclosure=$core.ExecuteScriptAsync(@'
(() => {
  const panel=document.querySelector('#feat');
  const visible=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';
  const head=key=>document.querySelector('.right button[data-v="'+key+'"]');
  const expanded=key=>head(key)?.getAttribute('aria-expanded')==='true';
  const slider=document.querySelector('#depthSlider[role="slider"]');
  const level=n=>slider.getAttribute('aria-valuenow')===String(n)&&
    ['theme','bg','launch','mods','more'].every((key,i)=>visible(head(key))===([1,2,2,3,4][i]<=n));
  const move=(key,n)=>{
    slider.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    return level(n);
  };
  const quick=key=>{
    const cards=document.querySelectorAll('#quick section.qcard');
    return !visible(panel) && cards.length===1 && cards[0].dataset.card===key && visible(cards[0]);
  };
  const more=()=>visible(panel) && expanded('more') && !visible(document.querySelector('#quick .qcard'));
  const toggle=key=>panel.querySelector('button[role="switch"][data-f="'+key+'"]');
  const normal=()=>['layers','props','motion','scenes','timeline','daynight'].every(k=>!feat(k));
  // Blank works start with the theme card. A saved work follows its own
  // complexity level and opens the most relevant controls on re-entry.
  const info=workComplexity(W());
  if(!info.blank){
    if(!level(info.level)||document.querySelector('#workDepth').hidden||
       document.querySelector('#workDepth').dataset.level!==String(info.level))return 'restored-depth';
    if(info.modules&&!expanded('mods'))return 'restored-modules';
    if(!move('Home',1)||!move('ArrowUp',2)||!move('ArrowUp',3))return 'restored-navigation';
    if(!expanded('theme'))head('theme').click();
  }
  if(!visible(slider)||slider.getAttribute('aria-valuemin')!=='1'||slider.getAttribute('aria-valuemax')!=='5'||
     !level(3)||head('theme').id!=='themeHead'||!expanded('theme')||!quick('theme'))return 'default-depth';
  if(!normal()||visible(document.querySelector('.left'))||visible(document.querySelector('#bProps'))||visible(document.querySelector('#sceneSeg'))||
    visible(document.querySelector('#tl'))||visible(document.querySelector('#stateSeg'))||visible(document.querySelector('#todSeg')))return 'advanced-visible';
  if(document.querySelector('#bShare,#bAdopt,#dShare,#dAdopt,#sFile,#workIn,#bMore,#moreMenu')||panel.textContent.includes('CodexPage'))return 'codes-in-editor';
  // The first level always shows the theme. Additional levels reveal its children.
  slider.focus();
  if(!move('Home',1))return 'depth-min';
  head('theme').click();
  if(!expanded('theme')||!quick('theme'))return 'theme-required';
  if(!move('ArrowUp',2))return 'depth-appearance';
  if(!expanded('launch'))head('launch').click();
  if(!expanded('launch')||!quick('launch'))return 'launch-open';
  head('launch').click();
  if(expanded('launch')||visible(document.querySelector('#quick [data-card="launch"]')))return 'launch-collapse';
  if(!move('ArrowUp',3))return 'depth-modules';
  for(const key of ['mods','theme','bg']){
    if(!expanded(key))head(key).click();
    if(!quick(key)||!expanded(key))return 'quick-'+key;
  }
  if(typeof window.mcOpenLibrary!=='function'||![...document.querySelectorAll('#quick button')].some(b=>b.textContent==='从壁纸库选择'&&!b.disabled))return 'library';
  if(!move('ArrowUp',4)||!more()||panel.querySelectorAll('[data-tool]').length!==4||[...panel.querySelectorAll('[data-f]')].some(visible)||
     document.querySelector('[data-adv],#featCount,#feat [data-g]'))return 'more-menu';
  // Editing a tool must not permanently add panels or change workspace preferences.
  for(const key of ['send','states','texture','palette']){
    const tool=panel.querySelector('[data-tool="'+key+'"]');
    if(!visible(tool))return 'tool-missing-'+key;
    tool.click();
    const back=document.querySelector('#quick [data-back]');
    if(!quick(key)||!visible(back))return 'tool-open-'+key;
    back.click();
    if(!more()||!normal())return 'tool-back-'+key;
  }
  // A switch only changes its own workspace surface. Check both the UI and the saved feature flags.
  const switches=['scenes','timeline','daynight','layers'];
  if(!move('End',5)||!more()||panel.querySelectorAll('[data-f]').length!==switches.length||!normal())return 'depth-workspace';
  for(const key of switches){
    if(!visible(toggle(key))||toggle(key).getAttribute('aria-checked')!=='false')return 'switch-default-'+key;
    toggle(key).click();
    if(!more()||switches.some((k,i)=>feat(k)!==(i<=switches.indexOf(key))||
       toggle(k)?.getAttribute('aria-checked')!==String(feat(k))))return 'switch-state-'+key;
  }
  // Reducing the depth hides the workspace temporarily and must not erase its settings.
  if(!move('ArrowDown',4)||!more()||switches.some(key=>visible(toggle(key)))||
     document.querySelector('#app.f-layers,#app.f-scenes,#app.f-timeline,#app.f-daynight')||visible(document.querySelector('#bProps')))return 'workspace-suspended';
  if(!move('ArrowUp',5)||!more()||switches.some(key=>!feat(key)||!visible(toggle(key))||
     toggle(key).getAttribute('aria-checked')!=='true'))return 'workspace-restore';
  const top=document.querySelector('.top').getBoundingClientRect(),scenes=document.querySelector('#sceneSeg').getBoundingClientRect();
  if(!visible(document.querySelector('#sceneSeg'))||Math.abs((scenes.left+scenes.right)/2-(top.left+top.right)/2)>2)return 'scenes-off-centre';
  if(!visible(document.querySelector('#tl'))||!visible(document.querySelector('#todSeg')))return 'timeline-or-daynight';
  const props=document.querySelector('button#bProps');
  if(!feat('props')||!feat('motion')||!visible(document.querySelector('.left'))||!visible(props)||props.getAttribute('aria-pressed')!=='false')return 'props-button';
  props.click();
  if(visible(document.querySelector('#rightPage'))||!visible(document.querySelector('#insp'))||props.getAttribute('aria-pressed')!=='true')return 'props-open';
  if(document.querySelector('header.top #stateSeg'))return 'state-in-header';
  return 'ok';
})()
'@)
    Wait-UI {$disclosure.IsCompleted}
    $disclosureResult=$disclosure.GetAwaiter().GetResult()
    if($disclosureResult -cne '"ok"'){throw ('Editor progressive disclosure failed: '+$disclosureResult)}
    # Inspector groups fold after the page updates, so they are checked in a separate step.
    $disclosure=$core.ExecuteScriptAsync(@'
(() => {
  const panel=document.querySelector('#feat'),props=document.querySelector('#bProps');
  const secs=[...document.querySelectorAll('#insp .sec')];
  if(secs.length<1||(secs.length>1&&(secs[0].classList.contains('closed')||!secs[1].classList.contains('closed'))))return 'sections';
  props.click();
  if(props.getAttribute('aria-pressed')!=='false'||document.querySelector('#insp').getClientRects().length||
     !panel.getClientRects().length||document.querySelector('#bFeat').getAttribute('aria-expanded')!=='true')return 'props-to-workspace';
  for(const key of ['layers','timeline','scenes','daynight']){
    const control=()=>panel.querySelector('[data-f="'+key+'"]');
    if(panel.hidden||control().getAttribute('aria-checked')!=='true')return 'switch-lost-'+key;
    control().click();
    if(feat(key)||control().getAttribute('aria-checked')!=='false')return 'switch-off-'+key;
  }
  const slider=document.querySelector('#depthSlider');
  for(let i=0;i<2;i++)slider.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  if(slider.getAttribute('aria-valuenow')!=='3'||panel.getClientRects().length)return 'depth-reset';
  const bg=document.querySelector('.right button[data-v="bg"]');
  if(bg.getAttribute('aria-expanded')!=='true')bg.click();
  if(!document.querySelector('#quick [data-card="bg"]')?.getClientRects().length)return 'return-to-background';
  // The left dock and scene strip remain mounted while their exit transitions run.
  if(feat('props')||feat('motion')||document.querySelector('#app.f-layers,#app.f-scenes')||
    ['#tl','#todSeg','#stateSeg','#bProps'].some(selector=>document.querySelector(selector)?.getClientRects().length))return 'back-to-normal';
  return 'ok';
})()
'@)
    Wait-UI {$disclosure.IsCompleted}
    $disclosureResult=$disclosure.GetAwaiter().GetResult()
    if($disclosureResult -cne '"ok"'){throw ('Editor progressive disclosure failed: '+$disclosureResult)}
    $report.editorDisclosure=$true
    $mediaPreference=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[{"name":"prefers-reduced-motion","value":"no-preference"}]}')
    Wait-UI {$mediaPreference.IsCompleted}
    $null=$mediaPreference.GetAwaiter().GetResult()
    $core.PostWebMessageAsJson('{"v":1,"type":"host.reducedMotion","payload":{"reducedMotion":true}}')
    $motionCheck=@'
(() => {
  if (!document.documentElement.hasAttribute('data-host-reduced-motion')) return false;
  const node=document.createElement('div');
  node.className='lp l-spin';
  document.querySelector('#stage').append(node);
  const stopped=getComputedStyle(node).animationName==='none' && !S.loopPlay;
  node.remove();
  return stopped;
})()
'@
    $motionWatch=[Diagnostics.Stopwatch]::StartNew()
    do{
      $call=$core.ExecuteScriptAsync($motionCheck)
      Wait-UI {$call.IsCompleted}
      $motionStopped=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$motionStopped -and $motionWatch.ElapsedMilliseconds -lt 2000)
    if(!$motionStopped){throw 'Host reduced motion did not stop stage autoplay.'}
    $call=$core.ExecuteScriptAsync(@'
(() => {
  const stage=document.querySelector('#stage');
  const controls=()=>document.querySelector('.tlhead .pri');
  const node=document.createElement('div');
  node.className='lp l-spin';
  stage.append(node);
  controls().click();
  const played=S.loopPlay && getComputedStyle(node).animationName==='lSpin';
  controls().click();
  const stopped=!S.loopPlay && getComputedStyle(node).animationName==='none';
  node.remove();
  const video=document.createElement('video');
  video.muted=true;
  video.loop=true;
  video.src='/probe-video.mp4';
  stage.append(video);
  window.motionVideo=video;
  return played && stopped && video.paused;
})()
'@)
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Manual preview did not play and stop with reduced motion.'}
    $call=$core.ExecuteScriptAsync("document.querySelector('.tlhead .pri').click();null")
    Wait-UI {$call.IsCompleted}
    $motionWatch.Restart()
    do{
      $call=$core.ExecuteScriptAsync('window.motionVideo.currentTime > 0.1')
      Wait-UI {$call.IsCompleted}
      $videoAdvanced=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$videoAdvanced -and $motionWatch.ElapsedMilliseconds -lt 5000)
    if(!$videoAdvanced){throw 'Manual motion did not play the video fixture.'}
    $call=$core.ExecuteScriptAsync(@'
(() => {
  document.querySelector('.tlhead .pri').click();
  const video=window.motionVideo;
  const stopped=video.paused && !video.autoplay;
  video.removeAttribute('src');
  video.load();
  video.remove();
  delete window.motionVideo;
  return stopped;
})()
'@)
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Manual motion did not pause the video fixture.'}
    $call=$core.ExecuteScriptAsync(@'
(() => {
  document.querySelector('.tlhead .pri').click();
  document.querySelector('#sceneSeg [data-v="chat"]').click();
  const stopped=S.scene==='chat' && !S.loopPlay && !document.documentElement.hasAttribute('data-host-motion-preview');
  document.querySelector('#sceneSeg [data-v="home"]').click();
  return stopped;
})()
'@)
    Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Changing scenes retained manual motion.'}
    $core.PostWebMessageAsJson((@{v=1;type='host.reducedMotion';payload=@{reducedMotion=$appearance.reducedMotion}}|ConvertTo-Json -Depth 4 -Compress))
    $mediaPreference=$core.CallDevToolsProtocolMethodAsync('Emulation.setEmulatedMedia','{"features":[]}')
    Wait-UI {$mediaPreference.IsCompleted}
    $null=$mediaPreference.GetAwaiter().GetResult()
    $report.hostReducedMotion=$true
    function Save-EditorCapture([string]$Theme){
      if(!$EditorEvidenceDirectory){return}
      $null=[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($EditorEvidenceDirectory))
      $captureSizes=@()
      foreach($size in @(@(1440,840),@(1040,640))){
        $layout.Width=$size[0]
        $layout.Height=$size[1]
        $layout.UpdateLayout()
        $path=Join-Path $EditorEvidenceDirectory ('editor-'+$Theme+'-'+$size[0]+'.png')
        $stream=[IO.File]::Create($path)
        try{
          $capture=$core.CapturePreviewAsync([Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat]::Png,$stream)
          Wait-UI {$capture.IsCompleted}
          $null=$capture.GetAwaiter().GetResult()
          if(!$stream.Length){throw 'WebView2 captured an empty editor preview.'}
        }finally{$stream.Dispose()}
        $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($view)
        $captureSizes+=@([ordered]@{theme=$Theme;window=$size;view=@($view.ActualWidth,$view.ActualHeight);dpi=$dpi.PixelsPerInchX})
      }
      $report.editorCaptures+=@($captureSizes)
    }
    $report.editorCaptures=@()
    Save-EditorCapture $appearance.theme
    if($ManagerWindow){
      $themeToggle=$ManagerWindow.FindName('ThemeToggle')
      $wasNight=$themeToggle.IsChecked
      $themeToggle.IsChecked=!$wasNight
      $expectedScheme=if($wasNight){'light'}else{'dark'}
      try{
        $readyWatch.Restart()
        do{
          $call=$core.ExecuteScriptAsync("document.documentElement.style.colorScheme === '$expectedScheme'")
          Wait-UI {$call.IsCompleted}
          $themeFollowed=$call.GetAwaiter().GetResult() -ceq 'true'
        }while(!$themeFollowed -and $readyWatch.ElapsedMilliseconds -lt 5000)
        if(!$themeFollowed){throw 'Editor did not receive the manager theme change.'}
        $report.liveThemeFollowed=$true
        if($expectedScheme -ceq 'dark'){
          $readyWatch.Restart()
          do{
            $call=$core.ExecuteScriptAsync("getComputedStyle(document.querySelector('.seg button.on')).backgroundColor === getComputedStyle(document.querySelector('.top')).backgroundColor")
            Wait-UI {$call.IsCompleted}
            $selectionThemed=$call.GetAwaiter().GetResult() -ceq 'true'
          }while(!$selectionThemed -and $readyWatch.ElapsedMilliseconds -lt 2000)
          if(!$selectionThemed){throw 'Night selection did not use the themed surface.'}
        }
        Save-EditorCapture $(if($wasNight){'day'}else{'night'})
      }finally{$themeToggle.IsChecked=$wasNight}
    }
    if($core.Settings.AreDevToolsEnabled -or $core.Settings.AreDefaultContextMenusEnabled -or
      $core.Settings.AreHostObjectsAllowed -or $core.Settings.AreBrowserAcceleratorKeysEnabled){
      throw 'Editor browser settings allowed an unavailable feature.'
    }
    $call=$core.ExecuteScriptAsync(@'
(() => {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = 'data:text/html,child';
  document.body.append(frame);
  window.open('about:blank', '_blank');
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob(['fixture']));
  link.download = 'blocked-fixture.txt';
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
})();
'@)
    Wait-UI {$call.IsCompleted}
    Wait-UI {$report.frameBlocked -gt 0 -and $report.popupBlocked -gt 0 -and $report.downloadBlocked -gt 0}
    $report.browserFeatureGuards=$true
    $blockedBefore=$report.navigationBlocked
    $core.Reload()
    Wait-UI {$report.navigationBlocked -gt $blockedBefore}
    if($FixtureSaveConflict){
      $workerInput.WriteLine('{"kind":"fixture.bump","revision":1,"name":"Disk version"}')
      $answer=$worker.StandardOutput.ReadLine()|ConvertFrom-Json
      if(!$answer.ok -or $answer.data.revision -ne 2){throw 'Failed to create the conflicting revision.'}
    }
    $call=$core.ExecuteScriptAsync("document.querySelector('#fileIn').click();null")
    Wait-UI {$call.IsCompleted}
    $imported=$false
    $readyWatch.Restart()
    do{
      $call=$core.ExecuteScriptAsync("W().assets.some(a=>assetUrl(W(),a.id)?.startsWith('https://media.minecodex.test/'))")
      Wait-UI {$call.IsCompleted}
      $imported=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$imported -and $readyWatch.ElapsedMilliseconds -lt (10000+$FixturePickerDelayMs))
    if(!$imported){throw 'Native asset import did not reach the editor.'}
    if($FixtureNativeLibrary){
      $copiedFixture=Join-Path $assetDirectory ($fixtureItem.Sha256+'.png')
      Remove-Item -LiteralPath $copiedFixture -ErrorAction Stop
    }
    $call=$core.ExecuteScriptAsync(@'
(() => {
 const api=chrome.webview;
 const send=(id,type,payload)=>api.postMessage({v:1,id,type,payload});
 const check=({data})=>{
   if(data.re==='fixture-list'){
     window.fixtureNoPath=data.ok&&data.payload.items.length===1&&!Object.hasOwn(data.payload.items[0],'path');
     if (window.fixtureNoPath) send('fixture-use','library.use',{libraryId:data.payload.items[0].id});
   }
   if(data.re==='fixture-use'){
     window.fixtureCopied=!!(data.ok&&data.payload.asset.url===assetUrl(W(),W().assets[0].id));
     api.removeEventListener('message',check);
   }
 };
 api.addEventListener('message',check);
 send('fixture-list','library.list',{page:0});
})()
'@)
    Wait-UI {$call.IsCompleted}
    $libraryPassed=$false
    $readyWatch.Restart()
    do{
      $call=$core.ExecuteScriptAsync('window.fixtureNoPath === true && window.fixtureCopied === true')
      Wait-UI {$call.IsCompleted}
      $libraryPassed=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$libraryPassed -and $readyWatch.ElapsedMilliseconds -lt 10000)
    if(!$libraryPassed){throw 'Fixture library failed path filtering or copy deduplication.'}
    $report.fixtureLibraryCopied=$true
    if($FixtureNativeLibrary -and (Get-FileHash -LiteralPath $copiedFixture).Hash -ne $fixtureItem.Sha256){
      throw 'Editor did not copy the native library item into the works asset store.'
    }
    # The background card's library button: the picked item is copied into the work and becomes its background.
    $call=$core.ExecuteScriptAsync("[...document.querySelectorAll('#quick button')].find(button=>button.textContent==='从壁纸库选择').click();null")
    Wait-UI {$call.IsCompleted}
    $libraryName=if($FixtureNativeLibrary){$fixtureItem.Name}else{'示例图片'}
    $nameJson=ConvertTo-Json -InputObject $libraryName -Compress
    $readyWatch.Restart()
    do{
      $call=$core.ExecuteScriptAsync("!![...document.querySelectorAll('dialog[open] .libcard')].find(button=>button.querySelector('.libname')?.textContent===$nameJson)")
      Wait-UI {$call.IsCompleted}
      $libraryVisible=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$libraryVisible -and $readyWatch.ElapsedMilliseconds -lt 10000)
    if(!$libraryVisible){throw 'Editor did not show selectable items from the fixture library.'}
    $call=$core.ExecuteScriptAsync("[...document.querySelectorAll('dialog[open] .libcard')].find(button=>button.querySelector('.libname')?.textContent===$nameJson).click();null")
    Wait-UI {$call.IsCompleted}
    $readyWatch.Restart()
    do{
      $call=$core.ExecuteScriptAsync("!document.querySelector('dialog[aria-label=""从壁纸库选用素材""][open]') && W().assets.length===1 && W().layers.some(l=>l.part==='bg'&&l.props.asset===W().assets[0].id)")
      Wait-UI {$call.IsCompleted}
      $picked=$call.GetAwaiter().GetResult() -ceq 'true'
    }while(!$picked -and $readyWatch.ElapsedMilliseconds -lt 10000)
    if(!$picked){throw 'Editor library selection did not finish.'}
    $report.fixtureLibraryUI=$true
    if($FixtureNativeLibrary){
      if(@(Get-DynamicWallpaperItems $WorkRoot).Count -ne 1){throw 'Editor import changed the wallpaper library inventory.'}
      Remove-DynamicWallpaper $WorkRoot $fixtureItem.Id
      if((Test-Path -LiteralPath $fixture) -or @(Get-DynamicWallpaperItems $WorkRoot).Count){throw 'Isolated wallpaper removal did not complete.'}
      $report.nativeLibrarySourceRemoved=$true
    }
    $afterLoad=if($FixtureSaveConflict){"save();document.querySelector('#bBack').click()"}else{
      "if(!W().layers.some(layer=>layer.props.asset===W().assets[0].id))W().layers.push(L('media',{props:{asset:W().assets[0].id}}));const markers=[L('gradient',{region:'front',time:'day',x:0,y:0,w:100,h:100,props:{c1:'#e5132d',c2:'#e5132d',c3:'#e5132d'}}),L('gradient',{region:'front',time:'night',x:0,y:0,w:100,h:100,props:{c1:'#13842b',c2:'#13842b',c3:'#13842b'}})];W().layers.push(...markers);save();document.querySelector('#bBack').click()"
    }
    $call=$core.ExecuteScriptAsync("const probeImage=new Image();probeImage.onload=()=>{W().meta.name='隔离保存';$afterLoad};probeImage.src=assetUrl(W(),W().assets[0].id);null")
    Wait-UI {$call.IsCompleted}
    if($FixtureSaveConflict){
      $readyWatch.Restart()
      do{
        $call=$core.ExecuteScriptAsync("!!document.querySelector('dialog[aria-label=""作品尚未保存""][open]') && document.querySelector('#saved').textContent.startsWith('未保存：') && W().meta.name==='隔离保存'")
        Wait-UI {$call.IsCompleted}
        $recoveryVisible=$call.GetAwaiter().GetResult() -ceq 'true'
      }while(!$recoveryVisible -and $readyWatch.ElapsedMilliseconds -lt 10000)
      if(!$recoveryVisible){throw 'A conflicting save did not retain the draft and show recovery.'}
      $report.saveConflictRetainedDraft=$true
      $call=$core.ExecuteScriptAsync("document.querySelector('dialog[aria-label=""作品尚未保存""][open] button').click();null")
      Wait-UI {$call.IsCompleted}
    }
    Wait-UI {$report.editorClosed}
    $workFolder=Join-Path $WorkRoot 'minecodex/works'
    $saved=Get-Content -LiteralPath (Join-Path $workFolder ($WorkId+'.json')) -Raw -Encoding UTF8|ConvertFrom-Json
    if($FixtureSaveConflict){
      if($saved.revision -ne 2 -or $saved.work.meta.name -cne 'Disk version'){throw 'Recovery changed the existing disk version.'}
      $copies=@(Get-ChildItem -LiteralPath $workFolder -Filter '*.json' -File|Where-Object BaseName -ne $WorkId)
      if($copies.Count -ne 1){throw 'Recovery did not write exactly one copy.'}
      $saved=Get-Content -LiteralPath $copies[0].FullName -Raw -Encoding UTF8|ConvertFrom-Json
      if($saved.revision -ne 1){throw 'Recovery copy started with an unexpected revision.'}
      $report.conflictCopyPreserved=$true
    }
    if((!$FixtureSaveConflict -and $saved.revision -lt 2) -or $saved.work.meta.name -cne '隔离保存' -or $saved.work.assets.Count -ne 1){
      throw 'Editor return did not persist the revised work and its asset.'
    }
    if(!$FixtureSaveConflict){
      # Works are shared only as CodexPage codes; the edited media layer must still reference the stored image.
      $assetId=$saved.work.assets[0].id
      if(!@($saved.work.layers|Where-Object {$_.props.asset -ceq $assetId}).Count){throw 'Editor return did not keep the media layer for the stored image.'}
      $report.editorAssetPersisted=$true
    }
    $report.savedRevision=$saved.revision
    $report.assetCount=$saved.work.assets.Count
    $report.webViewProcesses=@(
      foreach($info in $core.Environment.GetProcessInfos()){
        $process=Get-Process -Id $info.ProcessId -ErrorAction SilentlyContinue
        if($process){
          try{[ordered]@{pid=$process.Id;started=$process.StartTime.ToUniversalTime().Ticks.ToString();kind=[string]$info.Kind}}
          finally{$process.Dispose()}
        }
      }
    )
    $report|ConvertTo-Json -Depth 6
    return
  }
  if($InManager){
    $report.managerGeometry=@(foreach($size in @(@(1440,840),@(900,525))){
      $layout.Width=$size[0];$layout.Height=$size[1];$layout.UpdateLayout()
      $transform=$view.TransformToAncestor($layout).TransformBounds([Windows.Rect]::new($view.RenderSize))
      $native=$view.PointToScreen([Windows.Point]::new($view.ActualWidth,$view.ActualHeight))-$view.PointToScreen([Windows.Point]::new(0,0))
      $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($view)
      [ordered]@{window=$size;view=@($view.ActualWidth,$view.ActualHeight);transformed=@($transform.Width,$transform.Height);screenPixels=@($native.X,$native.Y);dpi=@($dpi.PixelsPerInchX,$dpi.PixelsPerInchY)}
    })
  }
  if($Smoke){
    $js=@'
(() => {
 const api=chrome.webview, pending=new Map();
 api.addEventListener('message', e=>pending.get(e.data.id)?.(e.data));
 const send=(id,kind,fields={})=>new Promise(resolve=>{pending.set(id,resolve);api.postMessage({id,kind,...fields});});
 (async()=>{const save=await send('a','save',{work:{v:1,meta:{name:'probe'},layers:[]}});const asset=await send('b','import');const list=await send('c','list');window.hostSmoke=save.ok&&asset.ok&&list.ok&&list.items.some(a=>a.id===asset.asset.id);await fetch('https://invalid.example/').catch(()=>{});})();
})()
'@
    $call=$core.ExecuteScriptAsync($js);Wait-UI {$call.IsCompleted};$null=$call.GetAwaiter().GetResult()
    Wait-UI {$report.requests.Count -eq 3}
    $call=$core.ExecuteScriptAsync('window.hostSmoke === true');Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne 'true'){throw 'Browser did not confirm all three bridge replies.'}
    Wait-UI {$report.resourceBlocked -gt 0}
    $blockedBefore=$report.navigationBlocked
    $core.Navigate('https://invalid.example/');Wait-UI {$report.navigationBlocked -gt $blockedBefore}
    $layout.Background=[Windows.Media.Brushes]::Black
    $call=$core.ExecuteScriptAsync("document.documentElement.style.colorScheme='dark'; getComputedStyle(document.documentElement).colorScheme");Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne '"dark"'){throw 'Theme did not reach the embedded page.'}
    $layout.Background=[Windows.Media.Brushes]::White
    $call=$core.ExecuteScriptAsync("document.documentElement.style.colorScheme='light'; getComputedStyle(document.documentElement).colorScheme");Wait-UI {$call.IsCompleted}
    if($call.GetAwaiter().GetResult() -cne '"light"'){throw 'Theme did not return to light.'}
    $report.themeRoundTrip=$true
    $browserPid=[int]$core.BrowserProcessId
    function Measure-Processes {
      $owned=@($browserPid);$rows=@(Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'")
      for($i=0;$i -lt 8;$i++){
        $new=@($rows|Where-Object {$_.ParentProcessId -in $owned -and $_.ProcessId -notin $owned}|Select-Object -ExpandProperty ProcessId)
        if(!$new.Count){break};$owned+=$new
      }
      $processes=@(Get-Process -Id $owned -ErrorAction SilentlyContinue)
      [pscustomobject]@{privateBytes=($processes|Measure-Object PrivateMemorySize64 -Sum).Sum;cpuMs=($processes|ForEach-Object {$_.TotalProcessorTime.TotalMilliseconds}|Measure-Object -Sum).Sum;count=$processes.Count}
    }
    $sample=[Diagnostics.Stopwatch]::StartNew();Wait-UI {$sample.ElapsedMilliseconds -ge 1800}
    $report.idle=Measure-Processes
    $call=$core.ExecuteScriptAsync("const probeVideo=document.createElement('video');probeVideo.src='/probe-video.mp4';probeVideo.muted=true;probeVideo.loop=true;probeVideo.width=320;probeVideo.style.position='fixed';probeVideo.style.top='0';document.body.append(probeVideo);probeVideo.play().catch(()=>{});null");Wait-UI {$call.IsCompleted}
    $sample.Restart();$playStart=Measure-Processes;Wait-UI {$sample.ElapsedMilliseconds -ge 2500};$playEnd=Measure-Processes
    $call=$core.ExecuteScriptAsync('probeVideo.currentTime');Wait-UI {$call.IsCompleted}
    $report.videoPositionSeconds=[double]$call.GetAwaiter().GetResult()
    if($report.videoPositionSeconds -le 0.5){throw 'The embedded video did not advance.'}
    $report.videoSampleMs=$sample.ElapsedMilliseconds
    $report.videoCpuMs=[math]::Round($playEnd.cpuMs-$playStart.cpuMs,1)
    $report.videoPrivateBytes=$playEnd.privateBytes
    $report.hostPrivateBytes=(Get-Process -Id $PID).PrivateMemorySize64
    $report|ConvertTo-Json -Depth 6
  }else{
    if($layout.IsVisible){
      $editorFrame=[Windows.Threading.DispatcherFrame]::new()
      $layout.Add_Closed({$editorFrame.Continue=$false}.GetNewClosure())
      $failureTimer=[Windows.Threading.DispatcherTimer]::new()
      $failureTimer.Interval=[TimeSpan]::FromMilliseconds(100)
      $failureTimer.Add_Tick({
        if($worker -and ($worker.HasExited -or $report.workerFailed) -and !$report.processFailed){
          $report.workerFailed=$true
          if($windowClose.token){& $finishWindowClose $false}
          elseif(!$windowClose.showingFailure){$report.editorClosed=$true}
        }
        if(($report.processFailed -or $report.workerFailed) -and $report.editorClosed){
          $failureTimer.Stop()
          $layout.Close()
        }
      }.GetNewClosure())
      $failureTimer.Start()
      try{[Windows.Threading.Dispatcher]::PushFrame($editorFrame)}finally{$failureTimer.Stop()}
    }
    if($report.processFailed -or $report.workerFailed){throw '编辑器意外退出。可重新打开作品，继续编辑已保存的版本。'}
  }
}catch{Write-Output ($report|ConvertTo-Json -Depth 6);throw}finally{
  if($ExitTrace){$ExitTrace.clock.Start()}
  $report.editorClosed=$true
  if($frameTimer){$frameTimer.Stop()}
  if($frameSurface.bitmap){$frameSurface.bitmap.Dispose()}
  if($writeMessageLog -and $messageDiagnostics.suppressed){& $writeMessageLog "MineCodex message rejections suppressed: $($messageDiagnostics.suppressed)"}
  if($closeTimer){$closeTimer.Stop()}
  if($rendererCheck){$rendererCheck.Stop()}
  if($windowClose.renderer){$windowClose.renderer.Dispose();$windowClose.renderer=$null}
  if($replyTimer){$replyTimer.Stop()}
  if($appearanceTimer){$appearanceTimer.Stop()}
  if($core){try{$core.Stop()}catch{}}
  $view.Dispose()
  $mount.Children.Remove($view)
  $layout.Close()
  [Threading.SynchronizationContext]::SetSynchronizationContext($previousSync)
  if($worker){
    if($workerInput){$workerInput.Dispose()}
    $worker.StandardInput.Close()
    if(!$worker.WaitForExit(3000)){$worker.Kill()}
    $worker.Dispose()
  }
}

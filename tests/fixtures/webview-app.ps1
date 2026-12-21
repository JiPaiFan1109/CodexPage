param(
  [Parameter(Mandatory)][string]$SdkPackage,
  [Parameter(Mandatory)][string]$StateRoot,
  [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{32}$')][string]$Nonce
)
$ErrorActionPreference='Stop'
# A Node child of pwsh can inherit a module path for PowerShell 7 only.
$env:PSModulePath=Join-Path $PSHOME 'Modules'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
# Test-only offscreen app:// surface. This child accepts no CDP address or port.
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.IO.Compression.FileSystem
$pin=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../../scripts/minecodex-build.json') -Raw|ConvertFrom-Json
if((Get-FileHash -LiteralPath $SdkPackage).Hash -ine $pin.webview2.sha256){throw 'Unverified WebView2 SDK'}
$dll=(New-Item -ItemType Directory -Path (Join-Path $StateRoot 'sdk') -ErrorAction Stop).FullName
$archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $SdkPackage).Path)
try{
  foreach($entry in 'lib/net45/Microsoft.Web.WebView2.Core.dll','lib/net45/Microsoft.Web.WebView2.Wpf.dll','runtimes/win-x64/native/WebView2Loader.dll'){
    [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($entry),(Join-Path $dll ([IO.Path]::GetFileName($entry))))
  }
}finally{$archive.Dispose()}
$env:Path=$dll+';'+$env:Path
Add-Type -Path (Join-Path $dll 'Microsoft.Web.WebView2.Core.dll'),(Join-Path $dll 'Microsoft.Web.WebView2.Wpf.dll')
$window=[Windows.Markup.XamlReader]::Parse('<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Left="-20000" Top="-18000" Width="1200" Height="770" ShowActivated="False" ShowInTaskbar="False" WindowStartupLocation="Manual" Title="Local test"><Grid/></Window>')
$view=[Microsoft.Web.WebView2.Wpf.WebView2]::new()
$null=$window.Content.Children.Add($view)
$profile=Join-Path $StateRoot 'profile'
if(Test-Path -LiteralPath $profile){throw 'Use a new, private temporary profile for this test'}
$stopFile=Join-Path $StateRoot 'stop'
function Wait-LocalView([scriptblock]$Ready,[int]$Seconds=60) {
  $watch=[Diagnostics.Stopwatch]::StartNew()
  while(!(& $Ready)){
    if([IO.File]::Exists($stopFile)){throw 'Stopped by parent'}
    if($watch.Elapsed.TotalSeconds -gt $Seconds){throw "Timed out waiting for $Ready"}
    $null=$window.Dispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::Background)
    Start-Sleep -Milliseconds 12
  }
}
$previousSync=[Threading.SynchronizationContext]::Current
[Threading.SynchronizationContext]::SetSynchronizationContext([Windows.Threading.DispatcherSynchronizationContext]::new($window.Dispatcher))
try{
  $window.Show()
  $scheme=[Microsoft.Web.WebView2.Core.CoreWebView2CustomSchemeRegistration]::new('app')
  $scheme.HasAuthorityComponent=$true
  $scheme.TreatAsSecure=$true
  $schemes=[Collections.Generic.List[Microsoft.Web.WebView2.Core.CoreWebView2CustomSchemeRegistration]]::new()
  $schemes.Add($scheme)
  $options=[Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions]::new('--remote-debugging-port=0 --remote-debugging-address=127.0.0.1',$null,$null,$false,$schemes)
  $options.ExclusiveUserDataFolderAccess=$true
  $e=[Microsoft.Web.WebView2.Core.CoreWebView2Environment]::CreateAsync($null,$profile,$options)
  Wait-LocalView {$e.IsCompleted}
  $environment=$e.GetAwaiter().GetResult()
  $init=$view.EnsureCoreWebView2Async($environment)
  Wait-LocalView {$init.IsCompleted}
  $null=$init.GetAwaiter().GetResult()
  $core=$view.CoreWebView2
  $core.Settings.AreHostObjectsAllowed=$false
  $core.Settings.AreDefaultContextMenusEnabled=$false
  $uri='app://fixture.invalid/'+$Nonce
  $html='<!doctype html><meta charset="utf-8"><title>Local fixture</title><style>body{margin:0;display:flex}aside{width:230px;height:100vh}main{flex:1;height:100vh}</style><aside class="app-shell-left-panel"></aside><main class="main-surface"><header data-app-shell-titlebar>Fixture</header><div class="composer-surface-chrome"><textarea></textarea></div></main>'
  $core.AddWebResourceRequestedFilter('*',[Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext]::All)
  $core.add_WebResourceRequested({param($sender,$evt)
    if($evt.Request.Uri -ceq $uri){
      $stream=[IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($html))
      $evt.Response=$sender.Environment.CreateWebResourceResponse($stream,200,'OK','Content-Type: text/html; charset=utf-8')
    }elseif(([Uri]$evt.Request.Uri).Scheme -notin 'data','blob'){
      $evt.Response=$sender.Environment.CreateWebResourceResponse($null,403,'Offline','')
    }
  })
  $loaded=@{done=$false;success=$false}
  $core.add_NavigationCompleted({param($sender,$evt)
    $loaded.done=$true;$loaded.success=$evt.IsSuccess;$loaded.status=$evt.WebErrorStatus
  })
  $core.Navigate($uri)
  Wait-LocalView {$loaded.done}
  if(!$loaded.success){throw "Cannot load local scheme $($loaded.status)"}
  $call=$core.ExecuteScriptAsync('({href:location.href, visible:document.visibilityState, shell:Boolean(document.querySelector("main"))})')
  Wait-LocalView {$call.IsCompleted}
  $info=$call.GetAwaiter().GetResult()|ConvertFrom-Json
  if($info.href -cne $uri -or !$info.shell -or $info.visible -cne 'visible'){throw ('Invalid app test document '+($info|ConvertTo-Json -Compress))}
  $endpoint=Join-Path $profile 'EBWebView/DevToolsActivePort'
  if(![IO.File]::Exists($endpoint)){throw 'Missing ephemeral debugger port in the temporary WebView2 profile'}
  [IO.File]::WriteAllText((Join-Path $StateRoot 'ready'),$uri)
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(![IO.File]::Exists($stopFile)){
    if($clock.Elapsed.TotalSeconds -gt 420){throw 'Fixture controller did not finish'}
    $null=$window.Dispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::Background)
    Start-Sleep -Milliseconds 15
  }
}finally{$view.Dispose();$window.Close();[Threading.SynchronizationContext]::SetSynchronizationContext($previousSync)}

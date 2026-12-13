# Confirmations use the manager's own in-window confirmation layer, like deleting a wallpaper.
# Hosts without the full manager (prototype smoke runs) fall back to a system message box.
function Request-MineCodexConfirmation {
  param($Window,[string]$Title,[string]$Message,[string]$AcceptText,[scriptblock]$Action)
  $manager=$script:SkinManager
  if($manager -and $manager.Window -eq $Window -and (Get-Command Show-DynamicManagerConfirmation -ErrorAction SilentlyContinue)){
    Show-DynamicManagerConfirmation -Title $Title -Message $Message -AcceptText $AcceptText -Action $Action
    return
  }
  $choice=[Windows.MessageBox]::Show($Window,($Title+"`n`n"+$Message),$AcceptText,
    [Windows.MessageBoxButton]::YesNo,[Windows.MessageBoxImage]::Warning)
  if($choice -eq 'Yes'){& $Action}
}

# CodexPage codes are the only way to share a work. A code always carries the whole work, pictures and
# videos included, through the CodexPage cloud, and whoever imports it may change every part of it.
# Only the author credit is chosen here, with the same look as the manager's own dialogs.
function New-MineCodexShareDialog {
  param($Owner,[string]$Name,[string]$Author,[string[]]$MissingAssets,$Cloud)
  $dialog=[Windows.Window]::new()
  $dialog.Title='生成 CodexPage 码'
  $dialog.Width=520
  $dialog.SizeToContent='Height'
  $dialog.ResizeMode='NoResize'
  $dialog.ShowInTaskbar=$false
  $dialog.WindowStartupLocation='CenterOwner'
  if($Owner){
    $dialog.Resources=$Owner.Resources
    $dialog.FontFamily=$Owner.FontFamily
    if($Owner.IsVisible){$dialog.Owner=$Owner}
  }
  $dialog.FontSize=15
  $dialog.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeSurface')
  $dialog.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $panel=[Windows.Controls.StackPanel]::new()
  $panel.Margin='32'
  $dialog.Content=$panel
  $muted={
    param([string]$Text,[double]$Size,[string]$Margin)
    $block=[Windows.Controls.TextBlock]::new()
    $block.Text=$Text
    $block.FontSize=$Size
    $block.Margin=$Margin
    $block.TextWrapping='Wrap'
    $block.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
    $block
  }
  $heading=[Windows.Controls.TextBlock]::new()
  $heading.Text='生成 CodexPage 码'
  $heading.FontSize=22
  $heading.FontWeight='SemiBold'
  $heading.Margin='0,0,0,4'
  $null=$panel.Children.Add($heading)
  $subtitle=& $muted ('“'+$Name+'”') 13 '0,0,0,20'
  $subtitle.TextWrapping='NoWrap'
  $subtitle.TextTrimming='CharacterEllipsis'
  $null=$panel.Children.Add($subtitle)
  $authorLabel=[Windows.Controls.Label]::new()
  $authorLabel.Content='作者署名'
  $authorLabel.Padding='0'
  $authorLabel.Margin='0,0,0,8'
  $authorLabel.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'MutedBrush')
  $field=[Windows.Controls.TextBox]::new()
  $field.Text=$Author
  $field.MaxLength=40
  $field.Padding='12,10'
  $field.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeField')
  $field.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $field.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeFieldBorder')
  $field.SetResourceReference([Windows.Controls.Primitives.TextBoxBase]::CaretBrushProperty,'ThemeText')
  [Windows.Automation.AutomationProperties]::SetName($field,'作者署名')
  $authorLabel.Target=$field
  $null=$panel.Children.Add($authorLabel)
  $null=$panel.Children.Add($field)
  $null=$panel.Children.Add((& $muted '会显示在对方导入的作品里，可以留空。' 12 '0,6,0,0'))
  # What travels with the code: always the whole work.
  $available=$Cloud -and $Cloud.available
  $files=[int]$Cloud.files
  $summaryText=if(!$available){'CodexPage 云端暂时不可用，现在无法生成 CodexPage 码。'}
    elseif($files -gt 0){'整个作品连同其中的 '+$files+' 个图片和视频（共 '+(Format-MineCodexBytes ([double]$Cloud.bytes))+'）会一起上传。对方粘贴码就能完整导入，并且可以随意修改。拿到码的人都能导入这个作品。'}
    else{'整个作品会上传到 CodexPage 云端。对方粘贴码就能完整导入，并且可以随意修改。拿到码的人都能导入这个作品。'}
  $null=$panel.Children.Add((& $muted $summaryText 12 '0,20,0,0'))
  $names=@($MissingAssets|Where-Object {$_})
  if($names.Count){
    $listed=($names|Select-Object -First 3) -join '、'
    if($names.Count -gt 3){$listed+=' 等 '+$names.Count+' 个'}
    $missing=& $muted ('这台电脑上找不到这些素材：'+$listed+'。请在编辑器里重新添加或删掉它们后再分享。') 12 '0,8,0,0'
    $missing.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'ThemeDanger')
    $null=$panel.Children.Add($missing)
  }
  $keyField=$null
  $keyError=$null
  if($available -and !$Cloud.hasKey){
    $keyLabel=[Windows.Controls.Label]::new()
    $keyLabel.Content='上传钥匙'
    $keyLabel.Padding='0'
    $keyLabel.Margin='0,16,0,8'
    $keyLabel.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'MutedBrush')
    $keyField=[Windows.Controls.TextBox]::new()
    $keyField.MaxLength=128
    $keyField.Padding='12,10'
    $keyField.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeField')
    $keyField.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
    $keyField.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeFieldBorder')
    $keyField.SetResourceReference([Windows.Controls.Primitives.TextBoxBase]::CaretBrushProperty,'ThemeText')
    [Windows.Automation.AutomationProperties]::SetName($keyField,'上传钥匙')
    $keyLabel.Target=$keyField
    $null=$panel.Children.Add($keyLabel)
    $null=$panel.Children.Add($keyField)
    # Said in words, not only with a red border, so an empty key is not mistaken for a dead button.
    $keyError=[Windows.Controls.TextBlock]::new()
    $keyError.FontSize=12
    $keyError.Margin='0,6,0,0'
    $keyError.TextWrapping='Wrap'
    $keyError.Visibility='Collapsed'
    $keyError.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'ThemeDanger')
    [Windows.Automation.AutomationProperties]::SetLiveSetting($keyError,'Assertive')
    $null=$panel.Children.Add($keyError)
    $null=$panel.Children.Add((& $muted '上传钥匙是往 CodexPage 云端上传作品的通行证，向维护者要一把，只需填一次，保存在这台电脑上。导入别人的码不需要钥匙。' 12 '0,6,0,0'))
    $keyField.Add_TextChanged({
      $keyError.Visibility='Collapsed'
      $keyField.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeFieldBorder')
    }.GetNewClosure())
  }
  $row=[Windows.Controls.StackPanel]::new()
  $row.Orientation='Horizontal'
  $row.HorizontalAlignment='Right'
  $row.Margin='0,24,0,0'
  $cancel=[Windows.Controls.Button]::new()
  $cancel.Content='取消'
  $cancel.IsCancel=$true
  $cancel.MinWidth=104
  $cancel.Height=46
  $cancel.Margin='0,0,12,0'
  $cancel.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeSecondary')
  $copy=[Windows.Controls.Button]::new()
  $copy.Content='上传并复制 CodexPage 码'
  $copy.IsDefault=$true
  $copy.MinWidth=200
  $copy.Height=46
  $copy.IsEnabled=$available -and !$names.Count
  $copy.Style=$dialog.Resources['PrimaryButton']
  foreach($button in @($cancel,$copy)){$button.FontSize=14;$button.FontWeight='SemiBold'}
  $cancel.Add_Click({$dialog.DialogResult=$false}.GetNewClosure())
  $copy.Add_Click({
    # Without a saved upload key one has to be typed here first.
    if($keyField -and $keyField.Text.Trim() -notmatch '^[A-Za-z0-9_-]{20,128}$'){
      $keyField.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeDanger')
      $keyError.Text=if($keyField.Text.Trim()){'这不像上传钥匙，请检查是否完整复制（字母、数字、- 或 _，至少 20 个字符）。'}
        else{'请先填写上传钥匙，才能上传作品。'}
      $keyError.Visibility='Visible'
      $null=$keyField.Focus()
      return
    }
    $dialog.DialogResult=$true
  }.GetNewClosure())
  $null=$row.Children.Add($cancel)
  $null=$row.Children.Add($copy)
  $null=$panel.Children.Add($row)
  $dialog.Tag=[pscustomobject]@{Author=$field;Copy=$copy;Cancel=$cancel;Key=$keyField;KeyError=$keyError}
  $dialog.Add_ContentRendered({$field.SelectAll();$null=$field.Focus()}.GetNewClosure())
  $dialog
}

# Runs one worker command without blocking the window (the dispatcher keeps pumping) and passes the
# worker's progress lines ({"progress":…}) to OnProgress. Used for CP- cloud codes, which move files.
function Invoke-MineCodexWorkerAsync {
  param([string]$Node,[string]$WorkerFile,[string]$StateRoot,[hashtable]$Request,[scriptblock]$OnProgress)
  $info=[Diagnostics.ProcessStartInfo]::new()
  $info.FileName=$Node
  $info.Arguments='"'+$WorkerFile+'" "'+$StateRoot.TrimEnd('\')+'"'
  $info.UseShellExecute=$false
  $info.CreateNoWindow=$true
  $info.RedirectStandardInput=$true
  $info.RedirectStandardOutput=$true
  $info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
  # Cloud requests go through the user's proxy like the rest of the system: Node reads HTTP(S)_PROXY when
  # NODE_USE_ENV_PROXY is set, and a Windows system proxy is passed on when no proxy variable exists.
  $info.EnvironmentVariables['NODE_USE_ENV_PROXY']='1'
  if(!$info.EnvironmentVariables['HTTPS_PROXY'] -and !$info.EnvironmentVariables['https_proxy']){
    try{
      $probe=[Uri]'https://workers.dev/'
      $proxy=[Net.WebRequest]::GetSystemWebProxy().GetProxy($probe)
      if($proxy -and $proxy.Host -ne $probe.Host -and $proxy.Scheme -in @('http','https')){
        $info.EnvironmentVariables['HTTPS_PROXY']=$proxy.GetLeftPart([UriPartial]::Authority)
      }
    }catch{}
  }
  $noProxy=@(([string]$info.EnvironmentVariables['NO_PROXY']) -split ','|Where-Object {$_})
  $info.EnvironmentVariables['NO_PROXY']=(@($noProxy)+@('127.0.0.1','localhost','::1')|Select-Object -Unique) -join ','
  $process=[Diagnostics.Process]::Start($info)
  try{
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($Request|ConvertTo-Json -Compress -Depth 6)+"`n")
    $process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
    $process.StandardInput.Close()
    $reply=$null
    $pending=$process.StandardOutput.ReadLineAsync()
    while(!$reply){
      if(!$pending.IsCompleted){
        $frame=[Windows.Threading.DispatcherFrame]::new()
        $timer=[Windows.Threading.DispatcherTimer]::new()
        $timer.Interval=[TimeSpan]::FromMilliseconds(80)
        $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure())
        $timer.Start()
        [Windows.Threading.Dispatcher]::PushFrame($frame)
        continue
      }
      $text=$pending.Result
      if($null -eq $text){break}
      $message=$text|ConvertFrom-Json
      if($null -ne $message.progress){
        if($OnProgress){try{& $OnProgress $message.progress}catch{}}
        $pending=$process.StandardOutput.ReadLineAsync()
      }else{$reply=$message}
    }
    if(!$reply){throw 'CodexPage 后台进程意外退出，请重试。'}
    if(!$reply.ok){throw $reply.error}
    $reply.data
  }finally{
    if(!$process.HasExited){try{$process.Kill()}catch{}}
    $process.Dispose()
  }
}

# Cloud codes look like CP-7K2QX9M4ABCDEF; the manager sends them to the cloud import path.
function Test-MineCodexCloudCode {
  param([string]$Code)
  [string]$Code -match '^\s*[Cc][Pp]-?[0-9A-Za-z]{14}\s*$'
}

function Format-MineCodexBytes {
  param([double]$Bytes)
  if($Bytes -ge 1MB){return ('{0:0.0} MB' -f ($Bytes/1MB))}
  if($Bytes -ge 1KB){return ('{0:0} KB' -f ($Bytes/1KB))}
  ('{0:0} 字节' -f $Bytes)
}

# Another program can hold the clipboard for a moment; retry briefly before giving up.
function Set-MineCodexClipboardText {
  param([string]$Text)
  for($attempt=1;;$attempt++){
    try{[Windows.Clipboard]::SetText($Text);return}
    catch [Runtime.InteropServices.COMException]{
      if($attempt -ge 8){throw '剪贴板暂时被其他程序占用，CodexPage 码没有复制成功，请再试一次。'}
      Start-Sleep -Milliseconds 60
    }
  }
}

# Returns the author credit and any upload key typed in, or $null when cancelled.
function Show-MineCodexShareDialog {
  param($Owner,[string]$Name,$Info)
  $dialog=New-MineCodexShareDialog -Owner $Owner -Name $Name -Author ([string]$Info.author) -MissingAssets @($Info.missingAssets) -Cloud $Info.cloud
  if($dialog.ShowDialog() -ne $true){return $null}
  @{author=$dialog.Tag.Author.Text.Trim();key=$(if($dialog.Tag.Key){$dialog.Tag.Key.Text.Trim()}else{''})}
}

# Selection read by the production watcher (TASK-112). Only the 32-hex work id is stored.
function Get-MineCodexActiveWorkId {
  param([Parameter(Mandatory=$true)][string]$StateRoot)
  $file=Join-Path $StateRoot 'minecodex/active-work.json'
  try{
    $info=Get-Item -LiteralPath $file -Force -ErrorAction Stop
    if($info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $info.Length -gt 256){return $null}
    $text=[Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($file)) -creplace '\A\uFEFF',''
    # Match active-work.mjs. Windows PowerShell otherwise permits unquoted keys,
    # non-JSON numbers and implicit string/boolean conversions in comparisons.
    $word='"(?:[a-z0-9]|\\u[0-9a-fA-F]{4})+"'
    $number='(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?'
    $space='[ \t\r\n]*'
    $pair="$word$space : $space (?:$word|$number)"
    if($text -cnotmatch "(?x)\A $space \{ $space $pair (?: $space , $space $pair )+ $space \} $space \z"){return $null}
    $value=ConvertFrom-Json -InputObject $text -ErrorAction Stop
    $keys=@($value.PSObject.Properties.Name)
    if($keys.Count -eq 2 -and $keys -ccontains 'v' -and $keys -ccontains 'id' -and
       $value.v -isnot [string] -and [double]$value.v -eq 1 -and
       $value.id -is [string] -and $value.id -cmatch '\A[a-f0-9]{32}\z'){return $value.id}
  }catch{}
  $null
}

function Set-MineCodexActiveWork {
  param([Parameter(Mandatory=$true)][string]$StateRoot,[Parameter(Mandatory=$true)][string]$Id)
  if($Id -cnotmatch '\A[a-f0-9]{32}\z'){throw '作品编号无效。'}
  $directory=Join-Path $StateRoot 'minecodex'
  $null=New-Item -ItemType Directory -Path $directory -Force
  $file=Join-Path $directory 'active-work.json'
  $temporary=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
  try{
    [IO.File]::WriteAllText($temporary,('{"v":1,"id":"'+$Id+'"}'),[Text.UTF8Encoding]::new($false))
    if(Test-Path -LiteralPath $file){[IO.File]::Replace($temporary,$file,[NullString]::Value)}
    else{[IO.File]::Move($temporary,$file)}
  }finally{
    if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue}
  }
}

function Clear-MineCodexActiveWork {
  param([Parameter(Mandatory=$true)][string]$StateRoot)
  $file=Join-Path $StateRoot 'minecodex/active-work.json'
  if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file -Force}
}

function Initialize-MineCodexWorkspace {
  param($Window,[string]$StateRoot,[string]$SdkPackage,[string]$NodeRuntime,[string]$SdkDirectory,[switch]$Smoke,[string]$EditorEvidenceDirectory,[switch]$FixtureRendererRecovery)
  if($FixtureRendererRecovery -and !$Smoke){throw 'Renderer recovery fixture requires a workspace smoke run.'}
  $repo=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  $workerFile=Join-Path $repo 'engine/minecodex/editor-worker.mjs'
  $node=(Resolve-Path -LiteralPath $NodeRuntime).Path
  $probe=Join-Path $PSScriptRoot 'run-probe.ps1'
  $callWorker={
    param($kind,$item,$name,$inputValue)
    $request=@{
      kind=$kind;id=$item.Id;revision=$item.Revision;name=$name
      work=@{v=1;meta=@{name='未命名作品'};theme=@{};layers=@()}
    }
    if($kind -eq 'adopt'){$request.code=$inputValue}
    $line=$request|ConvertTo-Json -Compress
    $previousOutput=$OutputEncoding
    $previousConsole=[Console]::OutputEncoding
    try{
      $OutputEncoding=[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
      $response=$line | & $node $workerFile $StateRoot | ConvertFrom-Json
      if($LASTEXITCODE -ne 0 -or !$response.ok){throw $response.error}
      $response.data
    }finally{
      $OutputEncoding=$previousOutput
      [Console]::OutputEncoding=$previousConsole
    }
  }.GetNewClosure()
  # Cloud uploads and downloads can take a while; see Invoke-MineCodexWorkerAsync.
  $callWorkerAsync={
    param([hashtable]$request,[scriptblock]$onProgress)
    Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $workerFile -StateRoot $StateRoot -Request $request -OnProgress $onProgress
  }.GetNewClosure()
  $list={& $callWorker 'works.library'}.GetNewClosure()
  $downloadTheme={
    param($key,[scriptblock]$onProgress)
    & $callWorkerAsync @{kind='theme.install';key=[string]$key} $onProgress
  }.GetNewClosure()
  $readThumbnail={
    param($id,$presetKey)
    if($id -cmatch '^[a-f0-9]{32}$'){
      $thumbnail=Join-Path $StateRoot ('minecodex/works/'+$id+'.png')
      if(Test-Path -LiteralPath $thumbnail -PathType Leaf){
        $picture=Read-DynamicManagerBitmap $thumbnail 448
        if($picture){return $picture}
      }
    }
    if($presetKey -cmatch '^(gallery-)?[a-z]{3,15}$'){
      Read-DynamicManagerBitmap (Join-Path $repo ('engine/minecodex/previews/'+$presetKey+'.jpg')) 448
    }
  }.GetNewClosure()
  $create={& $callWorker 'create'}.GetNewClosure()
  $rename={param($item,$name) & $callWorker 'rename' $item $name}.GetNewClosure()
  $delete={param($item) & $callWorker 'delete' $item}.GetNewClosure()
  $adopt={
    param($code,[scriptblock]$onProgress)
    if(Test-MineCodexCloudCode $code){& $callWorkerAsync @{kind='adopt';code=[string]$code} $onProgress}
    else{& $callWorker 'adopt' $null $null $code}
  }.GetNewClosure()
  # Every code carries the whole work through the cloud.
  $share={
    param($item,$options,[scriptblock]$onProgress)
    & $callWorkerAsync @{kind='share-cloud';id=$item.Id;author=[string]$options.author;key=[string]$options.key} $onProgress
  }.GetNewClosure()
  $shareInfo={param($item) & $callWorker 'share-info' $item}.GetNewClosure()
  $results=@{count=0;last=$null;rendererExitAttempted=$false;resources=[Collections.Generic.List[object]]::new()}
  $open={
    param($id)
    $instance=Join-Path $StateRoot 'editor-runtime'
    $params=@{
      NodeRuntime=$NodeRuntime;StateRoot=$instance;WorkRoot=$StateRoot
      WorkId=$id;ManagerWindow=$window;Smoke=$Smoke;ReuseEditorFiles=$true;EditorEvidenceDirectory=$EditorEvidenceDirectory
    }
    if($SdkDirectory){$params.SdkDirectory=$SdkDirectory}else{$params.SdkPackage=$SdkPackage}
    $exitTrace=$null
    if($Smoke){
      $exitTrace=@{clock=[Diagnostics.Stopwatch]::new();browserExits=[Collections.Generic.List[object]]::new()}
      $params.ExitTrace=$exitTrace
      if($FixtureRendererRecovery -and $results.count -eq 1 -and !$results.rendererExitAttempted){
        $results.rendererExitAttempted=$true
        $params.StateRoot=Join-Path $StateRoot 'editor-crash-fixture'
        $params.ReuseEditorFiles=$false
        $params.FixtureRendererExit=$true
      }
    }
    $previousEnabled=$window.IsEnabled
    $wasVisible=$window.IsVisible
    $window.IsEnabled=$false
    try{
      $before=(Get-Process -Id $PID).PrivateMemorySize64
      $results.last=& $probe @params
      $results.count++
      if($Smoke){
        $sample=$results.last|ConvertFrom-Json
        if(!$sample.managerHidden){throw 'The ready editor did not hide the manager.'}
        $watch=[Diagnostics.Stopwatch]::StartNew()
        do{
          $live=@(foreach($expected in $sample.webViewProcesses){
            $process=Get-Process -Id $expected.pid -ErrorAction SilentlyContinue
            if($process){
              try{if($process.StartTime.ToUniversalTime().Ticks.ToString() -ceq $expected.started){$expected.pid}}
              catch{}
              finally{$process.Dispose()}
            }
          })
          if($live.Count){
            $frame=[Windows.Threading.DispatcherFrame]::new()
            $timer=[Windows.Threading.DispatcherTimer]::new()
            $timer.Interval=[TimeSpan]::FromMilliseconds(100)
            $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure())
            $timer.Start()
            [Windows.Threading.Dispatcher]::PushFrame($frame)
          }
        }while($live.Count -and $watch.ElapsedMilliseconds -lt 5000)
        $results.resources.Add([ordered]@{
          cycle=$results.count
          browserExited=$sample.browserPid -notin $live
          processGroupExited=$sample.webViewProcesses.Count -gt 0 -and !$live.Count
          groupSize=$sample.webViewProcesses.Count
          remainingProcesses=$live.Count
          remainingKinds=@($sample.webViewProcesses|Where-Object {$_.pid -in $live}|ForEach-Object {$_.kind})
          browserPid=$sample.browserPid
          browserStart=($sample.webViewProcesses|Where-Object pid -eq $sample.browserPid).started
          exitEvents=$exitTrace.browserExits.ToArray()
          browserExitCheckMs=$watch.ElapsedMilliseconds
          managerPrivateDelta=(Get-Process -Id $PID).PrivateMemorySize64-$before
        })
      }
    }finally{
      if($exitTrace.environment){$exitTrace.environment.remove_BrowserProcessExited($exitTrace.handler)}
      $window.IsEnabled=$previousEnabled
      if($wasVisible -and !$window.IsVisible){$window.Show()}
    }
  }.GetNewClosure()
  $view=Add-MineCodexWorkspaceView $window $list $create $open $rename $delete $adopt $readThumbnail $StateRoot $share $shareInfo $downloadTheme
  $view|Add-Member NoteProperty Editor $results
  $view
}

function Add-MineCodexWorkspaceView {
  param(
    $Window,[scriptblock]$ListWorks,[scriptblock]$CreateWork,[scriptblock]$OpenEditor,
    [scriptblock]$RenameWork,[scriptblock]$DeleteWork,[scriptblock]$AdoptWork,
    [scriptblock]$ReadThumbnail,[string]$ActiveWorkRoot,[scriptblock]$ShareWork,[scriptblock]$ShareInfo,[scriptblock]$DownloadTheme
  )

  $local=$Window.FindName('LocalNavButton')
  $engine=$Window.FindName('EngineNavButton')
  $nav=$local.Parent
  $gallery=$Window.FindName('GalleryRegion')
  $wallpaperControls=@('GalleryFilterPanel','CurrentWallpaperSummary','PreviewButton','ApplyButton','ImportButton')|
    ForEach-Object {$Window.FindName($_)}
  $hostGrid=$gallery.Parent
  $nav.Height=220
  $engine.VerticalAlignment='Top'
  $engine.Margin='0,80,0,0'
  $entry=[Windows.Controls.Button]::new()
  $entryContent=[Windows.Controls.StackPanel]::new()
  $entryContent.Orientation='Horizontal'
  $entryContent.Width=156
  $entryIcon=[Windows.Controls.Image]::new()
  $entryIcon.Width=32
  $entryIcon.Height=32
  $entryIcon.Margin='0,0,12,0'
  $entryIcon.Stretch='Uniform'
  [Windows.Media.RenderOptions]::SetBitmapScalingMode($entryIcon,'HighQuality')
  $iconPath=Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'appearance/skin-manager.ico'
  try{
    $decoder=[Windows.Media.Imaging.BitmapDecoder]::Create([Uri]::new($iconPath),'None','OnLoad')
    $entryIcon.Source=$decoder.Frames|Sort-Object PixelWidth -Descending|Select-Object -First 1
  }catch{}
  # Same label as "本地壁纸" and "Wallpaper" (user-approved sidebar, 2026-11-15).
  $entryLabel=[Windows.Controls.TextBlock]::new()
  $entryLabel.Text='MineCodex'
  $entryLabel.FontSize=15
  $entryLabel.FontWeight='SemiBold'
  $entryLabel.VerticalAlignment='Center'
  $null=$entryContent.Children.Add($entryIcon)
  $null=$entryContent.Children.Add($entryLabel)
  $entry.Content=$entryContent
  $entry.FontSize=14
  $entry.FontWeight='SemiBold'
  $entry.Padding='12'
  $entry.Height=60
  $entry.Margin='0,160,0,0'
  $entry.VerticalAlignment='Top'
  $entry.Background=[Windows.Media.Brushes]::Transparent
  $entry.ToolTip='MineCodex'
  [Windows.Automation.AutomationProperties]::SetName($entry,'MineCodex')
  $null=$nav.Children.Add($entry)
  $panel=[Windows.Controls.Border]::new()
  $panel.Visibility='Collapsed'
  $panel.Background=[Windows.Media.Brushes]::Transparent
  [Windows.Controls.Grid]::SetRow($panel,[Windows.Controls.Grid]::GetRow($gallery))
  [Windows.Controls.Grid]::SetColumn($panel,[Windows.Controls.Grid]::GetColumn($gallery))
  $null=$hostGrid.Children.Add($panel)
  $layout=[Windows.Controls.DockPanel]::new()
  $panel.Child=$layout
  $tools=[Windows.Controls.DockPanel]::new()
  $tools.LastChildFill=$true
  $tools.Height=40
  $tools.Margin='4,0,22,16'
  [Windows.Controls.DockPanel]::SetDock($tools,'Top')
  $null=$layout.Children.Add($tools)
  $headerActions=[Windows.Controls.StackPanel]::new()
  $headerActions.Orientation='Horizontal'
  [Windows.Controls.DockPanel]::SetDock($headerActions,'Right')
  $null=$tools.Children.Add($headerActions)
  $hint=[Windows.Controls.TextBlock]::new()
  $hint.Text='点击下载主题 · 双击编辑本地作品 · 右键管理'
  $hint.FontSize=12
  $hint.Margin='0,10,0,2'
  $hint.VerticalAlignment='Center'
  $hint.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
  [Windows.Controls.DockPanel]::SetDock($hint,'Bottom')
  $null=$layout.Children.Add($hint)
  $titleRow=[Windows.Controls.StackPanel]::new()
  $titleRow.Orientation='Horizontal'
  $titleRow.VerticalAlignment='Center'
  $null=$tools.Children.Add($titleRow)
  $title=[Windows.Controls.TextBlock]::new()
  $title.Text='我的作品'
  $title.FontSize=19
  $title.FontWeight='SemiBold'
  $title.VerticalAlignment='Center'
  $null=$titleRow.Children.Add($title)
  $countBadge=[Windows.Controls.Border]::new()
  $countBadge.CornerRadius='9'
  $countBadge.Padding='9,3'
  $countBadge.Margin='12,0,0,0'
  $countBadge.VerticalAlignment='Center'
  $countBadge.SetResourceReference([Windows.Controls.Border]::BackgroundProperty,'ThemeBrush10')
  $countText=[Windows.Controls.TextBlock]::new()
  $countText.Text='加载中'
  $countText.FontSize=11
  $countText.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
  $countBadge.Child=$countText
  $null=$titleRow.Children.Add($countBadge)
  $menuIcon={
    param([string]$Data,[string]$Stroke)
    $icon=[Windows.Markup.XamlReader]::Parse('<Viewbox xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="16" Height="16"><Path Data="'+$Data+'" StrokeThickness="1.6" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round"/></Viewbox>')
    $icon.Child.SetResourceReference([Windows.Shapes.Shape]::StrokeProperty,$Stroke)
    $icon
  }
  $styledItem={
    param([string]$Header,[string]$Foreground,[string]$Data,[string]$Stroke)
    $item=[Windows.Controls.MenuItem]::new()
    $item.Header=$Header
    $item.Style=$Window.FindResource('WallpaperMenuItem')
    $item.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,$Foreground)
    [Windows.Automation.AutomationProperties]::SetName($item,$Header)
    $item.Icon=& $menuIcon $Data $Stroke
    $item
  }.GetNewClosure()
  $create=[Windows.Controls.Button]::new()
  $create.Content='新建作品'
  $create.Style=$Window.FindResource('PrimaryButton')
  $create.Padding='18,9'
  $create.FontSize=14
  $create.FontWeight='SemiBold'
  $create.Margin='0'
  # CodexPage codes are the only way works travel between people, so import is a single button.
  $importButton=[Windows.Controls.Button]::new()
  $importButton.Content='导入 CodexPage 码'
  $importButton.Padding='16,9'
  $importButton.FontSize=14
  $importButton.FontWeight='SemiBold'
  $importButton.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush37')
  $importButton.ToolTip='粘贴别人分享的 CodexPage 码，把作品加入作品库'
  [Windows.Automation.AutomationProperties]::SetName($importButton,'导入 CodexPage 码')
  $importButton.Margin='0,0,10,0'
  # Making a code sits beside importing one; it lights up once a work is selected.
  $shareButton=[Windows.Controls.Button]::new()
  $shareButton.Content='生成 CodexPage 码'
  $shareButton.Padding='16,9'
  $shareButton.Margin='0,0,10,0'
  $shareButton.FontSize=14
  $shareButton.FontWeight='SemiBold'
  $shareButton.IsEnabled=$false
  $shareButton.Visibility=if($ShareWork -and $ShareInfo){'Visible'}else{'Collapsed'}
  $shareButton.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush37')
  $shareButton.ToolTip='选中一个作品后，生成它的 CodexPage 码并复制'
  [Windows.Automation.AutomationProperties]::SetName($shareButton,'生成 CodexPage 码')
  $actionIcon={
    param($Button,$Geometry)
    $Button.ContentTemplate=[Windows.Markup.XamlReader]::Parse(@"
<DataTemplate xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation">
  <StackPanel Orientation="Horizontal">
    <Viewbox Width="16" Height="16" Margin="0,0,8,0">
      <Path Data="$Geometry" Stroke="{Binding Foreground,RelativeSource={RelativeSource AncestorType=Button}}" StrokeThickness="1.7" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round"/>
    </Viewbox>
    <TextBlock Text="{Binding}" VerticalAlignment="Center"/>
  </StackPanel>
</DataTemplate>
"@)
  }
  & $actionIcon $create 'M3,10 H17 M10,3 V17'
  & $actionIcon $shareButton 'M8,13 L13,8 M9.5,5 L11,3 A4.5,4.5 0 0 1 18,10 L16,12 M12,16 L10,18 A4.5,4.5 0 0 1 3,11 L5,9'
  & $actionIcon $importButton 'M10,1 V13 M5,8 L10,13 L15,8 M1,13 V16 Q1,19 4,19 H16 Q19,19 19,16 V13'
  foreach($action in $shareButton,$importButton,$create){$null=$headerActions.Children.Add($action)}
  # Bottom action bar: the same slots and styles as the wallpaper summary, preview and apply controls.
  $wallpaperApply=$Window.FindName('ApplyButton')
  $actionBar=$wallpaperApply.Parent
  $workSummary=[Windows.Controls.StackPanel]::new()
  $workSummary.HorizontalAlignment='Left'
  $workSummary.VerticalAlignment='Center'
  $workSummary.Margin='0,0,470,0'
  $workSummary.Visibility='Collapsed'
  $summaryCaption=[Windows.Controls.TextBlock]::new()
  $summaryCaption.Text='正在使用'
  $summaryCaption.FontSize=12
  $summaryCaption.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
  $summaryRow=[Windows.Controls.StackPanel]::new()
  $summaryRow.Orientation='Horizontal'
  $summaryRow.Margin='0,5,0,0'
  $summaryName=[Windows.Controls.TextBlock]::new()
  $summaryName.Text='尚未应用作品'
  $summaryName.FontSize=14
  $summaryName.MaxWidth=300
  $summaryName.TextTrimming='CharacterEllipsis'
  $summaryName.VerticalAlignment='Center'
  $removeWork=[Windows.Controls.Button]::new()
  $removeWork.Content='移除'
  $removeWork.Padding='10,2'
  $removeWork.Margin='10,0,0,0'
  $removeWork.FontSize=12
  $removeWork.Visibility='Collapsed'
  $removeWork.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush37')
  $removeWork.ToolTip='从 Codex 中移除作品，壁纸保持不变'
  [Windows.Automation.AutomationProperties]::SetName($removeWork,'移除作品')
  $null=$summaryRow.Children.Add($summaryName)
  $null=$summaryRow.Children.Add($removeWork)
  $null=$workSummary.Children.Add($summaryCaption)
  $null=$workSummary.Children.Add($summaryRow)
  $edit=[Windows.Controls.Button]::new()
  $edit.Content='编辑作品'
  $edit.HorizontalAlignment='Right'
  $edit.VerticalAlignment='Center'
  $edit.Margin='0,0,226,0'
  $edit.Height=46
  $edit.Padding='18,10'
  $edit.FontSize=14
  $edit.IsEnabled=$false
  $edit.Visibility='Collapsed'
  $edit.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush37')
  [Windows.Automation.AutomationProperties]::SetName($edit,'编辑作品')
  $applyWork=[Windows.Controls.Button]::new()
  $applyWork.Style=$Window.FindResource('CrystalActionButton')
  $applyWork.MinWidth=208
  $applyWork.Height=66
  $applyWork.HorizontalAlignment='Right'
  $applyWork.VerticalAlignment='Center'
  $applyWork.Padding='22,8,26,8'
  $applyWork.FontSize=14
  $applyWork.FontWeight='SemiBold'
  $applyWork.IsEnabled=$false
  $applyWork.Visibility='Collapsed'
  $applyWork.ToolTip='通过 CodexPage 启动的 Codex 会在几秒内显示此作品，与壁纸同时存在。'
  [Windows.Automation.AutomationProperties]::SetName($applyWork,'应用到 Codex')
  $applyContent=[Windows.Controls.StackPanel]::new()
  $applyContent.Orientation='Horizontal'
  $applyImage=[Windows.Controls.Image]::new()
  $applyImage.Width=46
  $applyImage.Height=46
  $applyImage.Margin='0,0,10,0'
  $applyImage.Stretch='Uniform'
  $wallpaperApplyIcon=$Window.FindName('ApplyIcon')
  if($wallpaperApplyIcon){$applyImage.Source=$wallpaperApplyIcon.Source}
  $applyText=[Windows.Controls.TextBlock]::new()
  $applyText.Text='应用到 Codex'
  $applyText.FontSize=18
  $applyText.FontWeight='SemiBold'
  $applyText.VerticalAlignment='Center'
  $null=$applyContent.Children.Add($applyImage)
  $null=$applyContent.Children.Add($applyText)
  $applyWork.Content=$applyContent
  $workControls=@($workSummary,$edit,$applyWork)
  foreach($control in $workControls){$null=$actionBar.Children.Add($control)}
  $status=[Windows.Controls.TextBlock]::new()
  $status.TextWrapping='Wrap'
  $status.MaxWidth=760
  $status.Margin='4,0,0,12'
  $status.VerticalAlignment='Center'
  # The status line takes no space while it is empty, so cards sit right under the header as in the gallery.
  $status.Style=[Windows.Markup.XamlReader]::Parse('<Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="TextBlock"><Style.Triggers><Trigger Property="Text" Value=""><Setter Property="Visibility" Value="Collapsed"/></Trigger></Style.Triggers></Style>')
  $statusRow=[Windows.Controls.StackPanel]::new()
  $statusRow.Orientation='Horizontal'
  [Windows.Controls.DockPanel]::SetDock($statusRow,'Top')
  $null=$layout.Children.Add($statusRow)
  $null=$statusRow.Children.Add($status)
  $runtimeDownload=[Windows.Controls.Button]::new()
  $runtimeDownload.Content='下载 WebView2'
  $runtimeDownload.Margin='12,0,8,12'
  $runtimeDownload.Visibility='Collapsed'
  $runtimeDownload.Add_Click({Start-Process 'https://developer.microsoft.com/microsoft-edge/webview2/'})
  $null=$statusRow.Children.Add($runtimeDownload)
  $retry=[Windows.Controls.Button]::new()
  $retry.Content='重试'
  $retry.Margin='0,0,0,12'
  $retry.Visibility='Collapsed'
  $null=$statusRow.Children.Add($retry)
  $pager=[Windows.Controls.StackPanel]::new()
  $pager.Orientation='Horizontal'
  $pager.HorizontalAlignment='Center'
  $pager.Margin='0,8,16,0'
  $pager.Visibility='Collapsed'
  [Windows.Controls.DockPanel]::SetDock($pager,'Bottom')
  $null=$layout.Children.Add($pager)
  $previous=[Windows.Controls.Button]::new()
  $previous.Content='‹  上一页'
  $previous.Padding='14,7'
  $previous.FontSize=12
  $previous.FontWeight='SemiBold'
  $previous.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush25')
  $pageLabel=[Windows.Controls.TextBlock]::new()
  $pageLabel.VerticalAlignment='Center'
  $pageLabel.MinWidth=72
  $pageLabel.TextAlignment='Center'
  $pageLabel.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
  $next=[Windows.Controls.Button]::new()
  $next.Content='下一页  ›'
  $next.Padding='14,7'
  $next.FontSize=12
  $next.FontWeight='SemiBold'
  $next.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush26')
  foreach($control in $previous,$pageLabel,$next){$null=$pager.Children.Add($control)}
  $list=[Windows.Controls.ListBox]::new()
  $wallpaperList=$Window.FindName('WallpaperList')
  $list.ItemsPanel=$wallpaperList.ItemsPanel
  $list.ItemTemplate=$wallpaperList.ItemTemplate
  [Windows.Controls.ScrollViewer]::SetHorizontalScrollBarVisibility($list,'Disabled')
  $list.BorderThickness='0'
  $list.Background=[Windows.Media.Brushes]::Transparent
  $list.Padding='0'
  [Windows.Controls.ScrollViewer]::SetVerticalScrollBarVisibility($list,'Disabled')
  [Windows.Automation.AutomationProperties]::SetName($list,'我的作品')
  $listHost=[Windows.Controls.Grid]::new()
  $null=$layout.Children.Add($listHost)
  $null=$listHost.Children.Add($list)
  $empty=[Windows.Controls.StackPanel]::new()
  $empty.HorizontalAlignment='Center'
  $empty.VerticalAlignment='Center'
  $empty.Visibility='Collapsed'
  $art=[Windows.Markup.XamlReader]::Parse(@'
<Grid xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="202" Height="128" Margin="0,0,0,12" IsHitTestVisible="False">
  <Border Width="112" Height="78" Margin="0,0,62,12" CornerRadius="12" RenderTransformOrigin="0.5,0.5" Background="#89B4FF">
    <Border.RenderTransform><RotateTransform Angle="-14"/></Border.RenderTransform>
  </Border>
  <Border Width="112" Height="78" Margin="62,0,0,14" CornerRadius="12" RenderTransformOrigin="0.5,0.5" Background="#9CE1D3">
    <Border.RenderTransform><RotateTransform Angle="14"/></Border.RenderTransform>
  </Border>
  <Border Width="128" Height="86" Margin="0,7,0,0" CornerRadius="14" BorderBrush="#F4F9FF" BorderThickness="3">
    <Border.Background>
      <LinearGradientBrush StartPoint="0.15,0" EndPoint="0.8,1">
        <GradientStop Color="#2545BC" Offset="0"/><GradientStop Color="#5187FA" Offset="0.6"/><GradientStop Color="#A1DFFF" Offset="1"/>
      </LinearGradientBrush>
    </Border.Background>
    <Canvas Width="122" Height="80">
      <Ellipse Width="22" Height="22" Canvas.Left="76" Canvas.Top="15" Fill="#FFF4C5"/>
      <Path Data="M0,48 Q36,24 61,50 Q94,70 122,48 V68 Q122,80 110,80 H12 Q0,80 0,68 Z" Fill="#8FDBFF"/>
      <Path Data="M0,61 Q23,74 63,54 Q101,33 122,55 V68 Q122,80 110,80 H12 Q0,80 0,68 Z" Fill="#314ED3"/>
      <Path Data="M30,11 Q30,18 23,18 Q30,18 30,25 Q30,18 37,18 Q30,18 30,11" Fill="#FFFFFF"/>
    </Canvas>
  </Border>
</Grid>
'@)
  $null=$empty.Children.Add($art)
  $emptyTitle=[Windows.Controls.TextBlock]::new()
  $emptyTitle.Text='创作你的第一个主题'
  $emptyTitle.FontWeight='SemiBold'
  $emptyTitle.FontSize=20
  $emptyTitle.HorizontalAlignment='Center'
  $emptyHint=[Windows.Controls.TextBlock]::new()
  $emptyHint.Text='从「新建作品」开始，或导入朋友分享的 CodexPage 码。'
  $emptyHint.FontSize=14
  $emptyHint.Margin='0,12'
  $emptyHint.HorizontalAlignment='Center'
  $emptyHint.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'MutedBrush')
  $null=$empty.Children.Add($emptyTitle)
  $null=$empty.Children.Add($emptyHint)
  $null=$listHost.Children.Add($empty)
  $navThumb=$Window.FindName('NavThumbTransform')
  $state=@{downloading=$false;opening=$false;restoreY=0;wallpaperVisibility=@();page=0;pages=1;works=@()}
  $showPage={
    param($Selection)
    $page=Get-DynamicWallpaperPage -Items $state.works -Page $state.page -SelectedId $Selection -PageSize 8
    $availableWidth=$list.ActualWidth
    if($availableWidth -lt 200){$availableWidth=$Window.Width-238}
    $cardWidth=[Math]::Max(140,[Math]::Floor(($availableWidth-24)/4)-26)
    $cardHeight=[Math]::Round($cardWidth/1.73)
    if($list.ActualHeight -gt 100){$cardHeight=[Math]::Min($cardHeight,[Math]::Max(50,[Math]::Floor($list.ActualHeight/2)-82))}
    $cardSize=@{Width=$cardWidth;Height=$cardHeight}
    $state.page=$page.Index
    $state.pages=$page.Count
    $list.ItemsSource=@(foreach($row in $page.Items){
      $card=[DynamicSkin.WallpaperCard]::new()
      $card.Id=$row.Id
      $card.Name=$row.Name
      $card.Item=$row
      $card.CardWidth=$cardSize.Width
      $card.CardHeight=$cardSize.Height
      $card.CloudVisibility=$card.CurrentVisibility='Collapsed'
      if($row.Remote){
        $card.IsRemoteTheme=$true
        $card.CloudVisibility=$card.DownloadVisibility='Visible'
        $card.Caption='云端主题 · '+(Format-MineCodexBytes ([long]$row.Bytes))
      }elseif($row.Complexity){
        $card.Caption='复杂度 '+$row.Complexity+' / 5'
        $card.SendStyle=[string]$row.SendStyle
        if($row.SendPath){
          $card.SendPath=$row.SendPath
          $card.SendInk=$row.SendInk
          $card.SendFill=$row.SendFill
        }
      }elseif($row.Error){$card.Caption='无法读取作品'}
      if($ReadThumbnail -and !$row.Error){$card.ThumbnailImage=& $ReadThumbnail $row.Id $row.PresetKey}
      $card.Placeholder=if($row.Error){'作品已损坏'}else{'作品预览'}
      $card.PlayVisibility='Collapsed'
      $card
    })
    $list.SelectedItem=$list.Items|Where-Object {$_.Id -eq $Selection}|Select-Object -First 1
    $pager.Visibility=if($page.Count -gt 1){'Visible'}else{'Collapsed'}
    $pageLabel.Text=('{0} / {1}' -f ($page.Index+1),$page.Count)
    $previous.IsEnabled=$page.Index -gt 0
    $next.IsEnabled=$page.Index -lt ($page.Count-1)
  }.GetNewClosure()
  $refresh={
    param($Selection)
    $state.works=@(& $ListWorks | ForEach-Object {
      if($_.Error){$_ | Add-Member NoteProperty Name '作品已损坏' -Force}
      $_
    })
    & $showPage $Selection
    $status.Text=''
    if($ActiveWorkRoot){
      $activeId=Get-MineCodexActiveWorkId $ActiveWorkRoot
      $activeWork=$state.works|Where-Object {$_.Id -eq $activeId -and !$_.Error}|Select-Object -First 1
      if($activeId -and !$activeWork){Clear-MineCodexActiveWork $ActiveWorkRoot;$activeId=$null}
      $state.activeId=$activeId
      $removeWork.Visibility=if($activeId){'Visible'}else{'Collapsed'}
      $summaryName.Text=if($activeWork){$activeWork.Name}else{'尚未应用作品'}
      $summaryName.ToolTip=$summaryName.Text
    }
    $applyWork.IsEnabled=$ActiveWorkRoot -and !$state.opening -and $null -ne $list.SelectedItem -and !$list.SelectedItem.Item.Error -and !$list.SelectedItem.Item.Remote -and $list.SelectedItem.Id -ne $state.activeId
    $shareButton.IsEnabled=$ShareWork -and $ShareInfo -and !$state.opening -and $null -ne $list.SelectedItem -and !$list.SelectedItem.Item.Error -and !$list.SelectedItem.Item.Remote
    $runtimeDownload.Visibility=$retry.Visibility='Collapsed'
    $countText.Text=([string]$state.works.Count)+' 个'
    $hint.Text=if($state.works.Remote -contains $true){'点击下载主题 · 双击编辑本地作品 · 右键管理'}else{'点击选中 · 双击编辑 · 右键管理'}
    $hint.Visibility=if($state.works.Count){'Visible'}else{'Collapsed'}
    $empty.Visibility=if($state.works.Count){'Collapsed'}else{'Visible'}
  }.GetNewClosure()
  $previous.Add_Click({$state.page--;& $showPage $null}.GetNewClosure())
  # Cards follow the window size, like the wallpaper gallery.
  $list.Add_SizeChanged({
    param($sender,$eventArgs)
    if($panel.Visibility -ne 'Visible' -or [Math]::Abs($eventArgs.NewSize.Width-$eventArgs.PreviousSize.Width) -lt 24){return}
    & $showPage $list.SelectedItem.Id
  }.GetNewClosure())
  $next.Add_Click({$state.page++;& $showPage $null}.GetNewClosure())
  $open={
    param($id)
    if($state.opening -or !$id -or ($list.SelectedItem.Id -eq $id -and ($list.SelectedItem.Item.Error -or $list.SelectedItem.Item.Remote))){return}
    $state.opening=$true
    $state.lastError=$null
    $create.IsEnabled=$edit.IsEnabled=$applyWork.IsEnabled=$importButton.IsEnabled=$shareButton.IsEnabled=$false
    $status.Text='正在打开编辑器…'
    $runtimeDownload.Visibility=$retry.Visibility='Collapsed'
    try{
      & $OpenEditor $id
      & $refresh $id
    }catch{
      $state.lastError=$_.Exception.Message
      $state.retryId=$id
      $retry.Visibility='Visible'
      if($_.Exception.Data['MineCodexRuntime']){
        $status.Text=$state.lastError
        $runtimeDownload.Visibility='Visible'
        $retry.Content='重新检测'
      }else{
        $status.Text=if($state.lastError -like '编辑器*'){$state.lastError}else{'无法打开编辑器，请重试。'}
        $retry.Content='重试'
      }
    }
    finally{
      $state.opening=$false
      $create.IsEnabled=$true
      $importButton.IsEnabled=$true
      $edit.IsEnabled=($null -ne $list.SelectedItem -and !$list.SelectedItem.Item.Error -and !$list.SelectedItem.Item.Remote)
      $applyWork.IsEnabled=$ActiveWorkRoot -and $edit.IsEnabled -and $list.SelectedItem.Id -ne $state.activeId
      $shareButton.IsEnabled=$ShareWork -and $ShareInfo -and $edit.IsEnabled
      $null=$list.Focus()
    }
  }.GetNewClosure()
  $retry.Add_Click({& $open $state.retryId}.GetNewClosure())
  # Page change: the same horizontal slide and nav-highlight glide as switching between the two wallpaper pages.
  $outgoing=$Window.FindName('GalleryOutgoing')
  $engineToolbar=$Window.FindName('EngineToolbar')
  $slide=[Windows.Media.TranslateTransform]::new()
  $panel.RenderTransform=$slide
  $state.transition=0
  $slidePages={
    param($From,$To,$ToTransform,[int]$Direction)
    $ToTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$null)
    $outgoing.RenderTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$null)
    $outgoing.Visibility='Collapsed'
    $outgoing.Source=$null
    $width=$From.ActualWidth
    $height=$From.ActualHeight
    $animate=(Test-DynamicManagerMotionEnabled) -and $From.IsVisible -and $width -gt 0 -and $height -gt 0
    if($animate){
      $snapshot=[Windows.Media.Imaging.RenderTargetBitmap]::new([int][Math]::Ceiling($width),[int][Math]::Ceiling($height),96,96,[Windows.Media.PixelFormats]::Pbgra32)
      $snapshot.Render($From)
      $snapshot.Freeze()
      $outgoing.Source=$snapshot
    }
    $From.Visibility='Collapsed'
    $To.Visibility='Visible'
    if(!$animate){return}
    $state.transition++
    $generation=$state.transition
    $duration=[Windows.Duration]::new([timespan]::FromMilliseconds(280))
    $ease=[Windows.Media.Animation.CubicEase]::new()
    $ease.EasingMode='EaseInOut'
    $enter=[Windows.Media.Animation.DoubleAnimation]::new(($Direction*$width),0,$duration)
    $enter.EasingFunction=$ease
    $enter.FillBehavior='Stop'
    $leaveAnimation=[Windows.Media.Animation.DoubleAnimation]::new(0,(-$Direction*$width),$duration)
    $leaveAnimation.EasingFunction=$ease
    $leaveAnimation.FillBehavior='Stop'
    # Nested closures only capture local variables, so copy the shared ones first.
    $transitionState=$state
    $snapshotImage=$outgoing
    $enter.Add_Completed({
      if($transitionState.transition -ne $generation){return}
      $snapshotImage.Visibility='Collapsed'
      $snapshotImage.Source=$null
      $To.IsHitTestVisible=$true
    }.GetNewClosure())
    $To.IsHitTestVisible=$false
    $outgoing.Visibility='Visible'
    $outgoing.RenderTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$leaveAnimation)
    $ToTransform.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$enter)
  }.GetNewClosure()
  $entry.Add_Click({
    if($state.opening){return}
    $entering=$panel.Visibility -ne 'Visible'
    if($entering){
      $state.restoreY=$navThumb.Y
      $state.wallpaperVisibility=@($wallpaperControls|ForEach-Object {$_.Visibility})
      & $slidePages $gallery $panel $slide 1
    }
    Move-DynamicSelectionThumb $navThumb Y 160 $true
    $gallery.Visibility='Collapsed'
    foreach($control in $wallpaperControls){$control.Visibility='Collapsed'}
    foreach($control in $workControls){$control.Visibility='Visible'}
    $panel.Visibility='Visible'
    try{& $refresh $list.SelectedItem.Id}
    catch{$status.Text='无法读取作品，请重试。'}
    $null=$create.Focus()
  }.GetNewClosure())
  $leave={
    param($sender)
    if($panel.Visibility -ne 'Visible'){return}
    foreach($control in $workControls){$control.Visibility='Collapsed'}
    for($i=0;$i -lt $wallpaperControls.Count;$i++){$wallpaperControls[$i].Visibility=$state.wallpaperVisibility[$i]}
    # The wallpaper gallery may also start its own slide when the source changes; this one replaces it.
    & $slidePages $panel $gallery $gallery.RenderTransform -1
    # Follow the source the manager actually shows (a busy manager may refuse the switch).
    $targetY=if($engineToolbar -and $engineToolbar.Visibility -eq 'Visible'){80}else{0}
    Move-DynamicSelectionThumb $navThumb Y $targetY $true
  }.GetNewClosure()
  $local.Add_Click($leave)
  $engine.Add_Click($leave)
  $list.Add_SelectionChanged({
    $edit.IsEnabled=!$state.opening -and $null -ne $list.SelectedItem -and !$list.SelectedItem.Item.Error -and !$list.SelectedItem.Item.Remote
    $applyWork.IsEnabled=$ActiveWorkRoot -and $edit.IsEnabled -and $list.SelectedItem.Id -ne $state.activeId
    $shareButton.IsEnabled=$ShareWork -and $ShareInfo -and $edit.IsEnabled
  }.GetNewClosure())
  $applyWork.Add_Click({
    $selected=$list.SelectedItem
    if(!$ActiveWorkRoot -or !$selected -or $selected.Item.Error -or $selected.Item.Remote){return}
    try{
      Set-MineCodexActiveWork $ActiveWorkRoot $selected.Id
      & $refresh $selected.Id
      $status.Text='已应用“'+$selected.Name+'”。通过 CodexPage 启动的 Codex 会在几秒内显示。'
    }catch{$status.Text='无法应用作品，请重试。'}
  }.GetNewClosure())
  $removeWork.Add_Click({
    try{
      Clear-MineCodexActiveWork $ActiveWorkRoot
      & $refresh $list.SelectedItem.Id
      $status.Text='已移除作品，壁纸保持不变。'
    }catch{$status.Text='无法移除作品，请重试。'}
  }.GetNewClosure())
  $create.Add_Click({
    try{
      $new=& $CreateWork
      & $refresh $new.Id
      & $open $new.Id
    }
    catch{ $status.Text='无法新建作品，请重试。' }
  }.GetNewClosure())
  $importButton.Add_Click({
    $dialog=New-DynamicRenameWindow -Owner $Window -Name ''
    $dialog.Title='导入 CodexPage 码'
    $dialog.Content.Children[0].Text=$dialog.Title
    $dialog.Content.Children[1].Content='CodexPage 码'
    $dialog.Content.Children[3].Children[1].Content='导入作品'
    $dialog.Tag.MaxLength=65536
    if($dialog.ShowDialog() -eq $true){
      $cloud=Test-MineCodexCloudCode $dialog.Tag.Text
      $wasEnabled=$Window.IsEnabled
      try{
        if($cloud){
          # Downloading pictures and videos takes a moment; show how far it got.
          $status.Text='正在从 CodexPage 云端下载作品…'
          $Window.IsEnabled=$false
          $line=$status
          $progress={param($p) if([double]$p.total -gt 0){$line.Text=('正在下载图片和视频 '+(Format-MineCodexBytes $p.done)+' / '+(Format-MineCodexBytes $p.total)+'…')}}.GetNewClosure()
          $work=& $AdoptWork $dialog.Tag.Text $progress
        }else{$work=& $AdoptWork $dialog.Tag.Text}
        $Window.IsEnabled=$wasEnabled
        & $refresh $work.Id
        $files=[int]$work.files
        $status.Text='已导入“'+$work.work.meta.name+'”'+$(if($files -gt 0){'，包括 '+$files+' 个图片和视频。'}else{'。'})
      }catch{$status.Text=$_.Exception.Message}
      finally{$Window.IsEnabled=$wasEnabled}
    }
  }.GetNewClosure())
  $receiveTheme={
    param($card)
    if(!$card -or !$card.IsRemoteTheme -or !$DownloadTheme -or $state.opening -or $state.downloading){return}
    $state.downloading=$true
    $list.SelectedItem=$card
    $status.Text=''
    $card.DownloadVisibility='Collapsed'
    $card.ProgressText='准备下载'
    $card.ProgressVisibility='Visible'
    $layout.IsEnabled=$false
    $line=$hint
    $name=$card.Name
    $line.Text='正在下载「'+$name+'」…'
    $savedHint='点击下载主题 · 双击编辑本地作品 · 右键管理'
    $progress={
      param($p)
      if([double]$p.total -gt 0){
        $percent=[Math]::Min(100,[Math]::Floor(100.0*[double]$p.done/[double]$p.total))
        $card.ProgressText=if($percent -ge 100){'正在校验'}else{[string]$percent+'%'}
        $line.Text='正在下载「'+$name+'」　'+(Format-MineCodexBytes $p.done)+' / '+(Format-MineCodexBytes $p.total)
      }
    }.GetNewClosure()
    try{
      $result=& $DownloadTheme $card.Item.PresetKey $progress
      & $refresh $result.Id
      $hint.Text='「'+$name+'」已下载，双击编辑或点击「应用到 Codex」。'
      if($list.SelectedItem){$list.ScrollIntoView($list.SelectedItem)}
    }catch{
      $card.DownloadVisibility='Visible'
      $card.ProgressVisibility='Collapsed'
      $line.Text=$savedHint
      $status.Text='「'+$name+'」下载失败。请检查网络，再点封面重试。'
    }finally{
      $state.downloading=$false
      $layout.IsEnabled=$true
    }
  }.GetNewClosure()
  $themeClick={
    param($sender,$eventArgs)
    $target=$eventArgs.OriginalSource
    if($target.Tag -ne 'cloud-download'){return}
    $eventArgs.Handled=$true
    & $receiveTheme $target.DataContext
  }.GetNewClosure()
  $list.AddHandler([Windows.Controls.Button]::ClickEvent,[Windows.RoutedEventHandler]$themeClick)
  $edit.Add_Click({& $open $list.SelectedItem.Id}.GetNewClosure())
  $list.Add_MouseDoubleClick({
    param($sender,$eventArgs)
    $target=[Windows.Controls.ItemsControl]::ContainerFromElement($sender,$eventArgs.OriginalSource)
    if($eventArgs.ChangedButton -eq 'Left' -and $target){
      if($target.Content.IsRemoteTheme){& $receiveTheme $target.Content}else{& $open $target.Content.Id}
    }
  }.GetNewClosure())
  $list.Add_KeyDown({
    param($sender,$eventArgs)
    if($eventArgs.Key -eq 'Return'){
      if($list.SelectedItem.IsRemoteTheme){& $receiveTheme $list.SelectedItem}else{& $open $list.SelectedItem.Id}
      $eventArgs.Handled=$true
    }
  }.GetNewClosure())
  # Same template, colours and icon set as the wallpaper gallery menu.
  $menu=[Windows.Controls.ContextMenu]::new()
  $menu.Style=$Window.FindResource('WallpaperContextMenu')
  $menuEdit=& $styledItem '编辑作品' 'ThemeBrush14' 'M3,15 L4,11 L14,1 L18,5 L8,15 Z M12,3 L16,7' 'ThemeBrush15'
  $menuApply=& $styledItem '应用到 Codex' 'ThemeBrush16' 'M4,12 L9,17 L20,6' 'ThemeBrush17'
  $menuRename=& $styledItem '重命名' 'ThemeBrush18' 'M3,15 L4,11 L14,1 L18,5 L8,15 Z M12,3 L16,7 M2,19 L18,19' 'ThemeBrush19'
  $menuShare=& $styledItem '生成 CodexPage 码' 'ThemeBrush18' 'M9,15 L15,9 M10,6 L12,4 A4,4 0 0 1 20,12 L18,14 M14,18 L12,20 A4,4 0 0 1 4,12 L6,10' 'ThemeBrush19'
  $menuShare.Visibility=if($ShareWork -and $ShareInfo){'Visible'}else{'Collapsed'}
  $menuDelete=& $styledItem '删除作品' 'ThemeBrush21' 'M3,5 L17,5 M7,5 L7,2 L13,2 L13,5 M5,5 L6,19 L14,19 L15,5 M8,8 L8,16 M12,8 L12,16' 'ThemeBrush22'
  $separator=[Windows.Controls.Separator]::new()
  $separator.Margin='8,5'
  $separator.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeBrush20')
  foreach($item in $menuEdit,$menuApply,$menuRename,$menuShare,$separator,$menuDelete){$null=$menu.Items.Add($item)}
  $list.ContextMenu=$menu
  $setMenuAction={
    $isActive=$list.SelectedItem.Id -eq $state.activeId
    $menuApply.Header=if($isActive){'从 Codex 移除'}else{'应用到 Codex'}
    $menuApply.Visibility=if($ActiveWorkRoot){'Visible'}else{'Collapsed'}
  }.GetNewClosure()
  $moreClick={
    param($sender,$eventArgs)
    $button=$eventArgs.OriginalSource
    if($button.Tag -ne 'card-menu'){return}
    $eventArgs.Handled=$true
    if($state.opening -or !$button.DataContext -or $button.DataContext.Item.Error -or $button.DataContext.IsRemoteTheme){return}
    $sender.SelectedItem=$button.DataContext
    & $setMenuAction
    $menu.PlacementTarget=$button
    $menu.Placement='Bottom'
    $menu.IsOpen=$true
  }.GetNewClosure()
  $list.AddHandler([Windows.Controls.Button]::ClickEvent,[Windows.RoutedEventHandler]$moreClick)
  $menu.Add_Closed({
    param($sender,$eventArgs)
    $sender.ClearValue([Windows.Controls.ContextMenu]::PlacementTargetProperty)
    $sender.ClearValue([Windows.Controls.ContextMenu]::PlacementProperty)
  })
  $list.Add_PreviewMouseRightButtonDown({
    param($sender,$eventArgs)
    $target=[Windows.Controls.ItemsControl]::ContainerFromElement($sender,$eventArgs.OriginalSource)
    $state.contextTarget=($null -ne $target -and !$target.Content.Item.Error)
    if($state.contextTarget){$sender.SelectedItem=$target.Content}
  }.GetNewClosure())
  $list.Add_ContextMenuOpening({
    param($sender,$eventArgs)
    if($state.opening -or !$list.SelectedItem -or $list.SelectedItem.Item.Error -or $list.SelectedItem.IsRemoteTheme -or
      ($eventArgs.CursorLeft -ge 0 -and !$state.contextTarget)){$eventArgs.Handled=$true;return}
    & $setMenuAction
  }.GetNewClosure())
  $menuApply.Add_Click({
    $target=if($list.SelectedItem.Id -eq $state.activeId){$removeWork}else{$applyWork}
    $target.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  }.GetNewClosure())
  $menuEdit.Add_Click({& $open $list.SelectedItem.Id}.GetNewClosure())
  # CodexPage codes are made and adopted only here in the works library, not in the editor:
  # from the header button beside the import button, or from the right-click menu.
  $shareSelected={
    $selected=$list.SelectedItem.Item
    if(!$selected -or $selected.Error -or $selected.Remote -or !$ShareWork -or !$ShareInfo){return}
    $wasEnabled=$Window.IsEnabled
    try{
      $choice=Show-MineCodexShareDialog -Owner $Window -Name $selected.Name -Info (& $ShareInfo $selected)
      if(!$choice){return}
      $status.Text='正在上传到 CodexPage 云端…'
      $Window.IsEnabled=$false
      # GetNewClosure keeps only this block's own variables, so hand the status line over explicitly.
      $line=$status
      $progress={param($p) if([double]$p.total -gt 0){$line.Text=('正在上传图片和视频 '+(Format-MineCodexBytes $p.done)+' / '+(Format-MineCodexBytes $p.total)+'…')}}.GetNewClosure()
      $result=& $ShareWork $selected $choice $progress
      $Window.IsEnabled=$wasEnabled
      # Saving the author bumps the work revision; reload before later rename or delete.
      & $refresh $selected.Id
      Set-MineCodexClipboardText ([string]$result.code)
      $carried=if([int]$result.files -gt 0){'，连同 '+[int]$result.files+' 个图片和视频'}else{''}
      $status.Text=('已复制“'+$selected.Name+'”的 CodexPage 码 '+[string]$result.code+$carried+'。对方点“导入 CodexPage 码”粘贴即可完整导入。')
    }catch{$status.Text=if($_.Exception.Message -match 'CodexPage|钥匙|图片|视频|素材|云端'){$_.Exception.Message}else{'无法生成 CodexPage 码，请重试。'}}
    finally{$Window.IsEnabled=$wasEnabled}
  }.GetNewClosure()
  $menuShare.Add_Click($shareSelected)
  $shareButton.Add_Click($shareSelected)
  $menuRename.Add_Click({
    $selected=$list.SelectedItem.Item
    if(!$selected -or $selected.Error -or $selected.Remote){return}
    $dialog=New-DynamicRenameWindow -Owner $Window -Name $selected.Name
    $dialog.Title='重命名作品'
    $dialog.Content.Children[0].Text='重命名作品'
    $dialog.Content.Children[1].Content='作品名称'
    $dialog.Tag.MaxLength=60
    if($dialog.ShowDialog() -eq $true){
      try{
        $null=& $RenameWork $selected $dialog.Tag.Text
        & $refresh $selected.Id
      }catch{$status.Text='无法重命名作品，请重试。'}
    }
  }.GetNewClosure())
  $menuDelete.Add_Click({
    $selected=$list.SelectedItem.Item
    if(!$selected -or $selected.Error -or $selected.Remote){return}
    # The confirmation runs later; nested closures only capture local variables.
    $deleteWork=$DeleteWork;$refreshView=$refresh;$statusText=$status
    $deleteAction={
      try{
        $null=& $deleteWork $selected
        & $refreshView $null
      }catch{$statusText.Text='无法删除作品，请重试。'}
    }.GetNewClosure()
    Request-MineCodexConfirmation -Window $Window -Title ('删除“'+$selected.Name+'”？') `
      -Message '作品会从作品库中删除，无法恢复。已经分享出去的 CodexPage 码仍然可以导入。' -AcceptText '删除作品' -Action $deleteAction
  }.GetNewClosure())
  [pscustomobject]@{
    Entry=$entry;Panel=$panel;List=$list;Create=$create;Edit=$edit;State=$state;Next=$next;Previous=$previous
    Status=$status;Retry=$retry;RuntimeDownload=$runtimeDownload;ApplyWork=$applyWork;RemoveWork=$removeWork;ImportCode=$importButton;ShareCode=$shareButton
  }
}

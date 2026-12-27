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
  param($Owner,[string]$Name,[string]$Author,[string[]]$MissingAssets,$Cloud,$Cover)
  $dialog=[Windows.Window]::new()
  $dialog.Title='分享 CodexPage 码'
  $dialog.Width=520
  $dialog.SizeToContent='Height'
  $dialog.ResizeMode='NoResize'
  $dialog.ShowInTaskbar=$false
  $dialog.WindowStartupLocation='CenterOwner'
  if($Owner){
    $dialog.Resources=$Owner.Resources
    $dialog.FontFamily=$Owner.FontFamily
    $dialog.Icon=$Owner.Icon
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
  $heading.Text=$dialog.Title
  $heading.FontSize=22
  $heading.FontWeight='SemiBold'
  $heading.Margin='0,0,0,4'
  $titleBar=if($dialog.Resources['CodeDialogChrome']){New-DynamicCodeHeading $dialog $heading -Share}else{$heading}
  $null=$panel.Children.Add($titleBar)
  # Keep the full name visible even when no thumbnail exists or the name needs multiple lines.
  $thumbnail=$null
  $details=[Windows.Controls.DockPanel]::new()
  $details.Margin='0,0,0,18'
  if($Cover -is [Windows.Media.ImageSource]){
    $thumbnail=[Windows.Controls.Border]::new()
    $thumbnail.CornerRadius='11'
    $thumbnail.Width=102
    $thumbnail.Height=62
    $thumbnail.Margin='0,0,14,0'
    $thumbnail.Background=[Windows.Media.ImageBrush]::new($Cover)
    $thumbnail.Background.Stretch='UniformToFill'
    $null=$details.Children.Add($thumbnail)
  }
  $meta=[Windows.Controls.StackPanel]::new()
  $meta.VerticalAlignment='Center'
  $workName=& $muted $Name 16 '0'
  $workName.FontWeight='SemiBold'
  $workName.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'StudioDeep')
  $null=$meta.Children.Add($workName)
  $available=$Cloud -and $Cloud.available
  $files=[int]$Cloud.files
  if($available){
    $totals=if($files -gt 0){'主题和 '+$files+' 个素材，共 '+(Format-MineCodexBytes ([double]$Cloud.bytes))}else{'主题 · 不含图片或视频'}
    $null=$meta.Children.Add((& $muted $totals 13 '0,5,0,0'))
  }
  $null=$details.Children.Add($meta)
  $null=$panel.Children.Add($details)
  $authorLabel=[Windows.Controls.Label]::new()
  $authorLabel.Content='作者署名  （选填）'
  $authorLabel.Padding='0'
  $authorLabel.Margin='0,0,0,8'
  $authorLabel.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'MutedBrush')
  $field=[Windows.Controls.TextBox]::new()
  $field.Text=$Author
  $field.Tag='输入想展示给对方的名字'
  if($dialog.Resources['StudioInput']){$field.Style=$dialog.Resources['StudioInput']}
  $field.MaxLength=40
  $field.Padding='12,10'
  $field.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'StudioField')
  $field.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $field.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'StudioButtonLine')
  $field.SetResourceReference([Windows.Controls.Primitives.TextBoxBase]::CaretBrushProperty,'ThemeText')
  [Windows.Automation.AutomationProperties]::SetName($field,'作者署名')
  $authorLabel.Target=$field
  $null=$panel.Children.Add($authorLabel)
  $null=$panel.Children.Add($field)
  $summaryText=if(!$available){'CodexPage 云端暂时不可用，现在无法生成 CodexPage 码。'}
    elseif($files -gt 0){'作品和素材会一起上传，任何拿到码的人都能导入并修改。'}
    else{'作品会上传到 CodexPage 云端，任何拿到码的人都能导入并修改。'}
  $notice=[Windows.Controls.Border]::new()
  $notice.CornerRadius='12'
  $notice.Margin='0,16,0,0'
  $notice.Padding='14,12'
  $notice.SetResourceReference([Windows.Controls.Border]::BackgroundProperty,'StudioField')
  $message=[Windows.Controls.DockPanel]::new()
  $icon=[Windows.Controls.Border]::new()
  $icon.CornerRadius='9'
  $icon.Width=$icon.Height=16
  $icon.BorderThickness='1'
  $icon.VerticalAlignment='Top'
  $icon.Margin='0,2,9,0'
  $icon.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,'StudioMark')
  $i=& $muted 'i' 11 '0'
  $i.FontWeight='SemiBold'
  $i.HorizontalAlignment='Center'
  $i.VerticalAlignment='Center'
  $i.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,'StudioMark')
  $icon.Child=$i
  $null=$message.Children.Add($icon)
  $summary=& $muted $summaryText 13 '0'
  $summary.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty, $(if($available){'StudioTools'}else{'ThemeDanger'}))
  $null=$message.Children.Add($summary)
  $notice.Child=$message
  $null=$panel.Children.Add($notice)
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
    if($dialog.Resources['StudioInput']){$keyField.Style=$dialog.Resources['StudioInput']}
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
  $cancel.MinWidth=80
  $cancel.Height=42
  $cancel.Margin='0,0,12,0'
  $cancel.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'StudioFace')
  $cancel.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'StudioButtonLine')
  $copy=[Windows.Controls.Button]::new()
  $copy.Content='上传并复制 CodexPage 码'
  $copy.IsDefault=$true
  $copy.MinWidth=260
  $copy.Height=42
  $copy.IsEnabled=$available -and !$names.Count
  $copy.Name='ConfirmShareCodeButton'
  $copy.ToolTip='上传作品和素材，把 CodexPage 码复制到剪贴板。'
  [Windows.Automation.AutomationProperties]::SetName($copy,$copy.Content)
  if($dialog.Resources['ShareTicketButton']){
    $copy.Style=$dialog.Resources['ShareTicketButton']
    Set-DynamicButtonMotion $copy
  }else{$copy.Style=$dialog.Resources['PrimaryButton']}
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
  $dialog.Tag=[pscustomobject]@{Author=$field;Copy=$copy;Cancel=$cancel;Key=$keyField;KeyError=$keyError;Heading=$heading;WorkName=$workName;Summary=$summary;Metadata=$meta;Cover=$thumbnail}
  $dialog.Add_ContentRendered({$field.SelectAll();$null=$field.Focus()}.GetNewClosure())
  $dialog
}

# Marks a message that was written for the user. The manager shows only these word for word.
function New-MineCodexUserError {
  param([string]$Message)
  $failure=[InvalidOperationException]::new($Message)
  $failure.Data['MineCodexUserMessage']=$true
  return $failure
}

# Runs one worker command without blocking the window (the dispatcher keeps pumping) and passes the
# worker's progress lines ({"progress":…}) to OnProgress. Used for CP- cloud codes, which move files.
# ShouldStop ends a transfer that is still waiting. It throws OperationCanceledException.
function Invoke-MineCodexWorkerAsync {
  param([string]$Node,[string]$WorkerFile,[string]$StateRoot,[hashtable]$Request,[scriptblock]$OnProgress,[scriptblock]$ShouldStop)
  $stopped=$false
  $info=[Diagnostics.ProcessStartInfo]::new()
  $info.FileName=$Node
  $info.Arguments='"'+$WorkerFile+'" "'+$StateRoot.TrimEnd('\')+'"'
  $info.UseShellExecute=$false
  $info.CreateNoWindow=$true
  $info.RedirectStandardInput=$true
  $info.RedirectStandardOutput=$true
  $info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
  if($Request.kind -in 'theme.install','adopt','share-cloud'){
    Set-MineCodexWorkerProxy $info $WorkerFile $StateRoot
  }
  $process=[Diagnostics.Process]::Start($info)
  $started=[datetime]::UtcNow
  try{
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($Request|ConvertTo-Json -Compress -Depth 6)+"`n")
    $process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
    $process.StandardInput.Close()
    $reply=$null
    $pending=$process.StandardOutput.ReadLineAsync()
    while(!$reply){
      if(!$pending.IsCompleted){
        if($ShouldStop -and (& $ShouldStop)){$stopped=$true;throw [OperationCanceledException]::new('已取消。')}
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
    if(!$reply){throw (New-MineCodexUserError 'CodexPage 后台进程意外退出，请重试。')}
    if(!$reply.ok){
      if($reply.errorCode -in 'disk-full','media-too-large'){
        $failure=[InvalidOperationException]::new('无法保存素材。')
        $failure.Data['MineCodexErrorCode']=$reply.errorCode
        throw $failure
      }
      if($reply.userMessage -eq $true){throw (New-MineCodexUserError $reply.error)}
      throw $reply.error
    }
    $reply.data
  }finally{
    if(!$process.HasExited){try{$process.Kill();if($stopped){$null=$process.WaitForExit(2000)}}catch{}}
    # Its last lines still count: with everything uploaded, the share can already exist.
    try{
      while($stopped -and $OnProgress -and $pending.Wait(500) -and $null -ne $pending.Result){
        $message=$pending.Result|ConvertFrom-Json
        if($null -ne $message.progress){& $OnProgress $message.progress}
        $pending=$process.StandardOutput.ReadLineAsync()
      }
    }catch{}
    $process.Dispose()
    if($stopped){Remove-MineCodexPartialFiles $StateRoot $started}
  }
}

# A stopped worker cannot remove its own unfinished files. Finished files get their name in one
# step and never end in .tmp. Other processes also write below minecodex, so only names that this
# worker uses are touched, and only when they appeared after it started.
function Remove-MineCodexPartialFiles {
  param([string]$StateRoot,[datetime]$Since)
  $unique='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp\z'
  $names=@{assets="\A$unique";works="\A[0-9a-f]{32}\.json\.$unique";presets="\A[0-9a-f]{32}\.json\.$unique";''="\Acloud(?:-shares)?\.json\.$unique"}
  foreach($folder in $names.Keys){
    try{
      $directory=[IO.DirectoryInfo]::new((Join-Path $StateRoot ('minecodex/'+$folder)))
      if(!$directory.Exists -or ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
      foreach($file in $directory.GetFiles('*.tmp')){
        if($file.Name -cmatch $names[$folder] -and $file.CreationTimeUtc -ge $Since.AddSeconds(-2)){try{$file.Delete()}catch{}}
      }
    }catch{}
  }
}

# Cloud codes look like CP-7K2QX9M4ABCDEF; the manager sends them to the cloud import path.
# Finds the only code in a pasted message, by the rules of normalizeCloudCode in cloud-share.mjs.
function Get-MineCodexCloudCode {
  param([string]$Text,[ref]$Multiple)
  if($Multiple){$Multiple.Value=$false}
  $raw=$Text.ToUpperInvariant()
  $found=[regex]::Matches(($raw -creplace '\s+',''),'\ACP-?([0-9A-Z]{14})\z')
  if(!$found.Count){
    if($raw -cmatch '(?<![0-9A-Z])MC[01]\.'){return}
    $found=[regex]::Matches($raw,'(?<![0-9A-Z])CP-?([0-9A-Z]{14})(?![0-9A-Z])')
  }
  $code=$null
  foreach($item in $found){
    $candidate='CP-'+($item.Groups[1].Value -creplace 'O','0' -creplace '[IL]','1')
    if($candidate -cnotmatch '\ACP-[0-9A-HJKMNP-TV-Z]{14}\z'){continue}
    if($code -and $candidate -cne $code){
      if($Multiple){$Multiple.Value=$true}
      return
    }
    $code=$candidate
  }
  if($code){return $code}
}

function Test-MineCodexCloudCode {
  param([string]$Code)
  [bool](Get-MineCodexCloudCode $Code)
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
      if($attempt -ge 8){throw (New-MineCodexUserError '剪贴板暂时被其他程序占用，CodexPage 码没有复制成功，请再试一次。')}
      Start-Sleep -Milliseconds 60
    }
  }
}

# Returns the author credit and any upload key typed in, or $null when cancelled.
function Show-MineCodexShareDialog {
  param($Owner,[string]$Name,$Info,$Cover)
  $dialog=New-MineCodexShareDialog -Owner $Owner -Name $Name -Author ([string]$Info.author) -MissingAssets @($Info.missingAssets) -Cloud $Info.cloud -Cover $Cover
  if($dialog.ShowDialog() -ne $true){return $null}
  @{author=$dialog.Tag.Author.Text.Trim();key=$(if($dialog.Tag.Key){$dialog.Tag.Key.Text.Trim()}else{''})}
}

# Selection read by the production watcher (TASK-112). Only the 32-hex work id is stored.
. (Join-Path $PSScriptRoot 'worker-proxy.ps1')
. (Join-Path $PSScriptRoot '../../scripts/manager/application.ps1')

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
    Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $workerFile -StateRoot $StateRoot -Request $request
  }.GetNewClosure()
  # Cloud uploads and downloads can take a while; see Invoke-MineCodexWorkerAsync.
  $callWorkerAsync={
    param([hashtable]$request,[scriptblock]$onProgress,[scriptblock]$shouldStop)
    Invoke-MineCodexWorkerAsync -Node $node -WorkerFile $workerFile -StateRoot $StateRoot -Request $request -OnProgress $onProgress -ShouldStop $shouldStop
  }.GetNewClosure()
  $list={& $callWorker 'works.library'}.GetNewClosure()
  $downloadTheme={
    param($key,[scriptblock]$onProgress,[scriptblock]$shouldStop)
    & $callWorkerAsync @{kind='theme.install';key=[string]$key} $onProgress $shouldStop
  }.GetNewClosure()
  $readThumbnail={
    param($id,$presetKey)
    if($id -cmatch '^[a-f0-9]{32}$'){
      $thumbnail=Join-Path $StateRoot ('minecodex/works/'+$id+'.png')
      if(Test-Path -LiteralPath $thumbnail -PathType Leaf){
        # The editor writes 384 x 240. Keep the original pixels in the cache.
        $picture=Read-DynamicManagerBitmap $thumbnail 384
        if($picture){return $picture}
      }
    }
    if($presetKey -cmatch '^(gallery-)?[a-z]{3,15}$'){
      $cover=Join-Path $repo ('engine/minecodex/previews/'+$presetKey+'.png')
      if(![IO.File]::Exists($cover)){$cover=[IO.Path]::ChangeExtension($cover,'jpg')}
      Read-DynamicManagerBitmap $cover 448
    }
  }.GetNewClosure()
  $create={& $callWorker 'create'}.GetNewClosure()
  $copy={
    param($item)
    if($item.Kind -eq 'Theme'){return & $callWorker 'duplicate' $item.Work}
    if(!$item.IsAvailable -or $item.Kind -notin 'Image','Video'){throw '暂时无法使用这个文件。'}
    if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $item.MediaPath}
    & $callWorkerAsync @{kind='create-from-media';path=$item.MediaPath;mediaKind=$item.Kind.ToLowerInvariant();name=$item.Name;sha256=$item.Sha256}
  }.GetNewClosure()
  $rename={param($item,$name) & $callWorker 'rename' $item $name}.GetNewClosure()
  $delete={
    param($item)
    $kind=if($item.error -eq 'validation-failed'){'archive-damaged'}else{'delete'}
    & $callWorker $kind $item
  }.GetNewClosure()
  $adopt={
    param($code,[scriptblock]$onProgress,[scriptblock]$shouldStop)
    if(Test-MineCodexCloudCode $code){& $callWorkerAsync @{kind='adopt';code=[string]$code} $onProgress $shouldStop}
    else{& $callWorker 'adopt' $null $null $code}
  }.GetNewClosure()
  # Every code carries the whole work through the cloud.
  $share={
    param($item,$options,[scriptblock]$onProgress,[scriptblock]$shouldStop)
    & $callWorkerAsync @{kind='share-cloud';id=$item.Id;author=[string]$options.author;key=[string]$options.key} $onProgress $shouldStop
  }.GetNewClosure()
  $shareInfo={param($item) & $callWorker 'share-info' $item}.GetNewClosure()
  $results=@{count=0;last=$null;rendererExitAttempted=$false;resources=[Collections.Generic.List[object]]::new()}
  $open={
    param($id)
    $instance=Join-Path $StateRoot 'editor-runtime'
    $params=@{
      NodeRuntime=$NodeRuntime;StateRoot=$instance;WorkRoot=$StateRoot
      WorkId=$id;ManagerWindow=$window;ManagerResult=@{};Smoke=$Smoke;ReuseEditorFiles=$true;EditorEvidenceDirectory=$EditorEvidenceDirectory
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
      if($Smoke){$results.probeFailure=$null}
      try{$results.last=& $probe @params}
      catch{
        if($Smoke){$results.probeFailure=$_.Exception.Message+" at "+$_.ScriptStackTrace}
        throw
      }
      $results.count++
      if($Smoke){
        $sample=$results.last|ConvertFrom-Json
        if(!$sample.managerHidden){throw 'The ready editor did not hide the manager.'}
        $watch=[Diagnostics.Stopwatch]::StartNew()
        $fiveSecondSample=$null
        do{
          $live=@(foreach($expected in $sample.webViewProcesses){
            $process=Get-Process -Id $expected.pid -ErrorAction SilentlyContinue
            if($process){
              try{if($process.StartTime.ToUniversalTime().Ticks.ToString() -ceq $expected.started){$expected.pid}}
              catch{}
              finally{$process.Dispose()}
            }
          })
          if($live.Count -and $watch.ElapsedMilliseconds -ge 5000 -and $null -eq $fiveSecondSample){
            $fiveSecondSample=@($sample.webViewProcesses|Where-Object {$_.pid -in $live}|ForEach-Object {$_.kind})
          }
          if($live.Count){
            $frame=[Windows.Threading.DispatcherFrame]::new()
            $timer=[Windows.Threading.DispatcherTimer]::new()
            $timer.Interval=[TimeSpan]::FromMilliseconds(100)
            $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure())
            $timer.Start()
            [Windows.Threading.Dispatcher]::PushFrame($frame)
          }
        }while($live.Count -and $watch.ElapsedMilliseconds -lt 15000)
        $results.resources.Add([ordered]@{
          cycle=$results.count
          browserExited=$sample.browserPid -notin $live
          processGroupExited=$sample.webViewProcesses.Count -gt 0 -and !$live.Count
          groupSize=$sample.webViewProcesses.Count
          remainingProcesses=$live.Count
          liveAtFiveSeconds=$fiveSecondSample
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
    if($params.ManagerResult.ApplyWorkId){return $params.ManagerResult}
  }.GetNewClosure()
  $view=Add-MineCodexWorkspaceView $window $list $create $open $rename $delete $adopt $readThumbnail $StateRoot $share $shareInfo $downloadTheme $copy
  $view|Add-Member NoteProperty Editor $results
  $view
}

function Add-MineCodexWorkspaceView {
  param(
    $Window,[scriptblock]$ListWorks,[scriptblock]$CreateWork,[scriptblock]$OpenEditor,
    [scriptblock]$RenameWork,[scriptblock]$DeleteWork,[scriptblock]$AdoptWork,
    [scriptblock]$ReadThumbnail,[string]$ActiveWorkRoot,[scriptblock]$ShareWork,[scriptblock]$ShareInfo,
    [scriptblock]$DownloadTheme,[scriptblock]$CopyWork
  )
  # The manager owns navigation, selection and focus. The editor host supplies
  # operations only, so it never creates a second gallery or a second busy flag.
  $view=[pscustomobject]@{
    ListWorks=$ListWorks; CreateWork=$CreateWork; OpenEditor=$OpenEditor
    RenameWork=$RenameWork; DeleteWork=$DeleteWork; AdoptWork=$AdoptWork
    ReadThumbnail=$ReadThumbnail; ShareWork=$ShareWork; ShareInfo=$ShareInfo
    DownloadTheme=$DownloadTheme; CopyWork=$CopyWork; State=@{lastError=$null}
    Entry=$Window.FindName('CreationsTab'); Panel=$Window.FindName('GalleryHeading')
    List=$Window.FindName('WallpaperList'); Create=$Window.FindName('NewWorkButton')
    Edit=$Window.FindName('EditWorkButton')
  }
  $Window.Resources['MineCodexWorkspace']=$view
  return $view
}

function Get-DynamicPendingRenderingState {
  param([string]$StateRoot,$State)
  # Only probe the verified browser, using trusted local runtime and fixed paths.
  # Never inject, activate a window or treat endpoint availability as playback.
  $node=Get-DreamSkinNodeRuntime
  $arguments=@((Join-Path $StateRoot 'engine/scripts/injector.mjs'),'--verify','--port',"$($State.port)",
    '--browser-id',$State.browserId,'--theme-dir',(Join-Path $StateRoot 'active-theme'),'--timeout-ms','2500','--poll-ms','150')
  if($State.videoPid){$arguments+=@('--video-state',(Join-Path $StateRoot 'video-ready.json'))}
  $probe=Invoke-DreamSkinNative -FilePath $node.Path -ArgumentList $arguments
  $verdict=if($probe.ExitCode -eq 0){'connected'}
    elseif(Test-DreamSkinPendingVerificationOutput -Output $probe.Output){'waiting-visible'}
    elseif(Test-DreamSkinSignInVerificationOutput -Output $probe.Output){'waiting-sign-in'}
    else{'rendering-unverified'}

  try{
    $output=$probe.Output -join "`n"
    $encoding=[Text.UTF8Encoding]::new($false)
    $errorKinds=@('timeout','target-closed','evaluate-failed','other')
    $record=[ordered]@{
      timestamp=[datetime]::UtcNow.ToString('o')
      exitCode=$probe.ExitCode
      verdict=$verdict
      outputStatus='empty'
      outputLines=($probe.Output | Measure-Object).Count
      outputBytes=$encoding.GetByteCount($output)
      targets=@()
    }
    if(-not [string]::IsNullOrWhiteSpace($output)){
      $record.outputStatus='invalid-json'
      try{
        $payload=$output | ConvertFrom-Json -ErrorAction Stop
        $record.outputStatus='parsed'
        $record.targets=@(foreach($target in $payload.targets){
          $result=$target.result
          [ordered]@{
            hasError=[bool]$target.error
            errorKind=$(if($null -ne $target.errorKind){
              if($target.errorKind -is [string] -and $target.errorKind -cin $errorKinds){$target.errorKind}else{'other'}
            })
            verifySamples=$(if(($result.verifySamples -is [int] -or $result.verifySamples -is [long]) -and $result.verifySamples -ge 0){$result.verifySamples})
            verifyElapsedMs=$(if(($result.verifyElapsedMs -is [int] -or $result.verifyElapsedMs -is [long]) -and $result.verifyElapsedMs -ge 0){$result.verifyElapsedMs})
            lastSampleErrorKind=$(if($null -ne $result.lastSampleErrorKind){
              if($result.lastSampleErrorKind -is [string] -and $result.lastSampleErrorKind -cin $errorKinds){$result.lastSampleErrorKind}else{'other'}
            })
            failedChecks=$result.failedChecks
            documentVisibility=$result.documentVisibility
            scope=$result.scope
            viewport=$result.viewport
            video=$result.video
          }
        })
      }catch{}
    }
    # Keep only diagnostic fields. The full result may include visible page text.
    $line=($record | ConvertTo-Json -Depth 6 -Compress -ErrorAction Stop)+[Environment]::NewLine
    $path=Join-Path $StateRoot 'verify-probe.log'
    $checkPath=Get-Command Assert-DreamSkinNoReparseComponents -ErrorAction SilentlyContinue
    if($checkPath){Assert-DreamSkinNoReparseComponents -Path $path}
    if((Test-Path -LiteralPath $path -PathType Leaf -ErrorAction Stop) -and
      ((Get-Item -LiteralPath $path -Force -ErrorAction Stop).Length+$encoding.GetByteCount($line) -gt 256KB)){
      $previous=$path+'.previous'
      if($checkPath){Assert-DreamSkinNoReparseComponents -Path $previous}
      [IO.File]::Copy($path,$previous,$true)
      [IO.File]::WriteAllText($path,$line,$encoding)
    }else{
      [IO.File]::AppendAllText($path,$line,$encoding)
    }
  }catch{}
  return $verdict
}

function Get-DynamicCodexConnection {
  param([string]$StateRoot=(Join-Path $env:LOCALAPPDATA 'CodexDynamicSkin'))
  try {
    $codex=Get-DreamSkinCodexInstall
    $connected=$false
    $version=$codex.Version
    $process=$errorDetail=$null
    $reason='no-session'
    if(Get-Command Read-DreamSkinState -ErrorAction SilentlyContinue){
      try{
        $reason='state-unreadable'
        $state=Read-DreamSkinState -Path (Join-Path $StateRoot 'state.json')
        $reason='no-session'
        if($state -and $state.port){
          $reason='endpoint-unavailable'
          $verified=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $state.port -PreferredInstall $codex
          if($verified){
            $reason='session-changed'
            if($verified.Identity.BrowserId -ceq $state.browserId){
              $connected=$true
              $version=$verified.Codex.Version
              $reason='connected'
              # During a pause no wallpaper is to be shown, so there is nothing to wait for.
              if($state.renderingPending -eq $true -and -not (Test-DreamSkinPaused -StateRoot $StateRoot)){
                $reason='rendering-unverified'
                $reason=Get-DynamicPendingRenderingState -StateRoot $StateRoot -State $state
                $process=@(Get-DreamSkinPortListeners -Port $state.port)[0].OwningProcess
                $fresh=Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $state.port -PreferredInstall $codex
                if(-not $fresh -or $fresh.Identity.BrowserId -cne $state.browserId){$connected=$false
                $reason='session-changed'}
              }
            }
          }
        }
      }catch{$errorDetail=$_.Exception.Message}
    }else{
      $reason='detection-unavailable'
      $errorDetail='连接检测组件不可用，请重新安装壁纸软件。'
    }
    $message='已安装 Codex '+$version+'，点击左下角 Codex 图标即可连接。'
    if($reason -eq 'endpoint-unavailable'){$message='已安装 Codex '+$version+'，与 Codex 的连接已断开，请点击左下角 Codex 图标重新连接。'}
    if($reason -eq 'session-changed'){$message='已安装 Codex '+$version+'，与 Codex 的连接已断开，请点击左下角 Codex 图标重新连接。'}
    if($errorDetail){$message=Get-DynamicUserErrorMessage $errorDetail Open}
    if($connected){$message='连接成功 · Codex '+$version}
    if($reason -eq 'waiting-visible'){$message='Codex 窗口当前未显示。请切换到 Codex，显示后会自动检查壁纸；也可点击左下角 Codex 图标重新检查。'}
    if($reason -eq 'waiting-sign-in'){$message='Codex 停在登录或欢迎页面。完成登录并进入主界面后，壁纸会自动显示。'}
    if($reason -eq 'rendering-unverified'){$message='已连接 Codex，暂时无法确认壁纸已显示。请切换到 Codex，再点击左下角 Codex 图标重新检查。'
    if($errorDetail){$message=Get-DynamicUserErrorMessage $errorDetail Open}}
    [pscustomobject]@{Available=$true
    Connected=$connected
    Version=$version
    Message=$message
    Executable=$codex.Executable
    Error=$errorDetail
    Process=$process
    Reason=$reason}
  }catch{
    [pscustomobject]@{Available=$false
    Connected=$false
    Version=$null
    Message=(Get-DynamicUserErrorMessage $_.Exception Locate)
    Executable=$null
    Error=$_.Exception.Message
    Reason='install-unavailable'}
  }
}

function Start-DynamicManagerStartup {
  $ui=$script:SkinManager
  if($ui.StartupStarted -or $ui.Busy){return}
  # ContentRendered can fire again. Never repeat a cancelled connection prompt.
  $ui.StartupStarted=$true
  $ui.StartupConnectionPending=$true
  # Show the saved collection before host discovery or a restart confirmation.
  Start-DynamicManagerWork LibraryLoad
}

function Start-DynamicCodexConnectionWork {
  $ui=$script:SkinManager
  if($ui.Busy){return}
  if(-not $ui.Connection.Available -and -not $ui.PrepareOnly){
    try { Show-DynamicCodexLocateDialog }
    catch { Show-DynamicManagerFailure $_.Exception Locate }
    return
  }
  if(-not $ui.PrepareOnly -and $ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')){Start-DynamicManagerWork ConnectionProbe Manual
  return}
  if($ui.PrepareOnly -or $ui.Connection.Connected){Start-DynamicManagerWork Refresh
  return}
  Start-DynamicManagerWork Open
}

function Show-DynamicCodexLocateDialog {
  Show-DynamicManagerConfirmation -Title '选择 Codex' -Message '请选择平时用来打开 Codex 的快捷方式。也可选择 Codex 安装文件夹中的 ChatGPT.exe。' -AcceptText '选择文件' -Action {Select-DynamicCodexFile}
}

function Select-DynamicCodexFile {
  $ui=$script:SkinManager
  Add-Type -AssemblyName PresentationFramework
  $dialog=New-Object Microsoft.Win32.OpenFileDialog
  $dialog.Title='选择 Codex'
  $dialog.Filter='Codex 快捷方式或程序|*.lnk;*.exe|快捷方式|*.lnk|程序文件|ChatGPT.exe'
  $dialog.Multiselect=$false
  $dialog.CheckFileExists=$true
  $dialog.DereferenceLinks=$false
  $dialog.InitialDirectory=[Environment]::GetFolderPath('StartMenu')
  $dialogInstruction='请选择平时用来打开 Codex 的快捷方式。也可选择 Codex 安装文件夹中的 ChatGPT.exe。'
  try {
    if(!(Show-DynamicManagerDialog $dialog -FilePicker) -or !(Test-DynamicDialogReady)){return}
    try {
      $install=Resolve-DreamSkinCodexManualSelection -Path $dialog.FileName
      Write-DreamSkinManualCodexSelection -StateRoot $ui.StateRoot -Install $install | Out-Null
      $ui.Connection=[pscustomobject]@{Available=$true
      Connected=$false
      Version=$install.Version
      Message='已定位 Codex，点击左下角 Codex 图标即可连接。'
      Executable=$install.Executable
      Error=$null
      Reason='manual-selection'}
      Update-DynamicManagerConnectionBadge
      Start-DynamicManagerWork Open
    } catch {
      Show-DynamicManagerFailure $_.Exception Locate
    }
  } finally { $dialog=$null }
}

function Connect-DynamicCodex {
  param([Parameter(Mandatory)][string]$StateRoot,[switch]$Automatic)
  # Recheck in the worker: the icon's last result may already be stale.
  $connection=Get-DynamicCodexConnection -StateRoot $StateRoot
  if($connection.Available -and (Test-DreamSkinExternalSourceMissing -StateRoot $StateRoot)){
    Invoke-DynamicEngine -StateRoot $StateRoot
    $connection.Message='找不到正在使用的外部壁纸，已打开 Codex 的原始外观。请重新连接原磁盘，或改用本机图片和视频。'
    return [pscustomobject]@{Connection=$connection
    Cancelled=$false
    Missing=$true
    Error=$null}
  }
  $cancelled=$false
  $failure=$null
  if(-not $connection.Available){$failure=$connection.Message}
  elseif(-not $connection.Connected){
    $deferred=$false
    try{
      if($Automatic){
        $outcome=Invoke-DynamicEngine -StateRoot $StateRoot -ConnectionOnly -AutomaticConnection
        $deferred=($outcome -is [bool] -and !$outcome)
      }else{Invoke-DynamicEngine -StateRoot $StateRoot -ConnectionOnly}
    }
    catch{
      if(Test-DynamicOperationCancelled $_.Exception){$cancelled=$true}
      else{$failure=$_.Exception}
    }
    $connection=Get-DynamicCodexConnection -StateRoot $StateRoot
    if(-not $deferred -and -not $cancelled -and -not $failure -and -not $connection.Connected){$failure=[Exception]::new('应用失败：cdp-endpoint-unavailable')}
  }
  if($failure){$connection.Message=Get-DynamicUserErrorMessage $failure Open}
  [pscustomobject]@{Connection=$connection
  Cancelled=$cancelled
  Error=$failure}
}

function Show-DynamicConnectionWaiting {
  $ui=$script:SkinManager
  $title='暂时无法确认壁纸已显示'
  $text='请先切换到 Codex 查看壁纸，再返回这里点击“重新检查”。'
  if($ui.Connection.Reason -eq 'waiting-visible'){$title='请先显示 Codex 窗口'
  $text='Codex 窗口当前未显示，暂时无法检查壁纸。请切换到 Codex，再返回这里点击“重新检查”。'}
  if($ui.Connection.Reason -eq 'waiting-sign-in'){$title='请先进入 Codex 主界面'
  $text='Codex 停在登录或欢迎页面。请切换到 Codex 登录，并完成欢迎步骤；进入主界面后壁纸会自动显示，不用重新应用。'}
  Show-DynamicManagerConfirmation -Title $title -Message $text -AcceptText '重新检查' -Action {Start-DynamicManagerWork ConnectionProbe Manual}
  $ui.Controls.ConfirmCancelButton.Content='稍后处理'
}

# Use the icon belonging to the already detected installation. No additional
# package discovery, process scan, download or private cache at window startup.
function Set-DynamicConnectionIcon {
  param($Manager)
  $image=$Manager.Controls.CodexIcon
  if(!$image -or $image.Source -or !$Manager.Connection.Available){return}
  try{
    $exe=[string]$Manager.Connection.Executable
    if($exe -notmatch '^[a-z]:[\\/]' -or [IO.Path]::GetExtension($exe) -ine '.exe'){return}
    $icon=Join-Path ([IO.Path]::GetDirectoryName($exe)) 'resources/chatgpt-app-light.ico'
    $file=[IO.FileInfo]::new($icon)
    if(!$file.Exists -or $file.Length -gt 2MB){return}
    $bitmap=Read-DynamicManagerBitmap $file.FullName
    if($bitmap){
      $image.Source=$bitmap
      $Manager.Controls.CodexIconFallback.Visibility='Collapsed'
    }
  }catch{
    # Manual selection and the status badge must still work without the icon.
  }
}

function Update-DynamicManagerConnectionBadge {
  $ui=$script:SkinManager
  if(-not $ui.Controls.ConnectionBadge){return}
  Set-DynamicConnectionIcon $ui
  $ui.Controls.ConnectionBadge.Visibility='Visible'
  $ui.Controls.ConnectionBadgeText.Text=[string][char]0x00d7
  $color='#E25563'
  if($ui.Connection.Connected){$color='#2CC17C'
  $ui.Controls.ConnectionBadgeText.Text=[string][char]0x2713}
  if($ui.Connection.Reason -in @('waiting-visible','waiting-sign-in','rendering-unverified')){$color='#2B4F8E'
  $ui.Controls.ConnectionBadgeText.Text='…'}
  $ui.Controls.ConnectionBadge.Background=[Windows.Media.BrushConverter]::new().ConvertFromString($color)
  if($ui.Controls.ConnectionLabel){
    $ui.Controls.ConnectionLabel.Text="未找到 Codex`n请点击图标"
    $ui.Controls.ConnectionDetail.Text='手动指定 Codex'
    if($ui.Connection.Available){$ui.Controls.ConnectionLabel.Text='已找到 Codex'
    $ui.Controls.ConnectionDetail.Text='连接未建立'}
    if($ui.Connection.Connected){$ui.Controls.ConnectionLabel.Text='连接成功'
    $ui.Controls.ConnectionDetail.Text='Codex '+$ui.Connection.Version}
    if($ui.Connection.Reason -eq 'waiting-visible'){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='等待窗口显示'}
    if($ui.Connection.Reason -eq 'waiting-sign-in'){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='等待进入主界面'}
    if($ui.Connection.Reason -eq 'rendering-unverified'){$ui.Controls.ConnectionLabel.Text='已连接 Codex'
    $ui.Controls.ConnectionDetail.Text='请检查壁纸显示'}
  }
  $action='点击左下角 Codex 图标重新检查'
  if(-not $ui.Connection.Available -and -not $ui.PrepareOnly){$action='点击左下角 Codex 图标选择 Codex 的快捷方式。'}
  if($ui.Connection.Available -and -not $ui.Connection.Connected -and -not $ui.PrepareOnly){$action='点击图标建立连接；需要重启时会先征求确认。'}
  if($ui.Connection.Reason -in @('waiting-visible','rendering-unverified')){$action='请显示 Codex 窗口，然后点击图标复查。'}
  if($ui.Connection.Reason -eq 'waiting-sign-in'){$action='进入主界面后会自动检查；也可点击图标复查。'}
  $ui.Controls.OpenButton.ToolTip=$ui.Connection.Message+"`n"+$action
}

function Set-DynamicConnectionChecking {
  param([bool]$Checking)
  $ui=$script:SkinManager
  if(-not $ui.Controls.ConnectionLoading){return}
  if($Checking){
    $ui.Controls.ConnectionProgress.Value=0
    $ui.Controls.ConnectionLoading.Visibility='Visible'
    $ui.Controls.ConnectionBadge.Visibility='Collapsed'
    $checkingText='正在检测…'
    if($ui.PendingOperation -eq 'Open' -and !$ui.ProbeFeedback){$checkingText='正在连接…'}
    $ui.Controls.OpenButton.ToolTip=$checkingText
    if($ui.Controls.ConnectionLabel){$ui.Controls.ConnectionLabel.Text=$checkingText
    $ui.Controls.ConnectionDetail.Text=''}
  }else{
    $ui.Controls.ConnectionLoading.Visibility='Collapsed'
    Update-DynamicManagerConnectionBadge
  }
}

param([string]$RenderPath,[long]$ManagerHandle)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/localization-windows.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
$message=Get-DreamSkinText -Key RestartPrompt -Language zh
$window=New-DreamSkinRestartDialog $message
Assert ($window.FindName('ConfirmCancelButton').IsDefault) 'Enter must default to keeping current work'
Assert (-not $window.FindName('ConfirmAcceptButton').IsDefault) 'Restart must require deliberate choice'
Assert (-not $window.Tag.Accepted) 'Closing must not grant consent'
foreach($size in @(@(1440,840),@(900,525))){
  $panel=$window.Content
  $panel.Measure([Windows.Size]::new($size[0],$size[1]))
  $panel.Arrange([Windows.Rect]::new(0,0,$panel.DesiredSize.Width,$panel.DesiredSize.Height))
  $panel.UpdateLayout()
  Assert ($panel.ActualHeight -lt $size[1]) 'Dialog must fit the small viewport'
  if($RenderPath){
    $bitmap=New-Object Windows.Media.Imaging.RenderTargetBitmap([int]$panel.ActualWidth,[int]$panel.ActualHeight,96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($panel)
    $encoder=New-Object Windows.Media.Imaging.PngBitmapEncoder
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $stream=[IO.File]::Create($RenderPath);try{$encoder.Save($stream)}finally{$stream.Dispose()}
  }
}
# Exercise the real modal lifecycle off-screen without activating a desktop window.
foreach($purpose in @('Restore','Close')){
  $purposeWindow=New-DreamSkinRestartDialog $message -Purpose $purpose
  try{
    $expected=if($purpose -eq 'Restore'){'恢复并重启'}else{'关闭并恢复'}
    Assert ($purposeWindow.FindName('ConfirmAcceptButton').Content -eq $expected) 'Restore/close action must describe the actual consequence'
    Assert ($purposeWindow.FindName('ConfirmCancelButton').IsDefault) 'Restore must also default to keeping current work'
  }finally{$purposeWindow.Close()}
}
$script:factory=${function:New-DreamSkinRestartDialog}
$script:choice='timeout'
function New-DreamSkinRestartDialog {
  param($Message)
  $w=& $script:factory $Message
  $w.WindowStartupLocation='Manual';$w.Left=-10000;$w.Top=-10000
  $w.ShowActivated=$false
  if($script:FromManager){
    $w.Content.Opacity=0
    $w.Add_Loaded({param($sender,$e)
      $script:ownedState=@{
        Owner=[Windows.Interop.WindowInteropHelper]::new($sender).Owner
        Startup=$sender.WindowStartupLocation;Taskbar=$sender.ShowInTaskbar
        Topmost=$sender.Topmost;Seconds=$sender.Tag.Timer.Interval.TotalSeconds
        Message=$sender.FindName('ConfirmationMessage').Text
      }
    })
  }else{$w.ShowInTaskbar=$false}
  if($script:choice -ne 'timeout'){
    $w.Add_Loaded({param($sender,$e)
      $button=$sender.FindName($script:choice)
      $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
    })
  }
  return $w
}
if($ManagerHandle){
  $script:FromManager=$true
  $script:choice='ConfirmCancelButton'
  $script:ownedState=$null
  Assert (-not (Confirm-DreamSkinRestart $message)) 'An owned cancel must decline'
  Assert ($script:ownedState -and $script:ownedState.Owner.ToInt64() -eq $ManagerHandle) 'The prompt must be owned by CodexPage'
  Assert ($script:ownedState.Startup -eq 'CenterOwner' -and !$script:ownedState.Taskbar -and !$script:ownedState.Topmost) 'The prompt must stay over its owner only'
  Assert ($script:ownedState.Seconds -eq 120 -and $script:ownedState.Message -like '*2 分钟*') 'The manager must explain and bound the wait'
  $script:choice='timeout'
  Assert (-not (Confirm-DreamSkinRestart 'Restart?' -TimeoutSeconds 1)) 'A manager timeout must decline'
  Assert ($script:ownedState.Seconds -eq 1) 'Use an explicit shorter timeout'
  $script:choice='ConfirmAcceptButton'
  Assert (Confirm-DreamSkinRestart 'Restart?') 'An explicit choice in the owned prompt should be honored'
  Assert ($script:ownedState.Message -like '*2 minutes*') 'English wait explanation missing'
  function Get-DreamSkinManagerOwner {throw 'Owner no longer available'}
  $script:ownedState=$null
  Assert (-not (Confirm-DreamSkinRestart $message)) 'A missing owner must not be permission to restart'
  Assert (!$script:ownedState) 'Do not create an orphan when the manager is gone'
  return
}

Assert (-not (Confirm-DreamSkinRestart $message -TimeoutSeconds 1)) 'Timeout must decline'
$script:choice='ConfirmCancelButton'
Assert (-not (Confirm-DreamSkinRestart $message)) 'Cancel must decline'
$script:choice='ConfirmCloseButton'
Assert (-not (Confirm-DreamSkinRestart $message)) 'Close must decline'
$script:choice='ConfirmAcceptButton'
Assert (Confirm-DreamSkinRestart $message) 'Explicit restart must grant consent'
'PASS restart dialog layout, safe default, timeout, cancel, close and explicit consent'

# Run the real parent lookup and WPF ownership across the same process
# boundary as the app. The test owner is off-screen and cannot take focus.
Add-Type -AssemblyName System.Windows.Forms
$params=[Windows.Interop.HwndSourceParameters]::new('CodexPage',1100,720)
$params.WindowStyle=0x90000000          # WS_POPUP | WS_VISIBLE
$params.ExtendedWindowStyle=0x08000080   # WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
$params.SetPosition(-14000,-14000)
$parent=[Windows.Interop.HwndSource]::new($params)
try{
  $arguments=@('-NoProfile','-STA','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',('"'+$PSCommandPath+'"'),'-ManagerHandle',"$($parent.Handle.ToInt64())")
  $child=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru
  $null=$child.Handle
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(!$child.WaitForExit(50)){
    [Windows.Forms.Application]::DoEvents()
    if($clock.Elapsed.TotalSeconds -gt 90){throw 'Owned prompt did not finish within 90 seconds'}
  }
  Assert ($child.ExitCode -eq 0) 'Manager-owned restart dialog failed in its separate process'
}finally{
  $parent.Dispose()
  if($child){$child.Dispose()}
}
'PASS native manager ownership, no topmost, localized timeout, lost owner and explicit choice'

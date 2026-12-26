function Get-DynamicManagerActionState {
  param($Selected,$Status,[bool]$Busy,[bool]$PrepareOnly,[bool]$CodexAvailable=$true)
  $available=$null -ne $Selected -and $Selected.IsAvailable
  [pscustomobject]@{
    Import=(-not $Busy)
    Apply=($available -and -not $Busy -and -not $PrepareOnly -and $CodexAvailable)
    Rename=($available -and -not $Busy)
    Delete=($null -ne $Selected -and -not $Selected.IsCloud -and -not $Busy -and -not $Status.Error -and $Status.CurrentId -ne $Selected.Id)
    Open=(-not $Busy -and -not $PrepareOnly -and $CodexAvailable)
    Restore=(-not $Busy -and -not $PrepareOnly)
  }
}

function Get-DynamicManagerErrorMessage {
  param([System.Exception]$Exception,[string]$Operation='Open')
  return Get-DynamicUserErrorMessage $Exception $Operation
}

function Show-DynamicManagerFailure {
  param($ErrorObject,[string]$Operation='Open')
  $ui=$script:SkinManager
  if($ui.Busy -or $ui.Controls.ConfirmationOverlay.Visibility -eq 'Visible'){
    if(-not $ui.PendingFailures){$ui.PendingFailures=[Collections.Queue]::new()}
    $ui.PendingFailures.Enqueue(@{ErrorObject=$ErrorObject;Operation=$Operation})
    return
  }
  $failure=Get-DynamicUserFailure $ErrorObject $Operation
  if($failure.Cancelled -or $failure.Code -eq 'A18'){Show-DynamicManagerToast $failure.Message Info
  return}
  $details=Write-DynamicMessageDiagnostic $ui.StateRoot $failure
  $action=$null
  $accept='关闭'
  switch($Operation){
    'Open' {$action={Start-DynamicCodexConnectionWork}
    $accept='重新连接'}
    'ConnectionProbe' {$action={Start-DynamicManagerWork ConnectionProbe Manual}
    $accept='重新检查'}
    'Locate' {$action={Select-DynamicCodexFile}
    $accept='重新选择'}
    'LibraryLoad' {$action={Start-DynamicManagerWork LibraryLoad}
    $accept='重新读取'}
    'SaveOpacity' {$action={Save-DynamicManagerOpacity}
    $accept='重试保存'}
    'Check' {$action={Start-DynamicUpdateWork Check -Manual}
    $accept='重新检查'}
    'Download' {$action={Start-DynamicUpdateWork Download}
    $accept='重新下载'}
  }
  if($failure.Code -eq 'A11'){$failure.Title='暂时无法确认壁纸已显示'
  $next=switch($Operation){
    'ConnectionProbe'{'请返回这里点击“重新检查”。'}
    'Resume'{'请关闭这个提示，再点一次“继续显示”。'}
    {$_ -in 'Apply','ApplyWork'}{'请关闭这个提示，再点一次“应用到 Codex”。'}
    default{'请返回这里点击“重新连接”。'}
  }
  $failure.Message='请先切换到 Codex 查看壁纸；若没有显示，'+$next}
  Show-DynamicManagerConfirmation -Title $failure.Title -Message $failure.Message -Action $action -AcceptText $accept -NoticeOnly:($null -eq $action)
  if($action){$ui.Controls.ConfirmCancelButton.Content='稍后处理'}
  $box=$ui.Window.FindName('ProblemDetails')
  $expander=$ui.Window.FindName('ProblemExpander')
  if($box -and $expander){$box.Text=$details
  $expander.Visibility='Visible'}
  if($Operation -notin 'Check','Download','Update'){
    $ui.Controls.StatusText.Text=$failure.Message
    $ui.Controls.StatusText.Visibility='Visible'
  }
}

# The manager itself uses ShowDialog until the editor first hides it, so IsThreadModal
# cannot distinguish a child dialog. Track just the nested WPF and file dialogs.
function Show-DynamicManagerDialog {
  param($Dialog,[switch]$FilePicker)
  $ui=$script:SkinManager
  $previous=$ui.DialogOpen
  $ui.DialogOpen=$true
  try{
    if($FilePicker){return $Dialog.ShowDialog($ui.Window)}
    return $Dialog.ShowDialog()
  }finally{$ui.DialogOpen=$previous}
}

function Test-DynamicDialogReady {
  $ui=$script:SkinManager
  if(!$ui.Busy -and !$ui.UpdateClosing){return $true}
  Show-DynamicManagerToast '正在处理上一项操作，请稍后再试一次。' Info
  return $false
}

function New-DynamicRenameWindow {
  param($Owner,[string]$Name)
  New-DynamicTextDialog $Owner $Name Wallpaper
}

function Test-DynamicMultipleImportCodes {
  param([string]$Text)
  # An offline payload can itself contain what looks like a cloud code.
  $pattern='(?<![0-9A-Za-z])MC[01]\.[A-Za-z0-9_-]+'
  $legacy=$null
  foreach($item in [regex]::Matches($Text,$pattern)){
    if($legacy -and $item.Value -cne $legacy){return $true}
    $legacy=$item.Value
  }
  $multiple=$false
  $cloud=Get-MineCodexCloudCode ($Text -creplace $pattern,' ') ([ref]$multiple)
  return $multiple -or ($legacy -and $cloud)
}

function New-DynamicTextDialog {
  param($Owner,[string]$Text,[ValidateSet('Wallpaper','Work','Code')][string]$Kind)
  $code=$Kind -eq 'Code'
  $dialog=[Windows.Window]::new()
  $dialog.Title=switch($Kind){Wallpaper{'重命名壁纸'} Work{'重命名作品'} Code{'导入 CodexPage 码'}}
  $dialog.Width=496
  $dialog.SizeToContent='Height'
  $dialog.ResizeMode='NoResize'
  $dialog.WindowStartupLocation='CenterOwner'
  $dialog.Background=[Windows.Media.Brushes]::White
  if($Owner){$dialog.Resources=$Owner.Resources
  $dialog.FontFamily=$Owner.FontFamily
  $dialog.Icon=$Owner.Icon
  if($Owner.IsVisible){$dialog.Owner=$Owner}}
  $dialog.FontSize=15
  $dialog.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeSurface')
  $dialog.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $panel=[Windows.Controls.StackPanel]::new()
  $panel.Margin='32'
  $dialog.Content=$panel
  $heading=[Windows.Controls.TextBlock]::new()
  $heading.Text=$dialog.Title
  $heading.FontSize=22
  $heading.FontWeight='SemiBold'
  $heading.Margin='0,0,0,12'
  $label=[Windows.Controls.Label]::new()
  $label.Content=switch($Kind){Wallpaper{'壁纸名称'} Work{'作品名称'} Code{'粘贴朋友发来的码，作品会保存到「我的创作」。'}}
  $label.Padding='0'
  $label.Margin='0,0,0,10'
  $label.Foreground=[Windows.Media.BrushConverter]::new().ConvertFromString('#526B89')
  $field=[Windows.Controls.TextBox]::new()
  $field.Name=if($code){'CodeInput'}else{'RenameInput'}
  $field.MaxLength=switch($Kind){Wallpaper{120} Work{60} Code{65536}}
  if($code){
    $dialog.ShowInTaskbar=$false
    $field.TextWrapping='Wrap'
    $field.VerticalScrollBarVisibility='Auto'
    $field.HorizontalScrollBarVisibility='Disabled'
    $field.Height=112
    [Windows.Automation.AutomationProperties]::SetName($field,'CodexPage 码')
    # Replace the paste data before a single-line TextBox discards everything after the first newline.
    [Windows.DataObject]::AddPastingHandler($field,{
      param($sender,$eventArgs)
      try{
        $text=[string]$eventArgs.DataObject.GetData([Windows.DataFormats]::UnicodeText)
        $value=Get-DynamicImportCode $text
        if(!$value){$value=$text -replace '\r\n|[\r\n]',' '}
        $eventArgs.DataObject=[Windows.DataObject]::new([Windows.DataFormats]::UnicodeText,$value)
      }catch{$eventArgs.CancelCommand()}
    })
  }
  $field.Text=$Text
  $field.Padding='12,10'
  $field.Margin='0,0,0,24'
  $field.BorderBrush=[Windows.Media.BrushConverter]::new().ConvertFromString('#BCCCE0')
  $label.Target=$field
  $row=[Windows.Controls.StackPanel]::new()
  $row.Orientation='Horizontal'
  $row.HorizontalAlignment='Right'
  $cancel=[Windows.Controls.Button]::new()
  $cancel.Content='取消'
  $cancel.IsCancel=$true
  $cancel.MinWidth=104
  $cancel.Height=46
  $cancel.Margin='0,0,12,0'
  $cancel.Background=[Windows.Media.BrushConverter]::new().ConvertFromString('#E9EDF3')
  $label.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'MutedBrush')
  $field.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeField')
  $field.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $field.SetResourceReference([Windows.Controls.Control]::BorderBrushProperty,'ThemeFieldBorder')
  $field.SetResourceReference([Windows.Controls.Primitives.TextBoxBase]::CaretBrushProperty,'ThemeText')
  $cancel.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeSecondary')
  $save=[Windows.Controls.Button]::new()
  $save.Content=if($code){$dialog.Title}else{'保存名称'}
  $save.IsDefault=$true
  $save.MinWidth=132
  $save.Height=46
  if($code){
    $save.Name='ConfirmImportCodeButton'
    $save.Style=$dialog.Resources['CodeTicketButton']
    $save.ToolTip='把这件作品保存到「我的创作」。'
    [Windows.Automation.AutomationProperties]::SetName($save,$dialog.Title)
    [DynamicSkin.CodeTicket]::Attach($save)
    Set-DynamicButtonMotion $save
  }else{$save.Style=$dialog.Resources['PrimaryButton']}
  foreach($button in @($cancel,$save)){$button.FontSize=14
  $button.FontWeight='SemiBold'}
  $save.IsEnabled=-not [string]::IsNullOrWhiteSpace($field.Text)
  $hint=$label.Content
  $field.Add_TextChanged({
    $save.IsEnabled=-not [string]::IsNullOrWhiteSpace($field.Text)
    if($code){$label.Content=$hint}
  }.GetNewClosure())
  $save.Add_Click({
    if($code -and (Test-DynamicMultipleImportCodes $field.Text)){
      $label.Content='有好几个码，请只留下一个。'
      return
    }
    $dialog.DialogResult=$true
  }.GetNewClosure())
  $cancel.Add_Click({$dialog.DialogResult=$false}.GetNewClosure())
  foreach($child in @($heading,$label,$field,$row)){[void]$panel.Children.Add($child)}
  [void]$row.Children.Add($cancel)
  [void]$row.Children.Add($save)
  $dialog.Tag=$field
  $dialog.Add_ContentRendered({$field.SelectAll()
  [void]$field.Focus()}.GetNewClosure())
  return $dialog
}

function Show-DynamicWallpaperRename {
  $ui=$script:SkinManager
  $dialog=New-DynamicRenameWindow -Owner $ui.Window -Name $ui.Selected.Name
  if((Show-DynamicManagerDialog $dialog) -and (Test-DynamicDialogReady)){Start-DynamicManagerWork Rename $ui.Selected.Id $dialog.Tag.Text}
}

function Select-DynamicWallpaperContextTarget {
  param($View)
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or -not $View){return $false}
  $ui.Controls.WallpaperList.SelectedItem=$View
  # A failed draft save may restore the old selection. Never act on that card.
  return ($null -ne $ui.Selected -and $ui.Selected.Id -eq $View.Id)
}

function Set-DynamicManagerAboutVisible {
  param([bool]$Visible)
  $ui=$script:SkinManager
  if($Visible){
    $ui.Controls.SettingsPanel.Visibility='Collapsed'
    $ui.Controls.AboutOverlay.Visibility='Visible'
    $ui.Controls.AboutDoneButton.Focus()|Out-Null
  }else{
    $ui.Controls.AboutOverlay.Visibility='Collapsed'
    $ui.Controls.SettingsButton.Focus()|Out-Null
  }
}

function Open-DynamicManagerAboutLink {
  param([ValidateSet('GitHub','Email')][string]$Target)
  $uri=if($Target -eq 'GitHub'){'https://github.com/JiPaiFan1109/CodexPage'}else{'mailto:jipaifanyyds@gmail.com'}
  try{Start-Process -FilePath $uri -ErrorAction Stop|Out-Null}
  catch{Show-DynamicManagerConfirmation -Title '无法打开默认应用' -Message '请在“关于软件”中复制项目地址或邮箱，再用浏览器或邮件应用打开。' -Action {} -AcceptText '关闭' -NoticeOnly}
}

function Show-DynamicManagerConfirmation {
  param([string]$Title,[string]$Message,[scriptblock]$Action,[scriptblock]$CancelAction,[string]$AcceptText='确认',[switch]$NoticeOnly)
  $ui=$script:SkinManager
  if($ui.Busy){return}
  if($ui.Window -is [Windows.Window] -and $ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible'){
    $ui.ConfirmationPreviousFocus=[Windows.Input.FocusManager]::GetFocusedElement($ui.Window)
  }
  if($ui.Controls.ToastPanel){$ui.Controls.ToastPanel.Visibility='Collapsed'}
  if($ui.ToastTimer){$ui.ToastTimer.Stop()}
  $details=$ui.Window.FindName('ProblemExpander')
  if($details){$details.IsExpanded=$false
  $details.Visibility='Collapsed'
  $ui.Window.FindName('ProblemDetails').Text=''
  $ui.Window.FindName('CopyProblemButton').Content='复制问题信息'}
  $ui.Controls.ConfirmCancelButton.Content='取消'
  $ui.Controls.ConfirmCancelButton.Visibility='Visible'
  $ui.Controls.ConfirmationCancelColumn.Width=[Windows.GridLength]::new(1,[Windows.GridUnitType]::Star)
  $ui.Controls.ConfirmationGapColumn.Width=[Windows.GridLength]::new(12)
  $ui.Controls.ConfirmationMessage.TextAlignment='Left'
  if($NoticeOnly){
    $ui.Controls.ConfirmCancelButton.Visibility='Collapsed'
    $ui.Controls.ConfirmationCancelColumn.Width=[Windows.GridLength]::new(0)
    $ui.Controls.ConfirmationGapColumn.Width=[Windows.GridLength]::new(0)
    $ui.Controls.ConfirmationMessage.TextAlignment='Left'
  }
  $ui.ConfirmationAction=$Action
  $ui.ConfirmationCancel=$CancelAction
  $ui.Controls.ConfirmationTitle.Text=$Title
  $ui.Controls.ConfirmationMessage.Text=$Message
  $ui.Controls.ConfirmAcceptButton.Content=$AcceptText
  $ui.Controls.ConfirmationOverlay.Visibility='Visible'
  $ui.Controls.ConfirmationScroll.ScrollToTop()
  [Windows.Input.KeyboardNavigation]::SetTabNavigation($ui.Controls.ConfirmationOverlay,'Cycle')
  [Windows.Input.KeyboardNavigation]::SetControlTabNavigation($ui.Controls.ConfirmationOverlay,'Cycle')
  [Windows.Input.KeyboardNavigation]::SetDirectionalNavigation($ui.Controls.ConfirmationOverlay,'Cycle')
  if($ui.Window -is [Windows.Window]){
    $focus=$ui.Controls.ConfirmCancelButton
    if($NoticeOnly){$focus=$ui.Controls.ConfirmAcceptButton}
    # A screen reader reads the focused button. Tell it what the question is.
    [Windows.Automation.AutomationProperties]::SetHelpText($focus,$Title+' '+$Message)
    [Windows.Input.FocusManager]::SetFocusedElement($ui.Window,$focus)
  }
}

function Complete-DynamicManagerConfirmation {
  param([bool]$Accepted)
  $ui=$script:SkinManager
  if($ui.Controls.ConfirmationOverlay.Visibility -ne 'Visible'){return}
  $action=$ui.ConfirmationCancel
  if($Accepted){$action=$ui.ConfirmationAction}
  $ui.ConfirmationAction=$null
  $ui.ConfirmationCancel=$null
  $ui.Controls.ConfirmationOverlay.Visibility='Collapsed'
  $previousFocus=$ui.ConfirmationPreviousFocus
  $ui.ConfirmationPreviousFocus=$null
  if($ui.Window -is [Windows.Window]){
    if($previousFocus -and $previousFocus.IsEnabled -and $previousFocus.Visibility -eq 'Visible'){
      [Windows.Input.FocusManager]::SetFocusedElement($ui.Window,$previousFocus)
    }else{[Windows.Input.FocusManager]::SetFocusedElement($ui.Window,$null)}
  }
  if($action){& $action}
  if($ui.PendingHandoff -or $ui.PendingUpdateNotice){Invoke-DynamicManagerPending}
}

# Reads a text aloud without moving the keyboard focus.
function Send-DynamicAnnouncement {
  param($Element)
  $changed=[Windows.Automation.Peers.AutomationEvents]::LiveRegionChanged
  if(![Windows.Automation.Peers.AutomationPeer]::ListenerExists($changed)){return}
  $Element.UpdateLayout()
  [Windows.Automation.Peers.UIElementAutomationPeer]::CreatePeerForElement($Element).RaiseAutomationEvent($changed)
}

function Show-DynamicManagerToast {
  param([string]$Message,[ValidateSet('Success','Error','Info')][string]$Kind='Success')
  $ui=$script:SkinManager
  $color='#2CC17C'
  $glyph=[string][char]0x2713
  if($Kind -eq 'Error'){$color='#F03545'
  $glyph=[string][char]0x00d7}
  if($Kind -eq 'Info'){$color='#657BEF'
  $glyph='i'}
  $ui.Controls.ToastMessage.Text=$Message
  $ui.Controls.ToastIcon.Text=$glyph
  $ui.Controls.ToastIconBorder.Background=[Windows.Media.BrushConverter]::new().ConvertFromString($color)
  $ui.Controls.ToastPanel.Visibility='Visible'
  if(-not $ui.ToastTimer){$ui.ToastTimer=New-Object Windows.Threading.DispatcherTimer
  $ui.ToastTimer.Interval=[timespan]::FromSeconds(5)
  $ui.ToastTimer.Add_Tick({$script:SkinManager.Controls.ToastPanel.Visibility='Collapsed'
  $script:SkinManager.ToastTimer.Stop()})}
  $ui.ToastTimer.Stop()
  if($Kind -ne 'Error'){$ui.ToastTimer.Start()}
  Send-DynamicAnnouncement $ui.Controls.ToastMessage
}

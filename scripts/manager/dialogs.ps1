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
  if($ui.Busy){return}
  $failure=Get-DynamicUserFailure $ErrorObject $Operation
  if($failure.Cancelled -or $failure.Code -eq 'A18'){Show-DynamicManagerToast $failure.Message Info
  return}
  $details=Write-DynamicMessageDiagnostic $ui.StateRoot $failure
  $action=$null
  $accept='关闭'
  switch($Operation){
    'Open' {$action={Start-DynamicCodexConnectionWork}
    $accept='重新连接'}
    'ConnectionProbe' {$action={Start-DynamicManagerWork ConnectionProbe}
    $accept='重新检查'}
    'Locate' {$action={Select-DynamicCodexFile}
    $accept='重新选择'}
    'LibraryLoad' {$action={Start-DynamicManagerWork LibraryLoad}
    $accept='重新读取'}
    'EngineLocate' {$action={Start-DynamicManagerWork EngineLocate}
    $accept='重新查找'}
    'SaveOpacity' {$action={Save-DynamicManagerOpacity}
    $accept='重试保存'}
    'Check' {$action={Start-DynamicUpdateWork Check -Manual}
    $accept='重新检查'}
    'Download' {$action={Start-DynamicUpdateWork Download}
    $accept='重新下载'}
  }
  if($failure.Code -eq 'A11'){$failure.Title='暂时无法确认壁纸已显示'
  $failure.Message='请先切换到 Codex 查看壁纸；若没有显示，请返回这里点击“重新连接”。'}
  Show-DynamicManagerConfirmation -Title $failure.Title -Message $failure.Message -Action $action -AcceptText $accept -NoticeOnly:($null -eq $action)
  if($action){$ui.Controls.ConfirmCancelButton.Content='稍后处理'}
  $box=$ui.Window.FindName('ProblemDetails')
  $expander=$ui.Window.FindName('ProblemExpander')
  if($box -and $expander){$box.Text=$details
  $expander.Visibility='Visible'}
  $ui.Controls.StatusText.Text=$failure.Message
  $ui.Controls.StatusText.Visibility='Visible'
}

function New-DynamicRenameWindow {
  param($Owner,[string]$Name)
  $dialog=[Windows.Window]::new()
  $dialog.Title='重命名壁纸'
  $dialog.Width=496
  $dialog.SizeToContent='Height'
  $dialog.ResizeMode='NoResize'
  $dialog.WindowStartupLocation='CenterOwner'
  $dialog.Background=[Windows.Media.Brushes]::White
  if($Owner){$dialog.Resources=$Owner.Resources
  $dialog.FontFamily=$Owner.FontFamily
  if($Owner.IsVisible){$dialog.Owner=$Owner}}
  $dialog.FontSize=15
  $dialog.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,'ThemeSurface')
  $dialog.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'ThemeText')
  $panel=[Windows.Controls.StackPanel]::new()
  $panel.Margin='32'
  $dialog.Content=$panel
  $heading=[Windows.Controls.TextBlock]::new()
  $heading.Text='重命名壁纸'
  $heading.FontSize=22
  $heading.FontWeight='SemiBold'
  $heading.Margin='0,0,0,12'
  $label=[Windows.Controls.Label]::new()
  $label.Content='壁纸名称'
  $label.Padding='0'
  $label.Margin='0,0,0,10'
  $label.Foreground=[Windows.Media.BrushConverter]::new().ConvertFromString('#526B89')
  $field=[Windows.Controls.TextBox]::new()
  $field.Name='RenameInput'
  $field.Text=$Name
  $field.MaxLength=240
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
  $save.Content='保存名称'
  $save.IsDefault=$true
  $save.MinWidth=132
  $save.Height=46
  $save.Style=$dialog.Resources['PrimaryButton']
  foreach($button in @($cancel,$save)){$button.FontSize=14
  $button.FontWeight='SemiBold'}
  $save.IsEnabled=-not [string]::IsNullOrWhiteSpace($field.Text)
  $field.Add_TextChanged({$save.IsEnabled=-not [string]::IsNullOrWhiteSpace($field.Text)}.GetNewClosure())
  $save.Add_Click({$dialog.DialogResult=$true}.GetNewClosure())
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
  if($dialog.ShowDialog()){Start-DynamicManagerWork Rename $ui.Selected.Id $dialog.Tag.Text}
}

function Select-DynamicWallpaperContextTarget {
  param($View)
  $ui=$script:SkinManager
  if($ui.Busy -or -not $View){return $false}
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
    [Windows.Input.FocusManager]::SetFocusedElement($ui.Window,$focus)
  }
}

function Show-DynamicSteamConversionConfirmation {
  param($Pending,[string]$ImportReport)
  $count=@($Pending.Projects).Count
  $message=('已导入 {0} 张，已有 {1} 张。还有 {2} 张壁纸需要转换后才能导入。转换后会占用额外磁盘空间，原文件保留。' -f $Pending.Imported,$Pending.Existing,$count)
  $title='转换其余壁纸？'
  $accept='转换并导入'
  if($Pending.NeedsDownload){
    $title='下载转换工具并继续？'
    $accept='下载并转换'
    $message+=' 需要联网下载转换工具，下载和解压会占用额外磁盘空间；下载后可重复使用。'
  }
  $message+=' 跳过不会影响已经导入的壁纸。'
  $projects=ConvertTo-Json -InputObject @($Pending.Projects) -Compress
  $cancelReport=$ImportReport+"`n"+('已跳过 {0} 项待转换壁纸，已导入的壁纸保留。' -f $count)
  Show-DynamicManagerConfirmation -Title $title -Message $message -AcceptText $accept -Action {Start-DynamicManagerWork EngineConvert $projects}.GetNewClosure() -CancelAction {Show-DynamicImportResult $cancelReport}.GetNewClosure()
  $script:SkinManager.Controls.ConfirmCancelButton.Content='暂不转换'
}

function Show-DynamicImportResult {
  param([string]$Report)
  Show-DynamicManagerConfirmation -Title '壁纸导入结果' -Message $Report -Action {} -AcceptText '关闭' -NoticeOnly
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
}

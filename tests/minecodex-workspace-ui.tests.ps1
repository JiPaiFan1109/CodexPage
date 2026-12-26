$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
# The modal share dialog is checked on its own below; the menu flow gets a fixed answer.
function Show-MineCodexShareDialog {param($Owner,$Name,$Info) $global:WorkspaceUi.dialogInfo=$Info;@{author='小王';key=''}}
# The real clipboard belongs to the user and may be held by other programs; capture the copied text instead.
function Set-MineCodexClipboardText {
  param([string]$Text)
  if($global:WorkspaceUi.clipboardBusy){throw (New-MineCodexUserError '剪贴板暂时被其他程序占用，CodexPage 码没有复制成功，请再试一次。')}
  $global:WorkspaceUi.copied=$Text
}
$original=${function:New-DynamicSkinManagerWindow}
function New-DynamicSkinManagerWindow {
  $window=& $original
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000
  return $window
}
function Start-DynamicManagerStartup {Import-DynamicWorkCatalog}
function Test-DynamicManagerMotionEnabled {return $true}
$global:WorkspaceUi=@{step=0;errors=[Collections.Generic.List[string]]::new();deleted=@();done=$false}
$root=Join-Path ([IO.Path]::GetTempPath()) ('minecodex-workspace-ui-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
try{
  $init={param($window)
    $p=$global:WorkspaceUi;$p.window=$window
    $rows={foreach($i in 1..3){if($global:WorkspaceUi.deleted -notcontains ([string]$i*32)){[pscustomobject]@{Id=([string]$i)*32;Name="作品 $i";createdAt=1000-$i}}}}
    $delete={param($item) $global:WorkspaceUi.deleted+=$item.Id}
    $share={param($item,$options,$onProgress) $global:WorkspaceUi.shareOptions=$options;if($onProgress){& $onProgress ([pscustomobject]@{stage='upload';done=1048576;total=2097152})};[pscustomobject]@{code='CP-7K2QX9M4ABCDEF';files=2}}
    $shareInfo={param($item) [pscustomobject]@{author='';missingAssets=@();cloud=[pscustomobject]@{available=$true;hasKey=$true;bytes=2097152;files=2}}}
    $p.view=Add-MineCodexWorkspaceView $window $rows {} {} {} $delete {} {} $root $share $shareInfo
    $p.timer=[Windows.Threading.DispatcherTimer]::new();$p.timer.Interval=[timespan]::FromMilliseconds(450)
    $p.timer.Add_Tick({
      $p=$global:WorkspaceUi;$w=$p.window;$v=$p.view
      $check={param($ok,$message) if(!$ok){$global:WorkspaceUi.errors.Add($message)}}
      $c=$w.Resources['ManagerControls']
      $click=[Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent)
      try{
        switch($p.step){
          0 {
            $v.Entry.RaiseEvent($click)
            & $check ($v.Panel.Visibility -eq 'Visible' -and $v.List.Items.Count -eq 3) 'Works did not appear'
            & $check ($c.CreationsLine.Visibility -eq 'Visible' -and $c.ThemesLine.Visibility -eq 'Collapsed') 'Selected tab indicator'
            & $check ($c.DownloadedNavButton.Visibility -eq 'Collapsed' -and $c.FavoriteNavButton.Visibility -eq 'Visible') 'Wrong collection shortcuts'
            & $check ($c.ImportButton.Visibility -eq 'Visible' -and $c.HeaderImportCodeButton.IsVisible -and $c.HeaderImportCodeButton.IsEnabled -and $c.ImportCodeButton.IsEnabled) 'The shared import menu is unavailable in creations'
            & $check ($c.ContextEditButton.IsEnabled -and $c.ContextShareButton.IsEnabled -and $c.ContextCopyButton.IsEnabled) 'Editable work lost its context actions'
          }
          1 {
            & $check ($c.GalleryViewport.IsHitTestVisible -and $v.Panel.IsVisible) 'Navigation left blocked input'
            $v.List.SelectedIndex=0
            $c.DeleteButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
            & $check ($c.ConfirmationOverlay.Visibility -eq 'Visible' -and $c.ConfirmationTitle.Text -eq '删除“作品 1”？') 'Missing delete confirmation'
            & $check ($p.deleted.Count -eq 0) 'Work was deleted before confirmation'
            Complete-DynamicManagerConfirmation $false
            & $check ($p.deleted.Count -eq 0) 'Cancelled delete mutated the library'
            $c.DeleteButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
            Complete-DynamicManagerConfirmation $true
            & $check ($p.deleted -contains ('1'*32) -and $v.List.Items.Count -eq 2) 'Confirmed delete did not reach the work store'
            try{
              $v.List.SelectedIndex=-1
              & $check (!$c.ContextShareButton.IsEnabled -and $c.HeroShareButton.Visibility -eq 'Collapsed') 'Sharing with no selection'
              $v.List.SelectedIndex=0
              $shareItem=$c.ContextShareButton
              & $check ($shareItem.IsEnabled -and $shareItem.Visibility -eq 'Visible') 'Works menu has no sharing command'
              $shareItem.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
              & $check ($p.copied -ceq 'CP-7K2QX9M4ABCDEF') 'CodexPage code was not copied'
              & $check ($c.ToastMessage.Text -ceq 'CodexPage 码已复制。朋友点「导入 CodexPage 码」，粘贴并确认，就能得到这件作品。') 'Share toast should confirm copy without showing a code'
              & $check ($p.dialogInfo.cloud.files -eq 2) 'Share dialog did not receive upload size'
              & $check ($p.shareOptions.author -ceq '小王' -and $null -eq $p.shareOptions.license -and $null -eq $p.shareOptions.cloud) 'Unexpected share options'
              & $check ($w.IsEnabled -and $c.NewWorkButton.IsEnabled) 'Window was left disabled after sharing'
              $p.copied=$null
              $c.HeroShareButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
              & $check ($p.copied -ceq 'CP-7K2QX9M4ABCDEF' -and $c.HeroShareButton.IsEnabled) 'Cover action did not copy through the share workflow'
              $p.clipboardBusy=$true
              $shareItem.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
              & $check ($c.ToastMessage.Text -like '剪贴板暂时被其他程序占用*再试一次。') 'A busy clipboard was not explained'
              $p.clipboardBusy=$false
              # The dialog: only the author credit is chosen; the whole work always goes along and may be changed freely.
              $full=New-MineCodexShareDialog -Owner $w -Name '作品 2' -Author '原作者' -MissingAssets @() -Cloud ([pscustomobject]@{available=$true;hasKey=$true;bytes=5242880;files=2})
              $fullTexts=@($full.Content.Children|Where-Object {$_ -is [Windows.Controls.TextBlock]}|ForEach-Object Text)
              & $check ($full.Title -ceq '分享 CodexPage 码' -and $full.Content.Children[0].Text -ceq $full.Title -and $full.Tag.Author.Text -ceq '原作者' -and $full.Tag.Copy.Content -eq '上传并复制 CodexPage 码' -and $full.Tag.Copy.IsEnabled) 'Share dialog fields are wrong'
              $confirm=$full.Tag.Copy
              & $check ($confirm.Style -eq $w.Resources['ShareTicketButton'] -and $confirm.IsDefault -and $confirm.IsTabStop -and
                $confirm.ToolTip -and [Windows.Automation.AutomationProperties]::GetName($confirm) -ceq $confirm.Content) 'Share ticket inaccessible'
              & $check (@($fullTexts|Where-Object {$_ -like '整个作品连同其中的 2 个图片和视频（共 5.0 MB）*随意修改*'}).Count -eq 1) 'The dialog did not say the whole work goes along'
              & $check ($null -eq $full.Tag.Key -and !($fullTexts -match '只调整|只含设置|开放的参数')) 'The dialog still offers a permission, a settings-only code or a key field'
              $buttons=@($full.Content.Children|ForEach-Object {$_}|Where-Object {$_ -is [Windows.Controls.Border]})
              & $check ($buttons.Count -eq 0) 'A choice segment is still in the dialog'
              # The name is shared as well, so all of it is there to read, on more lines when one is too short.
              $name='某某公司二〇二六年度客户资料汇编初稿'*3;$lines=@(foreach($entry in '作品 2',$name){
                $long=New-MineCodexShareDialog -Owner $w -Name $entry -Author '' -MissingAssets @() -Cloud ([pscustomobject]@{available=$true;hasKey=$true;bytes=0;files=0})
                $long.Content.Measure([Windows.Size]::new(504,2000));$line=@($long.Content.Children|Where-Object {$_ -is [Windows.Controls.TextBlock] -and $_.Text -ceq ('「'+$entry+'」')})[0]
                & $check ($line.TextTrimming -eq 'None' -and $line.TextWrapping -eq 'Wrap') 'The name of a shared work is cut off'
                $line.DesiredSize.Height
              })
              & $check ($lines[1] -gt $lines[0]+10) 'A long name of a shared work does not continue on another line'
              # Missing media files stop the upload and are named.
              $gone=New-MineCodexShareDialog -Owner $w -Name '作品 3' -Author '' -MissingAssets @('照片','视频') -Cloud ([pscustomobject]@{available=$true;hasKey=$true;bytes=0;files=2})
              & $check (!$gone.Tag.Copy.IsEnabled -and @($gone.Content.Children|Where-Object {$_ -is [Windows.Controls.TextBlock] -and $_.Text -like '*照片、视频*重新添加*'}).Count -eq 1) 'Missing media did not stop the upload'
              # Without a usable cloud no code can be made.
              $offline=New-MineCodexShareDialog -Owner $w -Name '作品 4' -Author '' -MissingAssets @() -Cloud ([pscustomobject]@{available=$false;hasKey=$false;bytes=0;files=0})
              & $check (!$offline.Tag.Copy.IsEnabled) 'A code could be made without the cloud'
              # A copy without the shipped key asks for one, in words.
              $cp=(New-MineCodexShareDialog -Owner $w -Name '作品 5' -Author '' -MissingAssets @() -Cloud ([pscustomobject]@{available=$true;hasKey=$false;bytes=0;files=0})).Tag
              $cp.Copy.RaiseEvent($click)
              & $check ($cp.Key.BorderBrush -eq $w.FindResource('ThemeDanger') -and $cp.KeyError.Visibility -eq 'Visible' -and $cp.KeyError.Text -like '请先填写上传钥匙*') 'An empty upload key was not explained in words'
              $cp.Key.Text='short'
              & $check ($cp.KeyError.Visibility -eq 'Collapsed') 'The key message stayed after typing'
              $cp.Copy.RaiseEvent($click)
              & $check ($cp.KeyError.Text -like '这不像上传钥匙*') 'A malformed upload key was not explained'
              & $check ((Test-MineCodexCloudCode ' cp-7k2qx9m4abcdef ') -and !(Test-MineCodexCloudCode 'MC1.abc')) 'Cloud codes were not told apart from offline codes'
            }finally{}
          }
          2 {
            $c.ThemesTab.RaiseEvent($click)
            & $check ($v.Panel.Visibility -eq 'Collapsed' -and $c.GalleryFilterPanel.IsVisible) 'Themes tab did not expose media filters'
          }
          3 {
            & $check ($c.GalleryViewport.IsHitTestVisible -and $c.ThemesLine.IsVisible) 'Theme page stayed blocked'
            & $check ($c.ImportButton.IsVisible -and $c.DownloadedNavButton.IsVisible) 'Download shortcut failed to return'
            $p.done=$true;$p.timer.Stop();$w.Close()
          }
        }
      }catch{$global:WorkspaceUi.errors.Add('Step '+$p.step+': '+$_.Exception.Message);$p.timer.Stop();$w.Close()}
      $p.step++
    })
    $window.Add_ContentRendered({$global:WorkspaceUi.timer.Start()})
  }
  Show-DynamicSkinManager -InstallRoot $repo -StateRoot $root -PrepareOnly -WindowInitializer $init
  if($global:WorkspaceUi.errors.Count){throw ($global:WorkspaceUi.errors -join '; ')}
  if(!$global:WorkspaceUi.done){throw 'Works page scenario did not finish.'}
  'minecodex-workspace-ui: ok'
}finally{Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue}

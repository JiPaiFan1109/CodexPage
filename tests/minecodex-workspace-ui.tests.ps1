# The MineCodex works page inside the real manager: the same sliding page change as the wallpaper
# pages, a nav highlight that follows, a hidden wallpaper import button, the in-window delete
# confirmation instead of a system message box, and CodexPage codes as the only way to share.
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
  if($global:WorkspaceUi.clipboardBusy){throw '剪贴板暂时被其他程序占用，CodexPage 码没有复制成功，请再试一次。'}
  $global:WorkspaceUi.copied=$Text
}
$original=${function:New-DynamicSkinManagerWindow}
function New-DynamicSkinManagerWindow {
  $window=& $original
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000
  return $window
}
function Start-DynamicManagerStartup {}
function Test-DynamicManagerMotionEnabled {return $true}
$global:WorkspaceUi=@{step=0;errors=[Collections.Generic.List[string]]::new();deleted=@();done=$false}
$root=Join-Path ([IO.Path]::GetTempPath()) ('minecodex-workspace-ui-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
try{
  $init={param($window)
    $p=$global:WorkspaceUi;$p.window=$window
    $rows={foreach($i in 1..3){[pscustomobject]@{Id=([string]$i)*32;Name="作品 $i"}}}
    $delete={param($item) $global:WorkspaceUi.deleted+=$item.Id}
    $share={param($item,$options,$onProgress) $global:WorkspaceUi.shareOptions=$options;if($onProgress){& $onProgress ([pscustomobject]@{stage='upload';done=1048576;total=2097152})};[pscustomobject]@{code='CP-7K2QX9M4ABCDEF';files=2}}
    $shareInfo={param($item) [pscustomobject]@{author='';missingAssets=@();cloud=[pscustomobject]@{available=$true;hasKey=$true;bytes=2097152;files=2}}}
    $p.view=Add-MineCodexWorkspaceView $window $rows {} {} {} $delete {} {} $root $share $shareInfo
    $p.timer=[Windows.Threading.DispatcherTimer]::new();$p.timer.Interval=[timespan]::FromMilliseconds(450)
    $p.timer.Add_Tick({
      $p=$global:WorkspaceUi;$w=$p.window;$v=$p.view
      $check={param($ok,$message) if(!$ok){$global:WorkspaceUi.errors.Add($message)}}
      $outgoing=$w.FindName('GalleryOutgoing');$gallery=$w.FindName('GalleryRegion');$thumb=$w.FindName('NavThumbTransform')
      $click=[Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent)
      try{
        # Snapshotting a large desktop can take longer than the first timer tick.
        # Let WPF finish the transition, while keeping a bounded failure for stuck animations.
        if($p.step -in 1,3 -and $outgoing.Visibility -eq 'Visible' -and $p.frames -lt 12){
          $p.frames++
          return
        }
        $p.frames=0
        switch($p.step){
          0 {
            $v.Entry.RaiseEvent($click)
            & $check ($outgoing.Visibility -eq 'Visible' -and $null -ne $outgoing.Source) 'Entering MineCodex did not slide the wallpaper page out'
            & $check ($v.Panel.RenderTransform.HasAnimatedProperties) 'MineCodex page did not slide in'
            & $check ($thumb.HasAnimatedProperties) 'Nav highlight jumped instead of gliding'
            & $check ($w.FindName('ImportButton').Visibility -eq 'Collapsed') 'Wallpaper import stayed visible on the works page'
            & $check ($v.ImportCode.Content -eq '导入 CodexPage 码' -and !$v.ImportCode.ContextMenu) 'Works import is not a single CodexPage code button'
            $headers=@($v.List.ContextMenu.Items|Where-Object {$_ -is [Windows.Controls.MenuItem]}|ForEach-Object Header)
            & $check (($headers -join '|') -ceq '编辑作品|应用到 Codex|重命名|生成 CodexPage 码|删除作品') ('Works menu entries: '+($headers -join '|'))
          }
          1 {
            & $check ($outgoing.Visibility -eq 'Collapsed' -and $null -eq $outgoing.Source) 'Page snapshot was left behind after the slide'
            & $check ($v.Panel.IsHitTestVisible -and $gallery.Visibility -eq 'Collapsed') 'Works page is not interactive after the slide'
            & $check ([Math]::Abs($thumb.Y-160) -lt 0.5) 'Nav highlight did not settle on MineCodex'
            $v.List.SelectedIndex=0
            $item=$v.List.ContextMenu.Items|Where-Object {$_ -is [Windows.Controls.MenuItem] -and $_.Header -eq '删除作品'}
            $item.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
            & $check ($w.FindName('ConfirmationOverlay').Visibility -eq 'Visible' -and $w.FindName('ConfirmationTitle').Text -eq '删除“作品 1”？') 'Delete did not use the in-window confirmation'
            & $check ($p.deleted.Count -eq 0) 'Work was deleted before confirmation'
            Complete-DynamicManagerConfirmation $true
            & $check ($p.deleted -contains ('1'*32)) 'Confirmed delete did not reach the work store'
            # CodexPage codes are generated here in the library and copied for the user.
            try{
              # The header button beside the import button lights up only while a work is selected.
              $v.List.SelectedIndex=-1
              & $check ($v.ShareCode.Visibility -eq 'Visible' -and !$v.ShareCode.IsEnabled) 'Header code button was usable with no work selected'
              $v.List.SelectedIndex=1
              & $check ($v.ShareCode.IsEnabled -and $v.ShareCode.Content -eq '生成 CodexPage 码') 'Header code button did not light up for the selected work'
              $headerButtons=([Windows.Controls.Panel]$v.ImportCode.Parent).Children
              & $check ($headerButtons.IndexOf($v.ShareCode) -eq ($headerButtons.IndexOf($v.ImportCode)-1) -and $headerButtons.IndexOf($v.Create) -eq ($headerButtons.IndexOf($v.ImportCode)+1)) 'Header code button is not beside the import button'
              $v.ShareCode.RaiseEvent($click)
              & $check ($p.copied -ceq 'CP-7K2QX9M4ABCDEF') 'Header button did not copy the CodexPage code'
              $p.copied=$null
              $shareItem=$v.List.ContextMenu.Items|Where-Object {$_ -is [Windows.Controls.MenuItem] -and $_.Header -eq '生成 CodexPage 码'}
              & $check ($shareItem -and $shareItem.Visibility -eq 'Visible') 'Works menu has no CodexPage code entry'
              $shareItem.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
              & $check ($p.copied -ceq 'CP-7K2QX9M4ABCDEF') 'CodexPage code was not copied'
              & $check ($v.Status.Text -like '已复制“作品 2”的 CodexPage 码 CP-7K2QX9M4ABCDEF，连同 2 个图片和视频*完整导入*') ('Code status did not explain what was copied: '+$v.Status.Text)
              & $check ($p.dialogInfo.cloud.files -eq 2) 'Share dialog did not receive the upload size'
              & $check ($p.shareOptions.author -ceq '小王' -and $null -eq $p.shareOptions.license -and $null -eq $p.shareOptions.cloud) 'Share options still carry a permission or a settings-only choice'
              & $check ($v.Window.IsEnabled -ne $false) 'The window stayed disabled after sharing'
              $p.clipboardBusy=$true
              $shareItem.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.MenuItem]::ClickEvent))
              & $check ($v.Status.Text -like '剪贴板暂时被其他程序占用*再试一次。') ('A busy clipboard was not explained: '+$v.Status.Text)
              $p.clipboardBusy=$false
              # The dialog: only the author credit is chosen; the whole work always goes along and may be changed freely.
              $full=New-MineCodexShareDialog -Owner $w -Name '作品 2' -Author '原作者' -MissingAssets @() -Cloud ([pscustomobject]@{available=$true;hasKey=$true;bytes=5242880;files=2})
              $fullTexts=@($full.Content.Children|Where-Object {$_ -is [Windows.Controls.TextBlock]}|ForEach-Object Text)
              & $check ($full.Tag.Author.Text -ceq '原作者' -and $full.Tag.Copy.Content -eq '上传并复制 CodexPage 码' -and $full.Tag.Copy.IsEnabled) 'Share dialog fields are wrong'
              & $check (@($fullTexts|Where-Object {$_ -like '整个作品连同其中的 2 个图片和视频（共 5.0 MB）*随意修改*'}).Count -eq 1) 'The dialog did not say the whole work goes along'
              & $check ($null -eq $full.Tag.Key -and !($fullTexts -match '只调整|只含设置|开放的参数')) 'The dialog still offers a permission, a settings-only code or a key field'
              $buttons=@($full.Content.Children|ForEach-Object {$_}|Where-Object {$_ -is [Windows.Controls.Border]})
              & $check ($buttons.Count -eq 0) 'A choice segment is still in the dialog'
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
            $w.FindName('LocalNavButton').RaiseEvent($click)
            & $check ($outgoing.Visibility -eq 'Visible' -and $gallery.Visibility -eq 'Visible' -and $v.Panel.Visibility -eq 'Collapsed') 'Leaving MineCodex did not slide back to the wallpaper page'
          }
          3 {
            & $check ($outgoing.Visibility -eq 'Collapsed' -and $gallery.IsHitTestVisible) 'Wallpaper page stayed blocked after the slide'
            & $check ([Math]::Abs($thumb.Y) -lt 0.5) 'Nav highlight did not return to the local page'
            & $check ($w.FindName('ImportButton').Visibility -eq 'Visible') 'Wallpaper import did not come back'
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

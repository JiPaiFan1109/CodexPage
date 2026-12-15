function Read-DynamicQualityFile {
  param([string]$StateRoot,[string]$Name)
  if(-not $StateRoot){return}
  $file=Join-Path $StateRoot $Name
  if(-not [IO.File]::Exists($file)){return}
  $info=Get-Item -LiteralPath $file -ErrorAction Stop
  if($info.Length -gt 4096 -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid quality preference'}
  $value=[IO.File]::ReadAllText($file)|ConvertFrom-Json -ErrorAction Stop
  if($value.schema -ne 1 -or $value.revision -isnot [string] -or $value.revision -cnotmatch '^(initial|[a-f0-9]{32})$'){throw 'Invalid quality revision'}
  return $value
}

function Save-DynamicQualityMode {
  param([string]$StateRoot,[ValidateSet('auto','fine','balanced','eco')][string]$Mode)
  . (Join-Path $PSScriptRoot '../../engine/scripts/config-utf8.ps1')
  $path=Join-Path $StateRoot 'animation-quality.json'
  if([IO.File]::Exists($path) -and ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid quality file'}
  $value=@{schema=1;mode=$Mode;revision=[guid]::NewGuid().ToString('N')}
  Write-DreamSkinUtf8FileAtomically -Path $path -Content ($value | ConvertTo-Json -Compress) -ErrorAction Stop
  return $value
}

function Initialize-DynamicAnimationQuality {
  param($Window,[string]$StateRoot)
  $panel=$Window.FindName('SettingsPanel')
  $hint=$Window.FindName('QualityHint')
  $recheck=$Window.FindName('QualityRecheck')
  $undo=$Window.FindName('QualityUndo')
  $choices=@{}
  foreach($name in 'QualityAuto','QualityFine','QualityBalanced','QualityEco'){
    $choice=$Window.FindName($name)
    $choices[$choice.Tag]=$choice
    $choice.IsEnabled=[bool]$StateRoot
  }
  $descriptions=@{
    fine='保留全部特效，动画目标为每秒 30 帧。'
    balanced='背景粒子每秒 20 帧，玩偶和其他动画保持每秒 30 帧。'
    eco='背景粒子和待机玩偶每秒 15 帧，互动时玩偶恢复到每秒 30 帧。'
  }
  $reasons=@{
    sampling='正在检测实际流畅度';stable='动画运行流畅';testing='连续掉帧，正在比较效果'
    recovering='流畅度已恢复，正在尝试更高档位';retained='调整后收益有限，已恢复原档位'
    relief='已根据实测流畅度调整';static='当前作品没有需要调节的动画';reduced='系统已启用减少动态效果'
  }
  $state=@{Mode='fine';Original='fine';Revision='initial';Updating=$false;Failure=''}
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $timer.Interval=[timespan]::FromSeconds(2)
  $refresh={
    if($state.Failure){$hint.Text=$state.Failure;return}
    if($state.Mode -ne 'auto'){$hint.Text=$descriptions[$state.Mode];return}
    $text='推荐 · 启用作品后，根据动画流畅度自动选择档位。'
    try{
      if(Test-Path -LiteralPath (Join-Path $StateRoot 'paused')){
        $text='动态皮肤已暂停，恢复后自动检测。'
      }else{
        $status=Read-DynamicQualityFile $StateRoot 'animation-quality-status.json'
        if($status -and $status.revision -ceq $state.Revision -and
           $status.level -cin @('fine','balanced','eco') -and $reasons.ContainsKey($status.reason)){
          $age=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-[long]$status.at
          if($age -ge 0){
            $prefix=if($age -lt 20000){'当前'}else{'上次检测为'}
            $text=$prefix+$choices[$status.level].Content+' · '+$reasons[$status.reason]+'。'
          }
        }
      }
    }catch{}
    if($hint.Text -cne $text){$hint.Text=$text}
  }.GetNewClosure()
  $render={
    $state.Updating=$true
    try{$choices[$state.Mode].IsChecked=$true}finally{$state.Updating=$false}
    $recheck.IsEnabled=$state.Mode -eq 'auto'
    $undo.IsEnabled=$state.Mode -ne $state.Original
    $timer.Stop()
    if($panel.IsVisible -and $state.Mode -eq 'auto' -and -not $state.Failure){$timer.Start()}
    & $refresh
  }.GetNewClosure()
  $open={
    $state.Mode='fine';$state.Revision='initial';$state.Failure=''
    try{
      $value=Read-DynamicQualityFile $StateRoot 'animation-quality.json'
      if($value){
        if($value.mode -isnot [string] -or $value.mode -cnotin @('auto','fine','balanced','eco')){throw 'Unknown quality mode'}
        $state.Mode=$value.mode;$state.Revision=$value.revision
      }
    }catch{$state.Failure='无法读取画质设置，暂按精美显示。请重新选择。'}
    $state.Original=$state.Mode
    & $render
  }.GetNewClosure()
  $select={
    param($mode)
    if($state.Updating -or -not $StateRoot){return}
    try{
      $saved=Save-DynamicQualityMode $StateRoot $mode
      $state.Mode=$saved.mode;$state.Revision=$saved.revision;$state.Failure=''
    }catch{$state.Failure='画质设置保存失败，已保留之前的选择。请重试。'}
    & $render
    if(-not $state.Failure -and $mode -eq 'auto' -and -not (Test-Path -LiteralPath (Join-Path $StateRoot 'paused'))){
      $hint.Text='已请求检测，启用作品并保持窗口可见即可查看结果。'
    }
  }.GetNewClosure()
  foreach($choice in $choices.Values){
    $choice.Add_Checked({param($sender,$eventArgs) & $select $sender.Tag}.GetNewClosure())
  }
  $recheck.Add_Click({& $select 'auto'}.GetNewClosure())
  $undo.Add_Click({& $select $state.Original}.GetNewClosure())
  $timer.Add_Tick($refresh)
  $panel.Add_IsVisibleChanged({if($panel.IsVisible){& $open}else{$timer.Stop()}}.GetNewClosure())
  $Window.Add_Closed({$timer.Stop();$timer.Remove_Tick($refresh)}.GetNewClosure())
  & $open
}

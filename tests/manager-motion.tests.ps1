$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert($ok,$message){if(-not $ok){throw $message}}
$window=New-DynamicSkinManagerWindow
try{
  $controls=@{}
  foreach($match in [regex]::Matches([IO.File]::ReadAllText((Join-Path $PSScriptRoot '../scripts/skin-manager.xaml')),'x:Name="([^"]+)"')){
    $controls[$match.Groups[1].Value]=$window.FindName($match.Groups[1].Value)
  }
  $script:SkinManager=@{Window=$window;Controls=$controls;PrepareOnly=$true;Connection=@{Available=$false;Connected=$false;Message='fixture'}}
  # Override only the OS preference query; exercise the actual WPF animations.
  function Test-DynamicManagerMotionEnabled {return $script:motionEnabled}
  foreach($enabled in @($true,$false)){
    $script:motionEnabled=$enabled
    Set-DynamicConnectionChecking $true
    Show-DynamicFocusTransition $controls.GalleryViewport
    Set-DynamicManagerProgress 40
    Assert ($controls.ConnectionProgress.Value -eq 40 -and !$controls.ConnectionProgress.IsIndeterminate) 'Connection progress must use completed steps'
    Assert ($controls.GalleryViewport.HasAnimatedProperties -eq $enabled) 'Navigation ignores motion preference'
    Assert ($controls.ConnectionLoading.Visibility -eq 'Visible' -and $controls.ConnectionLabel.Text -match '检测') 'Reduced motion must retain loading feedback'
    Assert ($controls.ConnectionProgressPanel.Visibility -eq 'Visible' -and $controls.ConnectionRing.Visibility -eq 'Collapsed') 'Startup lost its progress icon'
    Set-DynamicConnectionChecking $true -Manual
    Assert ($controls.ConnectionProgressPanel.Visibility -eq 'Collapsed') 'Click-to-connect displays two indicators'
    Assert ($controls.ConnectionRing.Visibility -eq 'Visible' -and $controls.ConnectionDetail.Text -ceq '请稍候') 'The manual connection ring or label is missing'
    Assert ($controls.ConnectionRing.Child.Width -eq 54 -and $controls.ConnectionRing.Child.StrokeThickness -eq 3 -and $controls.ConnectionRing.Child.Stroke.Color.ToString() -ceq '#FF537BEE') 'Wrong reconnect ring'
    Assert ($controls.ConnectionSpinner.HasAnimatedProperties -eq $enabled) 'The connection ring ignored reduced motion'
    Set-DynamicConnectionChecking $false
    Assert (!$controls.ConnectionSpinner.HasAnimatedProperties -and $controls.ConnectionRing.Visibility -eq 'Collapsed') 'A completed ring still covers the Codex icon'
  }
  Set-DynamicConnectionChecking $false
  Assert ($controls.ConnectionLoading.Visibility -eq 'Collapsed' -and !$controls.GalleryViewport.HasAnimatedProperties) 'Finished work retained its loading state'
  'PASS animated and reduced-motion loading states preserve feedback and release animation clocks'
}finally{$window.Close();$script:SkinManager=$null}

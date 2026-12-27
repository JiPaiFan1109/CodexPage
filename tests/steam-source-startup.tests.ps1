$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('steam-startup-'+[guid]::NewGuid().ToString('N'))
try{
  [void][IO.Directory]::CreateDirectory((Join-Path $fixture 'active-theme'))
  $tokens=$null;$errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine/scripts/start-dream-skin.ps1'),[ref]$tokens,[ref]$errors)
  $guard=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq 'Test-DreamSkinExternalSourceMissing -StateRoot $StateRoot'},$true))[0]
  if(-not $guard){throw 'Startup must check external source before starting the engine'}
  $script:opened=0;$script:results=0;$script:deferred=0
  function Get-DreamSkinCodexInstall {return @{Executable='fixture'}}
  function Start-DreamSkinCodex {param($Codex);$script:opened++}
  function Write-DreamSkinStartResult {param($StateRoot,$Token,$Outcome,$Category,$AppearanceRecovery)
    if($AutomaticConnection){
      if($Outcome -ne 'failure' -or $Category -ne 'superseded' -or $AppearanceRecovery -ne 'retained'){throw 'Automatic check must defer without changing the wallpaper'}
      $script:deferred++
      return
    }
    if($Outcome -ne 'success' -or $AppearanceRecovery -ne 'restored'){throw 'Missing source must restore appearance'};$script:results++}
  $StateRoot=$fixture;$ResultToken='a'*32
  foreach($kind in @('Image','Video')){
    @{schemaVersion=1;image='external-image';externalSource=@{kind=$kind;path=(Join-Path $fixture 'deleted-media');size=10;sha256=('a'*64)}}|ConvertTo-Json|Set-Content (Join-Path $fixture 'active-theme/theme.json') -Encoding UTF8
    $before=Test-DreamSkinPaused $fixture
    $AutomaticConnection=$true
    & ([scriptblock]::Create($guard.Extent.Text.Replace('exit 0','return')))
    if((Test-DreamSkinPaused $fixture) -ne $before -or $script:opened -ne $script:results){throw 'An automatic source check opened Codex or changed the user pause'}
    $AutomaticConnection=$false
    & ([scriptblock]::Create($guard.Extent.Text.Replace('exit 0','return')))
    if(-not (Test-DreamSkinPaused $fixture)){throw 'Invalid source did not disable wallpaper restoration'}
  }
  if($script:opened -ne 2 -or $script:results -ne 2 -or $script:deferred -ne 2){throw 'Missing source did not use normal Codex launch'}
  # Saving a setting, a backup or a sync program holds theme.json for a moment. That says
  # nothing about the source, but a file that stays unreadable still opens the original look.
  $theme=Join-Path $fixture 'active-theme/theme.json'
  [IO.File]::WriteAllText($theme,'{"schemaVersion":1,"image":"picture.png"}')
  if(Test-DreamSkinExternalSourceMissing $fixture){throw 'A wallpaper without a source cannot lose it'}
  foreach($content in $null,'{"schemaVersion":1,"ima',''){
    $worker=[PowerShell]::Create();$ready=[Threading.ManualResetEventSlim]::new($false)
    try{
      $null=$worker.AddScript('param($Path,$Content,$Ready) $good=[IO.File]::ReadAllText($Path);if($null -ne $Content){[IO.File]::WriteAllText($Path,$Content);$Ready.Set();[Threading.Thread]::Sleep(200);[IO.File]::WriteAllText($Path,$good)}else{$file=[IO.File]::Open($Path,"Open","ReadWrite","None");try{$Ready.Set();[Threading.Thread]::Sleep(200)}finally{$file.Dispose()}}').AddArgument($theme).AddArgument($content).AddArgument($ready)
      $running=$worker.BeginInvoke()
      if(!$ready.Wait(5000)){throw 'The writer did not start'}
      $missing=Test-DreamSkinExternalSourceMissing $fixture
      $null=$worker.EndInvoke($running)
      if($missing){throw "A theme that is being written was taken for a missing source: [$content]"}
    }finally{$worker.Dispose();$ready.Dispose()}
  }
  [IO.File]::WriteAllText($theme,'{"schemaVersion":1,"ima')
  $clock=[Diagnostics.Stopwatch]::StartNew()
  if(!(Test-DreamSkinExternalSourceMissing $fixture) -or $clock.Elapsed.TotalSeconds -gt 5){throw 'A damaged theme must open the original appearance, and soon'}
  'PASS deleted image/video opens native Codex appearance before engine startup'
}finally{
  if([IO.Path]::GetFullPath($fixture).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase)){Remove-Item -LiteralPath $fixture -Recurse -Force}
}

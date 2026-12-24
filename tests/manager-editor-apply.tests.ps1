$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/manager/work-actions.ps1')
. (Join-Path $repo 'scripts/manager/work.ps1')
. (Join-Path $repo 'scripts/manager/application.ps1')
# Evaluate the packaged worker with stub modules in an isolated directory.
$body=${function:Start-DynamicManagerWork}.Ast.Find({param($n)
  $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$body'
},$true)
$script:job=& ([scriptblock]::Create($body.Right.Extent.Text))
$root=Join-Path ([IO.Path]::GetTempPath()) ('editor-apply-'+[guid]::NewGuid().ToString('N'))
$works=Join-Path $root 'minecodex/works'
$null=[IO.Directory]::CreateDirectory($works)
$id='a'*32;$copy='b'*32
$item=@{Id="work:$id";IsAvailable=$true;Work=@{Id=$id}}
$script:SkinManager=@{Selected=$item;Workspace=@{State=@{};OpenEditor={@{ApplyWorkId=$script:requested}}}
  Controls=@{StatusText=@{};WallpaperList=@{}};StateRoot=$root}
function Test-DynamicManagerDraftSaved {$true}
function Close-DynamicStudioMenus {}
function Show-DynamicManagerProgress {}
function Close-DynamicManagerProgress {}
function Set-DynamicManagerProgress {}
function Update-DynamicManagerButtons {}
function Import-DynamicWorkCatalog {param($SelectedId);$script:focusId=$SelectedId}
function Invoke-DynamicManagerPending {}
function Show-DynamicManagerToast {param($Message,$Kind);$script:notice=$Message}
function Initialize-DynamicMedia {}
function Get-DynamicCodexConnection {@{Available=$script:available;Connected=$script:connected;Message='fixture offline'}}
function Invoke-DynamicWallpaperLock {param($StateRoot,$Action);& $Action}
function Test-DreamSkinPaused {$script:paused}
function Invoke-DynamicEngine {$script:starts++;return !$script:cancel}
function Test-DynamicOperationCancelled {param($exception);$exception -is [OperationCanceledException]}
function Get-DynamicWallpaperItems {}
function Get-DynamicWallpaperStatus {@{Error=$false}}
function Start-DynamicManagerWork {
  param($Operation,$Argument)
  if($script:SkinManager.Busy -or $Operation -ne 'ApplyWork' -or $Argument -cne $copy){throw 'Invalid editor handoff'}
  $script:handoffs++
  $q=[Collections.Concurrent.ConcurrentQueue[string]]::new()
  try{$script:result=& $script:job $root $root $root $Operation $Argument '' $false $q @{Available=$true;Connected=$true}}
  catch{$script:failure=$_.Exception.Message}
}
try{
  foreach($file in 'media.ps1','wallpaper-library.ps1','skin-manager.ps1'){[IO.File]::WriteAllText((Join-Path $root $file),'# fixture')}
  [IO.File]::WriteAllText((Join-Path $works "$copy.json"),'{}')
  foreach($case in 'disconnected','paused','active','unavailable','cancel','back','preview'){
    Set-MineCodexActiveWork $root $id
    $script:requested=if($case -ne 'back'){$copy}
    $script:connected=$case -notin 'disconnected','cancel'
    $script:available=$case -ne 'unavailable'
    $script:paused=$case -eq 'paused'
    $script:cancel=$case -eq 'cancel'
    $script:SkinManager.PrepareOnly=$case -eq 'preview'
    $script:starts=$script:handoffs=0
    $script:result=$script:notice=$script:failure=$script:focusId=$null
    Invoke-DynamicWorkAction Edit $item
    if($case -in 'back','preview'){
      if($script:handoffs -or (Get-MineCodexActiveWorkId $root) -ne $id){throw "Unexpected apply for $case"}
      if($case -eq 'preview' -and !$script:notice){throw 'Preview did not explain why no work was applied'}
      continue
    }
    if($script:handoffs -ne 1 -or $script:focusId -ne "work:$copy"){throw "Manager activation was not requested for $case"}
    if($script:starts -ne [int]($case -in 'disconnected','paused','cancel')){throw "Wrong engine calls for $case ($script:failure)"}
    if($case -eq 'unavailable'){
      if($script:failure -ne 'fixture offline'){throw 'Connection failure was swallowed'}
    }elseif($script:failure){throw $script:failure}
    $expected=if($case -in 'cancel','unavailable'){$id}else{$copy}
    if((Get-MineCodexActiveWorkId $root) -ne $expected){throw "Incorrect applied work after $case"}
    if($case -eq 'cancel'){
      if(!$script:result.Cancelled){throw 'Restart decline must cancel activation'}
      if($script:result.SelectedId -cne "work:$copy"){throw "Cancelled work lost its gallery selection ($($script:result.SelectedId))"}
    }
  }
  $script:SkinManager.PrepareOnly=$false
  Add-Type -AssemblyName WindowsBase
  . (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
  $node=(Get-Command node.exe -CommandType Application|Select-Object -First 1).Source
  $worker=Join-Path $repo 'engine/minecodex/editor-worker.mjs'
  # A linked source can grow after its size was checked when the gallery loaded.
  $path=Join-Path $root 'private-file.mp4'
  $stream=[IO.File]::Create($path)
  try{$stream.Write([Text.Encoding]::ASCII.GetBytes('0000ftyp'),0,8);$stream.SetLength(128MB+1)}finally{$stream.Dispose()}
  $script:SkinManager.Workspace.CopyWork={
    param($selected)
    Invoke-MineCodexWorkerAsync $node $worker $root @{kind='create-from-media';mediaKind='video';path=$selected.MediaPath;sha256=('a'*64)}
  }
  $offline=Join-Path $root 'disk-full.mjs'
  [IO.File]::WriteAllText($offline,'process.stdin.resume();process.stdin.on("end",()=>console.log(JSON.stringify({ok:false,errorCode:"disk-full",error:"private-file"})))')
  $script:SkinManager.Workspace.DownloadTheme={Invoke-MineCodexWorkerAsync $node $offline $root @{kind='theme.install';key='bit'}}
  $script:SkinManager.Controls.WallpaperList.SelectedItem=@{DownloadVisibility='Visible'}
  $issues=@()
  Invoke-DynamicWorkAction Copy @{Id=$id;Kind='Video';MediaPath=$path;Size=1MB;IsAvailable=$true}
  if($script:notice -notmatch '128 MiB' -or $script:notice -match 'private'){$issues+="Oversized wallpaper message: $script:notice"}
  Invoke-DynamicWorkAction Download @{Id=$id;IsCloud=$true;PresetKey='bit'}
  if($script:notice -notmatch '磁盘空间' -or $script:notice -match '网络|private'){$issues+="Theme storage message: $script:notice"}
  # Reasons written for the user reach the user in every transfer. Internal errors never do.
  $answer=Join-Path $root 'answer.mjs'
  $ask={Invoke-MineCodexWorkerAsync $node $answer $root @{kind='adopt'}}
  $workspace=$script:SkinManager.Workspace
  foreach($entry in @{DownloadTheme=$ask;AdoptWork=$ask;ShareWork=$ask;ShareInfo={[pscustomobject]@{}}}.GetEnumerator()){$workspace|Add-Member NoteProperty $entry.Key $entry.Value -Force}
  function Show-MineCodexShareDialog {@{author='';key=''}}
  $sharedItem=@{Id=$id;Name='作品';IsAvailable=$true;Work=@{Id=$id}}
  function Invoke-Transfer($Action){
    $script:notice=$null
    if($Action -eq 'Download'){Invoke-DynamicWorkAction Download @{Id=$id;IsCloud=$true;PresetKey='bit'}}
    elseif($Action -eq 'Adopt'){Invoke-DynamicWorkAction Adopt $null 'CP-7K2QX9M4ABCDEF'}
    else{Invoke-DynamicWorkAction Share $sharedItem}
    return $script:notice
  }
  foreach($reason in '连不上 CodexPage 云端，请检查网络后重试。','上传请求过多，请一分钟后重试。','上传钥匙无效，请向维护者确认。','C:\private\file broke'){
    $intended=$reason -notmatch 'private'
    $reply=(@{ok=$false;error=$reason;userMessage=$intended}|ConvertTo-Json -Compress).Replace('\','\\').Replace("'","\'")
    [IO.File]::WriteAllText($answer,"process.stdin.resume();process.stdin.on('end',()=>console.log('$reply'))")
    foreach($action in 'Download','Adopt','Share'){
      $shown=Invoke-Transfer $action
      if($intended -and $shown -cne $reason){$issues+="$action hid the reason: $shown"}
      if(!$intended -and ($shown -notmatch '未完成' -or $shown -match 'private|broke')){$issues+="$action showed an internal error: $shown"}
    }
  }
  # The real worker marks its own explanations.
  $workspace.AdoptWork={Invoke-MineCodexWorkerAsync $node $worker $root @{kind='adopt';code='nonsense'}}
  $shown=Invoke-Transfer Adopt
  if($shown -cne 'CodexPage 码无效。'){$issues+="Worker reason was not marked: $shown"}
  # So do the two reasons that start in the manager itself.
  [IO.File]::WriteAllText($answer,'process.exit(3)')
  $shown=Invoke-Transfer Download
  if($shown -notmatch '后台进程意外退出'){$issues+="Lost worker: $shown"}
  if($issues.Count){throw ($issues -join ' / ')}
  'PASS editor close delegates once, rechecks connection, resumes paused sessions, rolls back cancellation and preserves preview mode'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'editor-apply-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}

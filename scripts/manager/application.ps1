function Get-MineCodexActiveWorkId {
  param([Parameter(Mandatory=$true)][string]$StateRoot)
  $file=Join-Path $StateRoot 'minecodex/active-work.json'
  try{
    $info=Get-Item -LiteralPath $file -Force -ErrorAction Stop
    if($info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $info.Length -gt 256){return $null}
    $text=[Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($file)) -creplace '\A\uFEFF',''
    # Match active-work.mjs. Windows PowerShell otherwise permits unquoted keys,
    # non-JSON numbers and implicit string/boolean conversions in comparisons.
    $word='"(?:[a-z0-9]|\\u[0-9a-fA-F]{4})+"'
    $number='(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?'
    $space='[ \t\r\n]*'
    $pair="$word$space : $space (?:$word|$number)"
    if($text -cnotmatch "(?x)\A $space \{ $space $pair (?: $space , $space $pair )+ $space \} $space \z"){return $null}
    $value=ConvertFrom-Json -InputObject $text -ErrorAction Stop
    $keys=@($value.PSObject.Properties.Name)
    if($keys.Count -eq 2 -and $keys -ccontains 'v' -and $keys -ccontains 'id' -and
       $value.v -isnot [string] -and [double]$value.v -eq 1 -and
       $value.id -is [string] -and $value.id -cmatch '\A[a-f0-9]{32}\z'){return $value.id}
  }catch{}
  $null
}

function Set-MineCodexActiveWork {
  param([Parameter(Mandatory=$true)][string]$StateRoot,[Parameter(Mandatory=$true)][string]$Id)
  if($Id -cnotmatch '\A[a-f0-9]{32}\z'){throw '作品编号无效。'}
  $directory=Join-Path $StateRoot 'minecodex'
  if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $directory}
  $null=[IO.Directory]::CreateDirectory($directory)
  $file=Join-Path $directory 'active-work.json'
  if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $file}
  $temporary=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
  try{
    [IO.File]::WriteAllText($temporary,('{"v":1,"id":"'+$Id+'"}'),[Text.UTF8Encoding]::new($false))
    if(Test-Path -LiteralPath $file){[IO.File]::Replace($temporary,$file,[NullString]::Value)}
    else{[IO.File]::Move($temporary,$file)}
  }finally{
    if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue}
  }
}

function Get-MineCodexActiveRow {
  param($Rows,[string]$Id)
  # A locked file still represents the selected work. Keep the selection
  # and disable editing until the next successful refresh.
  $Rows | Where-Object {$_.Id -eq $Id -and (!$_.Error -or $_.Error -eq 'io-failed')} | Select-Object -First 1
}

function Clear-MineCodexActiveWork {
  param([Parameter(Mandatory=$true)][string]$StateRoot)
  $file=Join-Path $StateRoot 'minecodex/active-work.json'
  if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $file}
  if(Test-Path -LiteralPath $file -PathType Leaf){[IO.File]::Delete($file)}
}

# Change the selection only after media verification. A declined restart or an
# engine failure must put the previous work back without touching its files.
function Invoke-DynamicSelectionChange {
  param([string]$StateRoot,[string]$WorkId,[scriptblock]$Activate)
  $file=Join-Path $StateRoot 'minecodex/active-work.json'
  $previous=Get-MineCodexActiveWorkId $StateRoot
  if(!$previous -and (Test-Path -LiteralPath $file)){throw '暂时无法确认已应用的作品，请稍后重试。'}
  $changed=$previous -ne $WorkId -and ($previous -or $WorkId)
  if($changed){
    if($WorkId){Set-MineCodexActiveWork $StateRoot $WorkId}
    else{Clear-MineCodexActiveWork $StateRoot}
  }
  $complete=$false
  try{
    $result=& $Activate
    if($result -eq $false){throw [OperationCanceledException]::new('已取消操作，原有外观未改变。')}
    $complete=$true
    $result
  }finally{
    if($changed -and !$complete){
      # Never clobber a newer selection made by another owner.
      $now=Get-MineCodexActiveWorkId $StateRoot
      if(($WorkId -and $now -eq $WorkId) -or (!$WorkId -and !(Test-Path -LiteralPath $file))){
        if($previous){Set-MineCodexActiveWork $StateRoot $previous}else{Clear-MineCodexActiveWork $StateRoot}
      }
    }
  }
}

function Invoke-DynamicWorkActivation {
  param([string]$StateRoot,[string]$Id,[scriptblock]$Activate)
  if($Id -cnotmatch '\A[0-9a-f]{32}\z'){throw '作品编号无效。'}
  $record=Join-Path $StateRoot ('minecodex/works/'+$Id+'.json')
  if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $record}
  if(!(Test-Path -LiteralPath $record -PathType Leaf)){throw '找不到这件作品，请重新打开作品库。'}
  Invoke-DynamicWallpaperLock $StateRoot {
    Invoke-DynamicSelectionChange $StateRoot $Id $Activate
  }
}

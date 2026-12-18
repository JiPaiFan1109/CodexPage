# Execute the workflow's PowerShell gates against an in-process local CLI mock.
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$text=[IO.File]::ReadAllText((Join-Path $repo '.github/workflows/stage-reviewed-release.yml'))
function Read-ReviewedStep([string]$Name){
  $start=$text.IndexOf('      - name: '+$Name,[StringComparison]::Ordinal)
  if($start -lt 0){throw 'Missing step'}
  $start=$text.IndexOf('        run: |',$start)
  $stop=$text.IndexOf("`n      - ",$start)
  if($stop -lt 0){$stop=$text.Length}
  [scriptblock]::Create(($text.Substring($start,$stop-$start) -replace '^ +run: \|',''))
}
$verify=Read-ReviewedStep 'Verify reviewed source and draft'
$stage=Read-ReviewedStep 'Stage all assets without publishing'
$dir=Join-Path ([IO.Path]::GetTempPath()) ('draft-gates-'+[guid]::NewGuid().ToString('N'))
foreach($d in @('scripts','reviewed')){$null=[IO.Directory]::CreateDirectory((Join-Path $dir $d))}
[IO.File]::WriteAllText((Join-Path $dir 'VERSION'),'4.0.4')
[IO.File]::WriteAllText((Join-Path $dir 'scripts/get-release-assets.ps1'),'param($OutputDirectory,$Version) 1..10 | ForEach-Object {"asset$_"}')
foreach($i in 1..10){[IO.File]::WriteAllText((Join-Path $dir "reviewed/asset$i"),"fixture $i")}
$env:GITHUB_REPOSITORY='offline/fixture';$env:RELEASE_TAG='v4.0.4';$env:RUN_ID='7'
$script:commit='a'*40
$script:run=@{workflow_id=11;head_repository=@{full_name=$env:GITHUB_REPOSITORY};name='Windows UX regression review';head_sha=$script:commit;event='push';head_branch='main';conclusion='success'}
$script:draft=@{id=15;draft=$true;tag_name=$env:RELEASE_TAG;target_commitish=$script:commit;assets=@()}
$script:uploads=0
$script:LASTEXITCODE=0
function git {if(($args -join ' ') -ne 'rev-parse HEAD'){throw 'Unexpected local operation'};return $script:commit}
function gh {
  if($args[0] -eq 'api'){
    switch -Wildcard ($args[1]){
      '*/actions/workflows/verify-windows.yml' {return '{"id":11,"path":".github/workflows/verify-windows.yml"}'}
      '*/actions/runs/7' {return ($script:run|ConvertTo-Json -Depth 5)}
      '*/releases?per_page=100' {return (ConvertTo-Json -InputObject @($script:draft) -Depth 5)}
      '*/releases/15' {if($script:close){$script:draft.draft=$false};return ($script:draft|ConvertTo-Json -Depth 5)}
      default {throw 'Unknown API operation'}
    }
  }
  if($args[0] -ne 'release' -or $args[1] -ne 'upload' -or $args -contains '--clobber' -or -not $script:draft.draft){throw 'Unsafe operation'}
  $local=Get-Item -LiteralPath $args[3]
  $script:draft.assets+=@{name=$local.Name;digest='sha256:'+(Get-FileHash -LiteralPath $local.FullName).Hash.ToLowerInvariant();size=$local.Length;state='uploaded'}
  $script:uploads++
}
function Assert-Refusal($Action,$Reason){
  try{& $Action | Out-Null}catch{if($_.Exception.Message -like $Reason){return};throw}
  throw 'Unreviewed draft accepted'
}
Push-Location -LiteralPath $dir
try{
  & $verify
  foreach($change in @(@{workflow_id=12},@{head_repository=@{full_name='other/repo'}},@{event='pull_request'},@{head_sha='b'*40},@{head_branch='feature'},@{conclusion='failure'})){
    $name=@($change.Keys)[0];$old=$script:run[$name]
    $script:run[$name]=$change[$name]
    Assert-Refusal $verify 'Reviewed run does not match*'
    $script:run[$name]=$old
  }
  $script:close=$true
  Assert-Refusal $stage 'Draft changed*'
  if($script:uploads){throw 'Closed draft touched'}
  $script:close=$false;$script:draft.draft=$true
  & $stage
  & $stage
  if($script:uploads -ne 10){throw 'Staging was not idempotent'}
  $script:draft.assets[0].digest='other'
  Assert-Refusal $stage 'Existing draft asset differs'
  'PASS: source identity, success, draft race, resume and mismatch checks, no network'
}finally{Pop-Location}

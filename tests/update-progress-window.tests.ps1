$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/app-update.ps1')
$window=@{Bytes=0L;Seconds=0.0}
foreach($i in 1..20){Assert-DynamicUpdateProgress ($i*256KB) 20MB $window ($i*60)}
if($window.Seconds -ne 1200){throw 'Long active transfer lost its progress budget'}
$blocked=$false
try{Assert-DynamicUpdateProgress (5MB+10) 20MB $window 1321}catch{$blocked=$true}
if(!$blocked){throw 'Trickling download never stopped'}
$blocked=$false
try{Assert-DynamicUpdateProgress (20MB+1) 20MB $window 1322}catch{$blocked=$true}
if(!$blocked){throw 'Size limit missing'}

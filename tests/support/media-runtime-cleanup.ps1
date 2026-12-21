# Used only by the three tests that unpack a pinned FFmpeg build.
function Remove-MediaRuntimeFixture {
  param([Parameter(Mandatory)][string]$Root)
  $path=[IO.Path]::GetFullPath($Root)
  $temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
  if([IO.Path]::GetDirectoryName($path) -ine $temp -or
     [IO.Path]::GetFileName($path) -cnotmatch '^(media-download-test-|media-ffmpeg-|tool-transfer-)[0-9a-f]{32}$'){
    throw 'Refusing to remove an unexpected media fixture path.'
  }
  # A Windows scanner can briefly hold a DLL after a successful test.
  # Release the test directory or surface the error, including permanent locks.
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(Test-Path -LiteralPath $path -ErrorAction Stop){
    try{
      $dir=Get-Item -LiteralPath $path -Force -ErrorAction Stop
      if(!$dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
         (Get-ChildItem -LiteralPath $path -Recurse -Force -Attributes ReparsePoint -ErrorAction Stop)){
        throw 'Unexpected link or file in the media fixture path.'
      }
      Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction Stop
      return
    }catch{
      $code=$_.Exception.GetBaseException().HResult -band 0xffff
      if($code -notin 5,32,33,145 -or $clock.Elapsed.TotalSeconds -ge 10){throw}
      Start-Sleep -Milliseconds 250
    }
  }
}

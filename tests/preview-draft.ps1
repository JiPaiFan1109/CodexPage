param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
# Exercise the actual gallery, including resizing and paging in this draft.
if($PreviewDirectory){[void][IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($PreviewDirectory))}
& (Join-Path $PSScriptRoot 'gallery-pagination.tests.ps1') -PreviewDirectory $PreviewDirectory

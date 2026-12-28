# Run from a trusted source checkout. Close the app before repairing dependencies.
[CmdletBinding()]
param(
    [string]$ArchiveCache = (Join-Path $PSScriptRoot '.cache'),
    [string]$Models = (Join-Path $PSScriptRoot 'ClipSenseAI'),
    [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ai = Join-Path $PSScriptRoot 'ClipSenseAI'
$sources = Get-Content -LiteralPath (Join-Path $ai 'sources.json') -Raw | ConvertFrom-Json
$hashes = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'checksums.json') -Raw | ConvertFrom-Json
if ($hashes.PSObject.Properties.Name.Count -ne 8) { throw 'Expected eight pinned dependencies.' }
function Test-Dependency([string]$Path,[string]$Expected) {
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Expected
}
foreach ($name in $hashes.PSObject.Properties.Name) {
    $url = [string]$sources.$name
    $digest = [string]$hashes.$name
    if ($name -notmatch '^[a-z0-9_-][a-z0-9._-]*\.(zip|gguf|bin)$' -or $url -notmatch '^https://(huggingface\.co|github\.com)/' -or $digest -notmatch '^[0-9a-f]{64}$') { throw "Invalid dependency $name" }
    $archive = $name.EndsWith('.zip')
    $base = if ($archive) { $ArchiveCache } else { $Models }
    $path = Join-Path $base $name
    if (!(Test-Path -LiteralPath $path)) {
        if ($VerifyOnly) { throw "Missing $name" }
        New-Item -ItemType Directory -Force -Path $base | Out-Null
        $partial = "$path.part"
        Write-Host "Downloading $name"
        & curl.exe --fail --location --proto '=https' --proto-redir '=https' --retry 3 --continue-at - --output $partial $url
        if ($LASTEXITCODE) { throw "Download interrupted for $name. Run this script again to resume." }
        if (!(Test-Dependency $partial $digest)) { throw "SHA-256 mismatch for $partial. Discard the incomplete file and check its source." }
        Move-Item -LiteralPath $partial -Destination $path
    } elseif (!(Test-Dependency $path $digest)) { throw "Unexpected SHA-256 for $path. Check the existing file before replacing it." }
    Write-Host "Verified $name"
    if (!$archive) {
        $dest = Join-Path $ai $name
        if (!$VerifyOnly -and [IO.Path]::GetFullPath($path) -ne [IO.Path]::GetFullPath($dest)) {
            if (!(Test-Path -LiteralPath $dest)) { Copy-Item -LiteralPath $path -Destination $dest }
            if (!(Test-Dependency $dest $digest)) { throw "Verify existing model $dest" }
        }
        continue
    }
    $speech = $name.StartsWith('whisper-')
    $folder = if ($speech) { 'speech' } else { 'vision' }
    $target = Join-Path $ai $folder
    $required = if ($speech) { 'whisper-cli.exe' } elseif ($name.StartsWith('cudart-')) { 'cudart64_12.dll' } else { 'llama-server.exe' }
    $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $path).Path)
    try {
        if ($required -notin $zip.Entries.Name) { throw "Missing $required in $name" }
        if ($VerifyOnly) { continue }
        New-Item -ItemType Directory -Force -Path $target | Out-Null
        foreach ($entry in $zip.Entries) {
            $file = $entry.Name
            if ($file -notmatch '^(?:[a-z0-9._-]+\.dll|LICENSE-LLVM-OpenMP|whisper-cli\.exe|llama-server\.exe)$') { continue }
            $out = Join-Path $target $file
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$out,$true)
        }
    } finally { $zip.Dispose() }
}
if (!$VerifyOnly) { Write-Host 'AI files installed. Run Standalone\build.ps1 next.' }

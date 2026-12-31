[CmdletBinding()]
param(
    [ValidatePattern('^[a-zA-Z0-9_-]+$')]
    [string]$OutputDirectory = 'dist',
    [ValidatePattern('^[0-9A-Fa-f]{40}$')]
    [string]$RequireSignerThumbprint
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$output = Join-Path $root $OutputDirectory
$work = Join-Path $output ('.pack-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'stage'
$extracted = Join-Path $work 'extracted'
$pendingZip = Join-Path $work 'candidate.zip'
$helper = Join-Path $PSScriptRoot 'pack-support.mjs'
$node = (Get-Command node -CommandType Application).Source

if (Test-Path -LiteralPath $output) {
    $outputInfo = Get-Item -LiteralPath $output -Force
    if (!$outputInfo.PSIsContainer -or ($outputInfo.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'OutputDirectory must be a regular directory under the package root.'
    }
}
[IO.Directory]::CreateDirectory($output) | Out-Null
[IO.Directory]::CreateDirectory($work) | Out-Null

try {
    $result = & $node --disable-warning=ExperimentalWarning --experimental-vm-modules $helper stage $root $stage
    if ($LASTEXITCODE -ne 0) { throw 'Package staging failed.' }
    $package = $result | ConvertFrom-Json

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    # ZIP stores local wall-clock timestamps. Use a fixed DOS-representable date
    # and stable entry order so input mtimes and staging paths do not affect bytes.
    $stamp = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
    $archive = [IO.Compression.ZipFile]::Open($pendingZip, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $package.files) {
            $entry = $archive.CreateEntry($file, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $stamp
            $source = [IO.File]::OpenRead((Join-Path $stage $file))
            try {
                $target = $entry.Open()
                try { $source.CopyTo($target) } finally { $target.Dispose() }
            } finally { $source.Dispose() }
        }
    } finally { $archive.Dispose() }

    $archive = [IO.Compression.ZipFile]::OpenRead($pendingZip)
    try {
        if ($archive.Entries.Count -ne $package.files.Count) { throw 'Unexpected ZIP entry count.' }
        for ($i = 0; $i -lt $archive.Entries.Count; $i++) {
            if ($archive.Entries[$i].FullName -cne $package.files[$i]) { throw 'Unexpected ZIP entry path or order.' }
        }
    } finally { $archive.Dispose() }

    [IO.Compression.ZipFile]::ExtractToDirectory($pendingZip, $extracted)
    $count = & $node --disable-warning=ExperimentalWarning --experimental-vm-modules $helper verify $stage $extracted
    if ($LASTEXITCODE -ne 0) { throw 'Extracted package validation failed.' }
    if ($RequireSignerThumbprint) {
        & (Join-Path $PSScriptRoot 'verify-helper-signature.ps1') -Path (Join-Path $extracted 'bin\dsh-notifier-host.exe') -SignerThumbprint $RequireSignerThumbprint
    }

    $hash = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($pendingZip))).Replace('-','')
    $zip = Join-Path $output ("{0}-{1}.zip" -f $package.name, $package.version)
    if (Test-Path -LiteralPath $zip) {
        $existing = Get-Item -LiteralPath $zip -Force
        if ($existing.PSIsContainer -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'ZIP destination must be a regular file.'
        }
        [IO.File]::Replace($pendingZip, $zip, [NullString]::Value)
    } else {
        [IO.File]::Move($pendingZip, $zip)
    }
    Write-Output ("Packed and verified {0} files in {1} (SHA-256 {2})" -f $count, $zip, $hash)
} finally {
    # This path was constructed from the exact output directory and fresh GUID,
    # verified by its absolute parent before removing our temporary tree.
    if ((Split-Path -Parent $work) -eq $output -and (Test-Path -LiteralPath $work)) {
        Remove-Item -LiteralPath $work -Recurse -Force
    }
}

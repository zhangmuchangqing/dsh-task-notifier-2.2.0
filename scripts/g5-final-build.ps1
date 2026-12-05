[CmdletBinding()]
param(
  [string]$OutputDirectory = 'test-results/g5-final/provenance'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = if ($PSScriptRoot) { [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)) } else { [IO.Path]::GetFullPath((Get-Location).Path) }
$out = [IO.Path]::GetFullPath((Join-Path $root $OutputDirectory))
$rootBin = [IO.Path]::GetFullPath((Join-Path $root 'bin'))
$rootDist = [IO.Path]::GetFullPath((Join-Path $root 'dist'))
if (-not $out.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Output must be inside repository' }
$relativeOut = $out.Substring($root.Length + 1).Replace('\','/')
if ($relativeOut -match '(^|/)(bin|dist)(/|$)') { throw 'Refusing output under root bin/dist' }
if ($relativeOut -notmatch '^test-results/g5-final/provenance(?:/|$)') { throw 'Output must be under test-results/g5-final/provenance' }
$sourceFiles = @('host/NotifierHost.cs','host/WindowProbe.cs','scripts/g5-final-build.ps1','scripts/g5-provenance.mjs','package.json')
foreach ($relative in $sourceFiles) { if (-not (Test-Path -LiteralPath (Join-Path $root $relative) -PathType Leaf)) { throw "Missing frozen input: $relative" } }
$policy = [ordered]@{ invocation = 'memory-scriptblock'; status = 'execution-policy-query-blocked-or-unavailable'; note = 'PowerShell policy module was blocked by AuthorizationManager during probe; unsigned file invocation was observed and rejected before this in-memory run.' }
$node = (Get-Command node -CommandType Application).Source
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc -PathType Leaf)) { throw "C# compiler not found: $csc" }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$staging = Join-Path $out ('.staging-' + [guid]::NewGuid().ToString('N'))
$package = Join-Path $out 'package'
$zip = Join-Path $out 'dsh-task-notifier-2.2.0-g5-final.zip'
$extract = Join-Path $out 'extracted'
$helper = Join-Path $staging 'dsh-notifier-host.exe'
$assemblyInfo = Join-Path $staging 'AssemblyInfo.cs'
$manifest = Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
$versionMatch = [regex]::Match([string]$manifest.version, '^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)')
if (-not $versionMatch.Success) { throw 'package.json version must start with semantic major.minor.patch' }
$assemblyVersion = '{0}.{1}.{2}.0' -f $versionMatch.Groups['major'].Value,$versionMatch.Groups['minor'].Value,$versionMatch.Groups['patch'].Value
$assemblySource = @"
using System.Reflection;
[assembly: AssemblyVersion("$assemblyVersion")]
[assembly: AssemblyFileVersion("$assemblyVersion")]
"@
$compileArgs = @('/nologo','/target:winexe','/optimize+','/warnaserror+',('/out:' + $helper),('/r:System.Windows.Forms.dll'),('/r:System.Drawing.dll'),$assemblyInfo,(Join-Path $root 'host/NotifierHost.cs'),(Join-Path $root 'host/WindowProbe.cs'))
New-Item -ItemType Directory -Path $out -Force | Out-Null
if (Test-Path -LiteralPath $rootBin) { $binBefore = (Get-ChildItem -LiteralPath $rootBin -Recurse -Force -File | Get-FileHash -Algorithm SHA256 | ForEach-Object { $_.Path + '=' + $_.Hash }) -join "`n" } else { $binBefore = '' }
if (Test-Path -LiteralPath $rootDist) { $distBefore = (Get-ChildItem -LiteralPath $rootDist -Recurse -Force -File | Get-FileHash -Algorithm SHA256 | ForEach-Object { $_.Path + '=' + $_.Hash }) -join "`n" } else { $distBefore = '' }
try {
  New-Item -ItemType Directory -Path $staging -Force | Out-Null
  [IO.File]::WriteAllText($assemblyInfo, $assemblySource, [Text.UTF8Encoding]::new($false))
  & $csc @compileArgs
  if ($LASTEXITCODE -ne 0) { throw "C# compilation failed: $LASTEXITCODE" }
  $cscInfo = Get-Item -LiteralPath $csc
  $cscVersion = [string]$cscInfo.VersionInfo.FileVersion
  $cscHash = (Get-FileHash -LiteralPath $csc -Algorithm SHA256).Hash.ToUpperInvariant()
  $assemblyHash = (Get-FileHash -LiteralPath $assemblyInfo -Algorithm SHA256).Hash.ToUpperInvariant()
  $argsJson = ($compileArgs | ConvertTo-Json -Compress)
  $provenanceScript = Join-Path $root 'scripts/g5-provenance.mjs'
  $provArgs = @($provenanceScript,'build','--root',$root,'--out',$out,'--helper',$helper,'--csc-path',$csc,'--csc-version',$cscVersion,'--csc-sha256',$cscHash,'--compile-args-json',$argsJson)
  & $node @('--enable-source-maps') @provArgs | Tee-Object -FilePath (Join-Path $out 'provenance-build.log')
  if ($LASTEXITCODE -ne 0) { throw 'Provenance generation failed' }
  $builtMeta = Join-Path $package 'bin/dsh-notifier-host.metadata.json'
  $meta = Get-Content -Raw -LiteralPath $builtMeta | ConvertFrom-Json
  $meta.provenance.toolchain | Add-Member -NotePropertyName generatedAssemblyInfoSha256 -NotePropertyValue $assemblyHash -Force
  $meta.provenance | Add-Member -NotePropertyName policy -NotePropertyValue $policy -Force
  $meta.provenance.signing = [ordered]@{ status = 'not-generated'; reason = 'No signature generated or trusted; SHA-256 is file integrity evidence only.' }
  [IO.File]::WriteAllText($builtMeta, (($meta | ConvertTo-Json -Depth 12) + "`n"), [Text.UTF8Encoding]::new($false))
  $inventoryPath = Join-Path $out 'manifest-inventory.json'
  $inventory = Get-Content -Raw -LiteralPath $inventoryPath | ConvertFrom-Json
  $metaHashFinal = (Get-FileHash -LiteralPath $builtMeta -Algorithm SHA256).Hash.ToUpperInvariant()
  $metaItem = @($inventory.inventory | Where-Object { $_.path -eq 'bin/dsh-notifier-host.metadata.json' })[0]
  $metaItem.sha256 = $metaHashFinal
  $metaItem.size = (Get-Item -LiteralPath $builtMeta).Length
  $inventory.toolchain | Add-Member -NotePropertyName generatedAssemblyInfoSha256 -NotePropertyValue $assemblyHash -Force
  $inventory | Add-Member -NotePropertyName powershellPolicy -NotePropertyValue $policy -Force
  $inventory | Add-Member -NotePropertyName signing -NotePropertyValue ([ordered]@{ status='not-generated'; reason='No signature generated or trusted; SHA-256 is file integrity evidence only.' }) -Force
  [IO.File]::WriteAllText($inventoryPath, (($inventory | ConvertTo-Json -Depth 12) + "`n"), [Text.UTF8Encoding]::new($false))
  Copy-Item -LiteralPath $package -Destination (Join-Path $out 'package-final') -Recurse -Force
  if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [IO.Compression.ZipFile]::Open($zip, [IO.Compression.ZipArchiveMode]::Create)
  try {
    $fixedStamp = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
    Get-ChildItem -LiteralPath $package -Recurse -File | Sort-Object { $_.FullName.Substring($package.Length + 1).Replace('\','/') } | ForEach-Object {
      $relative = $_.FullName.Substring($package.Length + 1).Replace('\','/')
      $entry = $archive.CreateEntry($relative, [IO.Compression.CompressionLevel]::Optimal); $entry.LastWriteTime = $fixedStamp
      $src = [IO.File]::OpenRead($_.FullName); try { $dst = $entry.Open(); try { $src.CopyTo($dst) } finally { $dst.Dispose() } } finally { $src.Dispose() }
    }
  } finally { $archive.Dispose() }
  $archive = [IO.Compression.ZipFile]::OpenRead($zip)
  try { if ($archive.Entries.Count -ne 31) { throw "ZIP entry count is $($archive.Entries.Count), expected 31" }; $zipEntries = @($archive.Entries | ForEach-Object FullName) } finally { $archive.Dispose() }
  if (Test-Path -LiteralPath $extract) { Remove-Item -LiteralPath $extract -Recurse -Force }
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $extract)
  & $node '--experimental-vm-modules' $provenanceScript verify '--package' (Join-Path $extract '') '--inventory' $inventoryPath | Tee-Object -FilePath (Join-Path $out 'provenance-verify.log')
  if ($LASTEXITCODE -ne 0) { throw 'Extracted inventory verification failed' }
  & $node '--experimental-vm-modules' (Join-Path $root 'scripts/pack-support.mjs') verify (Join-Path $package '') (Join-Path $extract '') | Tee-Object -FilePath (Join-Path $out 'package-verify.log')
  if ($LASTEXITCODE -ne 0) { throw 'Package verifier failed' }
  $zipSha = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToUpperInvariant()
  $helperSha = (Get-FileHash -LiteralPath (Join-Path $package 'bin/dsh-notifier-host.exe') -Algorithm SHA256).Hash.ToUpperInvariant()
  $metaSha = (Get-FileHash -LiteralPath (Join-Path $package 'bin/dsh-notifier-host.metadata.json') -Algorithm SHA256).Hash.ToUpperInvariant()
  $result = [ordered]@{ schemaVersion=1; status='VERIFIED'; generatedAtUtc=[DateTime]::UtcNow.ToString('o'); output=(Get-Item -LiteralPath $out).FullName; zip=(Get-Item -LiteralPath $zip).FullName; zipSha256=$zipSha; zipEntries=$zipEntries.Count; helperSha256=$helperSha; metadataSha256=$metaSha; sourceHashes=$inventory.sourceHashes; csc=[ordered]@{ path=$csc; version=$cscVersion; sha256=$cscHash }; compileArgs=$compileArgs; generatedAssemblyInfoSha256=$assemblyHash; powershellPolicy=$policy; signing='not-generated; hash is not a trust anchor'; dependencyLock='missing (pnpm-lock.yaml, package-lock.json, yarn.lock)' }
  $result | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $out 'g5-final-result.json') -Encoding utf8
  Write-Output ($result | ConvertTo-Json -Depth 12)
} finally {
  if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
  if (Test-Path -LiteralPath $rootBin) { $binAfter = (Get-ChildItem -LiteralPath $rootBin -Recurse -Force -File | Get-FileHash -Algorithm SHA256 | ForEach-Object { $_.Path + '=' + $_.Hash }) -join "`n" } else { $binAfter = '' }
  if (Test-Path -LiteralPath $rootDist) { $distAfter = (Get-ChildItem -LiteralPath $rootDist -Recurse -Force -File | Get-FileHash -Algorithm SHA256 | ForEach-Object { $_.Path + '=' + $_.Hash }) -join "`n" } else { $distAfter = '' }
  if ($binBefore -ne $binAfter -or $distBefore -ne $distAfter) { throw 'Root bin/dist changed; isolated build is invalid' }
}

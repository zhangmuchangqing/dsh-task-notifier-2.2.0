param(
    [string]$OutputName = 'dsh-notifier-host.exe',
    [ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$SignerThumbprint,
    [ValidatePattern('^https?://[^\s]+$')][string]$TimestampUrl,
    [string]$SignToolPath
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root 'package.json'
$hostSource = Join-Path $root 'host\NotifierHost.cs'
$probeSource = Join-Path $root 'host\WindowProbe.cs'
$pipeSource = Join-Path $root 'host\PipeControl.cs'
$signRequested = $PSBoundParameters.ContainsKey('SignerThumbprint') -or $PSBoundParameters.ContainsKey('TimestampUrl') -or $PSBoundParameters.ContainsKey('SignToolPath')
if ($signRequested) {
    if (-not $SignerThumbprint -or -not $TimestampUrl) { throw 'Signing requires both SignerThumbprint and TimestampUrl.' }
    $signTool = if ($SignToolPath) { (Get-Item -LiteralPath $SignToolPath).FullName } else { (Get-Command signtool.exe -CommandType Application -ErrorAction Stop).Source }
}
$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
if ($OutputName -notmatch '^[a-zA-Z0-9_.-]+\.exe$') { throw 'OutputName must be an exe basename' }
$versionMatch = [regex]::Match([string]$manifest.version, '^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)(?:[-+].*)?$')
if (-not $versionMatch.Success) { throw 'package.json version must start with semantic major.minor.patch' }
$pluginVersion = [string]$manifest.version
$assemblyVersion = '{0}.{1}.{2}.0' -f $versionMatch.Groups['major'].Value, $versionMatch.Groups['minor'].Value, $versionMatch.Groups['patch'].Value
$protocolMatches = [regex]::Matches((Get-Content -Raw -LiteralPath $hostSource), 'internal\s+const\s+int\s+ProtocolVersion\s*=\s*(\d+)\s*;')
if ($protocolMatches.Count -ne 1) { throw 'Expected exactly one Native Host ProtocolVersion constant' }
$protocolVersion = [int]$protocolMatches[0].Groups[1].Value
if ($protocolVersion -lt 1 -or $protocolVersion -gt 1000) { throw 'Native Host protocol version is outside the supported numeric range' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw 'C# compiler not found' }
$buildRoot = Join-Path $env:TEMP ('dsh-notifier-build-' + [guid]::NewGuid().ToString('N'))
$buildPrefix = Join-Path $env:TEMP 'dsh-notifier-build-'
if (-not $buildRoot.StartsWith($buildPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe build staging path' }
New-Item -ItemType Directory -Path $buildRoot | Out-Null
$stagedExe = Join-Path $buildRoot $OutputName
$assemblyInfo = Join-Path $buildRoot 'AssemblyInfo.cs'
$assemblySource = @"
using System.Reflection;
[assembly: AssemblyVersion("$assemblyVersion")]
[assembly: AssemblyFileVersion("$assemblyVersion")]
"@
Set-Content -LiteralPath $assemblyInfo -Value $assemblySource -Encoding Ascii
try {
  & $csc /nologo /target:winexe /optimize+ /warnaserror+ ('/out:' + $stagedExe) /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Security.dll $assemblyInfo $hostSource $probeSource $pipeSource
  if ($LASTEXITCODE -ne 0) { throw ('Host compilation failed: ' + $LASTEXITCODE) }
  # Framework csc 14.8 has no /deterministic switch and stamps two volatile fields
  # (COFF TimeDateStamp + CLI MVID). Pin both to a seed derived from the exact
  # source inputs so identical sources produce byte-identical Helper images.
  $mvidPin = Join-Path $PSScriptRoot 'pin-helper-mvid.mjs'
  if (-not (Test-Path -LiteralPath $mvidPin)) { throw 'MVID pin helper is missing' }
  $pinSeedParts = foreach ($relative in @('host/NotifierHost.cs', 'host/WindowProbe.cs', 'host/PipeControl.cs', 'scripts/build-host.ps1')) {
    $sourceFile = Join-Path $root $relative
    if (Test-Path -LiteralPath $sourceFile) {
      '{0}:{1}' -f $relative, [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($sourceFile))).Replace('-', '')
    }
  }
  $pinSeed = [System.BitConverter]::ToString(
    [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes(($pinSeedParts -join "`n")))
  ).Replace('-', '').Substring(0, 32).ToLowerInvariant()
  $node = (Get-Command node -CommandType Application).Source
  & $node $mvidPin $stagedExe $pinSeed
  if ($LASTEXITCODE -ne 0) { throw ('MVID pinning failed: ' + $LASTEXITCODE) }
  $builtVersion = [System.Reflection.AssemblyName]::GetAssemblyName($stagedExe).Version
  $helperVersion = '{0}.{1}.{2}' -f $builtVersion.Major, $builtVersion.Minor, $builtVersion.Build
  if ($helperVersion -ne ('{0}.{1}.{2}' -f $versionMatch.Groups['major'].Value, $versionMatch.Groups['minor'].Value, $versionMatch.Groups['patch'].Value)) {
    throw "Compiled Helper version $helperVersion does not match package version $pluginVersion"
  }
  if ($signRequested) {
    & $signTool sign /sha1 $SignerThumbprint /s My /fd SHA256 /tr $TimestampUrl /td SHA256 $stagedExe
    if ($LASTEXITCODE -ne 0) { throw ('Helper signing failed: ' + $LASTEXITCODE) }
    & $signTool verify /pa /all /tw $stagedExe
    if ($LASTEXITCODE -ne 0) { throw ('Helper signature verification failed: ' + $LASTEXITCODE) }
    & (Join-Path $PSScriptRoot 'verify-helper-signature.ps1') -Path $stagedExe -SignerThumbprint $SignerThumbprint
  }
  $hash = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($stagedExe))).Replace('-','')
  $size = (Get-Item -LiteralPath $stagedExe).Length
  # Provenance links the built bytes to the exact source inputs that produced them.
  # This is a file-hash statement only: it proves neither signer identity nor a
  # reproducible toolchain, and it must never be used as a trust anchor.
  $sourceHashes = [ordered]@{}
  foreach ($relative in @('host/NotifierHost.cs', 'host/WindowProbe.cs', 'scripts/build-host.ps1')) {
    $sourceFile = Join-Path $root $relative
    if (-not (Test-Path -LiteralPath $sourceFile)) { throw "Provenance source is missing: $relative" }
    $sourceHashes[$relative.Replace('\', '/')] = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($sourceFile))).Replace('-','')
  }
  $metadata = [ordered]@{
    schemaVersion = 1
    pluginVersion = $pluginVersion
    helperVersion = $helperVersion
    protocol = [ordered]@{ min = $protocolVersion; max = $protocolVersion }
    platform = 'win32'
    architecture = 'anycpu'
    executable = $OutputName
    sha256 = $hash
    size = $size
    provenance = [ordered]@{
      schemaVersion = 1
      trust = 'file-hash-only'
      sources = $sourceHashes
      toolchain = 'csc 14.8.10001.0 (.NET Framework 4.x, AnyCPU Winexe)'
    }
  }
  $metadataJson = ($metadata | ConvertTo-Json -Depth 4) + "`n"
  $bin = Join-Path $root 'bin'
  New-Item -ItemType Directory -Path $bin -Force | Out-Null
  $destination = Join-Path $bin $OutputName
  $metadataDestination = Join-Path $bin 'dsh-notifier-host.metadata.json'
  $token = [guid]::NewGuid().ToString('N')
  $exeTemp = Join-Path $bin ('.' + $OutputName + '.tmp-' + $token)
  $metadataTemp = Join-Path $bin ('.dsh-notifier-host.metadata.json.tmp-' + $token)
  Copy-Item -LiteralPath $stagedExe -Destination $exeTemp
  [System.IO.File]::WriteAllText($metadataTemp, $metadataJson, [System.Text.UTF8Encoding]::new($false))
  $destinationAbs = [System.IO.Path]::GetFullPath($destination)
  $tempAbs = [System.IO.Path]::GetFullPath($exeTemp)
  if (-not $tempAbs.StartsWith(([System.IO.Path]::GetFullPath($bin) + [System.IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe candidate executable publication path' }
  Move-Item -LiteralPath $exeTemp -Destination $destinationAbs -Force
  $publishedHash = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($destinationAbs))).Replace('-','')
  if ($publishedHash -ne $hash) { throw 'Published Helper hash differs from staged Helper hash' }
  Move-Item -LiteralPath $metadataTemp -Destination $metadataDestination -Force
  [pscustomobject]@{ FullName = $destinationAbs; Length = $size; SHA256 = $hash; PluginVersion = $pluginVersion; HelperVersion = $helperVersion; Protocol = $protocolVersion; Architecture = 'anycpu'; Metadata = $metadataDestination }
} finally {
  if (Test-Path -LiteralPath $buildRoot) {
    $resolvedBuild = [System.IO.Path]::GetFullPath($buildRoot)
    if ($resolvedBuild.StartsWith($buildPrefix, [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolvedBuild -Recurse -Force }
  }
}

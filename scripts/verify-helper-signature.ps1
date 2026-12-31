param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$SignerThumbprint
)
$ErrorActionPreference = 'Stop'
# Use this PowerShell installation's module, not one inherited via PSModulePath.
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
$signature = Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $Path
if ($signature.Status -ne 'Valid') { throw "Helper Authenticode validation failed: $($signature.Status)" }
if ($signature.SignerCertificate.Thumbprint -ne $SignerThumbprint) { throw 'Helper signer does not match the expected certificate.' }
if (-not $signature.TimeStamperCertificate) { throw 'Helper Authenticode signature has no verified timestamp certificate.' }

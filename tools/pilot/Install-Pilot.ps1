<#
.SYNOPSIS
Installs a clean, isolated HomeOS pilot from committed source.

.DESCRIPTION
Checks prerequisites, clones the committed source at -Ref into <Destination>/app, restores with locked
dependencies, publishes the API to <Destination>/api and builds the web client. Creates empty data,
logs and run folders and writes install.json. Uncommitted work in the source is never installed.
The destination must be new or empty and outside the source checkout. No existing database, household
data or key is copied. Nothing outside the destination is changed.

.EXAMPLE
./tools/pilot/Install-Pilot.ps1 -Destination ~/homeos-pilot
.EXAMPLE
./tools/pilot/Install-Pilot.ps1 -Destination ~/homeos-pilot -CheckOnly
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Destination,
    [string]$Source,
    [string]$Ref = 'HEAD',
    [switch]$CheckOnly,
    [switch]$SkipBuild,
    [switch]$IncludeLegacy,
    [switch]$Json
)
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pilot.Common.ps1')
trap { [Console]::Error.WriteLine('error: ' + (Get-RedactedText -Text $_.Exception.Message)); exit 1 }
if (-not $Source) { $Source = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path }
$Source = [IO.Path]::GetFullPath($Source)
$target = [IO.Path]::GetFullPath($Destination)
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$Name, [string]$Status, [string]$Detail) { $checks.Add((New-PilotCheck -Area 'prerequisites' -Name $Name -Status $Status -Detail $Detail)) }

$gitVersion = Get-NativeOutput -File 'git' -Arguments @('--version')
Add-Check 'git' $(if ($gitVersion) { 'pass' } else { 'fail' }) $(if ($gitVersion) { $gitVersion } else { 'not found on PATH' })
$nodeVersion = Get-NativeOutput -File 'node' -Arguments @('--version')
$ciNode = Get-CiNodeVersion -Root $Source
if (-not $nodeVersion) { Add-Check 'node' 'fail' 'not found on PATH' }
elseif ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 22) { Add-Check 'node' 'fail' "$nodeVersion is older than Node 22, the minimum for HomeOS" }
elseif ($ciNode -and $nodeVersion -ne "v$ciNode") { Add-Check 'node' 'warn' "$nodeVersion works but CI verifies $ciNode" }
else { Add-Check 'node' 'pass' $nodeVersion }
$npmVersion = Get-NativeOutput -File 'npm' -Arguments @('--version')
Add-Check 'npm' $(if ($npmVersion) { 'pass' } else { 'fail' }) $(if ($npmVersion) { $npmVersion } else { 'not found on PATH' })
$requiredSdk = Get-RequiredSdk -Root $Source
if (-not (Get-Command dotnet -CommandType Application -ErrorAction SilentlyContinue)) { Add-Check 'dotnet sdk' 'fail' 'dotnet not found on PATH' }
elseif ($requiredSdk -and -not (Test-InstalledSdk -Version $requiredSdk)) { Add-Check 'dotnet sdk' 'fail' "global.json pins SDK $requiredSdk and disables roll forward, but it is not installed" }
else { Add-Check 'dotnet sdk' 'pass' $(if ($requiredSdk) { "$requiredSdk installed (pinned by global.json)" } else { 'installed (global.json pins no version)' }) }

$commit = ''
$isRepository = Get-NativeOutput -File 'git' -Arguments @('-C', $Source, 'rev-parse', '--is-inside-work-tree')
if ($isRepository -ne 'true') { Add-Check 'source' 'fail' "$Source is not a Git checkout" }
else {
    $commit = Get-NativeOutput -File 'git' -Arguments @('-C', $Source, 'rev-parse', '--verify', "$Ref^{commit}")
    if (-not $commit) { Add-Check 'source' 'fail' "$Ref does not name a commit in the source" }
    else {
        Add-Check 'source' 'pass' "commit $commit"
        $dirty = Get-NativeOutput -File 'git' -Arguments @('-C', $Source, 'status', '--porcelain')
        if ($dirty) { Add-Check 'source changes' 'warn' ('the source has uncommitted changes; they are not installed, only commit ' + $commit.Substring(0, 8)) }
    }
}

# The destination must be new or empty, and must not pollute the source checkout.
$separator = [IO.Path]::DirectorySeparatorChar
$checkoutPrefix = $Source.TrimEnd($separator) + $separator
if ($target.TrimEnd($separator) -eq $Source.TrimEnd($separator) -or $target.StartsWith($checkoutPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    Add-Check 'destination' 'fail' 'the destination is inside the source checkout; choose a folder outside it'
} elseif ((Test-Path -LiteralPath $target) -and @(Get-ChildItem -LiteralPath $target -Force).Count -gt 0) {
    Add-Check 'destination' 'fail' "$target is not empty; the installer never reuses or overwrites an existing folder"
} else { Add-Check 'destination' 'pass' "$target will be created" }

$failed = @($checks | Where-Object status -eq 'fail').Count -gt 0
if ($CheckOnly -or $failed) {
    Write-Output (Format-PilotReport -Title 'HomeOS pilot install prerequisites' -Checks $checks.ToArray() -Json:$Json)
    if ($failed) { exit 1 }
    exit 0
}
foreach ($check in $checks | Where-Object status -eq 'warn') { Write-Host "warning: $($check.name): $($check.detail)" }

# Install. Everything below writes only inside $target.
$app = Join-Path $target 'app'
$api = Join-Path $target 'api'
foreach ($folder in @($target, (Join-Path $target 'data'), (Join-Path $target 'logs'), (Join-Path $target 'run'))) { New-Item -ItemType Directory -Path $folder -Force | Out-Null }
$log = Join-Path $target 'logs/install.log'
Set-Content -LiteralPath $log -Value "HomeOS pilot install of commit $commit"
$env:NG_CLI_ANALYTICS = 'false'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_NOLOGO = '1'
Write-Host "Cloning commit $commit into $app"
Invoke-PilotNative -File 'git' -Arguments @('clone', '--quiet', '--no-checkout', '--no-hardlinks', $Source, $app) -WorkingDirectory $target -LogFile $log
Invoke-PilotNative -File 'git' -Arguments @('checkout', '--quiet', '--detach', $commit) -WorkingDirectory $app -LogFile $log
if (-not $SkipBuild) {
    Write-Host 'Restoring locked .NET dependencies'
    Invoke-PilotNative -File 'dotnet' -Arguments @('restore', 'HomeOS.slnx', '--locked-mode') -WorkingDirectory $app -LogFile $log
    Write-Host 'Publishing the API'
    Invoke-PilotNative -File 'dotnet' -Arguments @('publish', 'src/HomeOS.Api/HomeOS.Api.csproj', '-c', 'Release', '--no-restore', '-o', $api) -WorkingDirectory $app -LogFile $log
    Write-Host 'Installing and building the web client'
    Invoke-PilotNative -File 'npm' -Arguments @('ci', '--prefix', 'web', '--ignore-scripts') -WorkingDirectory $app -LogFile $log
    Invoke-PilotNative -File 'npm' -Arguments @('run', 'build', '--prefix', 'web') -WorkingDirectory $app -LogFile $log
    if ($IncludeLegacy) {
        Write-Host 'Installing the legacy dashboard dependencies'
        Invoke-PilotNative -File 'npm' -Arguments @('ci', '--ignore-scripts') -WorkingDirectory $app -LogFile $log
    }
}
$manifest = [ordered]@{
    schema        = 1
    createdUtc    = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    sourceCommit  = $commit
    skipBuild     = [bool]$SkipBuild
    includeLegacy = [bool]$IncludeLegacy
    tools         = [ordered]@{ node = $nodeVersion; npm = $npmVersion; git = $gitVersion; dotnetSdk = $requiredSdk }
    layout        = [ordered]@{ app = 'app'; api = 'api'; data = 'data'; logs = 'logs'; run = 'run' }
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $target 'install.json') -Encoding UTF8
Write-Host "Installed commit $commit into $target"
Write-Host "Next: ./tools/pilot/Start-Pilot.ps1 -InstallPath $target"
exit 0

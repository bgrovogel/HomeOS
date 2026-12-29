<#
.SYNOPSIS
Reports the state of a HomeOS pilot. The report holds fixed fields only, so it is meant to be safe to share, but read it first.

.DESCRIPTION
Read-only. Checks tool versions, configuration, ports, API and web health, an optional Home Assistant
connection and log locations. Each value in the report is built from fixed fields (versions, statuses, counts,
ports). Text from the outside world passes through a pattern filter in Pilot.Common.ps1 that reduces leaks but
cannot guarantee there are none. Log text is withheld unless -IncludeLogText is given, and even then only the
level and category of .NET logger header lines are shown. -OutFile creates a new file (owner access only),
refuses an existing one unless -Force, and refuses anything under a folder named private or inside the install
folder other than its logs folder.
Exit code 0 means no check failed. Exit code 1 means at least one failed.

.EXAMPLE
./tools/pilot/Get-PilotDiagnostics.ps1 -InstallPath ~/homeos-pilot
.EXAMPLE
./tools/pilot/Get-PilotDiagnostics.ps1 -HomeAssistantUrl http://127.0.0.1:18123 -HomeAssistantTokenFile ~/.homeos-ha-test-secrets/llat
#>
[CmdletBinding()]
param(
    [string]$InstallPath,
    [int]$ApiPort = 0,
    [int]$WebPort = 0,
    [string]$HomeAssistantUrl = $env:HOMEOS_HA_URL,
    [string]$HomeAssistantTokenFile = $env:HOMEOS_HA_TOKEN_FILE,
    [switch]$AllowNonLoopbackHomeAssistant,
    [int]$TailLines = 0,
    [switch]$IncludeLogText,
    [switch]$Json,
    [string]$OutFile,
    [switch]$Force
)
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pilot.Common.ps1')
trap { [Console]::Error.WriteLine('error: ' + (Get-RedactedText -Text $_.Exception.Message)); exit 1 }
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$checks = New-Object System.Collections.Generic.List[object]
$secrets = New-Object System.Collections.Generic.List[string]
function Add-Check([string]$Area, [string]$Name, [string]$Status, [string]$Detail) { $checks.Add((New-PilotCheck -Area $Area -Name $Name -Status $Status -Detail $Detail)) }

$install = $null
$sourceRoot = $repositoryRoot
if ($InstallPath) {
    try {
        $install = Read-PilotInstall -InstallPath $InstallPath
        $sourceRoot = Join-Path $install.root 'app'
        Add-Check 'install' 'manifest' 'pass' "commit $($install.manifest.sourceCommit), $(if ($install.manifest.skipBuild) { 'cloned only, not built' } else { 'built' })"
    } catch { Add-Check 'install' 'manifest' 'fail' $_.Exception.Message }
}

$recorded = $null
if ($install -and (Test-Path -LiteralPath $install.runFile)) { $recorded = Get-Content -LiteralPath $install.runFile -Raw | ConvertFrom-Json }

# Ports come from parameters, then HOMEOS_API_PORT and HOMEOS_WEB_PORT, then the defaults.
$apiNumber = 5187
$webNumber = 5188
try {
    $apiNumber = Resolve-PilotPort -Name 'HOMEOS_API_PORT' -Explicit $ApiPort -Default 5187
    $webNumber = Resolve-PilotPort -Name 'HOMEOS_WEB_PORT' -Explicit $WebPort -Default 5188
    Add-Check 'config' 'ports' 'pass' "API $apiNumber, web $webNumber"
} catch { Add-Check 'config' 'ports' 'fail' $_.Exception.Message }

# Versions
$osText = [Runtime.InteropServices.RuntimeInformation]::OSDescription
Add-Check 'versions' 'powershell' 'pass' "$($PSVersionTable.PSVersion) ($($PSVersionTable.PSEdition)) on $osText"
$gitVersion = Get-NativeOutput -File 'git' -Arguments @('--version')
Add-Check 'versions' 'git' $(if ($gitVersion) { 'pass' } else { 'warn' }) $(if ($gitVersion) { $gitVersion } else { 'not found on PATH' })
$nodeVersion = Get-NativeOutput -File 'node' -Arguments @('--version')
$ciNode = Get-CiNodeVersion -Root $sourceRoot
if (-not $nodeVersion) { Add-Check 'versions' 'node' 'fail' 'not found on PATH' }
elseif ($ciNode -and $nodeVersion -ne "v$ciNode") { Add-Check 'versions' 'node' 'pass' "$nodeVersion (CI uses $ciNode; other versions are not what CI verified)" }
else { Add-Check 'versions' 'node' 'pass' $(if ($ciNode) { "$nodeVersion (matches CI)" } else { $nodeVersion }) }
$npmVersion = Get-NativeOutput -File 'npm' -Arguments @('--version')
Add-Check 'versions' 'npm' $(if ($npmVersion) { 'pass' } else { 'warn' }) $(if ($npmVersion) { $npmVersion } else { 'not found on PATH' })
$requiredSdk = Get-RequiredSdk -Root $sourceRoot
$sdks = Get-NativeOutput -File 'dotnet' -Arguments @('--list-sdks') -WorkingDirectory ([IO.Path]::GetTempPath())
if (-not $sdks) { Add-Check 'versions' 'dotnet sdk' 'fail' 'dotnet not found on PATH' }
elseif ($requiredSdk -and -not (Test-InstalledSdk -Version $requiredSdk)) { Add-Check 'versions' 'dotnet sdk' 'fail' "global.json pins $requiredSdk, which is not installed" }
else { Add-Check 'versions' 'dotnet sdk' 'pass' $(if ($requiredSdk) { "$requiredSdk installed (pinned by global.json)" } else { 'installed' }) }

# Configuration sanity mirrors HostingProfile.Load without opening any database.
$profileName = $env:HomeOS__Profile
if (-not $profileName) { $profileName = 'Development' }
$household = $env:HomeOS__Household
$database = $env:HomeOS__Database
$parsedHousehold = [guid]::Empty
if (-not $env:HomeOS__Profile -and $recorded -and $recorded.profile) {
    Add-Check 'config' 'profile settings' 'pass' "profile $($recorded.profile), set by Start-Pilot for this install (no HomeOS__ variables in this shell)"
} elseif ($profileName -notin @('Development', 'Local', 'Hybrid', 'Cloud')) {
    Add-Check 'config' 'profile settings' 'fail' "HomeOS__Profile must be Development, Local, Hybrid or Cloud, but was ""$profileName"""
} elseif ($profileName -in @('Local', 'Hybrid')) {
    $problems = @()
    if (-not $database -or -not [IO.Path]::IsPathRooted($database)) { $problems += 'HomeOS__Database must be an absolute path' }
    if (-not $household -or -not [guid]::TryParse($household, [ref]$parsedHousehold) -or $parsedHousehold -eq [guid]::Empty) { $problems += 'HomeOS__Household must be a nonempty GUID' }
    if ($problems.Count -gt 0) { Add-Check 'config' 'profile settings' 'fail' (($problems -join '; ') + " for profile $profileName") }
    else {
        $note = "profile $profileName, household set, database $(if (Test-Path -LiteralPath $database) { 'exists (not opened)' } else { 'does not exist yet' })"
        $parent = Split-Path -Parent $database
        if (-not (Test-Path -LiteralPath $parent)) { Add-Check 'config' 'profile settings' 'warn' "$note; folder $parent is missing" }
        elseif ($database.StartsWith($repositoryRoot, [StringComparison]::OrdinalIgnoreCase)) { Add-Check 'config' 'profile settings' 'warn' "$note; the database is inside the source checkout, keep it out of Git" }
        else { Add-Check 'config' 'profile settings' 'pass' $note }
    }
} else { Add-Check 'config' 'profile settings' 'pass' "profile $profileName (no persistent household settings needed)" }
if ($env:HomeOS__KeyRing) {
    Add-Check 'config' 'key ring' $(if ([IO.Path]::IsPathRooted($env:HomeOS__KeyRing)) { 'pass' } else { 'fail' }) $(if ([IO.Path]::IsPathRooted($env:HomeOS__KeyRing)) { 'HomeOS__KeyRing is set to an absolute folder (honored by builds that include OPS-04)' } else { 'HomeOS__KeyRing must be an absolute folder' })
}

# Ports. A free port is the expected state before a start, so it passes.
$apiListening = Test-PortListening -Port $apiNumber
$webListening = Test-PortListening -Port $webNumber
foreach ($entry in @(@('api', $apiNumber, $apiListening), @('web', $webNumber, $webListening))) {
    $owned = $recorded -and $recorded.($entry[0]) -and ([int]$recorded.($entry[0]).port -eq $entry[1])
    Add-Check 'ports' "$($entry[0]) $($entry[1])" 'pass' $(if (-not $entry[2]) { 'free' } elseif ($owned) { 'in use by the recorded pilot process' } else { 'in use' })
}
$legacyPort = 4177
if ($env:HOMEOS_PORT -match '^\d{1,5}$') { $legacyPort = [int]$env:HOMEOS_PORT }
Add-Check 'ports' "legacy dashboard $legacyPort" 'skip' $(if (Test-PortListening -Port $legacyPort) { 'listening (observed only, never touched)' } else { 'not listening' })

# API health. Local and Hybrid answer only paired browsers, so there the open health route stands in.
$apiBase = "http://127.0.0.1:$apiNumber"
$webBase = "http://127.0.0.1:$webNumber"
$expectedProfile = $env:HomeOS__Profile
if (-not $expectedProfile -and $recorded -and $recorded.profile) { $expectedProfile = $recorded.profile }
$probeRoute = '/api/v1/capabilities'
$capabilities = Invoke-PilotProbe -Url "$apiBase$probeRoute"
$needsPairing = $capabilities.status -eq 401
if ($needsPairing) {
    $probeRoute = '/api/v1/health'
    $capabilities = Invoke-PilotProbe -Url "$apiBase$probeRoute"
}
$apiProfile = $null
if (-not $capabilities.ok) {
    $why = if ($capabilities.status) { "HTTP $($capabilities.status)" } else { $capabilities.error }
    Add-Check 'api' 'capabilities' 'fail' "GET $apiBase$probeRoute failed: $why"
} else {
    try {
        $parsed = $capabilities.body | ConvertFrom-Json
        $apiProfile = $parsed.profile
        $ownerCount = @($parsed.owners).Count
        $profileMatches = (-not $expectedProfile) -or $apiProfile -eq $expectedProfile
        $summary = if ($needsPairing) { "profile $apiProfile, needs a paired browser" } else { "profile $apiProfile, calendar $($parsed.calendar), owners $ownerCount" }
        if ($profileMatches) { Add-Check 'api' 'capabilities' 'pass' $summary }
        else { Add-Check 'api' 'capabilities' 'warn' "profile $apiProfile differs from HomeOS__Profile $expectedProfile in this shell, owners $ownerCount" }
    } catch { Add-Check 'api' 'capabilities' 'fail' 'the response was not valid JSON' }
}
if ($apiProfile -and $apiProfile -ne 'Cloud' -and -not $needsPairing) {
    $feeds = Invoke-PilotProbe -Url "$apiBase/api/v1/calendar/feeds"
    if ($feeds.ok) {
        try {
            $items = @($feeds.body | ConvertFrom-Json)
            $stale = @($items | Where-Object { $_.stale -eq $true }).Count
            Add-Check 'api' 'calendar feeds' $(if ($stale -gt 0) { 'warn' } else { 'pass' }) "$($items.Count) feeds, $stale stale"
        } catch { Add-Check 'api' 'calendar feeds' 'warn' 'the response was not valid JSON' }
    } else { Add-Check 'api' 'calendar feeds' 'warn' "HTTP $($feeds.status) $($feeds.error)".Trim() }
} else { Add-Check 'api' 'calendar feeds' 'skip' 'not available for this profile or API state' }

# Web preview and its proxy to the API.
$web = Invoke-PilotProbe -Url "$webBase/"
Add-Check 'web' 'preview' $(if ($web.ok) { 'pass' } else { 'fail' }) $(if ($web.ok) { "HTTP $($web.status) at $webBase/" } else { "GET $webBase/ failed: $(if ($web.status) { "HTTP $($web.status)" } else { $web.error })" })
if ($web.ok) {
    $proxy = Invoke-PilotProbe -Url "$webBase$probeRoute"
    $same = $false
    if ($proxy.ok -and $capabilities.ok) { try { $same = (($proxy.body | ConvertFrom-Json).profile -eq ($capabilities.body | ConvertFrom-Json).profile) } catch { $same = $false } }
    Add-Check 'web' 'api proxy' $(if ($same) { 'pass' } else { 'fail' }) $(if ($same) { 'the web preview reaches the same API' } else { 'the web preview does not reach the API on the configured port' })
} else { Add-Check 'web' 'api proxy' 'skip' 'web preview is not answering' }

# Home Assistant. Read-only GETs. Loopback only unless explicitly allowed, so a live system is never probed by accident.
if (-not $HomeAssistantUrl) {
    Add-Check 'home assistant' 'api' 'skip' 'no URL given (use -HomeAssistantUrl, for example the isolated test instance)'
} else {
    $homeUri = $null
    $token = ''
    if ($HomeAssistantTokenFile) {
        if (Test-Path -LiteralPath $HomeAssistantTokenFile) {
            $token = (Get-Content -LiteralPath $HomeAssistantTokenFile -Raw).Trim()
            if ($token) { $secrets.Add($token) }
        }
    }
    if (-not [Uri]::TryCreate($HomeAssistantUrl, [UriKind]::Absolute, [ref]$homeUri) -or $homeUri.Scheme -notin @('http', 'https')) {
        Add-Check 'home assistant' 'api' 'fail' 'the URL must be an absolute http or https address; not probed'
    } elseif (-not $homeUri.IsLoopback -and -not $AllowNonLoopbackHomeAssistant) {
        Add-Check 'home assistant' 'api' 'fail' "$($homeUri.Host) is not a loopback address; not probed. Probing any other Home Assistant needs -AllowNonLoopbackHomeAssistant and the owner's approval"
    } else {
        $homeBase = $homeUri.GetLeftPart([UriPartial]::Authority)
        $headers = @{}
        if ($token) { $headers['Authorization'] = "Bearer $token" }
        $homeApi = Invoke-PilotProbe -Url "$homeBase/api/" -Headers $headers
        if ($homeApi.ok) {
            $config = Invoke-PilotProbe -Url "$homeBase/api/config" -Headers $headers
            $detail = 'reachable, token accepted'
            if ($config.ok) { try { $c = $config.body | ConvertFrom-Json; $detail += ", version $($c.version), state $($c.state)" } catch { $detail += ', version unreadable' } }
            Add-Check 'home assistant' 'api' 'pass' $detail
        } elseif ($homeApi.status -eq 401 -and $token) { Add-Check 'home assistant' 'api' 'fail' 'reachable, but the token was rejected (HTTP 401)' }
        elseif ($homeApi.status -eq 401) { Add-Check 'home assistant' 'api' 'warn' 'reachable, no token supplied so the API was not checked' }
        elseif ($homeApi.status) { Add-Check 'home assistant' 'api' 'fail' "HTTP $($homeApi.status) from /api/" }
        else { Add-Check 'home assistant' 'api' 'fail' "unreachable: $($homeApi.error)" }
    }
}

# Log locations
if ($install) {
    $logFiles = @(Get-ChildItem -LiteralPath $install.logs -File -ErrorAction SilentlyContinue)
    Add-Check 'logs' 'folder' 'pass' "$($install.logs) holds $($logFiles.Count) files ($([Math]::Round((($logFiles | Measure-Object Length -Sum).Sum) / 1KB, 1)) KB)"
    foreach ($file in $logFiles) { Add-Check 'logs' $file.Name 'skip' "$([Math]::Round($file.Length / 1KB, 1)) KB, modified $($file.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ')) UTC" }
    if ($TailLines -gt 0 -and -not $IncludeLogText) {
        Add-Check 'logs' 'text' 'skip' 'log text withheld; pass -IncludeLogText to show the level and category of logger header lines'
    } elseif ($TailLines -gt 0) {
        foreach ($file in $logFiles | Where-Object { $_.Name -like 'api.*.log' -or $_.Name -like 'web.*.log' }) {
            $tail = @(Get-Content -LiteralPath $file.FullName -Tail $TailLines -ErrorAction SilentlyContinue)
            $safe = Get-SafeLogLines -Lines $tail
            $headers = if ($safe.shown.Count) { $safe.shown -join ' | ' } else { 'no logger header lines' }
            Add-Check 'logs' "tail $($file.Name)" 'skip' "$headers; $($safe.withheld) lines withheld"
        }
    }
} else { Add-Check 'logs' 'folder' 'skip' 'give -InstallPath to list log files; the API writes to the console of whatever started it' }

$text = Format-PilotReport -Title 'HomeOS pilot diagnostics' -Checks $checks.ToArray() -Json:$Json -Secrets $secrets.ToArray()
if ($OutFile) {
    $installRoot = if ($install) { $install.root } else { '' }
    $written = Write-PilotReportFile -Path $OutFile -Text $text -Force:$Force -InstallRoot $installRoot
    Write-Output "report written to $(Get-RedactedText $written)"
}
Write-Output $text
if (@($checks | Where-Object status -eq 'fail').Count -gt 0) { exit 1 }
exit 0

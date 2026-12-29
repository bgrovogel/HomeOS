<#
.SYNOPSIS
Starts the installed HomeOS pilot API and web preview on loopback and waits until both are healthy.

.DESCRIPTION
Ports come from -ApiPort and -WebPort, then HOMEOS_API_PORT and HOMEOS_WEB_PORT, then 5187 and 5188. A busy
port stops the start without touching the process that holds it. Services bind to 127.0.0.1 only. Local and
Hybrid use a dedicated database and a generated household ID stored under the install's data folder. An
existing database is refused unless -AllowExistingDatabase is given, and then it is copied (with its -wal and
-shm files) to <name>.pre-pilot-<time>.bak beside it before anything starts. Output and errors go to the install's
logs folder. Stop with Stop-Pilot.ps1.

.EXAMPLE
./tools/pilot/Start-Pilot.ps1 -InstallPath ~/homeos-pilot
.EXAMPLE
HOMEOS_API_PORT=5287 HOMEOS_WEB_PORT=5288 ./tools/pilot/Start-Pilot.ps1 -InstallPath ~/homeos-pilot -HostingProfile Local
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$InstallPath,
    [ValidateSet('Development', 'Local', 'Hybrid', 'Cloud')][string]$HostingProfile = 'Development',
    [int]$ApiPort = 0,
    [int]$WebPort = 0,
    [string]$Household,
    [string]$Database,
    [switch]$AllowExistingDatabase,
    [switch]$NoWeb,
    [int]$TimeoutSeconds = 60
)
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pilot.Common.ps1')
trap { [Console]::Error.WriteLine('error: ' + (Get-RedactedText -Text $_.Exception.Message)); exit 1 }

function Format-ProcessArgument([string]$Value) { if ($Value -match '\s') { return '"' + $Value + '"' } return $Value }

function Wait-PilotReady([string]$Url, [scriptblock]$Accept, $Process, [int]$Seconds) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if ($Process.HasExited) { return 'exited' }
        $probe = Invoke-PilotProbe -Url $Url -TimeoutSeconds 3
        if ($probe.ok -and (& $Accept $probe)) { return 'ready' }
        Start-Sleep -Milliseconds 500
    } while ([DateTime]::UtcNow -lt $deadline)
    return 'timeout'
}

function Start-PilotProcess([string]$Name, [string]$File, [string[]]$Arguments, [string]$WorkingDirectory, [string]$LogFolder, [hashtable]$Environment) {
    $saved = @{}
    foreach ($key in $Environment.Keys) { $saved[$key] = [Environment]::GetEnvironmentVariable($key); [Environment]::SetEnvironmentVariable($key, $Environment[$key]) }
    try {
        $parameters = @{
            FilePath               = (Get-Command $File -CommandType Application | Select-Object -First 1).Source
            ArgumentList           = @($Arguments | ForEach-Object { Format-ProcessArgument $_ })
            WorkingDirectory       = $WorkingDirectory
            RedirectStandardOutput = Join-Path $LogFolder "$Name.out.log"
            RedirectStandardError  = Join-Path $LogFolder "$Name.err.log"
            PassThru               = $true
        }
        if (Test-WindowsHost) { $parameters['WindowStyle'] = 'Hidden' }
        return Start-Process @parameters
    } finally { foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) } }
}

$install = Read-PilotInstall -InstallPath $InstallPath
$lifecycleLock = Open-PilotLifecycleLock -InstallRoot $install.root
try {
    $apiNumber = Resolve-PilotPort -Name 'HOMEOS_API_PORT' -Explicit $ApiPort -Default 5187
    $webNumber = Resolve-PilotPort -Name 'HOMEOS_WEB_PORT' -Explicit $WebPort -Default 5188
    if ($apiNumber -eq $webNumber -and -not $NoWeb) { throw 'HOMEOS_API_PORT and HOMEOS_WEB_PORT must differ.' }

    # A recorded pilot that is still running blocks a second start. A stale record is removed.
    if (Test-Path -LiteralPath $install.runFile) {
        $previous = Get-Content -LiteralPath $install.runFile -Raw | ConvertFrom-Json
        foreach ($name in 'api', 'web') {
            if ((Get-RunningPilotProcess -Entry $previous.$name).state -eq 'running') { throw "The pilot is already running ($name pid $($previous.$name.pid)). Run Stop-Pilot.ps1 first." }
        }
        Remove-Item -LiteralPath $install.runFile
    }

    # Never take over or stop a process that is not ours. The operator picks other ports instead.
    $wanted = @(, @('HOMEOS_API_PORT', $apiNumber, 'API'))
    if (-not $NoWeb) { $wanted += , @('HOMEOS_WEB_PORT', $webNumber, 'web preview') }
    foreach ($entry in $wanted) {
        if (Test-PortListening -Port $entry[1]) { throw "The $($entry[2]) port $($entry[1]) is already in use. Nothing was started. Set $($entry[0]) (or pass the matching parameter) to a free port." }
    }

    # Profile settings. Local and Hybrid use a dedicated database that the pilot created, never an existing one.
    $environment = @{ HomeOS__Profile = $HostingProfile; HomeOS__Household = $null; HomeOS__Database = $null; HomeOS__KeyRing = $env:HomeOS__KeyRing }
    if ($HostingProfile -in @('Local', 'Hybrid')) {
        $dataFolder = Join-Path $install.root 'data'
        $householdFile = Join-Path $dataFolder 'household.txt'
        if (-not $Household) {
            if (Test-Path -LiteralPath $householdFile) { $Household = (Get-Content -LiteralPath $householdFile -Raw).Trim() }
            else { $Household = [guid]::NewGuid().ToString(); Set-Content -LiteralPath $householdFile -Value $Household }
        }
        $parsedHousehold = [guid]::Empty
        if (-not [guid]::TryParse($Household, [ref]$parsedHousehold) -or $parsedHousehold -eq [guid]::Empty) { throw 'The household ID must be a nonempty GUID.' }
        if ($Database) {
            if (-not [IO.Path]::IsPathRooted($Database)) { throw 'The database path must be absolute.' }
            if ((Test-Path -LiteralPath $Database) -and -not $AllowExistingDatabase) {
                throw "The database $Database already exists. HomeOS upgrades a recognized pilot database in place, so the pilot starts only on a new one. Pass -AllowExistingDatabase only for a disposable copy."
            }
            if (Test-Path -LiteralPath $Database) {
                $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
                try {
                    foreach ($suffix in '', '-wal', '-shm') {
                        if (Test-Path -LiteralPath ($Database + $suffix)) { Copy-Item -LiteralPath ($Database + $suffix) -Destination ($Database + $suffix + '.pre-pilot-' + $stamp + '.bak') -ErrorAction Stop }
                    }
                } catch { throw "Could not back up the database before using it, so nothing was started: $($_.Exception.Message)" }
                Write-Output "database backed up beside the original as $(Split-Path -Leaf $Database).pre-pilot-$stamp.bak"
            }
        } else { $Database = Join-Path $dataFolder 'homeos-pilot.db' }
        $environment.HomeOS__Household = $Household
        $environment.HomeOS__Database = $Database
        if (-not $environment.HomeOS__KeyRing) {
            $keys = Join-Path $install.root 'keys'
            New-Item -ItemType Directory -Path $keys -Force | Out-Null
            $environment.HomeOS__KeyRing = $keys
        }
    }

    $apiDll = Join-Path $install.root 'api/HomeOS.Api.dll'
    $webFolder = Join-Path $install.root 'app/web'
    $vite = Join-Path $webFolder 'node_modules/vite/bin/vite.js'
    $dist = Join-Path $webFolder 'dist/browser'
    if (-not (Test-Path -LiteralPath $apiDll)) { throw "The API is not built: $apiDll is missing. Install without -SkipBuild." }
    if (-not $NoWeb -and -not ((Test-Path -LiteralPath $vite) -and (Test-Path -LiteralPath $dist))) { throw "The web client is not built under $webFolder. Install without -SkipBuild, or use -NoWeb." }

    New-Item -ItemType Directory -Path $install.logs, (Split-Path -Parent $install.runFile) -Force | Out-Null
    $run = [ordered]@{ profile = $HostingProfile; startedUtc = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') }
    $started = New-Object System.Collections.Generic.List[object]
    function Stop-Started { foreach ($process in $started) { if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue } } }
    function Show-LogTail([string]$Name) {
        foreach ($suffix in 'err', 'out') {
            $file = Join-Path $install.logs "$Name.$suffix.log"
            if (Test-Path -LiteralPath $file) { Get-Content -LiteralPath $file -Tail 15 | ForEach-Object { Write-Host ("  $Name.$suffix.log: " + (Get-RedactedText -Text "$_")) } }
        }
    }

    try {
        $apiUrl = "http://127.0.0.1:$apiNumber"
        Write-Host "Starting the API ($HostingProfile) on $apiUrl"
        $apiProcess = Start-PilotProcess -Name 'api' -File 'dotnet' -Arguments @($apiDll, '--urls', $apiUrl) -WorkingDirectory (Join-Path $install.root 'api') -LogFolder $install.logs -Environment $environment
        $started.Add($apiProcess)
        $run['api'] = [ordered]@{ pid = $apiProcess.Id; startUtc = $apiProcess.StartTime.ToUniversalTime().ToString('o'); port = $apiNumber }
        $run | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $install.runFile
        $expected = $HostingProfile
        $apiState = Wait-PilotReady -Url "$apiUrl/api/v1/health" -Process $apiProcess -Seconds $TimeoutSeconds -Accept { param($probe) try { ($probe.body | ConvertFrom-Json).profile -eq $expected } catch { $false } }
        if ($apiState -ne 'ready') { throw "The API did not become healthy ($apiState) within $TimeoutSeconds seconds." }

        if (-not $NoWeb) {
            $webUrl = "http://127.0.0.1:$webNumber"
            Write-Host "Starting the web preview on $webUrl"
            $webEnvironment = @{ HOMEOS_API_PORT = [string]$apiNumber; HOMEOS_WEB_PORT = [string]$webNumber; HOMEOS_PREVIEW_API_URL = $apiUrl }
            $webProcess = Start-PilotProcess -Name 'web' -File 'node' -Arguments @($vite, 'preview', '--outDir', 'dist/browser', '--host', '127.0.0.1', '--port', [string]$webNumber, '--strictPort') -WorkingDirectory $webFolder -LogFolder $install.logs -Environment $webEnvironment
            $started.Add($webProcess)
            $run['web'] = [ordered]@{ pid = $webProcess.Id; startUtc = $webProcess.StartTime.ToUniversalTime().ToString('o'); port = $webNumber }
            $run | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $install.runFile
            $webState = Wait-PilotReady -Url "$webUrl/api/v1/health" -Process $webProcess -Seconds $TimeoutSeconds -Accept { param($probe) try { ($probe.body | ConvertFrom-Json).profile -eq $expected } catch { $false } }
            if ($webState -ne 'ready') { throw "The web preview did not reach the API ($webState) within $TimeoutSeconds seconds." }
        }
    } catch {
        Write-Host "Start failed: $(Get-RedactedText -Text $_.Exception.Message)"
        Show-LogTail 'api'
        if (-not $NoWeb) { Show-LogTail 'web' }
        Stop-Started
        if (Test-Path -LiteralPath $install.runFile) { Remove-Item -LiteralPath $install.runFile }
        exit 1
    }
    Write-Host "HomeOS pilot is healthy. Profile $HostingProfile."
    if ($HostingProfile -in 'Local', 'Hybrid') {
        Write-Host '  To pair a browser, run these lines and enter the code they print:'
        foreach ($name in 'HomeOS__Profile', 'HomeOS__Database', 'HomeOS__Household', 'HomeOS__KeyRing') {
            $value = if ($name -eq 'HomeOS__Profile') { $HostingProfile } else { $environment[$name] }
            Write-Host "    `$env:$name = '$($value -replace "'", "''")'"
        }
        Write-Host "    dotnet '$($apiDll -replace "'", "''")' new-pairing-code"
    }
    Write-Host "  API: http://127.0.0.1:$apiNumber/api/v1/health"
    if (-not $NoWeb) { Write-Host "  Web: http://127.0.0.1:$webNumber/" }
    Write-Host "  Logs: $($install.logs)"
    Write-Host "  Stop: ./tools/pilot/Stop-Pilot.ps1 -InstallPath $($install.root)"
    exit 0
} finally { $lifecycleLock.Dispose() }

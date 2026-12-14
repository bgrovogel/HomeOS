<#
.SYNOPSIS
Stops only the API and web preview processes that Start-Pilot.ps1 recorded for this install.

.DESCRIPTION
A recorded process id is stopped only while its start time still matches the record. Any other process,
including one that reused the id, is left alone. The data folder is never touched.
#>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$InstallPath)
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pilot.Common.ps1')
trap { [Console]::Error.WriteLine('error: ' + (Get-RedactedText -Text $_.Exception.Message)); exit 1 }
$install = Read-PilotInstall -InstallPath $InstallPath
$lifecycleLock = Open-PilotLifecycleLock -InstallRoot $install.root
try {
    if (-not (Test-Path -LiteralPath $install.runFile)) { Write-Host 'The pilot has no run record: nothing to stop.'; exit 0 }
    $recorded = Get-Content -LiteralPath $install.runFile -Raw | ConvertFrom-Json
    foreach ($name in 'web', 'api') {
        $entry = $recorded.$name
        if (-not $entry) { continue }
        $found = Get-RunningPilotProcess -Entry $entry
        if ($found.state -eq 'none') { Write-Host "$name (pid $($entry.pid)) is already stopped."; continue }
        if ($found.state -eq 'mismatch') { Write-Host "$name (pid $($entry.pid)) is not the process the pilot started. Left alone."; continue }
        if (-not (Test-WindowsHost)) { & kill -TERM $entry.pid 2>$null }
        else { Stop-Process -Id $entry.pid -ErrorAction SilentlyContinue }
        $deadline = [DateTime]::UtcNow.AddSeconds(10)
        while ((Get-RunningPilotProcess -Entry $entry).state -eq 'running' -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
        if ((Get-RunningPilotProcess -Entry $entry).state -eq 'running') { Stop-Process -Id $entry.pid -Force; Write-Host "$name (pid $($entry.pid)) did not exit in 10 seconds and was forced to stop." }
        else { Write-Host "$name (pid $($entry.pid)) stopped." }
    }
    Remove-Item -LiteralPath $install.runFile
    exit 0
} finally { $lifecycleLock.Dispose() }

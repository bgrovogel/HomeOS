# Shared helpers for the HomeOS pilot scripts in this folder. Dot-source this file. Do not run it directly.
# Works in Windows PowerShell 5.1 and PowerShell 7 on Windows and Linux.
Add-Type -AssemblyName System.Net.Http

function Get-RedactedText {
    <# Masks tokens, links, query strings, addresses and identifiers so output can be shared. #>
    param([AllowEmptyString()][string]$Text, [string[]]$Secrets = @())
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $result = $Text
    foreach ($secret in $Secrets) {
        if ($secret -and $secret.Length -ge 4) { $result = $result.Replace($secret, '[redacted]') }
    }
    $profileFolder = [Environment]::GetFolderPath('UserProfile')
    if ($profileFolder -and $profileFolder.Length -gt 3) { $result = $result.Replace($profileFolder, '~') }
    $rules = @(
        @('(?i)\b(authorization\s*[:=]\s*)(?:bearer\s+|basic\s+)?[^\s,;"'']+', '$1[redacted]'),
        @('(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{8,}', 'Bearer [redacted]'),
        @('(?i)\b[a-z][a-z0-9+.-]*://[^/\s@]*:[^/\s@]*@', '[redacted credentials]@'),
        @('(?i)\b(?:webcal|https?)://\S*(?:\.ics\b|calendar\.google\.com|icloud\.com|outlook\.(?:live|office365|office)\.com)\S*', '[redacted calendar link]'),
        @('(?i)(\bhttps?://[^\s?#"'']+)\?[^\s#"'']+', '$1?[redacted]'),
        @('(?i)\b([A-Za-z0-9_.-]*(?:token|secret|password|passwd|apikey|api_key|credential)[A-Za-z0-9_.-]*)("?\s*[=:]\s*)("[^"]*"|''[^'']*''|[^\s,;]+)', '$1$2[redacted]'),
        @('\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*', '[redacted token]'),
        @('\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}', '[redacted token]'),
        @('\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b', '[redacted id]'),
        @('\b(?![0-9a-fA-F]{40}\b|[0-9a-fA-F]{64}\b)[A-Za-z0-9_-]{40,}\b', '[redacted token]'),
        @('\b(?!127\.|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b', '[redacted address]')
    )
    foreach ($rule in $rules) { $result = [regex]::Replace($result, $rule[0], $rule[1]) }
    return $result
}

function ConvertTo-PilotPort {
    <# Accepts an integer from 1 to 65535 and rejects anything else, matching web/dev-ports.ts on main. #>
    param([string]$Name, [string]$Value)
    $parsed = 0
    if ($Value -notmatch '^\d{1,5}$' -or -not [int]::TryParse($Value, [ref]$parsed) -or $parsed -lt 1 -or $parsed -gt 65535) {
        throw "$Name must be an integer from 1 to 65535, but was ""$Value""."
    }
    return $parsed
}

function Resolve-PilotPort {
    <# Explicit parameter first, then the environment variable, then the default. #>
    param([string]$Name, [int]$Explicit, [int]$Default)
    if ($Explicit -gt 0) { return (ConvertTo-PilotPort -Name $Name -Value ([string]$Explicit)) }
    $fromEnvironment = [Environment]::GetEnvironmentVariable($Name)
    if ([string]::IsNullOrEmpty($fromEnvironment)) { return $Default }
    return (ConvertTo-PilotPort -Name $Name -Value $fromEnvironment)
}

function Test-PortListening {
    param([int]$Port)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $attempt = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $attempt.AsyncWaitHandle.WaitOne(500)) { return $false }
        try { $client.EndConnect($attempt) } catch { return $false }
        return $client.Connected
    } catch { return $false } finally { $client.Close() }
}

function Invoke-PilotProbe {
    <# One read-only GET. Never throws. Returns ok, status, body and a short error. #>
    param([string]$Url, [hashtable]$Headers = @{}, [int]$TimeoutSeconds = 5)
    $handler = New-Object System.Net.Http.HttpClientHandler
    $handler.AllowAutoRedirect = $false
    $handler.UseProxy = $false
    $client = New-Object System.Net.Http.HttpClient($handler)
    $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSeconds)
    try {
        $request = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Get, $Url)
        foreach ($key in $Headers.Keys) { [void]$request.Headers.TryAddWithoutValidation($key, [string]$Headers[$key]) }
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        return [pscustomobject]@{ ok = $response.IsSuccessStatusCode; status = [int]$response.StatusCode; body = $body; error = '' }
    } catch {
        $reason = $_.Exception.GetBaseException().Message
        if ($_.Exception.GetBaseException() -is [System.Threading.Tasks.TaskCanceledException]) { $reason = "no answer within $TimeoutSeconds seconds" }
        return [pscustomobject]@{ ok = $false; status = 0; body = ''; error = $reason }
    } finally { $client.Dispose(); $handler.Dispose() }
}

function Get-NativeOutput {
    <# Runs a tool and returns its trimmed output, or $null when it is missing or fails. #>
    param([string]$File, [string[]]$Arguments = @(), [string]$WorkingDirectory = '')
    $command = Get-Command $File -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $command) { return $null }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    if ($WorkingDirectory) { Push-Location -LiteralPath $WorkingDirectory }
    try {
        $output = & $command.Source @Arguments 2>&1
        if ($LASTEXITCODE -ne 0) { return $null }
        return (($output | ForEach-Object { "$_" }) -join "`n").Trim()
    } catch { return $null } finally {
        if ($WorkingDirectory) { Pop-Location }
        $ErrorActionPreference = $previous
    }
}

function Invoke-PilotNative {
    <# Runs a tool, echoes redacted output, optionally appends it to a log and throws on a failing exit code. #>
    param([string]$File, [string[]]$Arguments = @(), [string]$WorkingDirectory, [string]$LogFile = '')
    $command = Get-Command $File -CommandType Application -ErrorAction Stop | Select-Object -First 1
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location -LiteralPath $WorkingDirectory
    try {
        & $command.Source @Arguments 2>&1 | ForEach-Object {
            $line = Get-RedactedText -Text "$_"
            if ($LogFile) { Add-Content -LiteralPath $LogFile -Value $line }
            Write-Host $line
        }
        $exitCode = $LASTEXITCODE
    } finally {
        Pop-Location
        $ErrorActionPreference = $previous
    }
    if ($exitCode -ne 0) { throw "$File $($Arguments -join ' ') failed with exit code $exitCode" }
}

function New-PilotCheck {
    param([string]$Area, [string]$Name, [ValidateSet('pass', 'warn', 'fail', 'skip')][string]$Status, [string]$Detail = '')
    return [pscustomobject]@{ area = $Area; name = $Name; status = $Status; detail = $Detail }
}

function Format-PilotReport {
    <# Redacts each field, then renders text or JSON. Returns the report text. #>
    param([string]$Title, [object[]]$Checks, [switch]$Json, [string[]]$Secrets = @())
    $clean = @($Checks | ForEach-Object {
        [pscustomobject]@{
            area   = Get-RedactedText -Text $_.area -Secrets $Secrets
            name   = Get-RedactedText -Text $_.name -Secrets $Secrets
            status = $_.status
            detail = Get-RedactedText -Text $_.detail -Secrets $Secrets
        }
    })
    $summary = [ordered]@{ pass = 0; warn = 0; fail = 0; skip = 0 }
    foreach ($check in $clean) { $summary[$check.status] = $summary[$check.status] + 1 }
    $generated = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    if ($Json) {
        return ([pscustomobject]@{ title = $Title; generatedUtc = $generated; summary = [pscustomobject]$summary; checks = $clean } | ConvertTo-Json -Depth 5)
    }
    $lines = @("$Title (generated $generated UTC)")
    foreach ($check in $clean) { $lines += ('[{0}] {1}/{2}: {3}' -f $check.status, $check.area, $check.name, $check.detail) }
    $lines += ('Summary: {0} pass, {1} warn, {2} fail, {3} skip' -f $summary.pass, $summary.warn, $summary.fail, $summary.skip)
    return ($lines -join [Environment]::NewLine)
}

function Get-RequiredSdk {
    <# The SDK version pinned by global.json in a checkout, or an empty string. #>
    param([string]$Root)
    $file = Join-Path $Root 'global.json'
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    $pinned = (Get-Content -LiteralPath $file -Raw | ConvertFrom-Json).sdk
    if ($pinned -and $pinned.version) { return [string]$pinned.version }
    return ''
}

function Get-CiNodeVersion {
    <# The Node version the foundation job installs, read from the workflow so there is one source of truth. #>
    param([string]$Root)
    $file = Join-Path $Root '.github/workflows/checks.yml'
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    $found = [regex]::Matches((Get-Content -LiteralPath $file -Raw), 'node-version:\s*([0-9][0-9.]*)')
    if ($found.Count -eq 0) { return '' }
    return $found[$found.Count - 1].Groups[1].Value
}

function Test-InstalledSdk {
    param([string]$Version)
    $sdks = Get-NativeOutput -File 'dotnet' -Arguments @('--list-sdks') -WorkingDirectory ([IO.Path]::GetTempPath())
    if (-not $sdks) { return $false }
    return [bool]($sdks -split '\r?\n' | Where-Object { $_ -like "$Version *" })
}

function Read-PilotInstall {
    <# Loads install.json from an install folder. Throws with a clear message when it is not an install. #>
    param([string]$InstallPath)
    $root = [IO.Path]::GetFullPath($InstallPath)
    $file = Join-Path $root 'install.json'
    if (-not (Test-Path -LiteralPath $file)) { throw "No install.json in $root. Run Install-Pilot.ps1 first." }
    $manifest = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    return [pscustomobject]@{ root = $root; manifest = $manifest; runFile = (Join-Path $root 'run/pids.json'); logs = (Join-Path $root 'logs') }
}

function Test-WindowsHost { return ($PSVersionTable.PSEdition -eq 'Desktop' -or [bool]$IsWindows) }

function Get-RunningPilotProcess {
    <# Classifies a recorded entry: none (not running), mismatch (a different process now owns the pid) or running. #>
    param($Entry)
    $none = [pscustomobject]@{ state = 'none'; process = $null }
    if (-not $Entry -or -not $Entry.pid) { return $none }
    $process = Get-Process -Id ([int]$Entry.pid) -ErrorAction SilentlyContinue
    if (-not $process) { return $none }
    $mismatch = [pscustomobject]@{ state = 'mismatch'; process = $process }
    try {
        $recorded = [DateTime]::Parse([string]$Entry.startUtc, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind)
        if ([Math]::Abs(($process.StartTime.ToUniversalTime() - $recorded).TotalSeconds) -gt 2) { return $mismatch }
    } catch { return $mismatch }
    return [pscustomobject]@{ state = 'running'; process = $process }
}

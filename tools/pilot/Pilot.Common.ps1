# Shared helpers for the HomeOS pilot scripts in this folder. Dot-source this file. Do not run it directly.
# Requires PowerShell 7 on Windows or Linux.
Add-Type -AssemblyName System.Net.Http

# Redaction is a denylist of known secret shapes. It reduces the chance of a leak but cannot prove there is none,
# so free-text logs are never copied into reports (see Get-SafeLogLines). Review any report before sharing it.
$script:SecretWords = 'token|secret|password|passwd|pwd|pass|apikey|api_key|api-key|credential|session|private|key'
$script:RedactionRules = @(
    @{ Pattern = '(?s)-----BEGIN [A-Z0-9 ]+-----.*?(?:-----END [A-Z0-9 ]+-----|\z)'; Replacement = '[redacted key block]' },
    @{ Pattern = '(?im)\b((?:set-)?cookie|proxy-authorization|x-[a-z0-9-]*(?:key|token|auth|secret|access|session)[a-z0-9-]*)(\s*:\s*)[^\r\n]*'; Replacement = '$1$2[redacted]' },
    @{ Pattern = '(?i)\b(authorization\s*[:=]\s*)(?:(?:bearer|basic)\s+)?[^\s,;"'']+'; Replacement = '$1[redacted]' },
    @{ Pattern = '(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{8,}'; Replacement = 'Bearer [redacted]' },
    @{ Pattern = '(?i)(\b[a-z][a-z0-9+.-]*://)[^/\s@]+@'; Replacement = '$1[redacted credentials]@' },
    @{ Pattern = '(?i)\bwebcals?://[^\s"''<>]+'; Replacement = '[redacted calendar link]' },
    @{ Pattern = '(?i)\bhttps?://\S*(?:\.ics\b|calendar\.google\.com|icloud\.com|outlook\.(?:live|office365|office)\.com)\S*'; Replacement = '[redacted calendar link]' },
    @{ Pattern = '(?i)\b(https?://(?!(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?#\s]|$))[^/\s?#"''<>]+)[/?#][^\s"''<>]*'; Replacement = '$1/[redacted]' },
    @{ Pattern = '(?i)(\bhttps?://[^\s?#"'']+)\?[^\s#"'']+'; Replacement = '$1?[redacted]' },
    @{ Pattern = '(?i)\b([A-Za-z0-9_.-]*(?:' + $script:SecretWords + ')[A-Za-z0-9_.-]*)("?\s*[=:]\s*)("[^"]*"|''[^'']*''|[^\r\n,;&"'']+)'; Replacement = '$1$2[redacted]' },
    @{ Pattern = '\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*'; Replacement = '[redacted token]' },
    @{ Pattern = '\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}'; Replacement = '[redacted token]' },
    @{ Pattern = '\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b'; Replacement = '[redacted id]' },
    @{ Pattern = '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+'; Replacement = '[redacted email]' },
    @{ Pattern = '\\\\[A-Za-z0-9._$-]+\\[^\s"'']*'; Replacement = '[redacted network path]' },
    @{ Pattern = '(?i)\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'']+'; Replacement = '~' },
    @{ Pattern = '(?i)(?<![\w.-])/(?:home|Users)/[^/\s"'']+'; Replacement = '~' },
    @{ Pattern = '(?i)\b(?:connections|ha-url|house|previous)\.json\b'; Replacement = '[redacted private file]' },
    @{ Pattern = '(?i)\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:local|lan|home|internal|localdomain|corp|intranet)\b'; Replacement = '[redacted host]' },
    @{ Pattern = '\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b'; Replacement = '[redacted address]' },
    @{ Pattern = '(?<![\w:.%])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?![\w:])'; Evaluator = {
            param($match)
            $value = $match.Value
            if ($value -eq '::1') { return $value }
            $groups = $value.Split(':').Count
            if ($value.Contains('::') -or $groups -ge 6 -or ($groups -ge 3 -and $value -match '[A-Fa-f]')) { return '[redacted address]' }
            return $value
        }
    },
    @{ Pattern = '\b(?!127\.|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b'; Replacement = '[redacted address]' },
    @{ Pattern = '\b(?:[0-9a-fA-F]{64}|[0-9a-fA-F]{32})\b'; Replacement = '[redacted token]' },
    @{ Pattern = '[A-Za-z0-9+/_=-]{32,}'; Evaluator = {
            param($match)
            $value = $match.Value
            $mixed = $value -cmatch '[A-Z]' -and $value -cmatch '[a-z]' -and $value -match '\d'
            if ($mixed -or $value.EndsWith('=') -or $value.Contains('+')) { return '[redacted token]' }
            return $value
        }
    }
)
$profileFolder = [Environment]::GetFolderPath('UserProfile')
if ($profileFolder -and $profileFolder.Length -gt 3) { $script:RedactionRules = @(@{ Pattern = '(?i)' + [regex]::Escape($profileFolder); Replacement = '~' }) + $script:RedactionRules }

function Get-RedactedText {
    <# Masks known secret shapes. Not a guarantee: free text must not be copied into reports. #>
    param([AllowEmptyString()][string]$Text, [string[]]$Secrets = @())
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $result = $Text
    foreach ($secret in $Secrets) {
        if ($secret -and $secret.Length -ge 4) { $result = $result.Replace($secret, '[redacted]') }
    }
    foreach ($rule in $script:RedactionRules) {
        if ($rule.Evaluator) { $result = [regex]::Replace($result, $rule.Pattern, [System.Text.RegularExpressions.MatchEvaluator]$rule.Evaluator) }
        else { $result = [regex]::Replace($result, $rule.Pattern, $rule.Replacement) }
    }
    return $result
}

function Get-SafeLogLines {
    <# Allowlist for log text: only .NET console logger header lines (level and category) pass. Everything else is counted, never shown. #>
    param([string[]]$Lines)
    $shown = @()
    $withheld = 0
    foreach ($raw in $Lines) {
        $line = [regex]::Replace($raw, '\x1b\[[0-9;]*m', '')
        if ($line -match '^(trce|dbug|info|warn|fail|crit): ([A-Za-z_][A-Za-z0-9_.]{0,120})\[\d{1,5}\]\s*$') { $shown += "$($Matches[1]) $($Matches[2])" }
        else { $withheld++ }
    }
    return [pscustomobject]@{ shown = $shown; withheld = $withheld }
}

function Resolve-PilotPath {
    <# Full path with ".." removed and every existing symbolic link on the way followed. #>
    param([string]$Path, [int]$Depth = 0)
    if ($Depth -gt 20) { throw "Too many symbolic links in $Path" }
    $full = [IO.Path]::GetFullPath($Path)
    $root = [IO.Path]::GetPathRoot($full)
    $current = $root
    foreach ($part in ($full.Substring($root.Length) -split '[\\/]+' | Where-Object { $_ })) {
        $current = Join-Path $current $part
        if (Test-Path -LiteralPath $current) {
            $item = Get-Item -LiteralPath $current -Force
            if ($item.LinkType) {
                $target = @($item.Target)[0]
                if (-not [IO.Path]::IsPathRooted($target)) { $target = Join-Path (Split-Path -Parent $current) $target }
                $current = Resolve-PilotPath -Path $target -Depth ($Depth + 1)
            }
        }
    }
    return $current
}

function Write-PilotReportFile {
    <# Writes a report without overwriting anything unless -Force, and never under a private folder or inside the install folder (except its logs folder). #>
    param([string]$Path, [string]$Text, [switch]$Force, [string]$InstallRoot = '')
    $resolved = Resolve-PilotPath -Path $Path
    $segments = $resolved -split '[\\/]+' | Where-Object { $_ }
    foreach ($forbidden in 'private') {
        if ($segments | Where-Object { $_ -ieq $forbidden }) { throw "Refusing to write the report under a folder named $forbidden." }
    }
    if ($InstallRoot) {
        $root = (Resolve-PilotPath -Path $InstallRoot).TrimEnd('\', '/')
        $inside = $resolved.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
        $logs = Join-Path $root 'logs'
        if ($inside -and -not $resolved.StartsWith($logs + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Refusing to write the report inside the install folder. Use its logs folder or another location.'
        }
    }
    if (-not (Test-Path -LiteralPath (Split-Path -Parent $resolved) -PathType Container)) { throw "The folder for the report does not exist: $(Split-Path -Parent $resolved)" }
    if ((Test-Path -LiteralPath $resolved) -and -not $Force) { throw "$resolved already exists. Choose a new file name or pass -Force to replace it." }
    $temporary = Join-Path (Split-Path -Parent $resolved) ('.homeos-report-' + [guid]::NewGuid())
    try {
        $stream = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try {
            Set-OwnerOnlyAccess -Path $temporary
            $bytes = [Text.UTF8Encoding]::new($false).GetBytes($Text + [Environment]::NewLine)
            $stream.Write($bytes, 0, $bytes.Length)
        } finally { $stream.Dispose() }
        [IO.File]::Move($temporary, $resolved, [bool]$Force)
    } finally {
        [IO.File]::Delete($temporary)
    }
    return $resolved
}

function Set-OwnerOnlyAccess {
    param([string]$Path)
    if (Test-WindowsHost) {
        $acl = [Security.AccessControl.FileSecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner, 'FullControl', 'Allow'))
        # Apply the access rules without reading or writing the auditing ACL.
        [IO.FileSystemAclExtensions]::SetAccessControl([IO.FileInfo]::new($Path), $acl)
    } else {
        & chmod 600 $Path
        if ($LASTEXITCODE -ne 0) { throw "Could not restrict $Path to its owner." }
    }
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

function Open-PilotLifecycleLock {
    param([string]$InstallRoot)
    $path = Join-Path $InstallRoot '.lifecycle.lock'
    try {
        return [IO.File]::Open($path, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    } catch [IO.IOException] {
        throw "Another lifecycle operation is active for this installation, or the lock file is unavailable. $($_.Exception.Message)"
    }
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

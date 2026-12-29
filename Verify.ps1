param(
    [ValidateSet('tools','dotnet','mutation','web')]
    [string[]]$Only = @('tools','dotnet','mutation','web'),
    # Narrows mutation testing to the Core files changed since this commit.
    [string]$MutationBase
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (Test-Path .dotnet/dotnet.exe) {
    $env:DOTNET_ROOT = "$PWD\.dotnet"
    $env:Path = "$env:DOTNET_ROOT;$env:Path"
}
$env:NG_CLI_ANALYTICS = 'false'
if (Test-Path .sdk-cache/node_modules/node-win-x64/bin/node.exe) {
    $env:Path = "$PWD\.sdk-cache\node_modules\node-win-x64\bin;$env:Path"
}
function Invoke-Check([string]$file, [string[]]$options) {
    & $file @options
    if ($LASTEXITCODE -ne 0) { throw "$file $options failed" }
}
# CI runs one part per job. With no -Only, everything runs.
Invoke-Check node @('--test','tools/check-docs.test.mjs','tools/ci-changes.test.mjs')
if ($Only -contains 'tools') {
    Invoke-Check node @('--test','tools/pilot/pilot.test.mjs','tools/package-scripts.test.mjs')
}
if ($Only -contains 'dotnet' -or $Only -contains 'mutation' -or $Only -contains 'web') {
    Invoke-Check dotnet @('restore','HomeOS.slnx','--locked-mode')
}
if ($Only -contains 'dotnet') {
    Invoke-Check dotnet @('format','HomeOS.slnx','whitespace','--no-restore','--verify-no-changes')
    $results = Join-Path "$PWD/TestResults" ([guid]::NewGuid())
    Invoke-Check dotnet @('test','--no-restore','--coverlet','--coverlet-output-format','cobertura','--results-directory',$results)
    $report = Get-ChildItem $results -Filter 'coverage.cobertura*.xml'
    if (@($report).Count -ne 1) { throw 'Expected one fresh coverage report' }
    [xml]$data = Get-Content $report.FullName -Raw
    foreach ($name in 'HomeOS.Core','HomeOS.Api') {
        $part = $data.coverage.packages.package | Where-Object name -eq $name
        if (!$part -or [double]$part.'line-rate' -lt 0.90 -or [double]$part.'branch-rate' -lt 0.85) {
            throw "Coverage below threshold for $name"
        }
    }
}
if ($Only -contains 'mutation') {
    Invoke-Check dotnet @('tool','restore')
    Push-Location tests/HomeOS.Tests
    try {
        $stryker = @('stryker','-p','HomeOS.Core.csproj','-t','mtp','-b','80')
        # Hosted runners have few cores, and the default uses only half of them.
        if ($env:CI) { $stryker += @('-c', [Environment]::ProcessorCount) }
        if ($MutationBase) {
            foreach ($file in @(node ../../tools/ci-changes.mjs --mutation-scope $MutationBase)) { $stryker += @('-m', $file) }
            if ($LASTEXITCODE -ne 0) { throw 'Could not work out which files changed' }
            Write-Host "Mutating: $(if ($stryker -contains '-m') { $stryker | Where-Object { $_ -like '**/*' } } else { 'every Core file' })"
        }
        Invoke-Check dotnet $stryker
    }
    finally { Pop-Location }
}
if ($Only -contains 'web') {
    # The browser suite starts the API with --no-build.
    Invoke-Check dotnet @('build','src/HomeOS.Api','--no-restore')
    Push-Location web
    try {
        Invoke-Check npm.cmd @('audit','--audit-level=high')
        foreach ($task in 'check','build','test','theme-check') { Invoke-Check npm.cmd @('run',$task) }
        # Keep the browser suite off the manual preview ports so both can run at once.
        $env:HOMEOS_API_PORT = '5287'
        $env:HOMEOS_WEB_PORT = '5288'
        Invoke-Check npm.cmd @('run','e2e')
    } finally { Pop-Location }
}

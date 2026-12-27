[CmdletBinding()]
param(
    [switch]$Preview,
    [switch]$All,
    [string[]]$Client
)
$ErrorActionPreference = 'Stop'

Write-Host ''

if ($env:OS -ne 'Windows_NT') { throw 'This setup command targets Windows.' }
$node = Get-Command node -ErrorAction Stop
$version = & $node.Source -p "process.versions.node.split('.').map(Number).slice(0,2).join('.')"
$parts = $version.Split('.')
if ([int]$parts[0] -lt 22 -or ([int]$parts[0] -eq 22 -and [int]$parts[1] -lt 13)) {
    throw 'DeepSkills requires Node.js 22.13 or later.'
}
$detected = [System.Collections.Generic.HashSet[string]]::new()
$commands = @{
    'codex' = 'codex'; 'claude' = 'claude-code'; 'cursor' = 'cursor'
    'code' = 'vscode'; 'code-insiders' = 'vscode-insiders'
    'gemini' = 'gemini'; 'opencode' = 'opencode'; 'windsurf' = 'windsurf'; 'cline' = 'cline'
}
foreach ($commandName in $commands.Keys) {
    if (Get-Command $commandName -ErrorAction SilentlyContinue) { [void]$detected.Add($commands[$commandName]) }
}
$names = @()
foreach ($registryPath in @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)) {
    $names += @(Get-ItemProperty $registryPath -ErrorAction SilentlyContinue | ForEach-Object { $_.DisplayName })
}
if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
    $names += @(Get-AppxPackage | ForEach-Object { $_.Name })
}
foreach ($extensionRoot in @(
    (Join-Path $HOME '.vscode\extensions'),
    (Join-Path $HOME '.vscode-insiders\extensions'),
    (Join-Path $HOME '.cursor\extensions')
)) {
    if (Test-Path $extensionRoot) {
        if (Get-ChildItem -LiteralPath $extensionRoot -Directory -Filter 'saoudrizwan.claude-dev-*' -ErrorAction SilentlyContinue | Select-Object -First 1) {
            [void]$detected.Add('cline')
        }
    }
}
foreach ($appName in $names) {
    if ($appName -match '^(Claude|Claude Desktop|Claude_[\w]+)$') { [void]$detected.Add('claude-desktop') }
    if ($appName -match '^Cursor( |$)') { [void]$detected.Add('cursor') }
    if ($appName -match '^Visual Studio Code( \(User\)| \(System\))?$') { [void]$detected.Add('vscode') }
    if ($appName -match '^Visual Studio Code Insiders') { [void]$detected.Add('vscode-insiders') }
    if ($appName -match '^Windsurf( |$)') { [void]$detected.Add('windsurf') }
}
$script = Join-Path $PSScriptRoot 'connect-hosts.mjs'
$arguments = @($script, ('--detected=' + (($detected | Sort-Object) -join ',')))
if ($Preview) { $arguments += '--preview' }
if ($All) { $arguments += '--all' }
if ($Client.Count -gt 0) { $arguments += ('--hosts=' + ($Client -join ',')) }
& $node.Source @arguments
exit $LASTEXITCODE

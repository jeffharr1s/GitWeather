# Registers "GitWeatherWatcher" as a Windows Scheduled Task: runs weather-watcher.js every 10 minutes,
# indefinitely, independent of whether the browser dashboard is open. Run this once from an elevated
# or normal PowerShell prompt (no admin needed for a per-user task).
$ErrorActionPreference = 'Stop'

$scriptDir = $PSScriptRoot
$nodeExe = (Get-Command node).Source
$scriptPath = Join-Path $scriptDir 'weather-watcher.js'

if (-not (Test-Path (Join-Path $scriptDir 'config.json'))) {
    Write-Host "config.json not found. Copy config.example.json to config.json and fill in your Telegram token/chat ID first." -ForegroundColor Yellow
    exit 1
}

$action = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$scriptPath`"" -WorkingDirectory $scriptDir
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10) -RepetitionDuration ([TimeSpan]::MaxValue)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd -ExecutionTimeLimit (New-TimeSpan -Minutes 5)

Register-ScheduledTask -TaskName 'GitWeatherWatcher' -Action $action -Trigger $trigger -Settings $settings -Description 'Background rain/wind/heat watcher for GitWeather dashboard, alerts via Telegram.' -Force

Write-Host "Installed. It will run every 10 minutes. Check status with:" -ForegroundColor Green
Write-Host "  Get-ScheduledTask -TaskName GitWeatherWatcher | Get-ScheduledTaskInfo"
Write-Host "Remove it later with:"
Write-Host "  Unregister-ScheduledTask -TaskName GitWeatherWatcher -Confirm:`$false"

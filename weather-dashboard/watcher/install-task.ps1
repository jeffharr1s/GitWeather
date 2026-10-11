# Registers "GitWeatherWatcher" as a Windows Scheduled Task that keeps the GitWeather Telegram bot
# (telegram-bot.js) running: it answers commands like /now and /rain and runs the rain/wind/heat alert
# check every 10 minutes. Starts at logon, is re-launched within 5 minutes if it ever stops, never runs
# twice (IgnoreNew), and runs in a hidden window. Re-running this script replaces the task in place.
# Run from a normal PowerShell prompt (no admin needed for a per-user task).
$ErrorActionPreference = 'Stop'

$scriptDir = $PSScriptRoot
$nodeExe = (Get-Command node).Source
$botPath = Join-Path $scriptDir 'telegram-bot.js'

if (-not (Test-Path (Join-Path $scriptDir 'config.json'))) {
    Write-Host "config.json not found. Copy config.example.json to config.json and fill in your Telegram token/chat ID first." -ForegroundColor Yellow
    exit 1
}

# Launch node through a hidden PowerShell so no console window sits on screen.
$inner = "`$p = Start-Process -FilePath '$nodeExe' -ArgumentList '`"$botPath`"' -WorkingDirectory '$scriptDir' -WindowStyle Hidden -Wait -PassThru; exit `$p.ExitCode"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand $encoded" -WorkingDirectory $scriptDir

$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$keepAlive = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName 'GitWeatherWatcher' -Action $action -Trigger @($atLogon, $keepAlive) -Settings $settings `
    -Description 'GitWeather Telegram bot: answers /now, /rain, ... and sends rain/wind/heat alerts (checks every 10 min).' -Force | Out-Null
Start-ScheduledTask -TaskName 'GitWeatherWatcher'

Write-Host "Installed and started. In Telegram, send /help to your bot." -ForegroundColor Green
Write-Host "Status:   Get-ScheduledTask -TaskName GitWeatherWatcher | Get-ScheduledTaskInfo"
Write-Host "Log:      $(Join-Path $scriptDir 'bot.log')"
Write-Host "Restart:  Stop-ScheduledTask GitWeatherWatcher; Get-CimInstance Win32_Process -Filter `"Name='node.exe'`" | ? CommandLine -like '*telegram-bot.js*' | % { Stop-Process -Id `$_.ProcessId }; Start-ScheduledTask GitWeatherWatcher"
Write-Host "Remove:   Unregister-ScheduledTask -TaskName GitWeatherWatcher -Confirm:`$false"

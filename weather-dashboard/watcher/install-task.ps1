# Registers "GitWeatherWatcher" as a Windows Scheduled Task that keeps the GitWeather Telegram bot
# (telegram-bot.js) running: it answers commands like /now and /rain and runs the rain/wind/heat alert
# check every 10 minutes. Starts at logon, is re-launched within 5 minutes if it ever stops, never runs
# twice (IgnoreNew; a stray second copy exits on its own), and has no window. Re-running this script replaces
# the task in place and restarts the bot.
# Run from a normal PowerShell prompt (no admin needed for a per-user task).
$ErrorActionPreference = 'Stop'

$scriptDir = $PSScriptRoot
$nodeExe = (Get-Command node).Source
$botPath = Join-Path $scriptDir 'telegram-bot.js'

if (-not (Test-Path (Join-Path $scriptDir 'config.json'))) {
    Write-Host "config.json not found. Copy config.example.json to config.json and fill in your Telegram token/chat ID first." -ForegroundColor Yellow
    exit 1
}

# Run node under "conhost --headless" so no window is ever created. A "-WindowStyle Hidden" PowerShell
# wrapper is NOT enough on Windows 11: when Windows Terminal is the default terminal it opens a visible
# window anyway, and closing that window kills the task, so the 5-min keep-alive opened a new one.
# Launching node directly also makes the task's own state = the bot's state (Running while it runs).
# The path is literal on purpose: 32-bit PowerShell can't see System32\conhost.exe, but Task Scheduler (64-bit) can.
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$action = New-ScheduledTaskAction -Execute $conhost -Argument "--headless `"$nodeExe`" `"$botPath`"" -WorkingDirectory $scriptDir

$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$keepAlive = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)

# Stop whatever is running now (old task, old PowerShell wrapper windows, any bot copy) before replacing it.
Stop-ScheduledTask -TaskName 'GitWeatherWatcher' -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*telegram-bot.js*' -or $_.CommandLine -like '*weather-watcher.js*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*-EncodedCommand*' } | ForEach-Object {
    $cmd = $_.CommandLine -replace '.*-EncodedCommand\s+(\S+).*', '$1'
    try { $decoded = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($cmd)) } catch { $decoded = '' }
    if ($decoded -like '*telegram-bot.js*' -or $decoded -like '*weather-watcher.js*') { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

Register-ScheduledTask -TaskName 'GitWeatherWatcher' -Action $action -Trigger @($atLogon, $keepAlive) -Settings $settings `
    -Description 'GitWeather Telegram bot: answers /now, /rain, ... and sends rain/wind/heat alerts (checks every 10 min).' -Force | Out-Null
Start-ScheduledTask -TaskName 'GitWeatherWatcher'

Write-Host "Installed and started. In Telegram, send /help to your bot." -ForegroundColor Green
Write-Host "Status:   Get-ScheduledTask -TaskName GitWeatherWatcher | Get-ScheduledTaskInfo"
Write-Host "Log:      $(Join-Path $scriptDir 'bot.log')"
Write-Host "Restart:  re-run this script (.\install-task.ps1)"
Write-Host "Remove:   Unregister-ScheduledTask -TaskName GitWeatherWatcher -Confirm:`$false"

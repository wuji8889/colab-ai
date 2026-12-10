@echo off
chcp 65001 >nul
set "DIR=%USERPROFILE%\Documents\trend-watch-push"
mkdir "%DIR%" 2>nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$dir = $env:USERPROFILE + '\Documents\trend-watch-push'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; @('README.md','install-trend-watch-push.ps1','trend-watch-push.json','trend-watch-push.mjs','trend-watch-push.ps1','vendor-files.txt') | ForEach-Object { Invoke-WebRequest -Uri ('https://raw.githubusercontent.com/wuji8889/colab-ai/main/trend-watch-push/' + $_) -OutFile (Join-Path $dir $_) }; Set-Location $dir; powershell -ExecutionPolicy Bypass -File install-trend-watch-push.ps1; powershell -ExecutionPolicy Bypass -File trend-watch-push.ps1 -TestRound; Read-Host '试跑完了，按回车关掉窗口'"

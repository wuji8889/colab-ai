@echo off
chcp 65001 >nul
curl.exe -L -o "%USERPROFILE%\Downloads\trend-watch-push.zip" "https://muse.ai/files/1270216732850962/1345981684287709/x4xy0vn3n9352ntyrr9askys/trend-watch-push.zip"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Force '%USERPROFILE%\Downloads\trend-watch-push.zip' -DestinationPath '%USERPROFILE%\Documents'"
powershell -NoProfile -ExecutionPolicy Bypass -File %USERPROFILE%\Documents\trend-watch-push\install-trend-watch-push.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File %USERPROFILE%\Documents\trend-watch-push\trend-watch-push.ps1 -TestRound
pause

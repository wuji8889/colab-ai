# 安装方向变化轮询：下载工作台官方源码（v2.0.0，和电脑上装的工作台同一版）
# 放进本文件夹的 vendor\ 里。只下载文本文件，不改工作台本身。
#
# 用法：先把 trend-watch-push.zip 解压到 文档 文件夹，进去，双击这个文件。
# 也可以在蓝窗口（PowerShell）里跑：
#   powershell -ExecutionPolicy Bypass -File install-trend-watch-push.ps1
$ErrorActionPreference = 'Stop'
$scriptDir = [IO.Path]::GetFullPath($PSScriptRoot)
$vendorDir = Join-Path $scriptDir 'vendor'
New-Item -ItemType Directory -Force -Path $vendorDir | Out-Null

$files = @(
    'chan.ts', 'forecast.ts', 'market-types.ts', 'forecast-types.ts',
    'confluence.ts', 'confluence-types.ts', 'trade-plans.ts',
    'commodity-analysis.ts', 'commodity-session.ts', 'timeframe-context.ts',
    'market-regime.ts', 'equity-calendar.ts', 'equity-calendar-data.ts',
    'equity-four-hour.ts', 'higher-from-primary.ts'
)
$base = 'https://raw.githubusercontent.com/nhovongoc0-max/trend-workbench/v2.0.0/work/chan-market/lib/'
$failed = @()
foreach ($file in $files) {
    $dest = Join-Path $vendorDir $file
    try {
        Invoke-WebRequest -Uri ($base + $file) -OutFile $dest -UseBasicParsing
        $text = Get-Content $dest -Raw -Encoding UTF8
        if (-not $text -or $text.Length -lt 500 -or $text -notmatch 'export ') { throw "文件太小或不对：$file" }
        Write-Host "已下 $file"
    } catch {
        $failed += $file
        Write-Host "失败 $file ：$($_.Exception.Message)"
    }
}
if ($failed.Count -gt 0) {
    Write-Host ""
    Write-Host "有文件没下下来（上面列的）：检查电脑网络/VPN，再跑一次这个安装脚本。"
    Read-Host "按回车关掉窗口" | Out-Null
    exit 1
}

# 检查工作台自带的 Node
$config = Get-Content (Join-Path $scriptDir 'trend-watch-push.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$workbenchDir = $config.workbenchDir -replace '%USERPROFILE%', $env:USERPROFILE
$nodePath = Join-Path $workbenchDir 'runtime\node.exe'
if (-not (Test-Path $nodePath)) {
    Write-Host "警告：找不到工作台自带的 Node：$nodePath"
    Write-Host "确认工作台在 Documents\Trend-Workbench-Windows-x64\趋势判断工作台 里，"
    Write-Host "或者改 trend-watch-push.json 里的 workbenchDir 再跑启动脚本。"
} else {
    Write-Host "工作台自带 Node 找到了：$nodePath"
}

# 检查 Python 和推送脚本
try { python --version } catch { Write-Host "警告：没找到 python，装好 Python 3.11 以上再跑启动脚本。" }
$sendScript = $config.sendScript -replace '%USERPROFILE%', $env:USERPROFILE
if (-not (Test-Path $sendScript)) {
    Write-Host "警告：找不到推送脚本：$sendScript"
    Write-Host "先确认 wecom_aibot_send.py 在文档里，或者改 trend-watch-push.json 里的 sendScript。"
} else {
    Write-Host "推送脚本找到了：$sendScript"
}

Write-Host ""
Write-Host "装好了。下一步："
Write-Host "1. 先开工作台（像平时看盘那样开）。"
Write-Host "2. 再跑试跑一轮（只看方向，不推送）："
Write-Host "     powershell -ExecutionPolicy Bypass -File trend-watch-push.ps1 -TestRound"
Write-Host "3. 试跑显示的方向和工作台屏幕上的一致，就正式跑："
Write-Host "     powershell -ExecutionPolicy Bypass -File trend-watch-push.ps1"
Write-Host "   关掉这个窗口就停推；电脑关了、工作台关了也停推。"
Read-Host "按回车关掉窗口" | Out-Null

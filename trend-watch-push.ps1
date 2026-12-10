param(
    [switch]$TestRound
)

# 启动方向变化轮询：用工作台自带的 Node，不用另装 Node。
$ErrorActionPreference = 'Stop'
$scriptDir = [IO.Path]::GetFullPath($PSScriptRoot)
$config = Get-Content (Join-Path $scriptDir 'trend-watch-push.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$workbenchDir = $config.workbenchDir -replace '%USERPROFILE%', $env:USERPROFILE
$nodePath = Join-Path $workbenchDir 'runtime\node.exe'
if (-not (Test-Path $nodePath)) {
    Write-Host "找不到工作台自带的 Node：$nodePath"
    Write-Host "先确认工作台装在 Documents\Trend-Workbench-Windows-x64\趋势判断工作台 里，"
    Write-Host "或者改 trend-watch-push.json 里的 workbenchDir。"
    Read-Host "按回车关掉窗口" | Out-Null
    exit 1
}
$vendor = Join-Path $scriptDir 'vendor'
if (-not (Test-Path (Join-Path $vendor 'chan.ts'))) {
    Write-Host "vendor 文件夹里缺官方源码文件，先跑 install-trend-watch-push.ps1 装好再启动。"
    Read-Host "按回车关掉窗口" | Out-Null
    exit 1
}
Set-Location $scriptDir
Write-Host "用工作台自带 Node 启动轮询，关掉这个窗口就停推。工作台本身也要开着。"
if ($TestRound) {
    & $nodePath --experimental-strip-types trend-watch-push.mjs --test-round
} else {
    & $nodePath --experimental-strip-types trend-watch-push.mjs
}
Write-Host ""
Write-Host "轮询退出了（上面有原因）。按任意键关掉窗口。"
Read-Host "按回车关掉窗口" | Out-Null

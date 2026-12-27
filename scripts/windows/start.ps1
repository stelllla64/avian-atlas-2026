# 羽迹 AvianAtlas：一键启动网站并打开浏览器（Windows）
# 由根目录的“一键启动.bat”调用。关闭这个窗口，网站就会停止。
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
$env:NEXT_TELEMETRY_DISABLED='1'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location -LiteralPath $Root

function Test-Site($port, [switch]$SameBuild) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/zh" -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -ne 200 -or $r.Content -notmatch 'data-edition="avian-wing"') { return $false }
    # 仅复用本次构建的站点。旧版也有相同的 data-edition，不能仅靠它判断。
    if ($SameBuild) { return ($BuildId -and $r.Content.Contains($BuildId)) }
    return $true
  } catch { return $false }
}
function Test-PortBusy($port) {
  $c = New-Object Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $c.Close() }
}

Write-Host '==========================================' -ForegroundColor Cyan
Write-Host '  羽迹 AvianAtlas · 国赛版' -ForegroundColor Cyan
Write-Host '==========================================' -ForegroundColor Cyan

# 没装依赖或没打包过，先自动安装
$nextBin = Join-Path $Root 'node_modules\next\dist\bin\next'
if (-not (Test-Path $nextBin) -or -not (Test-Path (Join-Path $Root '.next\BUILD_ID'))) {
  if ($VerifyOnly) { throw '缺少预构建文件或依赖。' }
  Write-Host '第一次使用，先自动安装和打包……' -ForegroundColor Yellow
  & (Join-Path $PSScriptRoot 'setup.ps1') -FromStart
  if ($LASTEXITCODE -ne 0) { Write-Host '安装没有完成，无法启动。' -ForegroundColor Red; exit 1 }
}
# 离线版自带 runtime\node.exe，优先使用；否则用电脑上安装的 Node.js
$node = Join-Path $Root 'runtime\node.exe'
if (-not (Test-Path $node)) {
  if ($VerifyOnly) { throw '缺少本地 Node。' }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host '没有找到 Node.js，请先双击“一键安装.bat”。' -ForegroundColor Red; exit 1
  }
  $node = 'node'
}

# 单独的端口段，避免误打开原版；测试只验证本次新启动的站点。
$BuildId = (Get-Content -LiteralPath (Join-Path $Root '.next\BUILD_ID') -Raw).Trim()
$port = $null
foreach ($p in 3174..3194) {
  if (Test-PortBusy $p) {
    if (!$VerifyOnly -and (Test-Site $p -SameBuild)) {
      $url = "http://127.0.0.1:$p/zh"
      Write-Host "网站已经在运行，直接打开：$url" -ForegroundColor Green
      Start-Process $url
      exit 0
    }
    continue
  }
  $port = $p; break
}
if (-not $port) { Write-Host '3174~3194 端口都被占用，请关闭一些程序后重试。' -ForegroundColor Red; exit 1 }

$url = "http://127.0.0.1:$port/zh"
Write-Host "正在启动网站（端口 $port）……"
$startOptions = @{NoNewWindow=$true}
if ($VerifyOnly) { $startOptions = @{WindowStyle='Hidden'} }
$server = Start-Process -FilePath $node -ArgumentList @("`"$nextBin`"", 'start', '-p', "$port", '-H', '127.0.0.1') -WorkingDirectory $Root @startOptions -PassThru

$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 1
  if ($server.HasExited) { break }
  if (Test-Site $port) { $ready = $true; break }
}
if (-not $ready) {
  Write-Host '网站没能启动。可以先双击“一键安装.bat”重新安装，再试一次。' -ForegroundColor Red
  if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
  exit 1
}

if ($VerifyOnly) {
  try {
    foreach ($page in @('zh','zh/partners','en/partners','zh/listen','zh/species/alauda-arvensis','zh/atlas?bird=alauda-arvensis&month=4','en')) {
      $res = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port/$page" -TimeoutSec 12
      if ($res.StatusCode -ne 200 -or $res.Content -notmatch 'data-edition="avian-wing"') { throw "页面未通过：$page" }
      Write-Host "OK $page"
    }
    $index = Invoke-RestMethod -Uri "http://127.0.0.1:$port/data/index.json" -TimeoutSec 12
    if (!$index.species.Count) { throw '物种索引为空。' }
    Write-Host "OK $($index.species.Count) species"
  } finally {
    if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
  }
  exit 0
}
Start-Process $url
Write-Host ''
Write-Host '==========================================' -ForegroundColor Green
Write-Host "  网站已打开：$url" -ForegroundColor Green
Write-Host '  使用期间请不要关闭这个窗口；关闭窗口即停止网站。' -ForegroundColor Green
Write-Host '==========================================' -ForegroundColor Green
Wait-Process -Id $server.Id

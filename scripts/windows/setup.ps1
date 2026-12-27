# 羽迹国赛版。Windows PowerShell 5.1 / PowerShell 7；无需全局 npm、pnpm、管理员权限。
param([switch]$FromStart,[switch]$Launch)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$Root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
Set-Location -LiteralPath $Root
$Runtime=Join-Path $Root 'runtime'
$Node=Join-Path $Runtime 'node.exe'
$Pn=Join-Path $Runtime 'pnpm-11.25.0.tgz'
$Cli=Join-Path $Runtime 'package\bin\pnpm.mjs'
$Next=Join-Path $Root 'node_modules\next\dist\bin\next'
$Build=Join-Path $Root '.next\BUILD_ID'
$env:NEXT_TELEMETRY_DISABLED='1'
$env:CI='true'
$env:PNPM_DISABLE_SELF_UPDATE_CHECK='1'
function Say($s){ Write-Host "`n$s" -ForegroundColor Cyan }
function Verified($file,$hash,$alg) {
  return ((Test-Path -LiteralPath $file -PathType Leaf) -and ((Get-FileHash -LiteralPath $file -Algorithm $alg).Hash -eq $hash))
}
function Fetch($url,$file,$hash,$alg) {
  if (Verified $file $hash $alg) {Write-Host "  校验通过：$(Split-Path -Leaf $file)";return}
  $temp=$file+'.part'
  Write-Host "  获取：$url"
  $curl=Join-Path $env:SystemRoot 'System32\curl.exe'
  $done=$false
  if (Test-Path -LiteralPath $curl){
    & $curl -fSLsS --proto '=https' --proto-redir '=https' --connect-timeout 18 --max-time 240 --retry 1 -o $temp $url
    $done=($LASTEXITCODE -eq 0)
  }
  if (!$done){
    [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 250 -OutFile $temp
  }
  if (!(Verified $temp $hash $alg)) {throw "文件未通过 $alg 校验，已停止，不会运行：$url"}
  Move-Item -Force -LiteralPath $temp -Destination $file
}
try {
  Write-Host "羽迹 AvianAtlas | 国赛作品 · Windows x64 联网安装" -ForegroundColor Green
  Write-Host "目录：$Root"
  if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -and $env:PROCESSOR_ARCHITEW6432 -ne 'AMD64') {throw '此脚本仅用于 Windows x64。其他系统请参照 README 手动安装。'}
  foreach ($rel in @('package.json','pnpm-lock.yaml','pnpm-workspace.yaml','next.config.ts','data\rag\passages.json','data\rag\vectors.bin','public\data\index.json','public\models\birdnet\model.json')) {
    if (!(Test-Path -LiteralPath (Join-Path $Root $rel))) {throw "缺少 $rel，请将整个 ZIP 完整解压到新的短路径。"}
  }
  if ((Test-Path -LiteralPath $Build) -and (Test-Path -LiteralPath $Next) -and (Test-Path -LiteralPath $Node)) {
    Write-Host '已有可用构建，跳过安装。修改源码后如需重新构建，请按 README 操作。'
  } else {
    if ((Test-Path -LiteralPath (Join-Path $Root '离线版使用说明.txt')) -and !(Test-Path -LiteralPath (Join-Path $Root '联网版使用说明.txt'))) {
      throw '离线包不完整。请完整解压到新目录，不要混用两个版本。'
    }
    if ($Root.Length -gt 80) {Write-Warning '目录较深。若遇到路径过长，请改用 D:\Atlas 等短目录。'}
    if ((Get-PSDrive -Name $Root.Substring(0,1)).Free -lt 3GB) { Write-Warning '建议磁盘至少保留 3 GB 的可用空间。' }
    [IO.Directory]::CreateDirectory($Runtime) | Out-Null
    Say '[1/4] 下载并校验 Node.js 24.21.0（不改系统安装）'
    Fetch 'https://nodejs.org/dist/v24.21.0/win-x64/node.exe' $Node 'BA4E6D110E8C1592A1ECD390F6B05F3DA124B13871A5BE62B341A07A853C6C32' 'SHA256'
    $env:Path=$Runtime+';'+$env:Path
    & $Node --version
    if ($LASTEXITCODE -ne 0) {throw 'Node.js 无法运行。'}
    Say '[2/4] 下载并校验 pnpm 11.25.0'
    Fetch 'https://registry.npmjs.org/pnpm/-/pnpm-11.25.0.tgz' $Pn '5CDE925B4F075F725EB71FBAE18A42FFE784524789F19B61C731CB8721EC28AAEE160E01A8D5AF4FEDB2A42CDBF300EFE23DB356B0D4A17B4D63E11F8AB7C956' 'SHA512'
    & (Join-Path $env:SystemRoot 'System32\tar.exe') -xzf $Pn -C $Runtime
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $Cli)) {throw '解压 pnpm 失败，请使用有内置 tar.exe 的 Windows 10/11 x64。'}
    & $Node $Cli --version
    if ($LASTEXITCODE -ne 0) {throw 'pnpm 启动失败。'}
    Say '[3/4] 下载锁定版本的依赖，请保持联网'
    & $Node $Cli install --frozen-lockfile --registry=https://registry.npmjs.org/ --reporter=append-only
    if ($LASTEXITCODE -ne 0) {
       Write-Warning '官方包源安装失败，改用 npmmirror；版本和完整性仍以锁文件为准。'
       & $Node $Cli install --frozen-lockfile --registry=https://registry.npmmirror.com/ --reporter=append-only
    }
    if (($LASTEXITCODE -ne 0) -or !(Test-Path -LiteralPath $Next)) {throw '安装依赖未完成，请检查网络、磁盘或直接使用独立的 Windows 离线版。'}
    Say '[4/4] 本地构建网站。首次构建需要一些时间，请保留此窗口'
    & $Node $Next build
    if (($LASTEXITCODE -ne 0) -or !(Test-Path -LiteralPath $Build)) {throw '未能完成构建，请检查上方信息。也可直接使用独立的 Windows 离线版。'}
  }
  Write-Host '安装已完成。下次直接双击「一键启动.bat」。' -ForegroundColor Green
  if ($Launch -and !$FromStart) { & (Join-Path $PSScriptRoot 'start.ps1') }
  exit 0
} catch {
  Write-Host "安装未完成：$($_.Exception.Message)" -ForegroundColor Red
  Write-Host '请完整解压到短路径后重试。不要覆盖其他版本；现场评审推荐直接使用离线版。'
  exit 1
}

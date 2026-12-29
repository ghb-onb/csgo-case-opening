$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tpl = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot "template.html"), [System.Text.Encoding]::UTF8)
$db  = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot "db.json"), [System.Text.Encoding]::UTF8)
$app = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot "app.js"), [System.Text.Encoding]::UTF8)

$tpl = $tpl.Replace('/*__DB__*/', 'window.DB=' + $db + ';')
$tpl = $tpl.Replace('/*__APP__*/', $app)

$out = Join-Path $root "index.html"
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($out, $tpl, $utf8)
"built: $out  $([Math]::Round((Get-Item $out).Length/1024,1)) KB"

# ============ 构建后自动发布：提交并推 main + gh-pages ============
# Pages 从 gh-pages 分支发布，所以两个分支都要推；不推 gh-pages 线上还是旧版本。
function Test-Port([string]$hostName, [int]$port) {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $c.Connect($hostName, $port); $c.Close(); return $true } catch { return $false }
}

function Get-GitProxyArgs {
  # .gitconfig 里可能有 http.https://github.com.proxy 指向一个已经关掉的代理端口，
  # 此时回退到系统代理（$env:http_proxy），只对本次命令生效，不改全局配置。
  $cfg = git config --global --get http.https://github.com.proxy 2>$null
  if (-not $cfg) { return @() }
  $port = 0
  if ($cfg -match ':(\d+)\s*$') { $port = [int]$Matches[1] }
  if ($port -gt 0 -and (Test-Port '127.0.0.1' $port)) { return @() }
  if ($env:http_proxy) {
    Write-Host "  git 代理 $cfg 不可用，临时改用 $env:http_proxy" -ForegroundColor Yellow
    return @('-c', "http.https://github.com.proxy=$env:http_proxy", '-c', "https.https://github.com.proxy=$env:http_proxy")
  }
  Write-Warning "git 代理 $cfg 不可用，且没有可回退的系统代理，推送可能失败"
  return @()
}

if (Test-Path (Join-Path $root '.git')) {
  Push-Location $root
  try {
    $remote = git remote get-url origin 2>$null
    if (-not $remote) {
      Write-Warning '没有配置 origin 远端，跳过自动发布'
    } else {
      $pa = Get-GitProxyArgs
      $dirty = git status --porcelain
      if ($dirty) {
        git add -A
        git commit -q -m "build: 重新生成 index.html ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
        "committed: $(git log --oneline -1)"
      } else {
        'no changes to commit'
      }
      git @pa push origin main
      if ($LASTEXITCODE -ne 0) { throw 'push main 失败' }
      git @pa push origin main:gh-pages
      if ($LASTEXITCODE -ne 0) { throw 'push gh-pages 失败' }
      'published: main + gh-pages'
    }
  } catch {
    Write-Warning "自动发布失败：$($_.Exception.Message)。构建产物已生成，可稍后手动 git push。"
  } finally {
    Pop-Location
  }
}

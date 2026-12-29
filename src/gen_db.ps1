$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = if (Test-Path (Join-Path $root 'data')) { Join-Path $root 'data' } else { Join-Path $root '_data' }

function Ensure-Data([string]$path, [string]$url) {
  if (Test-Path $path) { return }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  "downloading $(Split-Path -Leaf $path) ..."
  Invoke-WebRequest -Uri $url -OutFile $path -TimeoutSec 600
}
$api = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api'
Ensure-Data (Join-Path $dataDir 'crates_zh.json') "$api/zh-CN/crates.json"
Ensure-Data (Join-Path $dataDir 'crates.json')    "$api/en/crates.json"
Ensure-Data (Join-Path $dataDir 'skins_zh.json')  "$api/zh-CN/skins.json"

$zh = Get-Content (Join-Path $dataDir 'crates_zh.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$en = Get-Content (Join-Path $dataDir 'crates.json')    -Raw -Encoding UTF8 | ConvertFrom-Json
$skins = Get-Content (Join-Path $dataDir 'skins_zh.json') -Raw -Encoding UTF8 | ConvertFrom-Json

# 箱子真实价（Steam 市场人民币最低价），没抓到就用兜底价
$priceFile = Join-Path $dataDir 'case_prices.json'
$prices = @{}
if (Test-Path $priceFile) {
  $o = Get-Content $priceFile -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($p in $o.PSObject.Properties) { $prices[$p.Name] = [double]$p.Value }
}

# 皮肤索引：中文名 -> min_float / max_float / 是否支持 StatTrak
$idx = @{}
foreach ($s in $skins) {
  $idx[$s.name] = @{
    lo = if ($null -ne $s.min_float) { [double]$s.min_float } else { 0.0 }
    hi = if ($null -ne $s.max_float) { [double]$s.max_float } else { 1.0 }
    st = [bool]$s.stattrak
  }
}

function Get-RarityIdx([string]$color) {
  switch ($color.ToLower()) {
    '#4b69ff' { return 0 }
    '#8847ff' { return 1 }
    '#d32ce6' { return 2 }
    '#eb4b4b' { return 3 }
    default   { return 4 }
  }
}
function Get-Seed([string]$s) {
  $h = 0
  for ($i = 0; $i -lt $s.Length; $i++) { $h = (($h * 37) + [int]$s[$i]) % 100003 }
  return $h
}
$ranges = @(@(1.2, 6.0), @(4.0, 20.0), @(22.0, 95.0), @(150.0, 620.0), @(600.0, 2400.0))
function Get-Hash([string]$url) {
  if (-not $url) { return '' }
  $parts = $url.Split('/')
  return $parts[$parts.Length - 1]
}
function New-Entry($item, [int]$ri, [double]$mult) {
  $seed = Get-Seed $item.name
  $lo = $ranges[$ri][0]; $hi = $ranges[$ri][1]
  $val = [Math]::Round(($lo + ($seed / 100003.0) * ($hi - $lo)) * $mult, 1)
  $w = $idx[$item.name]
  if (-not $w) { $w = @{ lo = 0.0; hi = 1.0; st = $true } }
  return [ordered]@{
    n = $item.name
    r = $ri
    h = (Get-Hash $item.image)
    v = $val
    f0 = [Math]::Round($w.lo, 4)
    f1 = [Math]::Round($w.hi, 4)
    s = $(if ($w.st) { 1 } else { 0 })
  }
}

$enById = @{}
foreach ($c in $en) { $enById[$c.id] = $c }

$rarePool = @{}
$rareOrder = New-Object System.Collections.ArrayList
$cases = New-Object System.Collections.ArrayList
$missingFloat = 0
$noRare = @()

# 全部 42 口需钥匙武器箱，按上线时间倒序
$caseList = @()
foreach ($c in ($zh | Where-Object { $_.type -eq 'Case' })) {
  $year = 0
  $txt = [string]$c.first_sale_date
  if ($txt -match '^\s*(\d{4})') { $year = [int]$Matches[1] }
  $dt = [datetime]::MinValue
  if ($txt) { [void][datetime]::TryParse($txt, [System.Globalization.CultureInfo]::InvariantCulture, 'None', [ref]$dt) }
  $caseList += [pscustomobject]@{ c = $c; year = $year; dt = $dt; idx = $caseList.Count }
}
$caseList = $caseList | Sort-Object @{ Expression = 'dt'; Descending = $true }, @{ Expression = 'idx'; Descending = $true }

foreach ($entry in $caseList) {
  $c = $entry.c
  $year = $entry.year
  $mult = if ($year -le 2014) { 1.55 } elseif ($year -le 2015) { 1.3 } elseif ($year -le 2017) { 1.1 } else { 1.0 }

  $items = New-Object System.Collections.ArrayList
  foreach ($it in $c.contains) {
    $ri = Get-RarityIdx $it.rarity.color
    if (-not $idx[$it.name]) { $missingFloat++ }
    [void]$items.Add((New-Entry $it $ri $mult))
  }

  $rareRefs = New-Object System.Collections.ArrayList
  foreach ($it in $c.contains_rare) {
    if (-not $rarePool.ContainsKey($it.id)) {
      if (-not $idx[$it.name]) { $missingFloat++ }
      $rarePool[$it.id] = (New-Entry $it 4 $mult)
      [void]$rareOrder.Add($it.id)
    }
    [void]$rareRefs.Add($rareOrder.IndexOf($it.id))
  }
  if ($rareRefs.Count -eq 0) { $noRare += $c.name }

  $hname = $enById[$c.id].market_hash_name
  $price = 0.0
  if ($hname -and $prices.ContainsKey($hname)) { $price = $prices[$hname] }
  if ($price -le 0) { $price = 3.0 }

  [void]$cases.Add([ordered]@{
    id   = $c.id
    n    = $c.name
    y    = $year
    p    = $price
    img  = (Get-Hash $c.image)
    hn   = $hname
    items = $items
    rare = $rareRefs
  })
}

$db = [ordered]@{
  cases    = $cases
  rarePool = @($rareOrder | ForEach-Object { $rarePool[$_] })
}

$json = $db | ConvertTo-Json -Depth 8 -Compress
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'db.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
"cases: $($cases.Count)  rarePool: $($rareOrder.Count)  size: $([Math]::Round($json.Length/1024,1)) KB"
"missing float info: $missingFloat"
if ($noRare.Count) { "no rare pool: " + ($noRare -join ', ') }

# 每箱 ROI 体检（ordered dict 需转成对象后才能按属性过滤）
$rareObjs = @($db['rarePool'] | ForEach-Object { [pscustomobject]$_ })
foreach ($c in $cases) {
  $ev = 0.0
  $probs = @(0.79923, 0.15985, 0.03197, 0.00639)
  $its = @($c['items'] | ForEach-Object { [pscustomobject]$_ })
  for ($i = 0; $i -lt 4; $i++) {
    $tier = @($its | Where-Object { $_.r -eq $i })
    if ($tier.Count) { $ev += $probs[$i] * ($tier | Measure-Object -Property v -Average).Average }
  }
  $rareItems = @($c['rare'] | ForEach-Object { $rareObjs[$_] })
  if ($rareItems.Count) { $ev += 0.00256 * ($rareItems | Measure-Object -Property v -Average).Average }
  $cost = 17.0 + $c.p
  "{0,-26} 箱价{1,8:N2} 成本{2,8:N2} EV{3,8:N2} ROI{4,6:N1}%" -f $c.n, $c.p, $cost, $ev, ($ev / $cost * 100)
}

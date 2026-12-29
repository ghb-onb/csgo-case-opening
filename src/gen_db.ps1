$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root "data"
$zhFile = Join-Path $dataDir "crates_zh.json"
if (-not (Test-Path $zhFile)) {
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  $u = "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/zh-CN/crates.json"
  "downloading crates_zh.json ..."
  Invoke-WebRequest -Uri $u -OutFile $zhFile
}
$zh = Get-Content $zhFile -Raw -Encoding UTF8 | ConvertFrom-Json

$pick = @(
  @{ id='crate-4001'; price=42.0 },
  @{ id='crate-4018'; price=9.5 },
  @{ id='crate-4061'; price=8.5 },
  @{ id='crate-4288'; price=22.0 },
  @{ id='crate-4351'; price=5.2 },
  @{ id='crate-4471'; price=0.7 },
  @{ id='crate-4548'; price=1.3 },
  @{ id='crate-4598'; price=1.4 },
  @{ id='crate-4698'; price=0.9 },
  @{ id='crate-4747'; price=0.35 },
  @{ id='crate-4818'; price=0.65 },
  @{ id='crate-4846'; price=0.55 },
  @{ id='crate-4880'; price=2.4 },
  @{ id='crate-4904'; price=1.9 },
  @{ id='crate-7003'; price=1.5 },
  @{ id='crate-7007'; price=1.7 }
)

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

$ranges = @(
  @(1.2, 6.0),
  @(4.0, 20.0),
  @(22.0, 95.0),
  @(150.0, 620.0),
  @(600.0, 2400.0)
)

function Get-Hash([string]$url) {
  if (-not $url) { return '' }
  $parts = $url.Split('/')
  return $parts[$parts.Length - 1]
}

$rarePool = @{}
$rareOrder = New-Object System.Collections.ArrayList
$cases = New-Object System.Collections.ArrayList

foreach ($p in $pick) {
  $c = $zh | Where-Object { $_.id -eq $p.id } | Select-Object -First 1
  if (-not $c) { throw "case not found $($p.id)" }
  $year = [int]($c.first_sale_date.Split('/')[0].Split('-')[0])
  $mult = if ($year -le 2014) { 1.55 } elseif ($year -le 2015) { 1.3 } elseif ($year -le 2017) { 1.1 } else { 1.0 }

  $items = New-Object System.Collections.ArrayList
  foreach ($it in $c.contains) {
    $ri = Get-RarityIdx $it.rarity.color
    $seed = Get-Seed $it.name
    $lo = $ranges[$ri][0]; $hi = $ranges[$ri][1]
    $val = [Math]::Round(($lo + ($seed / 100003.0) * ($hi - $lo)) * $mult, 1)
    [void]$items.Add([ordered]@{
      n = $it.name
      r = $ri
      h = (Get-Hash $it.image)
      v = $val
    })
  }

  $rareRefs = New-Object System.Collections.ArrayList
  foreach ($it in $c.contains_rare) {
    if (-not $rarePool.ContainsKey($it.id)) {
      $seed = Get-Seed $it.name
      $lo = $ranges[4][0]; $hi = $ranges[4][1]
      $val = [Math]::Round(($lo + ($seed / 100003.0) * ($hi - $lo)) * $mult, 1)
      $rarePool[$it.id] = [ordered]@{ n = $it.name; r = 4; h = (Get-Hash $it.image); v = $val }
      [void]$rareOrder.Add($it.id)
    }
    [void]$rareRefs.Add($rareOrder.IndexOf($it.id))
  }

  [void]$cases.Add([ordered]@{
    id = $c.id
    n = $c.name
    y = $year
    p = $p.price
    img = (Get-Hash $c.image)
    items = $items
    rare = $rareRefs
  })
}

$db = [ordered]@{
  cases = $cases
  rarePool = @($rareOrder | ForEach-Object { $rarePool[$_] })
}

$json = $db | ConvertTo-Json -Depth 8 -Compress
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot "db.json"), $json, $utf8)
"cases: $($cases.Count)  rarePool: $($rareOrder.Count)  size: $($json.Length)"

# 统计各箱期望值
foreach ($c in $cases) {
  $ev = 0.0
  $probs = @(0.7992, 0.1598, 0.032, 0.0064)
  for ($i = 0; $i -lt 4; $i++) {
    $tier = $c['items'] | Where-Object { $_.r -eq $i }
    if ($tier) {
      $avg = ($tier | Measure-Object -Property v -Average).Average
      $ev += $probs[$i] * $avg
    }
  }
  $rareItems = @($c['rare'] | ForEach-Object { $db['rarePool'][$_] })
  if ($rareItems.Count -gt 0) {
    $avgR = ($rareItems | Measure-Object -Property v -Average).Average
    $ev += 0.0026 * $avgR
  }
  $cost = 17.0 + $c.p
  "{0,-16} cost={1,6:N2} EV={2,6:N2} ROI={3,5:N1}%" -f $c.n, $cost, $ev, ($ev / $cost * 100)
}

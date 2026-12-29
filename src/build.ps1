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

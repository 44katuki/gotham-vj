<#
    GOTHAM VJ — indexation locale récursive des assets (v1.0.0).

    Usage : clic droit sur ce fichier → « Exécuter avec PowerShell ».
    Sans aucun prérequis : PowerShell natif, aucune installation.

    Catégories scannées récursivement en local (ordre numérique naturel) :
      - assets/symboles/  (symboles + logos fusionnés)
      - assets/cyber/     (visuels CYBER)
      - assets/graff/     (visuels GRAFF)
      - assets/overlay/   (textures grunge overlay, alias assets/overlays/)
      - assets/textures/  (textures de filtres)
      - assets/polices/   (polices Gotham .otf/.ttf)

    Calcule avec précision `alpha` (transparence réelle sur PNG détourés) et
    `dark` (luminance calculée UNIQUEMENT sur les pixels non transparents),
    puis écrit assets/manifest.json, assets/manifest.js et assets/masks.js.
#>

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path -Parent $PSScriptRoot
$AssetsDir = Join-Path $Root 'assets'
if (-not (Test-Path $AssetsDir)) { New-Item -ItemType Directory -Path $AssetsDir | Out-Null }

$ImageExtensions = @('.png', '.jpg', '.jpeg', '.webp')
$FontExtensions = @('.otf', '.ttf')

$ScanCategories = @(
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Create = $true },
    [pscustomobject]@{ Type = 'cyber';   Dir = 'cyber';    Create = $true },
    [pscustomobject]@{ Type = 'graff';   Dir = 'graff';    Create = $true },
    [pscustomobject]@{ Type = 'overlay'; Dir = 'overlay';  Create = $true },
    [pscustomobject]@{ Type = 'overlay'; Dir = 'overlays'; Create = $false },
    [pscustomobject]@{ Type = 'texture'; Dir = 'textures'; Create = $true }
)

foreach ($cat in $ScanCategories) {
    if (-not $cat.Create) { continue }
    $catDir = Join-Path $AssetsDir $cat.Dir
    if (-not (Test-Path $catDir)) { New-Item -ItemType Directory -Path $catDir | Out-Null }
}

function Get-NaturalSortKey {
    param([string]$Text)
    return [regex]::Replace($Text.ToLower(), '\d+', { param($m) $m.Value.PadLeft(8, '0') })
}

function ConvertTo-Slug {
    param([string]$Text)
    $clean = [IO.Path]::GetFileNameWithoutExtension($Text)
    $clean = $clean -replace '^GTHM_', '' -replace '^LOGO\s+', '' -replace '^CYBER[\s_]*', '' -replace '[\s_]+', '-' -replace '[^a-zA-Z0-9\-]', ''
    $clean = $clean.Trim('-').ToLower()
    if (-not $clean) { $clean = 'item' }
    return $clean
}

function Get-AssetKey {
    param($Item)

    $base = [IO.Path]::GetFileNameWithoutExtension($Item.Name)
    switch ($Item.Type) {
        'symbole' {
            if ($base -match '^\d+$') { return 'sym-' + $base.PadLeft(2, '0') }
            return 'sym-' + (ConvertTo-Slug $Item.Name)
        }
        'cyber' {
            if ($base -match '^CYBER[\s_]*(\d+)$') { return 'cyber-' + $Matches[1].PadLeft(2, '0') }
            return 'cyber-' + (ConvertTo-Slug $Item.Name)
        }
        'graff' {
            if ($base -match '^\d+$') { return 'graff-' + $base.PadLeft(2, '0') }
            return 'graff-' + (ConvertTo-Slug $Item.Name)
        }
        'overlay' {
            return 'ov-' + (ConvertTo-Slug $Item.Name)
        }
        'texture' {
            $tbase = ($base -replace '^TEXTURE_', '')
            return 'tex-' + (ConvertTo-Slug $tbase)
        }
        'police' {
            return 'police-' + ($Item.Name -replace '^Gotham-', '' -replace '\.(otf|ttf)$', '').ToLower()
        }
        default { return ConvertTo-Slug $Item.Name }
    }
}

function Get-ImageInfo {
    param([string]$Path, [switch]$WithMask)

    $result = [pscustomobject]@{ Alpha = $true; Dark = $false; Mask = $null }
    try { Add-Type -AssemblyName System.Drawing -ErrorAction Stop } catch { return $result }
    try {
        $bitmap = [System.Drawing.Bitmap]::FromFile($Path)
        $w = $bitmap.Width
        $h = $bitmap.Height

        $minX = $w; $minY = $h; $maxX = -1; $maxY = -1
        $transparentCount = 0; $borderTransparent = 0
        $sumInk = 0; $inkCount = 0; $count = 0
        $step = [math]::Max(1, [math]::Min(6, [math]::Floor([math]::Min($w, $h) / 40)))
        for ($y = 0; $y -lt $h; $y += $step) {
            for ($x = 0; $x -lt $w; $x += $step) {
                $p = $bitmap.GetPixel($x, $y)
                $count++
                if ($p.A -lt 245) {
                    $transparentCount++
                    if ($x -lt $step * 2 -or $y -lt $step * 2 -or $x -ge $w - $step * 2 -or $y -ge $h - $step * 2) {
                        $borderTransparent++
                    }
                }
                if ($p.A -gt 12) {
                    if ($x -lt $minX) { $minX = $x }
                    if ($x -gt $maxX) { $maxX = $x }
                    if ($y -lt $minY) { $minY = $y }
                    if ($y -gt $maxY) { $maxY = $y }
                }
                # Luminance calculée STRICTEMENT sur les pixels non transparents (p.A > 40).
                if ($p.A -gt 40) {
                    $sumInk += 0.2126 * $p.R + 0.7152 * $p.G + 0.0722 * $p.B
                    $inkCount++
                }
            }
        }
        if ($maxX -lt 0) { $minX = 0; $minY = 0; $maxX = $w - 1; $maxY = $h - 1 }
        $transRatio = if ($count -gt 0) { $transparentCount / $count } else { 0 }
        $avgInk = if ($inkCount -gt 0) { $sumInk / $inkCount } else { 255 }

        $result.Alpha = ($transRatio -gt 0.015) -or ($borderTransparent -gt 2)
        $result.Dark = ($avgInk -lt 95)

        if ($WithMask) {
            $srcW = [math]::Max(4, $maxX - $minX + 1)
            $srcH = [math]::Max(4, $maxY - $minY + 1)
            $small = New-Object System.Drawing.Bitmap 64, 64
            $graphics = [System.Drawing.Graphics]::FromImage($small)
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.Clear([System.Drawing.Color]::Transparent)
            $dest = New-Object System.Drawing.Rectangle 0, 0, 64, 64
            $src = New-Object System.Drawing.Rectangle $minX, $minY, $srcW, $srcH
            $graphics.DrawImage($bitmap, $dest, $src, [System.Drawing.GraphicsUnit]::Pixel)
            $graphics.Dispose()

            $bytes = New-Object byte[] 4096
            for ($y = 0; $y -lt 64; $y++) {
                for ($x = 0; $x -lt 64; $x++) {
                    $pixel = $small.GetPixel($x, $y)
                    if ($result.Alpha) {
                        $ink = $pixel.A
                    } else {
                        $mx = [math]::Max($pixel.R, [math]::Max($pixel.G, $pixel.B))
                        $ink = [math]::Min(255, [math]::Max(0, ($mx - 30)) * 255 / 225)
                    }
                    $bytes[$y * 64 + $x] = [byte][math]::Max(0, [math]::Min(255, [math]::Round($ink)))
                }
            }
            $small.Dispose()
            $result.Mask = [Convert]::ToBase64String($bytes)
        }

        $bitmap.Dispose()
        return $result
    } catch {
        return $result
    }
}

function Save-Utf8NoBom {
    param([string]$Path, [string]$Content)
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($Path, $Content, $encoding)
}

function ConvertTo-JsonString {
    param([string]$Value)
    return ($Value -replace '\\', '\\\\' -replace '"', '\"')
}

Write-Host ''
Write-Host '  GOTHAM VJ — scan local récursif des assets (v1.0.0)' -ForegroundColor Magenta
Write-Host '  ---------------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

$Items = New-Object System.Collections.ArrayList

# 1) Scan images (symboles, cyber, graff, textures) en ordre naturel
foreach ($cat in $ScanCategories) {
    $baseDir = Join-Path $AssetsDir $cat.Dir
    if (-not (Test-Path $baseDir)) { continue }
    $files = Get-ChildItem -LiteralPath $baseDir -Recurse -File |
        Where-Object { ($ImageExtensions -contains $_.Extension.ToLower()) -and ($_.Length -gt 0) } |
        Sort-Object { Get-NaturalSortKey $_.Name }

    foreach ($file in $files) {
        $relDir = $file.DirectoryName.Substring($AssetsDir.Length).TrimStart('\', '/') -replace '\\', '/'
        [void]$Items.Add([pscustomobject]@{ Type = $cat.Type; Dir = $relDir; Name = $file.Name })
        Write-Host ('  [' + $cat.Type.PadRight(7) + '] assets/' + $relDir + '/' + $file.Name) -ForegroundColor Cyan
    }
}

# 2) Scan polices (.otf / .ttf)
$fontsDir = Join-Path $AssetsDir 'polices'
if (Test-Path $fontsDir) {
    $fonts = Get-ChildItem -LiteralPath $fontsDir -File |
        Where-Object { ($FontExtensions -contains $_.Extension.ToLower()) -and ($_.Length -gt 0) } |
        Sort-Object Name
    foreach ($file in $fonts) {
        [void]$Items.Add([pscustomobject]@{ Type = 'police'; Dir = 'polices'; Name = $file.Name })
        Write-Host ('  [police ] assets/polices/' + $file.Name) -ForegroundColor DarkGray
    }
}

# 3) Attribution d'IDs uniques + Analyse des images
$usedKeys = @{}
$resolved = @()
$infos = @{}
$maskTypes = @('symbole', 'cyber', 'graff')

foreach ($item in $Items) {
    $baseKey = Get-AssetKey $item
    $key = $baseKey
    $suffix = 2
    while ($usedKeys.ContainsKey($key)) {
        $key = $baseKey + '-' + $suffix
        $suffix++
    }
    $usedKeys[$key] = $true

    $resolved += [pscustomobject]@{ Item = $item; Key = $key }

    if ($item.Type -eq 'police') { continue }
    $target = Join-Path (Join-Path $AssetsDir ($item.Dir -replace '/', '\')) $item.Name
    if (-not (Test-Path $target)) { continue }
    $needsMask = $maskTypes -contains $item.Type
    $infos[$key] = Get-ImageInfo -Path $target -WithMask:$needsMask
}

# 4) Manifeste JSON + JS
$stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm')
$assetLines = @()
foreach ($entry in $resolved) {
    $item = $entry.Item
    $key = $entry.Key
    $file = 'assets/' + ($item.Dir -replace '\\', '/') + '/' + $item.Name
    $extra = ''
    if ($item.Type -ne 'police' -and $infos.ContainsKey($key)) {
        $info = $infos[$key]
        $extra = ', "alpha": ' + $info.Alpha.ToString().ToLower() + ', "dark": ' + $info.Dark.ToString().ToLower()
    }
    $assetLines += '    { "id": "' + (ConvertTo-JsonString $key) + '", "type": "' + $item.Type +
        '", "name": "' + (ConvertTo-JsonString $item.Name) + '", "file": "' + (ConvertTo-JsonString $file) + '"' + $extra + ' }'
}
$manifest = "{`n  `"generated`": `"$stamp`",`n  `"assets`": [`n" + ($assetLines -join ",`n") + "`n  ]`n}`n"
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'manifest.json') -Content $manifest
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'manifest.js') -Content ("window.GOTHAM_ASSETS = " + $manifest + ";`n")

# 5) Masques de luminance 64×64 (symboles, cyber, graff)
$maskLines = @()
foreach ($entry in $resolved) {
    $item = $entry.Item
    $key = $entry.Key
    if ($maskTypes -notcontains $item.Type) { continue }
    if (-not $infos.ContainsKey($key)) { continue }
    $mask = $infos[$key].Mask
    if ($null -eq $mask) { continue }
    $maskLines += '  "' + $key + '": "' + $mask + '"'
}
$masks = if ($maskLines.Count -gt 0) { "{`n" + ($maskLines -join ",`n") + "`n}`n" } else { "{`n}`n" }
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'masks.js') -Content ("window.GOTHAM_MASKS = " + $masks + ";`n")

Write-Host ''
Write-Host ("  OK : $($resolved.Count) assets indexés (manifest.json + manifest.js + masks.js).") -ForegroundColor Green

if (-not $env:GOTHAM_VJ_AUTO) {
    Write-Host ''
    Write-Host '  Appuyer sur Entrée pour fermer…' -ForegroundColor DarkGray
    [void][Console]::ReadLine()
}
exit 0

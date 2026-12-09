<#
    GOTHAM VJ — récupération Drive + scan local récursif des assets (v0.5.0).

    Usage : clic droit sur ce fichier → « Exécuter avec PowerShell ».
    Sans aucun prérequis : PowerShell natif, aucune installation.

    Ce script :
      - supprime le dossier / téléchargement Titres PNG (retiré en v0.5.0) ;
      - télécharge les fichiers référencés par ID Drive dans `$DriveItems`
        (Logos, Symboles, Cyber, Graff, Textures, Polices) ;
      - supporte aussi le téléchargement automatique depuis des dossiers Drive
        partagés via `$DriveFolders` (coller l'ID du dossier CYBER, GRAFF ou
        SYMBOLES/NOIR si souhaité) ;
      - scanne RÉCURSIVEMENT et automatiquement tous les fichiers locaux
        (.png, .jpg, .jpeg, .webp) dans :
          assets/logos/
          assets/symboles/  (priorité au sous-dossier NOIR/ s'il contient des PNG)
          assets/cyber/
          assets/graff/
          assets/textures/
      - calcule avec précision `alpha` (transparence réelle sur les PNG détourés)
        et `dark` (luminance calculée UNIQUEMENT sur les pixels non transparents) ;
      - écrit assets/manifest.json, assets/manifest.js et assets/masks.js.
#>

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$Root = Split-Path -Parent $PSScriptRoot
$AssetsDir = Join-Path $Root 'assets'
if (-not (Test-Path $AssetsDir)) { New-Item -ItemType Directory -Path $AssetsDir | Out-Null }

$ImageExtensions = @('.png', '.jpg', '.jpeg', '.webp')
$FontExtensions = @('.otf', '.ttf')

# Catégories scannées récursivement sur le disque.
$ScanCategories = @(
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    DriveFolder = 'LOGOS' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; DriveFolder = 'SYMBOLES' },
    [pscustomobject]@{ Type = 'cyber';   Dir = 'cyber';    DriveFolder = 'CYBER' },
    [pscustomobject]@{ Type = 'graff';   Dir = 'graff';    DriveFolder = 'GRAFF' },
    [pscustomobject]@{ Type = 'texture'; Dir = 'textures'; DriveFolder = 'TEXTURES' }
)

# Dossiers Drive partagés optionnels (coller un ID de dossier Google Drive public pour synchroniser automatiquement).
$DriveFolders = @(
    [pscustomobject]@{ Type = 'cyber';   Dir = 'cyber';    FolderId = '' },
    [pscustomobject]@{ Type = 'graff';   Dir = 'graff';    FolderId = '' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles\NOIR'; FolderId = '' }
)

$Items = New-Object System.Collections.ArrayList
$DriveItems = @(
    # --- LOGOS -------------------------------------------------------------
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_LOGO NO_TEXT.png';  Id = '17wMxbiWgcVYnzRkTkMoovd1USAeFCQKN' },
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_LOGO TEXT.png';     Id = '1Kg3EpWjRq8tZDfgJCvBPrBgy4K7v0uPX' },
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_SOUNDSYSTEM.png';   Id = '192YJ5k-uGVA9uTMrUSaQQH_aN1GIXUkY' },
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_ANTIFA_1.png';      Id = '1GeYPO5GxnZ_ehQ9344lOrOsb-bRMdFdb' },
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_ANTIFA_2.png';      Id = '1IMEfBOvMSAHPTskkeVt45s0HYLsv15jL' },
    [pscustomobject]@{ Type = 'logo';    Dir = 'logos';    Name = 'GTHM_PP_INSTA_ROSE.png'; Id = '1DW8rG9mzmes_o0osMYLz8HJSFLEVp8yd' },

    # --- SYMBOLES (remplacés automatiquement si assets/symboles/NOIR/ contient des PNG transparents) ---
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '1.png';  Id = '19AgHoszDgfF4OQg0kTC3kEL44sQYOYqg' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '2.png';  Id = '10enhSA9-Q4Bl4RxjfmwG9a4uoTaQi9X3' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '3.png';  Id = '12g3Kk74ZmxhHOYQhO1JhhwE77IGL5guD' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '4.png';  Id = '1CGBpo93DDyQFag3uCIMMfSVFDG0Rd5y3' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '5.png';  Id = '1c5j-6xCs83PG35l-EPzrfbuRzX_GKchl' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '6.png';  Id = '1z0MpuqGa5QyK8yafRQ7TT-AwjzErvJmj' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '7.png';  Id = '1lKOK_9oBXnlrETy4Nhu8YDv69RH_MicH' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '8.png';  Id = '1LLUoJoYw6eUNR0qBMOkRWcuTX9Ei5Ttx' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '9.png';  Id = '1BPuFcrdLXkFzeo1z0EyetFa3GEgYkqW-' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '10.png'; Id = '1_zECHO7AkOuqfltdZ9a6MwNo9yoPs1cW' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '11.png'; Id = '1V995wY8mX8-46hZfziuBDNZbJGQ-KNUF' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '12.png'; Id = '1AUdgArshdvEGFLuOsEHCvj22i-MIJ7iP' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '13.png'; Id = '1F2zrJkfpMx2pESWac7N104ZE7SYkCyzw' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '14.png'; Id = '1lXgtKIl9ojWffhQPAgzIo2mjUgMU-gPq' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '15.png'; Id = '1p7F0JqZtlv-GaYAgAaKZAnBej0On8iT7' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '16.png'; Id = '1kHcSH3_BT0Ang-OD-PfAU502Uy7tbiWP' },
    [pscustomobject]@{ Type = 'symbole'; Dir = 'symboles'; Name = '17.png'; Id = '1YxN8vXJ6k_Gt0l5fgQBpp7vOohA7NXFy' },

    # --- CYBER (14 PNG : CYBER_1..12, CYBER_1_ROSE, CYBER_2_ROSE — coller les IDs Drive ou déposer dans assets/cyber/) ---
    # [pscustomobject]@{ Type = 'cyber'; Dir = 'cyber'; Name = 'CYBER_1.png'; Id = '<ID_DRIVE>' },

    # --- GRAFF (MERCH.png, PLAYSTRIES.png, STRASS DIAMOLLY.png — coller les IDs Drive ou déposer dans assets/graff/) ---
    # [pscustomobject]@{ Type = 'graff'; Dir = 'graff'; Name = 'MERCH.png'; Id = '<ID_DRIVE>' },

    # --- TEXTURES ----------------------------------------------------------
    [pscustomobject]@{ Type = 'texture'; Dir = 'textures'; Name = 'TEXTURE_1.png'; Id = '18j6m-IfbZmSnsmds5lf1Ta7KmENraGU1' },
    [pscustomobject]@{ Type = 'texture'; Dir = 'textures'; Name = 'TEXTURE_2.png'; Id = '14tmmBuSqxgOV95rhykilU6eY2NHpK7bV' },
    [pscustomobject]@{ Type = 'texture'; Dir = 'textures'; Name = 'TEXTURE_3.png'; Id = '1sLNEQ1v3mNVU3Lg4C27cuBMmEgOlHshC' },

    # --- POLICES -----------------------------------------------------------
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Medium.otf'; Id = '1w-7Shubx_W9LapsL0Th9zFQQeO24wpqN' },
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Black.otf';  Id = '1maaDv8h_F21LTfiGK0_4FGWleNrPwYIU' },
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Bold.otf';   Id = '1adDWPXz5UG7OFG7fiuyVPqTVQF2cGy7z' },
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Book.otf';   Id = '1c1pO8-1DrJK9gMaJJT14TMBb2IyL-exi' },
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Light.otf';  Id = '1vO8BDj-hg2qjg4T5gooOtobG08rrT6XB' },
    [pscustomobject]@{ Type = 'police';  Dir = 'polices';  Name = 'Gotham-Ultra.otf';  Id = '1t4uWZxjOzDD-3xfgSqcHX49Duov6uFu0' }
)

# Crée tous les sous-dossiers attendus (y compris cyber/, graff/ et symboles/NOIR/).
foreach ($cat in $ScanCategories) {
    $catDir = Join-Path $AssetsDir $cat.Dir
    if (-not (Test-Path $catDir)) { New-Item -ItemType Directory -Path $catDir | Out-Null }
}
$NoirDir = Join-Path (Join-Path $AssetsDir 'symboles') 'NOIR'
if (-not (Test-Path $NoirDir)) { New-Item -ItemType Directory -Path $NoirDir | Out-Null }

function ConvertTo-Slug {
    param([string]$Text)
    $clean = [IO.Path]::GetFileNameWithoutExtension($Text)
    $clean = $clean -replace '^GTHM_', '' -replace '^LOGO\s+', '' -replace '[\s_]+', '-' -replace '[^a-zA-Z0-9\-]', ''
    $clean = $clean.Trim('-').ToLower()
    if (-not $clean) { $clean = 'item' }
    return $clean
}

function Get-AssetKey {
    param($Item)

    switch ($Item.Type) {
        'logo' {
            return 'logo-' + (ConvertTo-Slug $Item.Name)
        }
        'symbole' {
            $base = [IO.Path]::GetFileNameWithoutExtension($Item.Name)
            if ($base -match '^\d+$') { return 'sym-' + $base.PadLeft(2, '0') }
            return 'sym-' + (ConvertTo-Slug $Item.Name)
        }
        'cyber' {
            return 'cyber-' + (ConvertTo-Slug $Item.Name)
        }
        'graff' {
            return 'graff-' + (ConvertTo-Slug $Item.Name)
        }
        'texture' {
            $base = ([IO.Path]::GetFileNameWithoutExtension($Item.Name) -replace '^TEXTURE_', '')
            return 'tex-' + (ConvertTo-Slug $base)
        }
        'police' {
            return 'police-' + ($Item.Name -replace '^Gotham-', '' -replace '\.(otf|ttf)$', '').ToLower()
        }
        default { return ConvertTo-Slug $Item.Name }
    }
}

function Get-DriveFile {
    param([string]$Id, [string]$Target)

    $url = "https://drive.google.com/uc?export=download&id=$Id"
    $tmp = [IO.Path]::GetTempFileName()
    try {
        Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing -TimeoutSec 180 | Out-Null
    } catch {
        Remove-Item $tmp -ErrorAction SilentlyContinue
        return "échec réseau : $($_.Exception.Message)"
    }

    $length = (Get-Item -LiteralPath $tmp).Length
    if ($length -eq 0) {
        Remove-Item $tmp -ErrorAction SilentlyContinue
        return 'réponse vide'
    }

    $head = ''
    try {
        $buffer = New-Object byte[] 512
        $stream = [IO.File]::OpenRead($tmp)
        $read = $stream.Read($buffer, 0, $buffer.Length)
        $stream.Close()
        $head = [Text.Encoding]::UTF8.GetString($buffer, 0, $read).TrimStart()
    } catch { }

    if ($head.StartsWith('<')) {
        Remove-Item $tmp -ErrorAction SilentlyContinue
        if ($head -match '(?i)not found|404') { return 'introuvable (404)' }
        return 'interstitiel Google (HTML reçu)'
    }

    Move-Item -LiteralPath $tmp -Destination $Target -Force
    return $null
}

function Get-DriveFolderFiles {
    param([string]$FolderId)
    $found = @()
    if (-not $FolderId) { return $found }
    try {
        $url = "https://drive.google.com/embeddedfolderview?id=$FolderId#list"
        $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 60
        $matches = [regex]::Matches($resp.Content, 'href="https://drive\.google\.com/file/d/([a-zA-Z0-9_\-]+)/[^"]*"[^>]*>.*?<div class="flip-entry-title">([^<]+)</div>', [Text.RegularExpressions.RegexOptions]::Singleline)
        foreach ($m in $matches) {
            $fid = $m.Groups[1].Value
            $fname = [System.Net.WebUtility]::HtmlDecode($m.Groups[2].Value).Trim()
            $ext = [IO.Path]::GetExtension($fname).ToLower()
            if ($ImageExtensions -contains $ext) {
                $found += [pscustomobject]@{ Id = $fid; Name = $fname }
            }
        }
    } catch { }
    return $found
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
        $step = [math]::Max(1, [math]::Min(4, [math]::Floor([math]::Min($w, $h) / 32)))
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

        # Détection fiable des PNG détourés (même si le motif remplit 90 % du cadre).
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

$results = @()
$failed = 0

Write-Host ''
Write-Host '  GOTHAM VJ — récupération & scan local récursif des assets (v0.5.0)' -ForegroundColor Magenta
Write-Host '  ------------------------------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

# 0) Résolution des dossiers Drive partagés configurés dans $DriveFolders
foreach ($df in $DriveFolders) {
    if (-not $df.FolderId) { continue }
    $remoteFiles = Get-DriveFolderFiles -FolderId $df.FolderId
    foreach ($rf in $remoteFiles) {
        [void]$Items.Add([pscustomobject]@{ Type = $df.Type; Dir = ($df.Dir -replace '\\', '/'); Name = $rf.Name; Id = $rf.Id })
    }
}

# Vérifie si assets/symboles/NOIR/ contient des PNG transparents prioritaires
$noirFiles = @(Get-ChildItem -LiteralPath $NoirDir -File -ErrorAction SilentlyContinue | Where-Object { $ImageExtensions -contains $_.Extension.ToLower() -and $_.Length -gt 0 })
$hasNoirSymbols = $noirFiles.Count -gt 0

foreach ($entry in $DriveItems) {
    # Si assets/symboles/NOIR/ est rempli, on privilégie les nouveaux symboles PNG transparents.
    if ($hasNoirSymbols -and $entry.Type -eq 'symbole' -and $entry.Dir -eq 'symboles') { continue }
    [void]$Items.Add($entry)
}

# 1) Téléchargement Drive des fichiers déclarés
foreach ($item in $Items) {
    $dir = Join-Path $AssetsDir ($item.Dir -replace '/', '\')
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
    $target = Join-Path $dir $item.Name
    $relative = 'assets/' + ($item.Dir -replace '\\', '/') + '/' + $item.Name

    if ((Test-Path $target) -and ((Get-Item -LiteralPath $target).Length -gt 0)) {
        $results += [pscustomobject]@{ Status = 'OK'; Label = 'déjà présent'; Name = $relative; Failed = $false }
        Write-Host ('  [ok]    ' + $relative) -ForegroundColor DarkGray
    } elseif ($item.Id) {
        $problem = Get-DriveFile -Id $item.Id -Target $target
        if ($null -eq $problem) {
            $results += [pscustomobject]@{ Status = 'OK'; Label = 'téléchargé'; Name = $relative; Failed = $false }
            Write-Host ('  [ok]    ' + $relative) -ForegroundColor Green
        } else {
            $failed++
            $results += [pscustomobject]@{ Status = 'ECHEC'; Label = $problem; Name = $relative; Failed = $true }
            Write-Host ('  [échec] ' + $relative + ' — ' + $problem) -ForegroundColor Red
        }
    }
}

# 2) Scan local récursif automatique (logos, symboles, cyber, graff, textures, polices)
$knownPaths = @{}
foreach ($item in $Items) {
    $knownPaths[(($item.Dir -replace '\\', '/') + '/' + $item.Name).ToLower()] = $true
}

$localAdded = 0
foreach ($cat in $ScanCategories) {
    $baseDir = Join-Path $AssetsDir $cat.Dir
    if (-not (Test-Path $baseDir)) { continue }

    # Pour symboles : priorité au sous-dossier NOIR/ s'il contient des images.
    $scanRoot = if ($cat.Type -eq 'symbole' -and $hasNoirSymbols) { $NoirDir } else { $baseDir }
    $files = Get-ChildItem -LiteralPath $scanRoot -Recurse -File | Sort-Object FullName
    foreach ($file in $files) {
        $ext = $file.Extension.ToLower()
        if ($ImageExtensions -notcontains $ext) { continue }
        if ($file.Length -le 0) { continue }
        $relDir = $file.DirectoryName.Substring($AssetsDir.Length).TrimStart('\', '/') -replace '\\', '/'
        $relKey = ($relDir + '/' + $file.Name).ToLower()
        if ($knownPaths.ContainsKey($relKey)) { continue }
        $knownPaths[$relKey] = $true
        $newItem = [pscustomobject]@{ Type = $cat.Type; Dir = $relDir; Name = $file.Name; Id = '' }
        [void]$Items.Add($newItem)
        $localAdded++
        $relative = 'assets/' + $relDir + '/' + $file.Name
        $results += [pscustomobject]@{ Status = 'LOCAL'; Label = 'indexé en local'; Name = $relative; Failed = $false }
        Write-Host ('  [local] ' + $relative) -ForegroundColor Cyan
    }
}

# Scan local des polices (.otf / .ttf)
$fontsDir = Join-Path $AssetsDir 'polices'
if (Test-Path $fontsDir) {
    foreach ($file in (Get-ChildItem -LiteralPath $fontsDir -File | Sort-Object Name)) {
        if ($FontExtensions -notcontains $file.Extension.ToLower() -or $file.Length -le 0) { continue }
        $relKey = ('polices/' + $file.Name).ToLower()
        if ($knownPaths.ContainsKey($relKey)) { continue }
        $knownPaths[$relKey] = $true
        [void]$Items.Add([pscustomobject]@{ Type = 'police'; Dir = 'polices'; Name = $file.Name; Id = '' })
        $localAdded++
    }
}

if ($localAdded -gt 0) {
    Write-Host ("  +$localAdded fichier(s) local(aux) indexé(s) automatiquement.") -ForegroundColor Cyan
}

# --- Attribution d'IDs uniques + Analyse des images -------------------------

$usedKeys = @{}
$resolved = @()
$infos = @{}
$maskTypes = @('logo', 'symbole', 'cyber', 'graff')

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

# --- Manifeste -------------------------------------------------------------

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
Write-Host ''
Write-Host '  Manifeste écrit : assets/manifest.json + assets/manifest.js' -ForegroundColor DarkGray

# --- Masques de luminance 64×64 (logos, symboles, cyber, graff) ------------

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
if ($maskLines.Count -gt 0) {
    $masks = "{`n" + ($maskLines -join ",`n") + "`n}`n"
} else {
    $masks = "{`n}`n"
}
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'masks.js') -Content ("window.GOTHAM_MASKS = " + $masks + ";`n")
Write-Host '  Masques de luminance : assets/masks.js' -ForegroundColor DarkGray

# --- Bilan -----------------------------------------------------------------

Write-Host ''
Write-Host '  Bilan' -ForegroundColor Magenta
Write-Host '  -----' -ForegroundColor DarkGray
foreach ($result in $results) {
    $color = if ($result.Failed) { 'Red' } elseif ($result.Status -eq 'LOCAL') { 'Cyan' } else { 'Gray' }
    Write-Host ('  {0,-6} {1,-42} {2}' -f $result.Status, $result.Name, $result.Label) -ForegroundColor $color
}

$total = $results.Count
$ok = $total - $failed
Write-Host ''
Write-Host ("  $ok / $total fichiers disponibles.") -ForegroundColor $(if ($failed -eq 0) { 'Green' } else { 'Yellow' })

if ($failed -gt 0) {
    Write-Host '  Certains fichiers sont introuvables : vérifier le partage Drive ou déposer les images dans assets/.' -ForegroundColor Yellow
} else {
    Write-Host '  Tout est en place : ouvrir index.html (ou cliquer Recharger les assets).' -ForegroundColor Green
}

if (-not $env:GOTHAM_VJ_AUTO) {
    Write-Host ''
    Write-Host '  Appuyer sur Entrée pour fermer…' -ForegroundColor DarkGray
    [void][Console]::ReadLine()
}

if ($failed -gt 0) { exit 1 }
exit 0

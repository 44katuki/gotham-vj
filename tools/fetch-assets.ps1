<#
    GOTHAM VJ — indexation locale récursive & optimisation des assets (V2.0).

    Usage : clic droit sur ce fichier → « Exécuter avec PowerShell ».
    Sans aucun prérequis : PowerShell natif, aucune installation.

    ffmpeg : cherché dans le PATH, dans tools/bin/ffmpeg, dans les installs
    scoop / chocolatey / winget. S'il est absent, un build portable statique
    est téléchargé une seule fois dans tools/bin/ffmpeg (aucun droit admin).

    Options :
      -MaxSeconds <n>  Coupe les vidéos de fond à n secondes (0 = durée d'origine).
                       Les fichiers d'origine sont archivés dans assets/videos/_originaux/.
      -Offline         Interdit tout téléchargement (scan local uniquement).

    Catégories scannées récursivement en local (ordre numérique naturel) :
      - assets/symboles/  (symboles + logos fusionnés)
      - assets/cyber/     (visuels CYBER)
      - assets/graff/     (visuels GRAFF)
      - assets/overlay/   (textures grunge overlay, redimensionnées en 2K max 2048 px)
      - assets/textures/  (textures de filtres)
      - assets/videos/    (vidéos de fond .mp4/.webm, compression 1080p H.264)
      - assets/polices/   (polices Gotham .otf/.ttf)

    Calcule avec précision `alpha` et `dark`, puis écrit :
      - assets/manifest.json
      - assets/manifest.js
      - assets/masks.js
#>

param(
    [int]$MaxSeconds = 0,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path -Parent $PSScriptRoot
$AssetsDir = Join-Path $Root 'assets'
if (-not (Test-Path $AssetsDir)) { New-Item -ItemType Directory -Path $AssetsDir | Out-Null }

$ImageExtensions = @('.png', '.jpg', '.jpeg', '.webp')
$VideoExtensions = @('.mp4', '.webm')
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
$VideosDir = Join-Path $AssetsDir 'videos'
if (-not (Test-Path $VideosDir)) { New-Item -ItemType Directory -Path $VideosDir | Out-Null }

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
        'video' {
            return 'vid-' + (ConvertTo-Slug $Item.Name)
        }
        'police' {
            return 'police-' + ($Item.Name -replace '^Gotham-', '' -replace '\.(otf|ttf)$', '').ToLower()
        }
        default { return ConvertTo-Slug $Item.Name }
    }
}

$script:FFmpegExe = $null
$script:FFprobeExe = $null
$MinVideoBytes = 40MB
$FFmpegPortableUrl = 'https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip'
$OptimizedTag = 'GOTHAM_VJ_OPTIMIZED'

function Get-FileSizeLabel {
    param([long]$Bytes)
    if ($Bytes -ge 1GB) { return ('{0:N2} Go' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N0} Mo' -f ($Bytes / 1MB)) }
    return ('{0:N0} Ko' -f ($Bytes / 1KB))
}

function Resolve-Ffmpeg {
    if ($script:FFmpegExe) { return $script:FFmpegExe }

    $candidates = New-Object System.Collections.ArrayList
    if ($env:GOTHAM_FFMPEG) { [void]$candidates.Add($env:GOTHAM_FFMPEG) }
    [void]$candidates.Add((Join-Path $PSScriptRoot 'bin\ffmpeg\bin\ffmpeg.exe'))
    [void]$candidates.Add((Join-Path $PSScriptRoot 'bin\ffmpeg.exe'))

    $onPath = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
    if ($onPath) { [void]$candidates.Add($onPath.Source) }

    if ($env:USERPROFILE) {
        [void]$candidates.Add((Join-Path $env:USERPROFILE 'scoop\apps\ffmpeg\current\bin\ffmpeg.exe'))
    }
    if ($env:LOCALAPPDATA) {
        [void]$candidates.Add((Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\ffmpeg.exe'))
    }
    [void]$candidates.Add('C:\ProgramData\chocolatey\bin\ffmpeg.exe')
    [void]$candidates.Add('C:\ffmpeg\bin\ffmpeg.exe')

    foreach ($candidate in $candidates) {
        if (-not $candidate) { continue }
        if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
        $script:FFmpegExe = (Resolve-Path -LiteralPath $candidate).Path
        $probe = Join-Path (Split-Path -Parent $script:FFmpegExe) 'ffprobe.exe'
        if (Test-Path -LiteralPath $probe -PathType Leaf) { $script:FFprobeExe = $probe }
        return $script:FFmpegExe
    }
    return $null
}

function Install-FfmpegPortable {
    $targetDir = Join-Path $PSScriptRoot 'bin\ffmpeg'
    $exePath = Join-Path $targetDir 'bin\ffmpeg.exe'
    if (Test-Path -LiteralPath $exePath -PathType Leaf) { return $exePath }

    $work = Join-Path ([IO.Path]::GetTempPath()) ('gotham-ffmpeg-' + [guid]::NewGuid().ToString('N'))
    $zip = $work + '.zip'
    New-Item -ItemType Directory -Path $work -Force | Out-Null

    try {
        Write-Host '  ffmpeg absent : téléchargement du build portable (~200 Mo, une seule fois)…' -ForegroundColor Yellow
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $FFmpegPortableUrl -OutFile $zip -UseBasicParsing

        $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
        if (Test-Path -LiteralPath $tar -PathType Leaf) {
            & $tar -xf $zip -C $work
            if ($LASTEXITCODE -ne 0) { throw 'extraction impossible (tar)' }
        } else {
            Expand-Archive -LiteralPath $zip -DestinationPath $work -Force
        }

        $found = Get-ChildItem -LiteralPath $work -Filter 'ffmpeg.exe' -Recurse -File | Select-Object -First 1
        if (-not $found) { throw 'ffmpeg.exe introuvable dans l''archive' }

        New-Item -ItemType Directory -Path (Join-Path $targetDir 'bin') -Force | Out-Null
        Copy-Item -LiteralPath $found.FullName -Destination $exePath -Force
        $foundProbe = Join-Path $found.DirectoryName 'ffprobe.exe'
        if (Test-Path -LiteralPath $foundProbe -PathType Leaf) {
            Copy-Item -LiteralPath $foundProbe -Destination (Join-Path $targetDir 'bin\ffprobe.exe') -Force
        }
        Write-Host ('  ffmpeg portable installé : tools/bin/ffmpeg (' + (Get-FileSizeLabel (Get-Item -LiteralPath $exePath).Length) + ').') -ForegroundColor Green
        return $exePath
    } catch {
        Write-Host ('  ffmpeg non installé : ' + $_.Exception.Message) -ForegroundColor DarkYellow
        return $null
    } finally {
        if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

function Get-VideoInfo {
    param([string]$Path)

    $info = [pscustomobject]@{ Duration = 0.0; Width = 0; Height = 0; BitRate = 0; Optimized = $false }
    if (-not $script:FFprobeExe) { return $info }

    try {
        $raw = & $script:FFprobeExe -v error -select_streams v:0 `
            -show_entries 'stream=width,height' -show_entries 'format=duration,bit_rate:format_tags=comment' `
            -of 'default=noprint_wrappers=1' $Path 2>$null
        foreach ($line in $raw) {
            if ($line -match '^width=(\d+)') { $info.Width = [int]$Matches[1] }
            elseif ($line -match '^height=(\d+)') { $info.Height = [int]$Matches[1] }
            elseif ($line -match '^bit_rate=(\d+)') { $info.BitRate = [long]$Matches[1] }
            elseif ($line -match '^duration=([\d\.]+)') { $info.Duration = [double]$Matches[1] }
            elseif ($line -match '^(?:TAG:)?comment=(.+)$') { $info.Optimized = ($Matches[1].Trim() -eq $OptimizedTag) }
        }
    } catch { }
    return $info
}

function Optimize-Overlay2K {
    param([string]$Path)
    $ext = [IO.Path]::GetExtension($Path).ToLower()
    if ($ext -ne '.jpg' -and $ext -ne '.jpeg' -and $ext -ne '.png') { return }
    try { Add-Type -AssemblyName System.Drawing -ErrorAction Stop } catch { return }

    try {
        $bytes = [IO.File]::ReadAllBytes($Path)
        $ms = New-Object IO.MemoryStream(,$bytes)
        $img = [System.Drawing.Image]::FromStream($ms)
        $w = $img.Width
        $h = $img.Height
        $maxSide = [math]::Max($w, $h)
        if ($maxSide -le 2048) {
            $img.Dispose()
            $ms.Dispose()
            return
        }

        $scale = 2048.0 / $maxSide
        $nw = [math]::Max(1, [int][math]::Round($w * $scale))
        $nh = [math]::Max(1, [int][math]::Round($h * $scale))
        $resized = New-Object System.Drawing.Bitmap $nw, $nh
        $g = [System.Drawing.Graphics]::FromImage($resized)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.DrawImage($img, 0, 0, $nw, $nh)
        $g.Dispose()
        $img.Dispose()
        $ms.Dispose()

        $tmp = $Path + '.tmp2k'
        if ($ext -eq '.jpg' -or $ext -eq '.jpeg') {
            $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
            $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
            $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]86)
            $resized.Save($tmp, $codec, $ep)
        } else {
            $resized.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
        }
        $resized.Dispose()
        Move-Item -LiteralPath $tmp -Destination $Path -Force
        Write-Host ("    -> 2K optimise : ${w}x${h} -> ${nw}x${nh} ($(([IO.Path]::GetFileName($Path))))") -ForegroundColor Yellow
    } catch {
        Write-Host ("    -> 2K ignore : " + $_.Exception.Message) -ForegroundColor DarkYellow
    }
}

function Optimize-Video1080p {
    param([string]$Path)

    $fi = Get-Item -LiteralPath $Path

    if (-not $script:FFmpegExe) {
        Write-Host ('    -> ' + $fi.Name + ' indexée telle quelle (ffmpeg indisponible).') -ForegroundColor DarkYellow
        return
    }

    $info = Get-VideoInfo -Path $Path
    $trim = ($MaxSeconds -gt 0) -and ($info.Duration -gt ($MaxSeconds + 2))

    if ($info.Optimized -and -not $trim) {
        Write-Host ('    -> ' + $fi.Name + ' déjà optimisée (' + (Get-FileSizeLabel $fi.Length) + ').') -ForegroundColor DarkGray
        return
    }
    if (-not $trim -and $fi.Length -lt $MinVideoBytes -and ($info.Width -eq 0 -or $info.Width -le 1920)) {
        Write-Host ('    -> ' + $fi.Name + ' déjà légère (' + (Get-FileSizeLabel $fi.Length) + ').') -ForegroundColor DarkGray
        return
    }

    $tmp = $Path + '.tmp1080.mp4'
    $ffArgs = @('-y', '-hide_banner', '-loglevel', 'error')
    if ($trim) { $ffArgs += @('-t', [string]$MaxSeconds) }
    $ffArgs += @(
        '-i', $Path,
        '-vf', "scale='min(1920,iw)':-2",
        '-c:v', 'libx264', '-crf', '30', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-an', '-movflags', '+faststart',
        '-metadata', ('comment=' + $OptimizedTag),
        $tmp
    )

    $label = if ($trim) { 'coupe à ' + $MaxSeconds + ' s + 1080p H.264' } else { '1080p H.264' }
    Write-Host ('    -> compression ' + $label + ' : ' + $fi.Name + ' (' + (Get-FileSizeLabel $fi.Length) + ')…') -ForegroundColor Yellow
    $start = Get-Date
    & $script:FFmpegExe @ffArgs 2>$null
    $elapsed = [int]((Get-Date) - $start).TotalSeconds

    if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $tmp -PathType Leaf) -and ((Get-Item -LiteralPath $tmp).Length -gt 0)) {
        if ($trim) {
            $archiveDir = Join-Path $VideosDir '_originaux'
            New-Item -ItemType Directory -Path $archiveDir -Force | Out-Null
            $archivePath = Join-Path $archiveDir $fi.Name
            if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
                Copy-Item -LiteralPath $Path -Destination $archivePath -Force
            }
        }
        $before = $fi.Length
        Move-Item -LiteralPath $tmp -Destination $Path -Force
        $after = (Get-Item -LiteralPath $Path).Length
        $ratio = if ($before -gt 0) { [int][math]::Round(100 - ($after * 100.0 / $before)) } else { 0 }
        Write-Host ('    -> ok : ' + (Get-FileSizeLabel $before) + ' -> ' + (Get-FileSizeLabel $after) + ' (-' + $ratio + ' %, ' + $elapsed + ' s)') -ForegroundColor Green
    } else {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
        Write-Host ('    -> compression échouée pour ' + $fi.Name + ', fichier conservé tel quel.') -ForegroundColor DarkYellow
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
Write-Host '  GOTHAM VJ — scan local récursif & optimisation des assets (V2.0)' -ForegroundColor Magenta
Write-Host '  ----------------------------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

if (-not (Resolve-Ffmpeg) -and -not $Offline) {
    [void](Install-FfmpegPortable)
    [void](Resolve-Ffmpeg)
}
if ($script:FFmpegExe) {
    Write-Host ('  ffmpeg : ' + $script:FFmpegExe) -ForegroundColor DarkGray
} else {
    Write-Host '  ffmpeg : absent, vidéos indexées telles quelles (lancer sans -Offline pour l''installer).' -ForegroundColor DarkYellow
}
if ($MaxSeconds -gt 0) {
    Write-Host ('  vidéos : coupées à ' + $MaxSeconds + ' s (originaux dans assets/videos/_originaux/)') -ForegroundColor DarkGray
}
Write-Host ''

$Items = New-Object System.Collections.ArrayList

# 1) Scan images (symboles, cyber, graff, overlay 2K max, textures) en ordre naturel
foreach ($cat in $ScanCategories) {
    $baseDir = Join-Path $AssetsDir $cat.Dir
    if (-not (Test-Path $baseDir)) { continue }
    $files = Get-ChildItem -LiteralPath $baseDir -Recurse -File |
        Where-Object { ($ImageExtensions -contains $_.Extension.ToLower()) -and ($_.Length -gt 0) } |
        Sort-Object { Get-NaturalSortKey $_.Name }

    foreach ($file in $files) {
        if ($cat.Type -eq 'overlay') {
            Optimize-Overlay2K -Path $file.FullName
        }
        $relDir = $file.DirectoryName.Substring($AssetsDir.Length).TrimStart('\', '/') -replace '\\', '/'
        [void]$Items.Add([pscustomobject]@{ Type = $cat.Type; Dir = $relDir; Name = $file.Name })
        Write-Host ('  [' + $cat.Type.PadRight(7) + '] assets/' + $relDir + '/' + $file.Name) -ForegroundColor Cyan
    }
}

# 2) Scan vidéos (assets/videos/ .mp4 / .webm + compression 1080p, dossiers _* ignorés)
if (Test-Path $VideosDir) {
    $vids = Get-ChildItem -LiteralPath $VideosDir -Recurse -File |
        Where-Object { ($VideoExtensions -contains $_.Extension.ToLower()) -and ($_.Length -gt 0) -and ($_.FullName -notmatch '[\\/]_') } |
        Sort-Object { Get-NaturalSortKey $_.Name }

    foreach ($file in $vids) {
        Optimize-Video1080p -Path $file.FullName
        $relDir = $file.DirectoryName.Substring($AssetsDir.Length).TrimStart('\', '/') -replace '\\', '/'
        [void]$Items.Add([pscustomobject]@{ Type = 'video'; Dir = $relDir; Name = $file.Name })
        Write-Host ('  [video  ] assets/' + $relDir + '/' + $file.Name) -ForegroundColor Magenta
    }
}

# 3) Scan polices (.otf / .ttf)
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

# 4) Attribution d'IDs uniques + Analyse des images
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

    if ($item.Type -eq 'police' -or $item.Type -eq 'video') { continue }
    $target = Join-Path (Join-Path $AssetsDir ($item.Dir -replace '/', '\')) $item.Name
    if (-not (Test-Path $target)) { continue }
    $needsMask = $maskTypes -contains $item.Type
    $infos[$key] = Get-ImageInfo -Path $target -WithMask:$needsMask
}

# 5) Manifeste JSON + JS
$stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm')
$assetLines = @()
foreach ($entry in $resolved) {
    $item = $entry.Item
    $key = $entry.Key
    $file = 'assets/' + ($item.Dir -replace '\\', '/') + '/' + $item.Name
    $extra = ''
    if ($item.Type -ne 'police' -and $item.Type -ne 'video' -and $infos.ContainsKey($key)) {
        $info = $infos[$key]
        $extra = ', "alpha": ' + $info.Alpha.ToString().ToLower() + ', "dark": ' + $info.Dark.ToString().ToLower()
    }
    $assetLines += '    { "id": "' + (ConvertTo-JsonString $key) + '", "type": "' + $item.Type +
        '", "name": "' + (ConvertTo-JsonString $item.Name) + '", "file": "' + (ConvertTo-JsonString $file) + '"' + $extra + ' }'
}
$manifest = "{`n  `"generated`": `"$stamp`",`n  `"assets`": [`n" + ($assetLines -join ",`n") + "`n  ]`n}`n"
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'manifest.json') -Content $manifest
Save-Utf8NoBom -Path (Join-Path $AssetsDir 'manifest.js') -Content ("window.GOTHAM_ASSETS = " + $manifest + ";`n")

# 6) Masques de luminance 64×64 (symboles, cyber, graff)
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

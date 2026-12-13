#requires -version 5.1

<#
.SYNOPSIS
Generates images/thumbs/ on Windows without third-party dependencies.

.DESCRIPTION
Uses the System.Drawing APIs included with Windows. Originals are opened
read-only. Two tiers are written: images/thumbs/ (standard, max 640px) and
images/thumbs/sm/ (phone, max 400px). Format is chosen by *real*
transparency (alpha pixels are scanned, not just the presence of an alpha
channel): opaque images become JPEG; only images that actually use
transparency stay PNG. An output is kept only when smaller than its source.
Mirrors tools/make-thumbs.sh.
#>

[CmdletBinding()]
param(
    [ValidateRange(1, 10000)]
    [int]$MaxDimension = 640,

    [ValidateRange(1, 10000)]
    [int]$MaxDimensionSm = 400,

    [ValidateRange(1, 100)]
    [int]$JpegQuality = 82,

    [ValidateRange(1, 100)]
    [int]$JpegQualitySm = 80
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($env:OS -ne 'Windows_NT') {
    throw 'tools/make-thumbs.ps1 uses Windows System.Drawing. Run tools/make-thumbs.sh on macOS.'
}

Add-Type -AssemblyName System.Drawing

$repoRoot = Split-Path -Parent $PSScriptRoot
$imagesDir = Join-Path $repoRoot 'images'
$thumbsDir = Join-Path $imagesDir 'thumbs'
$smDir = Join-Path $thumbsDir 'sm'
[System.IO.Directory]::CreateDirectory($thumbsDir) | Out-Null
[System.IO.Directory]::CreateDirectory($smDir) | Out-Null

function Test-ImageUsesTransparency {
    param([string]$Path)

    $image = [System.Drawing.Image]::FromFile($Path)
    try {
        $hasAlphaFormat = [System.Drawing.Image]::IsAlphaPixelFormat($image.PixelFormat)
        $alphaFlags = [int][System.Drawing.Imaging.ImageFlags]::HasAlpha -bor
            [int][System.Drawing.Imaging.ImageFlags]::HasTranslucent
        $flagged = (([int]$image.Flags) -band $alphaFlags) -ne 0
        $indexed = (([int]$image.PixelFormat) -band
            [int][System.Drawing.Imaging.PixelFormat]::Indexed) -ne 0
        if (-not $hasAlphaFormat -and -not $flagged -and -not $indexed) {
            return $false   # no alpha channel at all -> opaque
        }

        # draw into 32bpp ARGB (preserving source alpha) and scan alpha bytes
        $bitmap = [System.Drawing.Bitmap]::new(
            $image.Width, $image.Height,
            [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        try {
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.Clear([System.Drawing.Color]::Transparent)
                $graphics.CompositingMode =
                    [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
                $graphics.DrawImage($image, 0, 0, $image.Width, $image.Height)
            } finally {
                $graphics.Dispose()
            }

            $rect = [System.Drawing.Rectangle]::new(0, 0, $bitmap.Width, $bitmap.Height)
            $data = $bitmap.LockBits(
                $rect,
                [System.Drawing.Imaging.ImageLockMode]::ReadOnly,
                [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
            try {
                $stride = $data.Stride
                $total = [Math]::Abs($stride) * $bitmap.Height
                $buffer = [byte[]]::new($total)
                [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $buffer, 0, $total)
                # memory order is B,G,R,A, so alpha sits at offset 3 of each pixel
                for ($y = 0; $y -lt $bitmap.Height; $y++) {
                    $row = $y * $stride
                    for ($x = 3; $x -lt $bitmap.Width * 4; $x += 4) {
                        if ($buffer[$row + $x] -ne 255) {
                            return $true
                        }
                    }
                }
            } finally {
                $bitmap.UnlockBits($data)
            }
            return $false
        } finally {
            $bitmap.Dispose()
        }
    } finally {
        $image.Dispose()
    }
}

function Save-ResizedImage {
    param(
        [string]$SourcePath,
        [string]$OutputPath,
        [int]$Width,
        [int]$Height,
        [bool]$KeepAlpha,
        [int]$Quality
    )

    $source = [System.Drawing.Image]::FromFile($SourcePath)
    try {
        if ($KeepAlpha) {
            $pixelFormat = [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
        } else {
            $pixelFormat = [System.Drawing.Imaging.PixelFormat]::Format24bppRgb
        }

        $bitmap = [System.Drawing.Bitmap]::new($Width, $Height, $pixelFormat)
        try {
            if ($source.HorizontalResolution -gt 0 -and $source.VerticalResolution -gt 0) {
                $bitmap.SetResolution($source.HorizontalResolution, $source.VerticalResolution)
            }
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                if ($KeepAlpha) {
                    $graphics.Clear([System.Drawing.Color]::Transparent)
                    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
                } else {
                    $graphics.Clear([System.Drawing.Color]::Black)
                    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
                }
                $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

                $attributes = [System.Drawing.Imaging.ImageAttributes]::new()
                try {
                    $attributes.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
                    $destination = [System.Drawing.Rectangle]::new(0, 0, $Width, $Height)
                    $graphics.DrawImage(
                        $source,
                        $destination,
                        0,
                        0,
                        $source.Width,
                        $source.Height,
                        [System.Drawing.GraphicsUnit]::Pixel,
                        $attributes
                    )
                } finally {
                    $attributes.Dispose()
                }
            } finally {
                $graphics.Dispose()
            }

            if (Test-Path -LiteralPath $OutputPath) {
                Remove-Item -LiteralPath $OutputPath -Force
            }

            if ($KeepAlpha) {
                $bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
            } else {
                $jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
                    Where-Object { $_.MimeType -eq 'image/jpeg' } |
                    Select-Object -First 1
                if ($null -eq $jpegCodec) {
                    throw 'Windows JPEG encoder is unavailable.'
                }

                $encoderParameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
                try {
                    $qualityParameter = [System.Drawing.Imaging.EncoderParameter]::new(
                        [System.Drawing.Imaging.Encoder]::Quality,
                        [long]$Quality
                    )
                    $encoderParameters.Param[0] = $qualityParameter
                    $bitmap.Save($OutputPath, $jpegCodec, $encoderParameters)
                } finally {
                    if ($null -ne $encoderParameters.Param[0]) {
                        $encoderParameters.Param[0].Dispose()
                    }
                    $encoderParameters.Dispose()
                }
            }
        } finally {
            $bitmap.Dispose()
        }
    } finally {
        $source.Dispose()
    }
}

# build one tier; returns the kept output path, or $null if it didn't earn
# its place (not smaller than $CompareTo). $CompareTo is the source for the
# standard tier, or the standard thumb for the phone tier.
function Build-Tier {
    param(
        [string]$SourcePath,
        [string]$OutputPath,
        [int]$Max,
        [bool]$KeepAlpha,
        [int]$Quality,
        [int]$SrcWidth,
        [int]$SrcHeight,
        [long]$CompareTo
    )

    $longSide = [Math]::Max($SrcWidth, $SrcHeight)
    $scale = [Math]::Min(1.0, $Max / [double]$longSide)
    $w = [Math]::Max(1, [int][Math]::Round($SrcWidth * $scale))
    $h = [Math]::Max(1, [int][Math]::Round($SrcHeight * $scale))

    if ($KeepAlpha -and $longSide -le $Max) {
        Copy-Item -LiteralPath $SourcePath -Destination $OutputPath -Force
    } else {
        Save-ResizedImage -SourcePath $SourcePath -OutputPath $OutputPath `
            -Width $w -Height $h -KeepAlpha $KeepAlpha -Quality $Quality
    }

    $size = (Get-Item -LiteralPath $OutputPath).Length
    if ($size -ge $CompareTo) {
        Remove-Item -LiteralPath $OutputPath -Force
        return $null
    }
    return $OutputPath
}

$supportedExtensions = @('.png', '.jpg', '.jpeg')
$files = Get-ChildItem -LiteralPath $imagesDir -File |
    Where-Object {
        $supportedExtensions -contains $_.Extension.ToLowerInvariant() -and
        $_.Name -ine 'texture.png'
    } |
    Sort-Object @{ Expression = { $_.Name.ToLowerInvariant() } }, @{ Expression = { $_.Name } }

$manifestLines = [System.Collections.Generic.List[string]]::new()
$manifestSmLines = [System.Collections.Generic.List[string]]::new()
$keepStd = [System.Collections.Generic.HashSet[string]]::new()
$keepSm = [System.Collections.Generic.HashSet[string]]::new()

foreach ($file in $files) {
    $image = [System.Drawing.Image]::FromFile($file.FullName)
    try {
        $width = $image.Width
        $height = $image.Height
    } finally {
        $image.Dispose()
    }

    $usesAlpha = Test-ImageUsesTransparency $file.FullName
    $extension = if ($usesAlpha) { '.png' } else { '.jpg' }
    $stem = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)
    $outputName = $stem + $extension

    $stdPath = Join-Path $thumbsDir $outputName
    $kept = Build-Tier -SourcePath $file.FullName -OutputPath $stdPath `
        -Max $MaxDimension -KeepAlpha $usesAlpha -Quality $JpegQuality `
        -SrcWidth $width -SrcHeight $height -CompareTo $file.Length

    if ($null -eq $kept) {
        Write-Output ("  skipped {0} - original is already small" -f $file.Name)
        continue
    }

    $stdSize = (Get-Item -LiteralPath $stdPath).Length
    $sourceJson = ConvertTo-Json -InputObject $file.Name -Compress
    $outputJson = ConvertTo-Json -InputObject $outputName -Compress
    $manifestLines.Add(("  {0}: {1}," -f $sourceJson, $outputJson))
    [void]$keepStd.Add($outputName)
    Write-Output ("  made images/thumbs/{0} ({1} bytes from {2} bytes)" -f
        $outputName, $stdSize, $file.Length)

    $smPath = Join-Path $smDir $outputName
    $smKept = Build-Tier -SourcePath $file.FullName -OutputPath $smPath `
        -Max $MaxDimensionSm -KeepAlpha $usesAlpha -Quality $JpegQualitySm `
        -SrcWidth $width -SrcHeight $height -CompareTo $stdSize
    if ($null -ne $smKept) {
        $manifestSmLines.Add(("  {0}: {1}," -f $sourceJson, $outputJson))
        [void]$keepSm.Add($outputName)
    }
}

# prune stale derivatives so a format change or deleted original leaves nothing behind
Get-ChildItem -LiteralPath $thumbsDir -File |
    Where-Object { $_.Extension.ToLowerInvariant() -in @('.jpg', '.png') } |
    ForEach-Object {
        if (-not $keepStd.Contains($_.Name)) {
            Remove-Item -LiteralPath $_.FullName -Force
            Write-Output ("  pruned images/thumbs/{0}" -f $_.Name)
        }
    }
if (Test-Path -LiteralPath $smDir) {
    Get-ChildItem -LiteralPath $smDir -File |
        Where-Object { $_.Extension.ToLowerInvariant() -in @('.jpg', '.png') } |
        ForEach-Object {
            if (-not $keepSm.Contains($_.Name)) {
                Remove-Item -LiteralPath $_.FullName -Force
                Write-Output ("  pruned images/thumbs/sm/{0}" -f $_.Name)
            }
        }
}

$manifest = @(
    '/* GENERATED by tools/make-thumbs.* - do not edit by hand. */'
    'window.THUMBS = {'
) + $manifestLines.ToArray() + @(
    '};'
    'window.THUMBS_SM = {'
) + $manifestSmLines.ToArray() + @(
    '};'
    ''
)

$manifestPath = Join-Path $thumbsDir 'index.js'
$utf8WithoutBom = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText($manifestPath, ($manifest -join "`n"), $utf8WithoutBom)

Write-Output ("wrote images/thumbs/index.js ({0} standard, {1} phone)" -f
    $manifestLines.Count, $manifestSmLines.Count)

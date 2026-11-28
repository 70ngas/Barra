Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot 'src-tauri\icons'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

$white = [System.Drawing.Brushes]::White
$muted = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(170, 185, 215))
$dark = [System.Drawing.Color]::FromArgb(12, 24, 52)
$purple = [System.Drawing.Color]::FromArgb(58, 30, 104)
$accent = [System.Drawing.Color]::FromArgb(121, 176, 255)

function Save-Bmp24($bitmap, $path) {
  $rect = New-Object System.Drawing.Rectangle 0, 0, $bitmap.Width, $bitmap.Height
  $b24 = $bitmap.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $b24.Save($path, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $b24.Dispose()
}

function Rounded($g, $x, $y, $w, $h, $r, $brush) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  $g.FillPath($brush, $path)
  $path.Dispose()
}

function Shield($g, $cx, $top, $w, $h, $brush) {
  $pts = @(
    (New-Object System.Drawing.PointF ([single]$cx), ([single]$top)),
    (New-Object System.Drawing.PointF ([single]($cx + $w / 2)), ([single]($top + $h * 0.16))),
    (New-Object System.Drawing.PointF ([single]($cx + $w / 2)), ([single]($top + $h * 0.58))),
    (New-Object System.Drawing.PointF ([single]$cx), ([single]($top + $h))),
    (New-Object System.Drawing.PointF ([single]($cx - $w / 2)), ([single]($top + $h * 0.58))),
    (New-Object System.Drawing.PointF ([single]($cx - $w / 2)), ([single]($top + $h * 0.16)))
  )
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddPolygon($pts)
  $g.FillPath($brush, $path)
  $path.Dispose()
}

# ── Cabecera 150x57 ──
$bmp = New-Object System.Drawing.Bitmap 150, 57
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$all = New-Object System.Drawing.Rectangle 0, 0, 150, 57
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all, $dark, $purple, [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$g.FillRectangle($grad, $all)
Shield $g 20 12 22 30 $white
$g.DrawString('BARRA', (New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)), $white, 38, 14)
$g.DrawString('DOCK INTELIGENTE', (New-Object System.Drawing.Font('Segoe UI', 6)), $muted, 39, 36)
Rounded $g 120 24 6 6 3 (New-Object System.Drawing.SolidBrush($accent))
Rounded $g 130 24 6 6 3 (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150,110,230)))
Rounded $g 140 24 6 6 3 (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(90,190,180)))
Save-Bmp24 $bmp (Join-Path $dir 'header.bmp')
$grad.Dispose(); $g.Dispose(); $bmp.Dispose()

# ── Barra lateral 164x314 ──
$bmp2 = New-Object System.Drawing.Bitmap 164, 314
$g2 = [System.Drawing.Graphics]::FromImage($bmp2)
$g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$all2 = New-Object System.Drawing.Rectangle 0, 0, 164, 314
$grad2 = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all2, $dark, $purple, [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
$g2.FillRectangle($grad2, $all2)
Shield $g2 82 40 40 52 $white
$g2.DrawString('BARRA', (New-Object System.Drawing.Font('Segoe UI', 20, [System.Drawing.FontStyle]::Bold)), $white, 18, 122)
$g2.DrawString('Dock flotante para', (New-Object System.Drawing.Font('Segoe UI', 9)), $muted, 18, 158)
$g2.DrawString('Windows', (New-Object System.Drawing.Font('Segoe UI', 9)), $muted, 18, 173)
$colors = @($accent, [System.Drawing.Color]::FromArgb(150,110,230), [System.Drawing.Color]::FromArgb(90,190,180), [System.Drawing.Color]::FromArgb(240,170,100), [System.Drawing.Color]::FromArgb(220,110,150))
$x = 18
foreach ($c in $colors) {
  Rounded $g2 $x 206 24 24 7 (New-Object System.Drawing.SolidBrush($c))
  $x += 28
}
$g2.DrawString('Módulos en vivo', (New-Object System.Drawing.Font('Segoe UI', 8)), $muted, 18, 244)
$g2.DrawString('Instalador', (New-Object System.Drawing.Font('Segoe UI', 8)), $muted, 18, 284)
Save-Bmp24 $bmp2 (Join-Path $dir 'sidebar.bmp')
$grad2.Dispose(); $muted.Dispose(); $g2.Dispose(); $bmp2.Dispose()

'Imagenes del instalador actualizadas'

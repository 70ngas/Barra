Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot 'src-tauri\icons'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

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

$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center

function TextCentered($g, $text, $font, $brush, $x, $y, $w, $h) {
  $rf = New-Object System.Drawing.RectangleF ([single]$x), ([single]$y), ([single]$w), ([single]$h)
  $g.DrawString($text, $font, $brush, $rf, $sf)
}

$white = [System.Drawing.Brushes]::White
$muted = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(170, 185, 215))
$tileBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(32, 43, 70))
$accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(121, 176, 255))

# ── Imagen 1: la barra con módulos (1600x240) ──
$bmp = New-Object System.Drawing.Bitmap 1600, 240
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$all = New-Object System.Drawing.Rectangle 0, 0, 1600, 240
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all, [System.Drawing.Color]::FromArgb(10, 15, 30), [System.Drawing.Color]::FromArgb(27, 36, 64), [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
$g.FillRectangle($grad, $all)

$barX = 60; $barY = 70; $barW = 1480; $barH = 104
Rounded $g $barX $barY $barW $barH 28 $tileBrush
Rounded $g ($barX + 22) ($barY + 32) 40 40 12 $accent
TextCentered $g '⠿' (New-Object System.Drawing.Font('Segoe UI', 22)) $white ($barX + 22) ($barY + 30) 40 44
Rounded $g ($barX + 78) ($barY + 32) 40 40 12 $accent
TextCentered $g '🎤' (New-Object System.Drawing.Font('Segoe UI', 18)) $white ($barX + 78) ($barY + 30) 40 44

$fontTitle = New-Object System.Drawing.Font('Segoe UI', 24, [System.Drawing.FontStyle]::Bold)
$fontSub = New-Object System.Drawing.Font('Segoe UI', 16)
$items = @(
  @('Asistente', 'IA · en línea', [System.Drawing.Color]::FromArgb(110, 150, 245)),
  @('Música', 'Sin reproducción', [System.Drawing.Color]::FromArgb(150, 110, 230)),
  @('Sistema', 'CPU 05% · RAM 35%', [System.Drawing.Color]::FromArgb(90, 190, 180)),
  @('Eventos', 'en 4 d', [System.Drawing.Color]::FromArgb(240, 170, 100)),
  @('Tareas', '0 pendientes', [System.Drawing.Color]::FromArgb(220, 110, 150)),
  @('Clima', '9° · Muy nublado', [System.Drawing.Color]::FromArgb(120, 200, 240))
)
$x = $barX + 140
foreach ($item in $items) {
  $brush = New-Object System.Drawing.SolidBrush($item[2])
  Rounded $g $x ($barY + 18) 200 68 16 $brush
  TextCentered $g $item[0] $fontTitle $white $x ($barY + 18) 200 34
  TextCentered $g $item[1] $fontSub $white $x ($barY + 50) 200 28
  $x += 212
}
Save-Bmp24 $bmp (Join-Path $dir 'gallery_real.bmp')
$fontTitle.Dispose(); $grad.Dispose(); $g.Dispose(); $bmp.Dispose()

# ── Imagen 2: un panel de módulos (1600x520) ──
$bmp2 = New-Object System.Drawing.Bitmap 1600, 520
$g2 = [System.Drawing.Graphics]::FromImage($bmp2)
$g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$all2 = New-Object System.Drawing.Rectangle 0, 0, 1600, 520
$grad2 = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all2, [System.Drawing.Color]::FromArgb(12, 24, 52), [System.Drawing.Color]::FromArgb(58, 30, 104), [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$g2.FillRectangle($grad2, $all2)
$cardBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(24, 32, 56))
Rounded $g2 220 70 1160 380 28 $cardBrush

$fontH = New-Object System.Drawing.Font('Segoe UI', 30, [System.Drawing.FontStyle]::Bold)
$fontRow = New-Object System.Drawing.Font('Segoe UI', 22, [System.Drawing.FontStyle]::Bold)
$g2.DrawString('Eventos', $fontH, $white, 270, 105)
$g2.DrawString('Próximo evento · iCal', $fontSub, $muted, 270, 150)

$rows = @(
  @('Tarea caminando', '28 nov 2026 a las 19:00 · en 1 h 19 min'),
  @('Reunión de equipo', '29 nov 2026 a las 10:30 · en 1 d'),
  @('Renovación plan', '01 dic 2026 a las 09:00 · en 3 d')
)
$y = 210
foreach ($row in $rows) {
  Rounded $g2 270 $y 1060 72 14 (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(38, 50, 80)))
  $g2.DrawString($row[0], $fontRow, $white, 300, ($y + 8))
  $g2.DrawString($row[1], $fontSub, $muted, 300, ($y + 38))
  $y += 84
}
$g2.DrawString('Módulos en vivo en el borde de tu pantalla', $fontSub, $muted, 270, 470)
Save-Bmp24 $bmp2 (Join-Path $dir 'gallery_illustration.bmp')
$fontH.Dispose(); $fontRow.Dispose(); $fontSub.Dispose(); $muted.Dispose(); $grad2.Dispose(); $cardBrush.Dispose(); $g2.Dispose(); $bmp2.Dispose()

'Imágenes de galería generadas'

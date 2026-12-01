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
$muted = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(165, 180, 210))
$tileBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(26, 35, 58))
$ctrlBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(42, 56, 88))
$accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(96, 165, 250))

# ── Imagen 1: el dock con módulos actuales (1600x240) ──
$bmp = New-Object System.Drawing.Bitmap 1600, 240
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
$all = New-Object System.Drawing.Rectangle 0, 0, 1600, 240
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all, [System.Drawing.Color]::FromArgb(10, 15, 30), [System.Drawing.Color]::FromArgb(24, 30, 56), [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
$g.FillRectangle($grad, $all)

$barX = 40; $barY = 64; $barW = 1520; $barH = 112
Rounded $g $barX $barY $barW $barH 28 $tileBrush
Rounded $g ($barX + 20) ($barY + 34) 44 44 12 $ctrlBrush
TextCentered $g '⠿' (New-Object System.Drawing.Font('Segoe UI', 20)) $white ($barX + 20) ($barY + 32) 44 46
Rounded $g ($barX + 74) ($barY + 34) 44 44 12 $accent
TextCentered $g '●' (New-Object System.Drawing.Font('Segoe UI', 16)) $white ($barX + 74) ($barY + 32) 44 46

$fontTitle = New-Object System.Drawing.Font('Segoe UI', 21, [System.Drawing.FontStyle]::Bold)
$fontSub   = New-Object System.Drawing.Font('Segoe UI', 14)
$items = @(
  @('Asistente', 'IA · en línea', [System.Drawing.Color]::FromArgb(96, 165, 250)),
  @('Música', 'En reproducción', [System.Drawing.Color]::FromArgb(150, 110, 230)),
  @('Sistema', 'CPU 12% · GPU 8%', [System.Drawing.Color]::FromArgb(62, 185, 165)),
  @('Eventos', 'en 45 min', [System.Drawing.Color]::FromArgb(230, 160, 75)),
  @('Tareas', '2 pendientes', [System.Drawing.Color]::FromArgb(220, 105, 145)),
  @('Clima', '21° · Despejado', [System.Drawing.Color]::FromArgb(85, 180, 230))
)
$x = $barX + 136
foreach ($item in $items) {
  $brush = New-Object System.Drawing.SolidBrush($item[2])
  Rounded $g $x ($barY + 18) 204 76 16 $brush
  $brush.Dispose()
  TextCentered $g $item[0] $fontTitle $white $x ($barY + 20) 204 34
  TextCentered $g $item[1] $fontSub $white $x ($barY + 54) 204 28
  $x += 214
}
Rounded $g ($barX + 1430) ($barY + 34) 36 44 10 $ctrlBrush
TextCentered $g '+' (New-Object System.Drawing.Font('Segoe UI', 20, [System.Drawing.FontStyle]::Bold)) $white ($barX + 1430) ($barY + 32) 36 46
Rounded $g ($barX + 1474) ($barY + 34) 36 44 10 $ctrlBrush
TextCentered $g '⚙' (New-Object System.Drawing.Font('Segoe UI', 18)) $white ($barX + 1474) ($barY + 32) 36 46

Save-Bmp24 $bmp (Join-Path $dir 'gallery_real.bmp')
$fontTitle.Dispose(); $grad.Dispose(); $g.Dispose(); $bmp.Dispose()

# ── Imagen 2: paneles modernos (Sistema + Enfoque + Eventos) (1600x460) ──
$bmp2 = New-Object System.Drawing.Bitmap 1600, 460
$g2 = [System.Drawing.Graphics]::FromImage($bmp2)
$g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g2.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
$all2 = New-Object System.Drawing.Rectangle 0, 0, 1600, 460
$grad2 = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all2, [System.Drawing.Color]::FromArgb(12, 20, 44), [System.Drawing.Color]::FromArgb(44, 24, 82), [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$g2.FillRectangle($grad2, $all2)

$cardBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(22, 30, 54))
$rowBrush  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(35, 47, 78))
$fontH     = New-Object System.Drawing.Font('Segoe UI', 26, [System.Drawing.FontStyle]::Bold)
$fontRow   = New-Object System.Drawing.Font('Segoe UI', 17, [System.Drawing.FontStyle]::Bold)
$fontBig   = New-Object System.Drawing.Font('Segoe UI', 44, [System.Drawing.FontStyle]::Bold)

# Tarjeta izquierda: Eventos
Rounded $g2 70 46 710 340 24 $cardBrush
$g2.DrawString('Eventos y Agenda', $fontH, $white, 108, 76)
$g2.DrawString('Sincronizado con iCal y eventos locales', $fontSub, $muted, 108, 120)
$rows = @(
  @('Daily de equipo', 'Hoy 10:30 · en 45 min'),
  @('Revisión de diseño', 'Mañana 16:00 · Local'),
  @('Entrega sprint', 'Viernes 12:00 · Google iCal')
)
$ry = 170
foreach ($r in $rows) {
  Rounded $g2 108 $ry 634 60 12 $rowBrush
  $g2.DrawString($r[0], $fontRow, $white, 128, ($ry + 5))
  $g2.DrawString($r[1], $fontSub, $muted, 128, ($ry + 31))
  $ry += 70
}

# Tarjeta derecha: Sistema + Enfoque
Rounded $g2 820 46 710 340 24 $cardBrush
$g2.DrawString('Sistema y Enfoque', $fontH, $white, 858, 76)
$g2.DrawString('CPU, RAM y GPU en vivo · Pomodoro 25/5', $fontSub, $muted, 858, 120)
Rounded $g2 858 172 634 62 12 $rowBrush
$g2.DrawString('CPU 12%   ·   RAM 34%   ·   GPU 8%', $fontRow, $white, 882, 189)
Rounded $g2 858 250 634 106 16 $rowBrush
$g2.DrawString('24:15', $fontBig, $white, 886, 266)
$g2.DrawString('Sesión de enfoque activa', $fontSub, $muted, 1110, 294)

$g2.DrawString('12 módulos modulares, comandos de voz e IA compatible con OpenAI', $fontSub, $muted, 70, 412)
Save-Bmp24 $bmp2 (Join-Path $dir 'gallery_illustration.bmp')

$fontH.Dispose(); $fontRow.Dispose(); $fontBig.Dispose(); $fontSub.Dispose()
$muted.Dispose(); $tileBrush.Dispose(); $ctrlBrush.Dispose(); $accent.Dispose()
$cardBrush.Dispose(); $rowBrush.Dispose(); $grad2.Dispose(); $g2.Dispose(); $bmp2.Dispose()

'Imágenes de galería actualizadas'

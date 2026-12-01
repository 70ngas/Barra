Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot 'src-tauri\icons'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

$white  = [System.Drawing.Brushes]::White
$muted  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(165, 180, 210))
$bgTop  = [System.Drawing.Color]::FromArgb(11, 16, 32)
$bgBot  = [System.Drawing.Color]::FromArgb(26, 29, 58)
$dockBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(30, 41, 68))
$dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 255, 255, 255))

$tileColors = @(
  [System.Drawing.Color]::FromArgb(96, 165, 250),   # Azul
  [System.Drawing.Color]::FromArgb(167, 139, 250),  # Violeta
  [System.Drawing.Color]::FromArgb(52, 211, 153),   # Esmeralda
  [System.Drawing.Color]::FromArgb(251, 191, 36),   # Ámbar
  [System.Drawing.Color]::FromArgb(244, 114, 182)   # Rosa
)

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

function Draw-DockLogo($g, $x, $y, $w, $h) {
  Rounded $g $x $y $w $h ([Math]::Max(4, [int]($h * 0.35))) $dockBg
  $pad = [int]($w * 0.08)
  $gap = [Math]::Max(2, [int]($w * 0.04))
  $tw = [int](($w - 2 * $pad - 4 * $gap) / 5)
  $th = [int]($h * 0.62)
  $ty = $y + [int](($h - $th) / 2)
  $tx = $x + $pad
  foreach ($c in $tileColors) {
    $b = New-Object System.Drawing.SolidBrush($c)
    Rounded $g $tx $ty $tw $th ([Math]::Max(2, [int]($tw * 0.25))) $b
    $b.Dispose()
    $tx += $tw + $gap
  }
}

# ── Cabecera 150x57 ──
$bmp = New-Object System.Drawing.Bitmap 150, 57
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
$all = New-Object System.Drawing.Rectangle 0, 0, 150, 57
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all, $bgTop, $bgBot, [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$g.FillRectangle($grad, $all)

# Mini logo dock a la izquierda
Draw-DockLogo $g 10 18 46 20
$g.DrawString('BARRA', (New-Object System.Drawing.Font('Segoe UI', 12, [System.Drawing.FontStyle]::Bold)), $white, 63, 12)
$g.DrawString('Dock para Windows', (New-Object System.Drawing.Font('Segoe UI', 6)), $muted, 64, 33)
$lineBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(96, 165, 250))
$g.FillRectangle($lineBrush, 0, 55, 150, 2)
$lineBrush.Dispose()

Save-Bmp24 $bmp (Join-Path $dir 'header.bmp')
$grad.Dispose(); $g.Dispose(); $bmp.Dispose()

# ── Barra lateral 164x314 ──
$bmp2 = New-Object System.Drawing.Bitmap 164, 314
$g2 = [System.Drawing.Graphics]::FromImage($bmp2)
$g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g2.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
$all2 = New-Object System.Drawing.Rectangle 0, 0, 164, 314
$grad2 = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all2, $bgTop, $bgBot, [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
$g2.FillRectangle($grad2, $all2)

# Tarjeta superior con logo dock
$cardBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(22, 30, 54))
Rounded $g2 14 28 136 74 16 $cardBg
Draw-DockLogo $g2 26 48 112 34
$cardBg.Dispose()

$g2.DrawString('BARRA', (New-Object System.Drawing.Font('Segoe UI', 20, [System.Drawing.FontStyle]::Bold)), $white, 16, 118)
$g2.DrawString('Dock inteligente para', (New-Object System.Drawing.Font('Segoe UI', 9)), $muted, 18, 154)
$g2.DrawString('Windows 10 y 11', (New-Object System.Drawing.Font('Segoe UI', 9)), $muted, 18, 169)

# Pastillas de módulos
$pills = @('Asistente IA', 'Música SMTC', 'CPU · RAM · GPU', 'Clima · Enfoque')
$py = 198
$pillBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(30, 40, 68))
$fontPill = New-Object System.Drawing.Font('Segoe UI', 7.5)
for ($i = 0; $i -lt $pills.Count; $i++) {
  Rounded $g2 18 $py 128 18 6 $pillBg
  $dotC = New-Object System.Drawing.SolidBrush($tileColors[$i])
  Rounded $g2 24 ($py + 5) 8 8 4 $dotC
  $dotC.Dispose()
  $g2.DrawString($pills[$i], $fontPill, $white, 37, ($py + 3))
  $py += 22
}
$pillBg.Dispose(); $fontPill.Dispose()

$g2.DrawString('Instalador · v0.2.0', (New-Object System.Drawing.Font('Segoe UI', 8)), $muted, 18, 290)
Save-Bmp24 $bmp2 (Join-Path $dir 'sidebar.bmp')
$grad2.Dispose(); $muted.Dispose(); $dockBg.Dispose(); $dotBrush.Dispose(); $g2.Dispose(); $bmp2.Dispose()

'Imagenes del instalador actualizadas (sin escudo)'

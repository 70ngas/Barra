Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot 'src-tauri\icons'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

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

function Draw-Icon($size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

  # Fondo redondeado con degradado
  $all = New-Object System.Drawing.Rectangle 0, 0, $size, $size
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($all, [System.Drawing.Color]::FromArgb(12, 24, 52), [System.Drawing.Color]::FromArgb(58, 30, 104), [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
  Rounded $g 0 0 $size $size ([int]($size * 0.22)) $grad

  # Barra flotante
  $barX = [int]($size * 0.10); $barY = [int]($size * 0.38)
  $barW = [int]($size * 0.80); $barH = [int]($size * 0.24)
  Rounded $g $barX $barY $barW $barH ([int]($size * 0.08)) (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(30, 42, 72)))

  # Módulos de colores
  $colors = @(
    [System.Drawing.Color]::FromArgb(121, 176, 255),
    [System.Drawing.Color]::FromArgb(150, 110, 230),
    [System.Drawing.Color]::FromArgb(90, 190, 180),
    [System.Drawing.Color]::FromArgb(240, 170, 100),
    [System.Drawing.Color]::FromArgb(220, 110, 150)
  )
  $pad = [int]($size * 0.035)
  $gap = [int]($size * 0.022)
  $tw = [int](($barW - 2 * $pad - 4 * $gap) / 5)
  $th = [int]($barH * 0.62)
  $ty = $barY + [int](($barH - $th) / 2)
  $x = $barX + $pad
  foreach ($c in $colors) {
    Rounded $g $x $ty $tw $th ([int]($size * 0.035)) (New-Object System.Drawing.SolidBrush($c))
    $x += $tw + $gap
  }

  # Detalles en tamaños grandes: pequeños puntos que sugieren widgets en vivo
  if ($size -ge 128) {
    $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 255, 190))
    $x = $barX + $pad
    $r = [Math]::Max(2, [int]($size * 0.012))
    foreach ($c in $colors) {
      Rounded $g ($x + [int]($tw * 0.20)) ($ty + [int]($th * 0.24)) $r $r ([int]($r / 2)) $white
      Rounded $g ($x + [int]($tw * 0.55)) ($ty + [int]($th * 0.24)) $r $r ([int]($r / 2)) $white
      Rounded $g ($x + [int]($tw * 0.20)) ($ty + [int]($th * 0.60)) ([int]($tw * 0.55)) ([int]($r * 0.7)) ([int]($r / 2)) $white
      $x += $tw + $gap
    }
    $white.Dispose()
  }

  $g.Dispose()
  $grad.Dispose()
  return $bmp
}

$master = Draw-Icon 256
$paths = @()
foreach ($size in @(256, 128, 32)) {
  if ($size -eq 256) { $b = $master } else {
    $b = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($master, 0, 0, $size, $size)
    $g.Dispose()
  }
  $name = if ($size -eq 128) { '128x128.png' } elseif ($size -eq 32) { '32x32.png' } else { '128x128@2x.png' }
  $p = Join-Path $dir $name
  $b.Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $paths += @{ Size = $size; Path = $p }
  if ($size -ne 256) { $b.Dispose() }
}

# ICO con entradas PNG
$pngBytes = @()
foreach ($p in $paths) { $pngBytes += ,([System.IO.File]::ReadAllBytes($p.Path)) }
$count = $paths.Count
$header = New-Object byte[] 6
$header[0] = 0; $header[1] = 0; $header[2] = 1; $header[3] = 0
$header[4] = [byte]$count; $header[5] = 0
$offset = 6 + 16 * $count
$dirBytes = New-Object System.Collections.Generic.List[byte]
foreach ($i in 0..($count - 1)) {
  $s = $paths[$i].Size
  $len = $pngBytes[$i].Length
  $dirBytes.Add([byte]$(if ($s -eq 256) { 0 } else { $s }))
  $dirBytes.Add([byte]$(if ($s -eq 256) { 0 } else { $s }))
  $dirBytes.Add(0); $dirBytes.Add(0)
  $dirBytes.Add(1); $dirBytes.Add(0)
  $dirBytes.Add(32); $dirBytes.Add(0)
  $dirBytes.Add([byte]($len -band 255)); $dirBytes.Add([byte](($len -shr 8) -band 255))
  $dirBytes.Add([byte](($len -shr 16) -band 255)); $dirBytes.Add([byte](($len -shr 24) -band 255))
  $dirBytes.Add([byte]($offset -band 255)); $dirBytes.Add([byte](($offset -shr 8) -band 255))
  $dirBytes.Add([byte](($offset -shr 16) -band 255)); $dirBytes.Add([byte](($offset -shr 24) -band 255))
  $offset += $len
}
$allBytes = New-Object System.Collections.Generic.List[byte]
$allBytes.AddRange($header)
$allBytes.AddRange($dirBytes)
foreach ($b in $pngBytes) { $allBytes.AddRange($b) }
[System.IO.File]::WriteAllBytes((Join-Path $dir 'icon.ico'), $allBytes.ToArray())
$master.Dispose()
'Icono generado (dock con modulo, sin escudo)'

Add-Type -AssemblyName System.Drawing

$size = 1024
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.Clear([System.Drawing.Color]::Transparent)

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

$bgRect = New-Object System.Drawing.Rectangle(24, 24, 976, 976)
$bgPath = New-RoundedPath 24 24 976 976 232
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($bgRect, [System.Drawing.Color]::FromArgb(255, 24, 19, 38), [System.Drawing.Color]::FromArgb(255, 8, 8, 16), 128)
$g.FillPath($bgBrush, $bgPath)

$borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(38, 255, 255, 255), 3)
$g.DrawPath($borderPen, $bgPath)

# Halo central
$haloPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$haloPath.AddEllipse(152, 152, 720, 720)
$haloBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($haloPath)
$haloBrush.CenterColor = [System.Drawing.Color]::FromArgb(70, 124, 92, 255)
$haloBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 124, 92, 255))
$g.FillPath($haloBrush, $haloPath)

$cx = 512
$cy = 512

# Anillo exterior inclinado
$state = $g.Save()
$g.TranslateTransform($cx, $cy)
$g.RotateTransform(-27)
$ringRect = New-Object System.Drawing.Rectangle(-372, -152, 744, 304)
$ringBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($ringRect, [System.Drawing.Color]::FromArgb(255, 157, 123, 255), [System.Drawing.Color]::FromArgb(255, 34, 211, 238), 18)
$ringPen = New-Object System.Drawing.Pen($ringBrush, 36)
$ringPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$ringPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$g.DrawEllipse($ringPen, $ringRect)
$g.Restore($state)

# Anillo interior fino
$state = $g.Save()
$g.TranslateTransform($cx, $cy)
$g.RotateTransform(36)
$innerRect = New-Object System.Drawing.Rectangle(-282, -108, 564, 216)
$innerPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(46, 255, 255, 255), 10)
$g.DrawEllipse($innerPen, $innerRect)
$g.Restore($state)

# Esfera central
$coreRect = New-Object System.Drawing.Rectangle(354, 354, 316, 316)
$coreBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($coreRect, [System.Drawing.Color]::FromArgb(255, 167, 139, 250), [System.Drawing.Color]::FromArgb(255, 103, 73, 255), 128)
$g.FillEllipse($coreBrush, $coreRect)

$coreGlow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(26, 255, 255, 255))
$g.FillEllipse($coreGlow, 354, 354, 316, 316)

$highlightBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(78, 255, 255, 255))
$g.FillEllipse($highlightBrush, 430, 418, 96, 96)

# Satélites
$cyanGlow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(55, 34, 211, 238))
$g.FillEllipse($cyanGlow, 808, 294, 112, 112)
$cyanBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 34, 211, 238))
$g.FillEllipse($cyanBrush, 832, 318, 64, 64)

$violetGlow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(50, 196, 181, 253))
$g.FillEllipse($violetGlow, 176, 694, 84, 84)
$violetBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 196, 181, 253))
$g.FillEllipse($violetBrush, 194, 712, 48, 48)

$out = Join-Path "C:\Users\eneko\Orbit\desktop\src-tauri" "app-icon.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$bmp.Dispose()
Write-Output "Icono generado en $out"

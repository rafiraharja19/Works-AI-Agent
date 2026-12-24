# Buka di Excel (instans sendiri, tanpa perbaikan) dan ekspor PDF; lalu nilai acuan hitung ulang.
[Threading.Thread]::CurrentThread.CurrentCulture = 'en-US'
$root = $PSScriptRoot; $m = [Type]::Missing
$before = @(Get-Process EXCEL -ea 0 | % Id)
$x = New-Object -ComObject Excel.Application
"pid sendiri: $(@(Get-Process EXCEL | % Id | ? { $before -notcontains $_ }))"
$x.Visible = $false; $x.DisplayAlerts = $false; $x.AutomationSecurity = 3; $x.AskToUpdateLinks = $false
try {
  foreach ($f in $args) {
    try {
      $b = $x.Workbooks.Open((Resolve-Path "$root\$f").Path, 0, $true)
      if ($f -like "*calc*") { $r = $b.Worksheets.Item("Rumus"); "  tampil di Excel tanpa hitung paksa: B1=$($r.Range("B1").Text) B2=$($r.Range("B2").Text) B22=$($r.Range("B22").Text) Input!C2=$($b.Worksheets.Item("Input").Range("C2").Text)" }
      $n = 0; $com = 0; $ch = 0; $pv = 0; $sh = 0; $lo = 0
      foreach ($w in $b.Worksheets) { $com += $w.Comments.Count; $ch += $w.ChartObjects().Count; $pv += $w.PivotTables().Count; $sh += $w.Shapes.Count; $lo += $w.ListObjects.Count }
      $b.ExportAsFixedFormat(0, "$root\out\xlpdf\$([IO.Path]::GetFileName($f)).pdf")
      "OK $f sheets=$($b.Worksheets.Count) comments=$com charts=$ch pivots=$pv shapes=$sh tables=$lo names=$($b.Names.Count) vba=$($b.HasVBProject) sig=$($b.Signatures.Count)"
      $b.Close($false)
    } catch { "GAGAL $f : $($_.Exception.Message)" }
  }
  $b = $x.Workbooks.Open("$root\samples\kaya.xlsx")
  $in = $b.Worksheets.Item('Input'); $in.Range('C2').Formula = '500'; $in.Range('C3').Formula = '-5'; $in.Range('B2').Formula = 'Nanas'; $in.Range('D2').Formula = '45100'
  $x.CalculateFull()
  $r = $b.Worksheets.Item('Rumus'); $o = [ordered]@{}
  $cells = @(1..22 | % { "B$_" }) + @(1..4 | % { "D$_"; "E$_"; "F$_" })
  foreach ($a in $cells) { $c = $r.Range($a); $o[$a] = @($c.Formula, $(if ($c.Text -like '#[DNRV]*') { $c.Text } else { $c.Value2 })) }
  $o | ConvertTo-Json -Depth 3 | Set-Content "$root\out\excel-calc.json" -Encoding UTF8
  $b.Close($false)
} finally { $x.Quit() }

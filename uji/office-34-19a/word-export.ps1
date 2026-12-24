# Buka tiap berkas di Word (instans sendiri, tanpa perbaikan otomatis) dan ekspor PDF.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | % Id)
$w = New-Object -ComObject Word.Application
$own = @(Get-Process WINWORD | % Id | ? { $before -notcontains $_ })
$own -join ',' | Set-Content "$root\out\word.pid"
"pid sendiri: $own"
$w.Visible = $false; $w.DisplayAlerts = 0; $w.AutomationSecurity = 3
$m = [Type]::Missing
try {
  foreach ($f in $args) {
    try {
      # arg ke-13 OpenAndRepair = $false: berkas rusak menjadi galat, bukan dialog perbaikan.
      $d = $w.Documents.Open("$root\$f", $false, $true, $false, $m, $m, $m, $m, $m, $m, $m, $false, $false)
      $pdf = "$root\out\wordpdf\$([IO.Path]::GetFileName($f)).pdf"
      $d.SaveAs2($pdf, 17)
      "OK $f pages=$($d.ComputeStatistics(2)) comments=$($d.Comments.Count) rev=$($d.Revisions.Count) fn=$($d.Footnotes.Count) cc=$($d.ContentControls.Count) shapes=$($d.Shapes.Count) inline=$($d.InlineShapes.Count) sig=$($d.Signatures.Count)"
      $d.Close($false)
    } catch { "GAGAL $f : $($_.Exception.Message)" }
  }
} finally { $w.Quit() }

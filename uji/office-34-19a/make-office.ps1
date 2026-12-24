# Buat berkas contoh asli dari Word/Excel/PowerPoint (COM) + PDF pembanding. Hanya berkas buatan sendiri.
$ErrorActionPreference = 'Stop'
[Threading.Thread]::CurrentThread.CurrentCulture = 'en-US'
$root = $PSScriptRoot
$s = "$root\samples"; $ref = "$root\office-ref"; $img = "$s\gambar.png"

function Try-Step($name, $block) { try { & $block } catch { "GAGAL $name : $($_.Exception.Message)" } }

# ---------- Word ----------
if (-not $env:SKIP_WORD) {
$w = New-Object -ComObject Word.Application
$w.Visible = $false; $w.DisplayAlerts = 0
try {
  $d = $w.Documents.Add()
  $sel = $w.Selection
  function P($text, $style = 'Normal') { $sel.Style = $style; $sel.TypeText($text); $sel.TypeParagraph() }
  P 'Laporan Uji Tampilan' 'Title'
  P 'Bab 1: Pendahuluan' 'Heading 1'
  P 'Paragraf biasa dengan teks tebal dan miring untuk memeriksa pemenggalan baris pada halaman A4 yang lebarnya tetap.'
  $sel.Font.Name = 'FontTidakTerpasang Sans'; P 'Baris ini memakai font yang tidak terpasang di komputer mana pun.'; $sel.Font.Reset()
  $sel.Font.Color = 255; $sel.Font.Bold = 1; P 'Teks merah tebal.'; $sel.Font.Reset()
  $sel.ParagraphFormat.Alignment = 3; P ('Rata kanan-kiri. ' * 12); $sel.ParagraphFormat.Alignment = 0

  P 'Daftar bertingkat' 'Heading 2'
  $sel.Style = 'Normal'
  $lt = $w.ListGalleries.Item(3).ListTemplates.Item(1)
  $sel.Range.ListFormat.ApplyListTemplate($lt)
  $sel.TypeText('Butir tingkat satu'); $sel.TypeParagraph()
  $sel.Range.ListFormat.ListIndent(); $sel.TypeText('Butir tingkat dua'); $sel.TypeParagraph()
  $sel.Range.ListFormat.ListIndent(); $sel.TypeText('Butir tingkat tiga'); $sel.TypeParagraph()
  $sel.Range.ListFormat.ListOutdent(); $sel.Range.ListFormat.ListOutdent(); $sel.TypeText('Kembali ke tingkat satu'); $sel.TypeParagraph()
  $sel.Range.ListFormat.RemoveNumbers()

  P 'Tabel gabungan' 'Heading 2'
  $sel.Style = 'Normal'
  $t = $d.Tables.Add($sel.Range, 4, 4)
  $t.Style = 'Table Grid'
  for ($r = 1; $r -le 4; $r++) { for ($c = 1; $c -le 4; $c++) { $t.Cell($r, $c).Range.Text = "R$r K$c" } }
  $t.Rows.Item(1).Shading.BackgroundPatternColor = 14395790
  $t.Cell(1, 2).Merge($t.Cell(1, 3))
  $t.Cell(2, 1).Merge($t.Cell(3, 1))
  $sel.EndKey(6) | Out-Null

  P 'Gambar dan grafik' 'Heading 2'
  $sel.Style = 'Normal'
  $null = $sel.InlineShapes.AddPicture($img, $false, $true)
  $sel.TypeParagraph()
  Try-Step 'word-chart' {
    $ch = $d.InlineShapes.AddChart2(-1, 51, $sel.Range)
    $ch.Chart.ChartData.Workbook.Close()
    $ch.Width = 320; $ch.Height = 180
  }
  $sel.EndKey(6) | Out-Null; $sel.TypeParagraph()

  $sel.InsertBreak(7)
  P 'Bab 2: Catatan dan revisi' 'Heading 1'
  $sel.Style = 'Normal'
  $sel.TypeText('Kalimat ini punya catatan kaki')
  $null = $d.Footnotes.Add($sel.Range, [Type]::Missing, 'Isi catatan kaki pertama.')
  $sel.EndKey(6) | Out-Null; $sel.TypeText(' dan lanjut.'); $sel.TypeParagraph()
  $sel.TypeText('Kalimat ini diberi komentar oleh penguji.'); $sel.TypeParagraph()
  $n = $d.Paragraphs.Count
  $null = $d.Comments.Add($d.Paragraphs.Item($n - 1).Range, 'Isi komentar: mohon diperiksa.')
  $sel.EndKey(6) | Out-Null
  $sel.TypeText('Kata LAMA akan dihapus dengan lacak perubahan.'); $sel.TypeParagraph()
  $d.TrackRevisions = $true
  $rng = $d.Paragraphs.Item($d.Paragraphs.Count - 1).Range
  if ($rng.Find.Execute('LAMA ')) { $rng.Delete() | Out-Null }
  $sel.EndKey(6) | Out-Null
  $sel.TypeText('Kalimat BARU ini ditambahkan dengan lacak perubahan.')
  $d.TrackRevisions = $false
  $sel.TypeParagraph()

  $sec = $d.Sections.Item(1)
  $sec.Headers.Item(1).Range.Text = 'PT Contoh Uji - Kepala Halaman'
  $f = $sec.Footers.Item(1).Range
  $f.Text = 'Halaman '
  $f.Collapse(0); $null = $f.Fields.Add($f, 33)
  $f = $sec.Footers.Item(1).Range; $f.MoveEnd(1, -1) | Out-Null; $f.Collapse(0); $f.InsertAfter(' dari '); $f.Collapse(0); $null = $f.Fields.Add($f, 26)

  $d.SaveAs2("$s\contoh.docx", 16)
  $d.SaveAs2("$ref\contoh-word.pdf", 17)
  "word pages=$($d.ComputeStatistics(2)) comments=$($d.Comments.Count) revisions=$($d.Revisions.Count) footnotes=$($d.Footnotes.Count)"
  $d.Close($false)

  # besar: ~150 halaman, document.xml di bawah batas 2 MB file-media
  foreach ($case in @(@('besar', 700), @('raksasa', 3000))) {
    $d = $w.Documents.Add()
    $para = ('Kalimat contoh untuk dokumen panjang agar pemuatan dan penggambaran bisa diukur. ' * 6) + "`r"
    $d.Content.Text = $para * $case[1]
    $d.SaveAs2("$s\$($case[0]).docx", 16)
    "word $($case[0]) pages=$($d.ComputeStatistics(2))"
    $d.Close($false)
  }
} finally { $w.Quit() }
}

# ---------- Excel ----------
$x = New-Object -ComObject Excel.Application
$x.Visible = $false; $x.DisplayAlerts = $false
try {
  $b = $x.Workbooks.Add()
  while ($b.Worksheets.Count -lt 3) { $null = $b.Worksheets.Add([Type]::Missing, $b.Worksheets.Item($b.Worksheets.Count)) }
  $sum = $b.Worksheets.Item(1); $sum.Name = 'Ringkasan'
  $data = $b.Worksheets.Item(2); $data.Name = 'Data'
  $piv = $b.Worksheets.Item(3); $piv.Name = 'Pivot'

  $rows = 200; $arr = New-Object 'object[,]' ($rows + 1), 4
  $arr[0,0] = 'Wilayah'; $arr[0,1] = 'Produk'; $arr[0,2] = 'Unit'; $arr[0,3] = 'Nilai'
  $wil = 'Barat','Timur','Utara','Selatan'; $pro = 'Kopi','Teh','Gula'
  for ($i = 1; $i -le $rows; $i++) { $arr[$i,0] = $wil[$i % 4]; $arr[$i,1] = $pro[$i % 3]; $arr[$i,2] = ($i * 7) % 50 + 1; $arr[$i,3] = (($i * 7) % 50 + 1) * 1250 }
  $data.Range("A1:D$($rows+1)").Value2 = $arr
  $null = $data.ListObjects.Add(1, $data.Range("A1:D$($rows+1)"), $null, 1)

  $sum.Range('A1:F1').Merge(); $sum.Range('A1').Value2 = 'Ringkasan Penjualan 2026'
  $sum.Range('A1').Font.Size = 18; $sum.Range('A1').Font.Bold = $true; $sum.Range('A1').HorizontalAlignment = -4108
  $sum.Range('A1').Interior.Color = 6299648; $sum.Range('A1').Font.Color = 16777215
  $h = 'Wilayah','Unit','Nilai','Porsi','Tanggal','Selisih'
  for ($c = 0; $c -lt 6; $c++) { $sum.Cells.Item(2, $c+1).Value2 = $h[$c] }
  $sum.Range('A2:F2').Font.Bold = $true; $sum.Range('A2:F2').Interior.Color = 15849925
  for ($i = 0; $i -lt 4; $i++) {
    $r = 3 + $i
    $sum.Cells.Item($r,1).Value2 = $wil[$i]
    $sum.Cells.Item($r,2).Formula = "=SUMIF(Data!A:A,A$r,Data!C:C)"
    $sum.Cells.Item($r,3).Formula = "=SUMIF(Data!A:A,A$r,Data!D:D)"
    $sum.Cells.Item($r,4).Formula = "=C$r/C`$7"
    $sum.Cells.Item($r,5).Formula = "=DATE(2026,$($i+1),15)"
    $sum.Cells.Item($r,6).Formula = "=C$r-AVERAGE(`$C`$3:`$C`$6)"
  }
  $sum.Range('A7').Value2 = 'Total'; $sum.Range('B7').Formula = '=SUM(B3:B6)'; $sum.Range('C7').Formula = '=SUM(C3:C6)'; $sum.Range('D7').Formula = '=SUM(D3:D6)'
  $sum.Range('A7:F7').Font.Bold = $true; $sum.Range('A7:F7').Borders.Item(8).LineStyle = 1; $sum.Range('A7:F7').Borders.Item(9).LineStyle = -4119
  $sum.Range('C3:C7').NumberFormat = '"Rp" #.##0'
  $sum.Range('D3:D7').NumberFormat = '0,0%'
  $sum.Range('E3:E6').NumberFormat = 'dd mmm yyyy'
  $sum.Range('F3:F6').NumberFormat = '#.##0;[Red]-#.##0'
  $sum.Range('A2:F7').Borders.LineStyle = 1
  $sum.Columns.Item(1).ColumnWidth = 18; $sum.Columns.Item(3).ColumnWidth = 18; $sum.Columns.Item(5).ColumnWidth = 14
  $fc = $sum.Range('B3:B6').FormatConditions; $null = $fc.AddDatabar()
  $null = $sum.Range('C3:C6').FormatConditions.AddColorScale(3)
  $ic = $sum.Range('D3:D6').FormatConditions.AddIconSetCondition()
  $cv = $sum.Range('F3:F6').FormatConditions.Add(1, 5, '=0'); $cv.Interior.Color = 13561798
  $sum.Range('A9').Value2 = 'Catatan:'; $null = $sum.Range('A9').AddComment('Komentar sel: angka contoh.')
  $sum.Range('B9').Formula = '=IF(C7>100000,"Target tercapai","Belum")'
  $sum.Range('A10').Value2 = 'Pilih:'; $sum.Range('B10').Validation.Add(3, 1, 1, 'Ya,Tidak'); $sum.Range('B10').Value2 = 'Ya'
  $null = $sum.Hyperlinks.Add($sum.Range('A11'), 'https://example.com/tautan', '', '', 'Tautan contoh')
  function Chart($left, $type, $col, $title) {
    $o = $sum.ChartObjects().Add($left, 210, 290, 190); $o.Chart.ChartType = $type
    $sr = $o.Chart.SeriesCollection().NewSeries(); $sr.Name = $title; $sr.Values = $sum.Range("$($col)3:$($col)6"); $sr.XValues = $sum.Range('A3:A6')
    $o.Chart.HasTitle = $true; $o.Chart.ChartTitle.Text = $title
  }
  Try-Step 'grafik-kolom' { Chart 20 51 'C' 'Nilai per wilayah' }
  Try-Step 'grafik-pai' { Chart 320 5 'B' 'Unit per wilayah' }
  $null = $sum.Shapes.AddPicture($img, $false, $true, 20, 420, 160, 90)
  $sum.Activate(); $x.ActiveWindow.SplitRow = 2; $x.ActiveWindow.FreezePanes = $true

  Try-Step 'pivot' {
    $pc = $b.PivotCaches().Create(1, "Data!R1C1:R$($rows+1)C4")
    $pt = $pc.CreatePivotTable('Pivot!R3C1', 'PivotJualan')
    $pt.PivotFields('Wilayah').Orientation = 1
    $pt.PivotFields('Produk').Orientation = 2
    $null = $pt.AddDataField($pt.PivotFields('Nilai'), 'Jumlah Nilai', -4157)
  }
  $b.SaveAs("$s\contoh.xlsx", 51)
  $x.Calculate()
  $b.ExportAsFixedFormat(0, "$ref\contoh-excel.pdf")
  "excel pivots=$($piv.PivotTables().Count) charts=$($sum.ChartObjects().Count) total=$($sum.Range('C7').Text)"
  $b.SaveAs("$s\contoh-makro-dasar.xlsm", 52)
  $b.Close($false)

  # 50 ribu baris
  $b = $x.Workbooks.Add(); $ws = $b.Worksheets.Item(1); $ws.Name = 'Besar'
  $n = 50000; $arr = New-Object 'object[,]' ($n + 1), 8
  for ($c = 0; $c -lt 8; $c++) { $arr[0,$c] = "Kolom $($c+1)" }
  for ($i = 1; $i -le $n; $i++) { $arr[$i,0] = $i; $arr[$i,1] = "Barang $i"; for ($c = 2; $c -lt 7; $c++) { $arr[$i,$c] = ($i * ($c+3)) % 9973 }; $arr[$i,7] = "=SUM(C$($i+1):G$($i+1))" }
  $ws.Range("A1:H$($n+1)").Formula = $arr
  $b.SaveAs("$s\besar.xlsx", 51); $b.Close($false); "excel besar ok"
} finally { $x.Quit() }

# ---------- PowerPoint ----------
$pp = New-Object -ComObject PowerPoint.Application
try {
  $p = $pp.Presentations.Add($true); $pp.WindowState = 2
  $s1 = $p.Slides.Add(1, 1); $s1.Shapes.Item(1).TextFrame.TextRange.Text = 'Presentasi Uji'; $s1.Shapes.Item(2).TextFrame.TextRange.Text = 'Subjudul contoh'
  $s2 = $p.Slides.Add(2, 2); $s2.Shapes.Item(1).TextFrame.TextRange.Text = 'Butir dan gambar'
  $s2.Shapes.Item(2).TextFrame.TextRange.Text = "Butir satu`rButir dua`rButir tiga"; $s2.Shapes.Item(2).Width = 380
  $s2.Shapes.Item(2).TextFrame.TextRange.Paragraphs(2).IndentLevel = 2
  $null = $s2.Shapes.AddPicture($img, $false, $true, 520, 170, 360, 202)
  $s3 = $p.Slides.Add(3, 12); $tb = $s3.Shapes.AddTable(4, 3, 60, 60, 500, 180).Table
  for ($r = 1; $r -le 4; $r++) { for ($c = 1; $c -le 3; $c++) { $tb.Cell($r,$c).Shape.TextFrame.TextRange.Text = "B$r K$c" } }
  $tb.Cell(4,1).Merge($tb.Cell(4,3))
  $sh = $s3.Shapes.AddShape(5, 620, 80, 220, 110); $sh.TextFrame.TextRange.Text = 'Kotak bulat'; $sh.Fill.ForeColor.RGB = 3243501
  $null = $s3.Shapes.AddShape(33, 620, 240, 220, 70)
  $s4 = $p.Slides.Add(4, 12)
  Try-Step 'ppt-chart' { $ch = $s4.Shapes.AddChart2(-1, 51, 80, 60, 600, 360); $ch.Chart.ChartData.Workbook.Close() }
  $p.SaveAs("$s\contoh.pptx", 24)
  $p.Export("$ref\ppt", 'PNG', 960, 540)
  "ppt slides=$($p.Slides.Count)"
  # besar: 60 slide dari salinan
  for ($i = 0; $i -lt 14; $i++) { $null = $p.Slides.Range([object[]](1,2,3,4)).Duplicate() }
  $p.SaveAs("$s\besar.pptx", 24); "ppt besar slides=$($p.Slides.Count)"
  $p.Close()
} finally { $pp.Quit() }

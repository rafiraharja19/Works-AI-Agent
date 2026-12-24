$ErrorActionPreference = 'Stop'
[Threading.Thread]::CurrentThread.CurrentCulture = 'en-US'
$s = "$PSScriptRoot\samples"
function T($n, $b) { try { & $b } catch { "GAGAL $n : $($_.Exception.Message)" } }
$before = @(Get-Process EXCEL -ea 0 | % Id)
$x = New-Object -ComObject Excel.Application
"pid sendiri: $(@(Get-Process EXCEL | % Id | ? { $before -notcontains $_ }))"
$x.Visible = $false; $x.DisplayAlerts = $false
try {
  $b = $x.Workbooks.Add()
  $in = $b.Worksheets.Item(1); $in.Name = 'Input'
  $rows = @(('Kode','Barang','Nilai','Tanggal'),('00127','Apel',10,45000),('A-2','Jeruk',20,45031),('A-3','Mangga',30,45062),('A-4','Salak',40,45092))
  $in.Range('A2:A5').NumberFormat = '@'
  for ($r=0; $r -lt 5; $r++) { for ($c=0; $c -lt 4; $c++) { $in.Cells.Item($r+1,$c+1).Formula = [string]$rows[$r][$c] } }
  $in.Range('D2:D5').NumberFormat = 'dd/mm/yyyy'
  $in.Range('C2:C5').NumberFormat = '"Rp" #,##0.00'
  $lo = $in.ListObjects.Add(1, $in.Range('A1:D5'), $null, 1); $lo.Name = 'TabelBarang'
  $null = $b.Names.Add('Angka', '=Input!$C$2:$C$5')
  $f = $b.Worksheets.Add([Type]::Missing, $in); $f.Name = 'Rumus'
  $list = @(
    @('sum','=SUM(Input!C2:C5)'), @('if','=IF(B1>100,"besar","kecil")'), @('vlookup','=VLOOKUP("A-3",Input!A2:C5,3,FALSE)'),
    @('xlookup','=XLOOKUP("Jeruk",Input!B2:B5,Input!C2:C5,"tidak ada")'), @('tanggal','=EDATE(Input!D2,2)'), @('hari','=TEXT(Input!D2,"yyyy-mm-dd")'),
    @('teks','=UPPER(Input!B2)&"-"&LEFT(Input!B3,3)'), @('nol','=1/0'), @('na','=VLOOKUP("zz",Input!A2:C5,3,FALSE)'), @('iferror','=IFERROR(B8,"aman")'),
    @('nama','=SUM(Angka)'), @('tabel','=SUM(TabelBarang[Nilai])'), @('sumifs','=SUMIFS(Input!C2:C5,Input!C2:C5,">15")'), @('indexmatch','=INDEX(Input!B2:B5,MATCH(30,Input!C2:C5,0))'),
    @('let','=LET(a,Input!C2,a*3)'), @('lambda','=LAMBDA(a,a+1)(Input!C2)'), @('textjoin','=TEXTJOIN(",",TRUE,Input!B2:B5)'), @('rank','=RANK.EQ(Input!C2,Input!C2:C5)'),
    @('pmt','=ROUND(PMT(0.01,12,-Input!C2*100),2)'), @('aggregate','=AGGREGATE(9,6,Input!C2:C5)'), @('cell','=CELL("address",Input!C2)'), @('pct','=Input!C2/SUM(Input!C2:C5)'))
  for ($i=0; $i -lt $list.Count; $i++) { $f.Cells.Item($i+1,1).Value2 = $list[$i][0]; T $list[$i][0] { $f.Cells.Item($i+1,2).Formula2 = $list[$i][1] } }
  T 'filter' { $f.Range('D1').Formula2 = '=FILTER(Input!B2:B5,Input!C2:C5>15)' }
  T 'sort' { $f.Range('E1').Formula2 = '=SORT(Input!C2:C5,,-1)' }
  T 'array' { $f.Range('F1:F4').FormulaArray = '=Input!C2:C5*2' }
  $f.Range('B5').NumberFormat = 'd mmm yyyy'; $f.Range('B22').NumberFormat = '0.0%'; $f.Range('B1').NumberFormat = '#,##0;[Red]-#,##0'
  $f.Columns.Item(1).ColumnWidth = 14; $f.Columns.Item(2).ColumnWidth = 24

  $g = $b.Worksheets.Add([Type]::Missing, $f); $g.Name = 'Gaya'
  $g.Range('A1').Value2 = 'Judul gabungan'; $g.Range('A1:D1').Merge(); $g.Range('A1').HorizontalAlignment = -4108; $g.Range('A1').Interior.Color = 15773696; $g.Range('A1').Font.Size = 16; $g.Range('A1').Font.Bold = $true
  for ($i=2; $i -le 8; $i++) { for ($c=1; $c -le 4; $c++) { $g.Cells.Item($i,$c).Formula = [string](($i*$c*7) % 23) } }
  T 'cf-skala' { $null = $g.Range('A2:A8').FormatConditions.AddColorScale(3) }
  T 'cf-bar' { $null = $g.Range('B2:B8').FormatConditions.AddDatabar() }
  T 'cf-ikon' { $null = $g.Range('C2:C8').FormatConditions.AddIconSetCondition() }
  T 'cf-rumus' { $c = $g.Range('D2:D8').FormatConditions.Add(2, 0, '=$D2>10'); $c.Font.Color = 255; $c.Font.Bold = $true }
  T 'validasi' { $g.Range('E2').Validation.Add(3,1,1,'=Input!$B$2:$B$5'); $g.Range('E3').Validation.Add(1,1,1,'1','10'); $g.Range('E3').Validation.InputTitle = 'Angka'; $g.Range('E3').Validation.InputMessage = '1 sampai 10'; $g.Range('E3').Validation.ErrorMessage = 'Di luar batas' }
  T 'komentar' { $null = $g.Range('F2').AddComment('Catatan lama') }
  T 'komentar-utas' { $null = $g.Range('F3').AddCommentThreaded('Komentar berutas') }
  $g.Range('A10').Value2 = 'teks kaya tebal'; $g.Range('A10').Characters(11,5).Font.Bold = $true
  $g.Range('B10').Value2 = 'miring diputar'; $g.Range('B10').Orientation = 45
  $g.Range('C10').Value2 = 'bungkus teks yang panjang sekali'; $g.Range('C10').WrapText = $true
  $g.Range('D10').Borders.LineStyle = -4119
  T 'taut' { $null = $g.Hyperlinks.Add($g.Range('A11'), 'https://example.com/x', '', '', 'Taut luar'); $null = $g.Hyperlinks.Add($g.Range('A12'), '', "Input!A1", '', 'Taut dalam') }
  $g.Rows.Item(7).Hidden = $true; $g.Columns.Item(8).Hidden = $true
  T 'kelompok' { $null = $g.Rows('14:16').Group() }
  $g.Tab.Color = 255
  T 'sparkline' { $null = $g.Range('G2').SparklineGroups.Add(1, 'Gaya!A2:D2') }
  T 'cetak' { $g.PageSetup.PrintArea = '$A$1:$G$16'; $g.PageSetup.PrintTitleRows = '$1:$1'; $g.PageSetup.CenterHeader = 'Kepala Uji'; $g.PageSetup.CenterFooter = 'Hal &P'; $g.PageSetup.Orientation = 2 }
  T 'grafik' { $o = $g.ChartObjects().Add(20, 280, 320, 180); $o.Chart.ChartType = 65; $sr = $o.Chart.SeriesCollection().NewSeries(); $sr.Values = $g.Range('A2:A8'); $o.Chart.HasTitle = $true; $o.Chart.ChartTitle.Text = 'Garis uji' }
  T 'gambar' { $null = $g.Shapes.AddPicture("$s\gambar.png", $false, $true, 360, 280, 160, 90) }
  T 'bentuk' { $sh = $g.Shapes.AddShape(5, 360, 390, 160, 40); $sh.TextFrame.Characters().Text = 'Kotak bulat' }
  T 'kotakteks' { $tb = $g.Shapes.AddTextbox(1, 540, 280, 120, 40); $tb.TextFrame.Characters().Text = 'Kotak teks' }
  $g.Activate(); $x.ActiveWindow.SplitRow = 1; $x.ActiveWindow.SplitColumn = 1; $x.ActiveWindow.FreezePanes = $true

  $p = $b.Worksheets.Add([Type]::Missing, $g); $p.Name = 'Saring'
  $p.Range('A1').Value2 = 'Kota'; $p.Range('B1').Value2 = 'N'
  $k = 'Bogor','Depok','Bogor','Bekasi','Bogor'; for ($i=0;$i -lt 5;$i++) { $p.Cells.Item($i+2,1).Value2 = $k[$i]; $p.Cells.Item($i+2,2).Formula = [string]$i }
  T 'filter-otomatis' { $null = $p.Range('A1:B6').AutoFilter(1, 'Bogor') }
  $q = $b.Worksheets.Add([Type]::Missing, $p); $q.Name = 'Kunci'
  $q.Range('A1').Value2 = 'terkunci'; $q.Range('B1').Value2 = 'boleh'; $q.Range('B1').Locked = $false; $q.Range('C1').Formula = '=A1&B1'; $q.Range('C1').FormulaHidden = $true
  $q.Protect('rahasia')
  $h = $b.Worksheets.Add([Type]::Missing, $q); $h.Name = 'Sembunyi'; $h.Range('A1').Value2 = 'rahasia'; $h.Visible = 0
  $in.Activate()
  $x.CalculateFull()
  $b.SaveAs("$s\kaya.xlsx", 51)
  "ok " + (($(1..22) | % { "$($f.Cells.Item($_,1).Text)=$($f.Cells.Item($_,2).Text)" }) -join ' | ')
  $b.Close($false)
} finally { $x.Quit() }

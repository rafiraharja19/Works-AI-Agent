[Threading.Thread]::CurrentThread.CurrentCulture = 'en-US'
$x = New-Object -ComObject Excel.Application; $x.Visible = $false; $x.DisplayAlerts = $false
try {
  $b = $x.Workbooks.Add(); $a = $b.Worksheets.Item(1); $a.Name = 'A'
  $a.Range('A1').Formula = '10'; $a.Range('A2').Formula = '20'; $a.Range('B1').Formula = '=SUM(A1:A2)'; $a.Range('B2').Formula = '=IF(B1>100,"besar","kecil")'
  $n = $b.Worksheets.Add([Type]::Missing, $a); $n.Name = 'Lain'; $n.Range('A1').Formula = '=A!B1*2'
  $b.SaveAs("$PSScriptRoot\samples\sederhana.xlsx", 51); $b.Close($false); 'ok'
} finally { $x.Quit() }

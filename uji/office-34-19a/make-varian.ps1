[Threading.Thread]::CurrentThread.CurrentCulture = 'en-US'
$x = New-Object -ComObject Excel.Application; $x.Visible = $false; $x.DisplayAlerts = $false
$v = [ordered]@{ let='=LET(a,A1,a*3)'; lambda='=LAMBDA(a,a+1)(A1)'; filter='=FILTER(A1:A2,A1:A2>5)'; array='ARRAY'; cell='=CELL("address",A1)'; banyak='BANYAK' }
try {
  foreach ($k in $v.Keys) {
    $b = $x.Workbooks.Add(); $a = $b.Worksheets.Item(1); $a.Name = 'A'
    $a.Range('A1').Formula = '10'; $a.Range('A2').Formula = '20'; $a.Range('B1').Formula = '=SUM(A1:A2)'
    if ($k -eq 'array') { $a.Range('D1:D2').FormulaArray = '=A1:A2*2' }
    elseif ($k -eq 'banyak') { $a.Range('D1:D1200').Formula = '=A$1+1' }
    else { $a.Range('D1').Formula2 = $v[$k] }
    $b.SaveAs("$PSScriptRoot\samples\var-$k.xlsx", 51); $b.Close($false)
  }
  'ok'
} finally { $x.Quit() }

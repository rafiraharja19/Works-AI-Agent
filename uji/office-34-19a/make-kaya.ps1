# Contoh Word tambahan (COM, instans sendiri): kontrol isi, kotak teks, persamaan, tautan, bookmark, TOC, bagian melintang, kolom, font tersemat.
$ErrorActionPreference = 'Stop'
$s = "$PSScriptRoot\samples"
function Try-Step($name, $block) { try { & $block } catch { "GAGAL $name : $($_.Exception.Message)" } }
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | % Id)
$w = New-Object -ComObject Word.Application
"pid sendiri: $(@(Get-Process WINWORD | % Id | ? { $before -notcontains $_ }) -join ',')"
$w.Visible = $false; $w.DisplayAlerts = 0
try {
  $d = $w.Documents.Add()
  $sel = $w.Selection
  function P($text, $style = 'Normal') { $sel.Style = $style; $sel.TypeText($text); $sel.TypeParagraph() }
  function End1 { $sel.EndKey(6) | Out-Null }
  P 'Dokumen kaya' 'Heading 1'
  Try-Step 'toc' { $null = $d.TablesOfContents.Add($sel.Range); End1; $sel.TypeParagraph() }
  P 'Paragraf biasa untuk disunting.'
  foreach ($cc in @(@(1,'Teks'), @(0,'TeksKaya'), @(4,'Pilihan'), @(6,'Tanggal'), @(8,'Centang'))) {
    Try-Step "cc-$($cc[1])" {
      P "Isian $($cc[1]): XXX"
      $r = $d.Paragraphs.Item($d.Paragraphs.Count - 1).Range; $null = $r.MoveEnd(1, -1); $r.Start = $r.End - 3; $r.Text = ''
      $c = $d.ContentControls.Add($cc[0], $r); $c.Title = $cc[1]; $c.Tag = "tag-$($cc[1])"
      if ($cc[0] -eq 4) { $null = $c.DropdownListEntries.Add('Satu'); $null = $c.DropdownListEntries.Add('Dua') }
      if ($cc[0] -le 1) { $c.Range.Text = "isi $($cc[1])" }
      $sel.SetRange($d.Content.End - 1, $d.Content.End - 1)
    }
  }
  Try-Step 'link' { $sel.TypeText('Tautan: '); $null = $d.Hyperlinks.Add($sel.Range, 'https://example.com/', [Type]::Missing, [Type]::Missing, 'contoh tautan'); End1; $sel.TypeParagraph() }
  Try-Step 'bookmark' { P 'Baris bertanda.'; $null = $d.Bookmarks.Add('TandaUji', $d.Paragraphs.Item($d.Paragraphs.Count - 1).Range) }
  Try-Step 'equation' { $sel.TypeText('a^2+b^2=c^2'); $r = $d.Paragraphs.Item($d.Paragraphs.Count).Range; $r.MoveEnd(1,-1) | Out-Null; $null = $d.OMaths.Add($r); $d.OMaths.Item(1).BuildUp(); End1; $sel.TypeParagraph() }
  Try-Step 'textbox' { $b = $d.Shapes.AddTextbox(1, 300, 400, 160, 60, $sel.Range); $b.TextFrame.TextRange.Text = 'Isi kotak teks mengambang' }
  Try-Step 'shape' { $null = $d.Shapes.AddShape(9, 300, 500, 80, 50, $sel.Range) }
  Try-Step 'wordart' { $null = $d.Shapes.AddTextEffect(0, 'WordArt Uji', 'Arial', 28, 0, 0, 72, 560, $sel.Range) }
  Try-Step 'smartart' { $null = $d.InlineShapes.AddSmartArt($w.SmartArtLayouts.Item(1), $sel.Range); End1; $sel.TypeParagraph() }
  End1; $sel.InsertBreak(2)
  Try-Step 'landscape' { $d.Sections.Item(2).PageSetup.Orientation = 1; $d.Sections.Item(2).PageSetup.TextColumns.SetCount(2) }
  Try-Step 'header2' { $h = $d.Sections.Item(2).Headers.Item(1); $h.LinkToPrevious = $false; $h.Range.Text = 'Kepala bagian kedua' }
  P ('Teks dua kolom pada halaman melintang. ' * 30)
  Try-Step 'endnote' { $sel.TypeText('Ada catatan akhir'); $null = $d.Endnotes.Add($sel.Range, [Type]::Missing, 'Isi catatan akhir.'); End1; $sel.TypeParagraph() }
  Try-Step 'customxml' { $null = $d.CustomXMLParts.Add('<uji xmlns="urn:uji-34"><a>1</a></uji>') }
  Try-Step 'docprop' { $null = $d.Variables.Add('varUji', 'nilai') }
  $d.EmbedTrueTypeFonts = $true; $d.SaveSubsetFonts = $true
  $d.SaveAs2("$s\kaya.docx", 16)
  "kaya pages=$($d.ComputeStatistics(2)) cc=$($d.ContentControls.Count) shapes=$($d.Shapes.Count) omath=$($d.OMaths.Count)"
  $d.Close($false)
} finally { $w.Quit() }

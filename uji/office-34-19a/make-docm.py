# .docm: contoh.docx + proyek VBA sungguhan dari sebuah .dotm (argumen 1). Hanya untuk uji keutuhan.
import sys, zipfile
src, dst, mac = zipfile.ZipFile('samples/contoh.docx'), zipfile.ZipFile('samples/makro.docm', 'w', zipfile.ZIP_DEFLATED), zipfile.ZipFile(sys.argv[1])
for i in src.infolist():
    b = src.read(i)
    if i.filename == '[Content_Types].xml':
        b = b.replace(b'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml', b'application/vnd.ms-word.document.macroEnabled.main+xml').replace(b'</Types>', b'<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/><Override PartName="/word/vbaData.xml" ContentType="application/vnd.ms-word.vbaData+xml"/></Types>')
    if i.filename == 'word/_rels/document.xml.rels':
        b = b.replace(b'</Relationships>', b'<Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>')
    dst.writestr(i.filename, b)
for n in ('word/vbaProject.bin', 'word/vbaData.xml'):
    dst.writestr(n, mac.read(n))
dst.writestr('word/_rels/vbaProject.bin.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.microsoft.com/office/2006/relationships/wordVbaData" Target="vbaData.xml"/></Relationships>')

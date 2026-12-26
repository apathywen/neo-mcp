"""Synthetic ZIP parts for the isolated OOXML parser tests. Standard library only."""
from zipfile import ZipFile, ZIP_DEFLATED
from pathlib import Path
import sys
def pack(name,parts):
    with ZipFile(Path(sys.argv[1])/name,'w',ZIP_DEFLATED) as z:
        for k,v in parts.items():
            z.writestr(k,v)
book={
 'xl/workbook.xml':'<workbook><sheet name="北仓" r:id="n"/><sheet name="南仓" r:id="s"/><sheet name="内部" state="veryHidden" r:id="x"/></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="n" Target="worksheets/sheet2.xml"/><Relationship Id="s" Target="worksheets/sheet1.xml"/><Relationship Id="x" Target="worksheets/sheet3.xml"/></Relationships>',
 'xl/sharedStrings.xml':'<sst><si><t>样品</t></si></sst>',
 'xl/worksheets/sheet1.xml':'<worksheet><row><c r="B2"><v>91</v></c></row></worksheet>',
 'xl/worksheets/sheet2.xml':'''<worksheet><col min="4" max="4" hidden="1"/><row>
 <c r="A2" t="s"><v>0</v></c><c r="B2"><v>86</v></c>
 <c r="C2"><f>HYPERLINK("https://example.invalid")</f><v>999</v></c>
 <c r="D2"><v>PRIVATE</v></c></row><row hidden="true"><c r="B3"><v>PRIVATE</v></c></row></worksheet>''',
 'xl/worksheets/sheet3.xml':'<worksheet><row><c r="B2"><v>PRIVATE</v></c></row></worksheet>'
}
pack('book',book)
pack('external',{**book,'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="n" TargetMode="External" Target="https://example.invalid"/></Relationships>'})
pack('macro',{**book,'xl/vbaProject.bin':'fixture'})
pack('word',{'word/document.xml':'<w:document><w:body><w:p/><w:p><w:r><w:t>报价</w:t></w:r><w:del><w:t>PRIVATE</w:t></w:del><w:r><w:t> 86</w:t><w:br/><w:t>七天</w:t></w:r></w:p><w:p><w:t>'+'甲'*501+'</w:t></w:p></w:body></w:document>'})
pack('oversize',{'word/document.xml':'x'*5000001})
for suffix,amount in [('a','86'),('b','91')]:
    pack('offer-'+suffix,{'word/document.xml':f'<w:document><w:body><w:p><w:r><w:t>A17 USD {amount} /pc</w:t></w:r></w:p></w:body></w:document>'})

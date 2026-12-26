"""Generate synthetic documents for the optional Office integration suite."""
from pathlib import Path
from docx import Document
import openpyxl, xlsxwriter
from pptx import Presentation
from zipfile import ZipFile, ZIP_DEFLATED
d=Path('.scratch/office')
d.mkdir(exist_ok=True,parents=True)
w=Document()
w.add_paragraph('报价单 <img src=x> & 中文')
w.add_paragraph('甲'*6200)
w.add_paragraph('最后一行')
w.save(d/'示例.docx')
x=openpyxl.Workbook()
s=x.active
s.title='一月'
s.append(['商品','金额'])
s.append(['键盘',99,None,'=B2+1'])
s.append(['隐藏行'])
s.row_dimensions[3].hidden=True
x.create_sheet('内部').sheet_state='hidden'
x.create_sheet('二月').append(['二月明细'])
x.save(d/'示例.xlsx')
b=xlsxwriter.Workbook(d/'缓存.xlsx')
t=b.add_worksheet('缓存')
t.write(0,0,'商品')
t.write_formula(0,1,'=3*4',None,12)
b.close()
p=Presentation()
for title in ['第二张','第一张']:
 slide=p.slides.add_slide(p.slide_layouts[0])
 slide.shapes.title.text=title
seq=p.slides._sldIdLst
seq.insert(0,seq[-1])
p.save(d/'示例.pptx')
with ZipFile(d/'限制.docx','w',ZIP_DEFLATED) as z:z.writestr('word/document.xml','a'*5000001)

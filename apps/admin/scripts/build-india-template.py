"""Add blank editable fields to AQCS's original Annexure 1.1.1 (page 8).

Source: https://aqcsindia.gov.in/pdfs/india-dogs-guidance.pdf#page=8
The unmodified, customer-free source page is versioned in pdf-templates/src.
Requires PyMuPDF. Run with Python; no customer data or network access required.
"""
from pathlib import Path
import fitz

OUT = Path(__file__).resolve().parents[1] / 'data/pdf-templates'
doc = fitz.open(OUT / 'src/IN_AQCS_Annexure_1.1.1_source.pdf')
p = doc[0]

def clear(rect):
    p.draw_rect(fitz.Rect(rect), color=None, fill=(1, 1, 1), overlay=True)

def text(x, y, value):
    p.insert_text((x, y), value, fontname='tiro', fontsize=9.5, overlay=True)

def field(name, rect, multiline=False):
    clear(rect)
    w = fitz.Widget()
    w.field_name = name
    w.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    w.rect = fitz.Rect(rect)
    w.field_value = ''
    w.text_font = 'Helv'
    w.text_fontsize = 9.5
    w.fill_color = (1, 1, 1)
    w.border_width = 0
    if multiline:
        w.field_flags = fitz.PDF_TX_FIELD_IS_MULTILINE
    p.add_widget(w)

# Leave the official wording and declaration intact; reflow the blank owner area.
clear((119, 169, 514, 223))
text(122, 179, 'Name and address of owner:')
field('owner_name', (257, 168, 509, 182))
field('owner_address', (122, 183, 510, 205), True)
text(122, 218, 'Contact No:')
field('owner_phone', (176, 207, 282, 221))
text(292, 218, 'Email:')
field('owner_email', (321, 207, 510, 221))
field('breed_and_pet_name', (183, 230, 507, 243))
field('date_of_birth', (207, 253, 507, 266))
field('sex', (143, 276, 507, 289))
field('colour', (158, 299, 507, 313))
field('coat_markings', (301, 322, 507, 336))
field('microchip', (263, 345, 507, 360))
field('country_of_origin', (200, 391, 507, 406))
field('countries_visited_past_two_years', (122, 433, 507, 452), True)
field('treatment_type', (292, 591, 508, 604))
field('medication', (151, 614, 440, 642), True)
field('issue_date', (219, 647, 333, 661))
# Official veterinarian identity, signature, stamp and issue location remain blank.
doc.set_metadata({'title': 'India - AQCS Annexure 1.1.1 (blank template)',
                  'subject': 'Official AQCS source, page 8; government endorsement required'})
doc.save(OUT / 'IN.pdf', garbage=4, deflate=True)
print('Built IN.pdf (15 blank fields)')

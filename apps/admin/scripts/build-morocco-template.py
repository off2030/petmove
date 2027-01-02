"""Add editable fields to ONSSA's three-page I.CT.CN.JUIL.2025 without altering the scan.

Source: https://www.onssa.gov.ma/wp-content/uploads/2025/07/Certificat-sanitaire-valide.pdf
Run with PyMuPDF. No case data, signatures or declarations are added.
"""
from pathlib import Path
import fitz

OUT = Path(__file__).resolve().parents[1] / 'data/pdf-templates'
doc = fitz.open(OUT / 'src/MA_ONSSA_I.CT.CN.JUIL.2025_source.pdf')


def field(page, name, rect):
    w = fitz.Widget()
    w.field_name = name
    w.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    w.rect = fitz.Rect(rect)
    w.field_value = ''
    w.text_font = 'Helv'
    w.text_fontsize = 9
    w.border_width = 0
    if name == 'breed':
        w.field_flags = fitz.PDF_TX_FIELD_IS_MULTILINE
    page.add_widget(w)


p = doc[0]
field(p, 'microchip', (64, 301, 238, 319))
field(p, 'species', (245, 301, 317, 319))
field(p, 'breed', (323, 304, 388, 365))
field(p, 'sex', (394, 301, 452, 319))
field(p, 'age', (458, 301, 531, 319))
field(p, 'origin', (72, 495, 530, 508))
field(p, 'consignor', (72, 523, 530, 536))
field(p, 'consignee', (72, 578, 530, 591))
field(p, 'destination_address', (72, 606, 530, 620))
field(p, 'transport', (333, 659, 515, 674))
field(p, 'flight_number', (277, 695, 362, 709))
field(p, 'boarding_place', (72, 735, 306, 752))

p = doc[1]
field(p, 'vaccine', (236, 425, 520, 441))
field(p, 'producer', (307, 445, 522, 460))
field(p, 'batch', (220, 465, 520, 480))
field(p, 'product_expiry', (393, 484, 532, 500))
field(p, 'primary_date', (466, 503, 546, 519))
field(p, 'booster_date', (469, 523, 545, 539))
field(p, 'test_date_and_method', (72, 733, 307, 750))

p = doc[2]
field(p, 'sample_date', (274, 168, 520, 185))
field(p, 'test_method', (246, 189, 520, 205))
# Leave the entire official veterinarian section and all certificate numbers untouched.
doc.save(OUT / 'MA.pdf', garbage=4, deflate=True)

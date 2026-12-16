"""Rebuild the August 2026 NCSU submission and supporting veterinary letters.

Source: NCSU VBDDL August 2026 submission form, linked by the official laboratory.
Supporting letters are clinic forms, not MPI-issued forms; NZ26 remains the official certificate.
Run from apps/admin with Python/PyMuPDF. No customer data is used.
"""
from pathlib import Path
from io import BytesIO
import fitz
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject

OUT = Path(__file__).resolve().parents[1] / 'data/pdf-templates'


def text_field(page, name, rect, multiline=False):
    widget = fitz.Widget()
    widget.field_name = name
    widget.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    widget.rect = fitz.Rect(rect)
    widget.text_font = 'Helv'
    widget.text_fontsize = 0
    if multiline:
        widget.field_flags = fitz.PDF_TX_FIELD_IS_MULTILINE
    page.add_widget(widget)


def vbddl():
    doc = fitz.open(OUT / 'src/VBDDL_2026_base.pdf')
    p = doc[0]
    # Values occupy the existing cells below/right of their labels.
    fields = [
        ('text_1dhys', (19, 138, 197, 159)), ('text_7ffxa', (203, 138, 422, 145)),
        ('text_8gpir', (203, 145, 422, 151)), ('text_6hlzd', (456, 132, 590, 140)),
        ('text_3rlrx', (465, 143, 590, 150)), ('text_4mexl', (465, 154, 590, 161)),
        ('text_5dyur', (465, 165, 590, 172)), ('text_9ablr', (220, 154, 335, 161)),
        ('text_10cwka', (374, 154, 422, 161)), ('text_11pnql', (274, 165, 335, 172)),
        ('text_12ossq', (365, 165, 422, 172)), ('text_2ptht', (80, 165, 197, 172)),
        ('text_16pbkp', (55, 184, 197, 191)), ('owner_last', (247, 184, 385, 191)),
        ('owner_first', (249, 195, 385, 202)), ('text_19llkr', (445, 184, 590, 191)),
        ('text_23ehd', (45, 195, 110, 202)), ('text_22xmfn', (125, 195, 197, 202)),
        ('text_21srtl', (41, 206, 197, 213)), ('text_20onfl', (38, 217, 197, 224)),
        ('text_14ftpb', (263, 206, 385, 213)), ('text_15wvkg', (241, 217, 385, 224)),
        ('text_18msdk', (426, 195, 590, 202)), ('text_13tray', (467, 206, 590, 213)),
    ]
    for name, rect in fields:
        text_field(p, name, rect)
    # Locate the original square preceding each exact test label.
    for name, label in [('babesia_serology', 'Single Sero-  Babesia (K9)'),
                        ('babesia_pcr', 'Single PCR - Babesia'),
                        ('leishmania', 'Single Sero-  Leishmania (K9)'), ('snap', 'SNAP4Dx Plus')]:
        hit = p.search_for(label)[0]
        candidates = [d['rect'] for d in p.get_drawings()
                      if 5 < d['rect'].width < 8 and 5 < d['rect'].height < 8
                      and d['rect'].x1 < hit.x0 and abs(d['rect'].y1 - hit.y1) < 4]
        box = min(candidates, key=lambda r: hit.x0 - r.x1)
        widget = fitz.Widget()
        widget.field_name = f'vb_{name}'
        widget.field_type = fitz.PDF_WIDGET_TYPE_CHECKBOX
        widget.rect = box
        p.add_widget(widget)
    doc.save(OUT / 'VBDDL.pdf', garbage=4, deflate=True)


def supporting(key, title, intro, rows):
    doc = fitz.open()
    p = doc.new_page(width=595.28, height=841.89)
    p.insert_text((46, 56), title, fontsize=16, fontname='hebo')
    p.insert_textbox((46, 72, 550, 113), intro, fontsize=9)
    y = 124
    for label, name in [('Owner(s)', 'owner'), ('Animal name', 'animal'), ('Species / breed', 'breed'),
                        ('Microchip number', 'microchip'), ('Date of birth', 'dob'), ('Sex / desexing status', 'sex')] + rows:
        p.insert_text((46, y + 13), label, fontsize=9)
        p.draw_line((46, y + 28), (549, y + 28), color=(.75, .75, .75), width=.4)
        text_field(p, name, (228, y + 1, 547, y + 23))
        y += 33
    y += 12
    p.insert_text((46, y), 'Prescribing / certifying veterinarian', fontsize=10, fontname='hebo')
    for label, name in [('Name', 'vet_name'), ('Registration number', 'vet_license'),
                        ('Clinic', 'vet_clinic'), ('Address', 'vet_address')]:
        y += 28
        p.insert_text((46, y + 11), label, fontsize=9)
        text_field(p, name, (190, y, 548, y + 21))
    y += 42
    p.insert_text((46, y), 'Signature and clinic stamp: __________________________________________', fontsize=10)
    y += 32
    p.insert_text((46, y), 'Date: ___________________________', fontsize=10)
    text_field(p, 'certificate_date', (77, y - 12, 230, y + 2))
    p.insert_textbox((46, 784, 549, 820),
                     'Clinic supporting certificate. Requires veterinary verification and signature. '
                     'Retain the original with the New Zealand import documents; this does not replace the official export certificate.', fontsize=8)
    doc.save(OUT / f'{key}.pdf', garbage=4, deflate=True)


def apqa():
    def clear_form(doc):
        writer = PdfWriter()
        writer.clone_document_from_reader(PdfReader(BytesIO(doc.tobytes())))
        writer.remove_annotations(subtypes='/Widget')
        writer.root_object.pop(NameObject('/AcroForm'), None)
        stream = BytesIO()
        writer.write(stream)
        return fitz.open(stream=stream.getvalue(), filetype='pdf')

    doc = fitz.open(OUT / 'src/APQA_HQ_base.pdf')
    # Recreate clean canonical fields. The legacy PDFs have unrelated fields sharing
    # appearances/references; saving/redacting them otherwise duplicates printed values.
    old = [[(w.field_name, fitz.Rect(w.rect)) for w in pg.widgets()] for pg in doc]
    doc = clear_form(doc)
    p = doc[0]
    for rect in [(208, 245, 382, 261), (183, 436, 522, 452)]:
        p.add_redact_annot(rect)
    p.apply_redactions(images=0, graphics=0)
    for pg, fields in zip(doc, old):
        for name, rect in fields:
            text_field(pg, name, rect)
    text_field(p, 'nz_apqa_diseases', (208, 245, 382, 261))
    text_field(p, 'nz_apqa_request', (183, 436, 522, 452))
    doc.save(OUT / 'APQA_HQ.pdf', garbage=4, deflate=True)
    doc = fitz.open(OUT / 'src/APQA_HQ_En_base.pdf')
    p = doc[0]
    old = [(w.field_name, fitz.Rect(w.rect)) for w in p.widgets()]
    doc = clear_form(doc)
    p = doc[0]
    fields = []
    for name, label in [('brucella_name', 'BRUCELLA CANIS'),
                        ('brucella_method', 'RAPID SLIDE AGGLUTINATION TEST(RSAT)'),
                        ('lepto_name', 'LEPTOSPIROSIS'),
                        ('lepto_method', 'MICROSCOPIC AGGLUTINATION TEST(MAT)')]:
        box = p.search_for(label)[0] + (-1, -1, 1, 1)
        p.add_redact_annot(box)
        rect = fitz.Rect(60 if name.endswith('name') else 273, box.y0, 265 if name.endswith('name') else 534, box.y1)
        fields.append((f'nz_apqa_{name}', rect))
    p.apply_redactions(images=0, graphics=0)
    for name, rect in old:
        text_field(p, name, rect)
    for name, rect in fields:
        text_field(p, name, rect)
    doc.save(OUT / 'APQA_HQ_En.pdf', garbage=4, deflate=True)


vbddl()
apqa()
supporting('NZ_DESEX', 'Veterinary Desexing Certificate',
           'Supporting evidence for New Zealand IHS 2026, clause 2.8.\n'
           'I certify that the animal identified below has been desexed, based on the evidence recorded below.',
           [('Date of surgery (if known)', 'desexing_date'), ('Evidence / basis of confirmation', 'desexing_evidence')])
supporting('NZ_LEPTO', 'Doxycycline Treatment Certificate',
           'I prescribed doxycycline for the animal below. Having reviewed the actual administration record, I confirm\n'
           'a course of 14 consecutive days within 30 days before shipment (NZ IHS 2026, clause 2.13; Model item 51).',
           [('Medication', 'medication'), ('Prescription date', 'prescription_date'),
            ('First actual treatment date', 'lepto_start'), ('Last actual treatment date', 'lepto_end'),
            ('Weight at treatment (kg)', 'lepto_weight'), ('Actual daily dose', 'lepto_daily_dose')])
print('Built VBDDL (August 2026), NZ_DESEX and NZ_LEPTO')

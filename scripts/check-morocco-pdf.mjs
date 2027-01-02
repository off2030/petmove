// Run with node scripts/check-morocco-pdf.mjs. Synthetic cases only.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { offlinePdfRuntime } from './lib/offline-pdf-runtime.mjs'

const { admin, out, rt, PDFDocument, PDFName } = await offlinePdfRuntime('morocco')
process.chdir(admin)
const mapping = JSON.parse(await readFile('data/pdf-field-mappings.json', 'utf8')).MA
const template = await PDFDocument.load(await readFile('data/pdf-templates/MA.pdf'))
assert.equal(template.getPageCount(), 3)
const names = Object.keys(mapping.fields).sort()
assert.deepEqual(template.getForm().getFields().map(f => f.getName()).sort(), names)
for (const f of template.getForm().getFields()) assert(!f.getText())
const saved = { defaultCerts: ['form25'], rules: [{ countries: ['모로코', '일본'], certs: ['vhc'] }] }
const config = rt.mergeCertDefaults(saved)
assert.deepEqual(rt.mergeCertDefaults(config), config)
assert(!rt.resolveCerts('일본', config, 'dog').some(c => c.key === 'ma'))

async function generate(row, opts = {}) {
  const result = await rt.fillPdf('MA', row, { includeVet: false, includeSignature: false, ...opts })
  assert(result.ok, result.error)
  const bytes = Buffer.from(result.pdf, 'base64')
  const pdf = await PDFDocument.load(bytes)
  assert.equal(pdf.getPageCount(), 3)
  const fields = pdf.getForm().getFields()
  assert.deepEqual(fields.map(f => f.getName()).sort(), names)
  for (const f of fields) assert(f.acroField.getWidgets()[0].dict.has(PDFName.of('AP')))
  return { bytes, values: Object.fromEntries(fields.map(f => [f.getName(), f.getText() ?? ''])) }
}

for (const species of ['dog', 'cat']) {
  for (const rules of [rt.DEFAULT_CERT_CONFIG, config]) {
    assert.equal(rt.resolveCerts('모로코', rules, species).filter(c => c.key === 'ma').length, 1)
  }
  const row = { id: 'fixture', org_id: 'offline', destination: '모로코', customer_name_en: 'Alice Kim',
    pet_name_en: 'Test', microchip: '999000000000001', data: {
      species, sex: 'spayed_female', breed_en: species === 'dog' ? 'Long Coat Chihuahua' : 'Domestic Short Hair',
      birth_date: '2020-03-15', address_en: '123 Test Road, Seoul, Republic of Korea',
      address_overseas: '1 Test Road, Rabat, Morocco', entry_flight_number: 'XX123', entry_departure_airport: 'ICN',
      rabies_dates: [{ date: '2025-03-21', product: 'Test Vaccine', lot: 'LOT-1', manufacturer: 'Test Lab',
        expiry: '2027-05-26', other_hospital: true }, { date: '2024-02-10', lot: 'LOT-2', other_hospital: true }],
      rabies_titer_records: [{ date: '2025-04-25', value: '2.0' }],
    } }
  const before = JSON.stringify(row)
  const { bytes, values: v } = await generate(row, { allowedVaccines: ['rabies', 'rabies_titer'] })
  assert.equal(JSON.stringify(row), before)
  assert.equal(v.species.toLowerCase(), species)
  assert.equal(v.microchip, row.microchip)
  assert.equal(v.breed, row.data.breed_en)
  assert.equal(v.sex, 'Female')
  assert.equal(v.consignor, 'Alice Kim, ' + row.data.address_en)
  assert.equal(v.destination_address, row.data.address_overseas)
  assert.equal(v.flight_number, 'XX123')
  assert.equal(v.boarding_place, 'ICN')
  assert.equal(v.vaccine, 'Test Vaccine')
  assert.equal(v.batch, 'LOT-1')
  assert.equal(v.product_expiry, '26/05/2027')
  assert.equal(v.sample_date, '25/04/2025')
  for (const k of ['primary_date', 'booster_date', 'test_method', 'test_date_and_method', 'origin', 'consignee']) {
    assert.equal(v[k], '')
  }
  const blank = await generate({ ...row, data: { species } }, { includeVet: true, includeSignature: true })
  assert(!JSON.stringify(blank.values).includes('DO NOT PRINT'))
  for (const k of ['vaccine', 'batch', 'sample_date', 'transport', 'flight_number']) assert.equal(blank.values[k], '')
  await writeFile(path.join(out, 'fixture-MA-' + species + '.pdf'), bytes)
}
console.log('MA passed for dogs and cats, including saved settings, editable fields and blank declarations')

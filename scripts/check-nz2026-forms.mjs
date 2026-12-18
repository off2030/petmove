// Real PDF generation with isolated read-only fixture adapters; no network or customer writes.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const admin = path.join(root, 'apps/admin')
const privateInput = process.argv[2]
await mkdir(path.join(root, 'node_modules/.cache'), { recursive: true })
const out = process.argv[3] ? path.resolve(process.argv[3]) : await mkdtemp(path.join(root, 'node_modules/.cache/nz26-'))
await mkdir(out, { recursive: true })
const runtime = path.join(root, 'node_modules/.cache/nz26-forms-runtime.mjs')
await build({
  stdin: { contents: `export {fillPdf, fillPdfMulti, pdfDocumentOwnerGroup} from './lib/pdf-fill';
    export {generateNzInfectionPack} from './lib/actions/generate-pdf';
    export {inspectMissingPdfFields} from './lib/actions/inspect-missing-pdf-fields';
    export * from './lib/pdf-nz2026';
    export {withActiveVetApplied} from './lib/vet-entry';
    export {flattenCaseForDestination, resolveRequiredDocs, createVaccineLookups, emptyVaccineProductsData} from '@petmove/domain';`, resolveDir: admin, loader: 'ts' },
  outfile: runtime, bundle: true, platform: 'node', format: 'esm', tsconfig: path.join(admin, 'tsconfig.json'),
  external: ['pdf-lib', '@pdf-lib/fontkit', 'react'],
  plugins: [{ name: 'isolated-data', setup(b) {
    b.onResolve({ filter: /^(@\/lib\/vaccine-data|@\/lib\/vet-info|server-only|@petmove\/auth\/server|@\/lib\/supabase\/active-org)$/ }, a => ({ path: a.path, namespace: 'isolated' }))
    b.onLoad({ filter: /.*/, namespace: 'isolated' }, a => ({
      contents: a.path === '@/lib/vaccine-data'
        ? `export async function getOrgVaccineLookups(){return globalThis.__nzLookups}`
        : a.path === '@/lib/vet-info'
          ? `export const VET_INFO=new Proxy({}, {get:(_,k)=>globalThis.__nzVet?.[k]}); export async function loadVetInfo(){return globalThis.__nzVet}`
          : a.path === '@petmove/auth/server' ? `export async function createClient(){return {from(table){
              if(table!=='cases')throw Error('Unexpected table '+table);
              const query={select(){return this},eq(k,v){this.id=v;return this},single(){return {data:globalThis.__nzCases.find(r=>r.id===this.id),error:null}},in(k,ids){return {data:globalThis.__nzCases.filter(r=>ids.includes(r.id)),error:null}}};return query;
            }}}` : a.path === 'server-only' ? '' : `export function getActiveOrgId(){throw Error('Unexpected org access')}`,
      loader: 'ts', resolveDir: admin,
    }))
  } }],
})
const rt = await import(pathToFileURL(runtime).href)
const requireAdmin = createRequire(path.join(admin, 'package.json'))
const { PDFDocument } = requireAdmin('pdf-lib')
globalThis.__nzVet = { name_en: 'TEST VETERINARIAN', clinic_en: 'TEST CLINIC', license_no: 'TEST-001', custom_fields: [] }
globalThis.__nzLookups = rt.createVaccineLookups(rt.emptyVaccineProductsData())
const fixture = { id: 'fixture', pet_name: 'Test', pet_name_en: 'Test Dog', customer_name: 'Test Owner',
  destination: '뉴질랜드', departure_date: '2027-05-21', microchip: '999000000000001',
  data: { species: 'dog', sex: 'neutered_male', breed_en: 'Test Breed', birth_date: '2020-01-01',
    customer_first_name_en: 'Test', customer_last_name_en: 'Owner',
    infectious_disease_records: [{ lab: 'vbddl', date: '2027-04-21' }, { lab: 'apqa_hq', date: '2027-04-22' }],
    nz_lepto_method: 'doxycycline', nz_lepto_start: '2027-05-01', nz_lepto_end: '2027-05-14',
    nz_lepto_weight: '20', nz_lepto_daily_dose: '200 mg/day (10 mg/kg/day)', nz_lepto_prescription_date: '2027-05-01',
    nz_lepto_certificate_date: '2027-05-19', nz_desexing_evidence: 'Verified surgical record', nz_desexing_certificate_date: '2027-05-19' } }
globalThis.__nzCases = [fixture]
process.chdir(admin)
assert.deepEqual(rt.nzApqaTests(fixture.data), [])
assert.deepEqual(rt.nzApqaTests({ ...fixture.data, sex: 'male', nz_lepto_method: 'mat' }), ['brucella', 'lepto'])
assert.deepEqual(rt.nzApqaTests({ ...fixture.data, nz_lepto_method: 'mat' }), ['lepto'])
assert.equal(rt.nzApqaTests({ ...fixture.data, nz_lepto_method: null }), null)
assert(rt.nz26StrikeFlags([fixture]).has('lepto_doxy'))
assert(!rt.nz26StrikeFlags([fixture]).has('lepto_mat'))
assert.deepEqual(rt.nz2026MissingLabels('NZ_LEPTO', fixture), [])
assert(rt.nz2026MissingLabels('NZ_LEPTO', { ...fixture, data: { ...fixture.data, nz_lepto_end: '2027-05-13' } }).some(l => l.includes('14일')))
assert.equal(rt.nzLabValue('draw_date', fixture, fixture.data), '2027-04-21')
assert.equal(rt.nzLabValue('draw_date', fixture, { vet_visit_date: '2027-05-19' }), '')
assert.equal(rt.nzSupportingValue('lepto_mat_date', fixture.data), '')
assert.notEqual(rt.pdfDocumentOwnerGroup('NZ26', fixture), rt.pdfDocumentOwnerGroup('NZ26', { ...fixture, data: { ...fixture.data, nz_lepto_weight: '10' } }))
assert(rt.resolveRequiredDocs('뉴질랜드', fixture).some(d => d.id === 'nz-lepto-treatment-certificate'))
assert(!rt.resolveRequiredDocs('뉴질랜드', { ...fixture, data: { ...fixture.data, nz_lepto_method: 'mat' } }).some(d => d.id === 'nz-lepto-treatment-certificate'))

for (const key of ['VBDDL', 'NZ26', 'NZ_DESEX', 'NZ_LEPTO', 'APQA_HQ', 'APQA_HQ_En']) {
  const result = await rt.fillPdf(key, fixture, { includeVet: true, includeSignature: false })
  assert(result.ok, result.error)
  const bytes = Buffer.from(result.pdf, 'base64')
  assert.equal((await PDFDocument.load(bytes)).getForm().getFields().length, 0, `${key}: flattened field tree`)
  await writeFile(path.join(out, `fixture-${key}.pdf`), bytes)
}
// Rendering success and an empty field tree are insufficient: verify actual printed identities/dates.
execFileSync('python', ['-c', `import fitz,sys
from pathlib import Path
p=Path(sys.argv[1])
for name in ['VBDDL','NZ_DESEX','NZ_LEPTO','APQA_HQ_En']:
 s=fitz.open(p/('fixture-'+name+'.pdf'))[0].get_text()
 assert 'Test Dog' in s and '999000000000001' in s, name+' lost printed identity'
s=fitz.open(p/'fixture-APQA_HQ_En.pdf')[0].get_text()
assert '01/01/2020' in s and '22/04/2027' in s, 'APQA date/appearance mismatch'
s=fitz.open(p/'fixture-NZ26.pdf')[7].get_text()
assert '21/Apr/2027' in s and '01/May/2027' in s and '14/May/2027' in s, 'Wrong laboratory/treatment dates'
`, out], { stdio: 'inherit' })
const one = await rt.generateNzInfectionPack(fixture.id, { destination: fixture.destination })
assert(one.ok, one.error)
assert.equal((await PDFDocument.load(Buffer.from(one.pdf, 'base64'))).getPageCount(), 1, 'desexed + doxy: VBDDL only')
fixture.data.nz_lepto_method = 'mat'
const mat = await rt.generateNzInfectionPack(fixture.id, { destination: fixture.destination })
assert(mat.ok, mat.error)
assert.equal((await PDFDocument.load(Buffer.from(mat.pdf, 'base64'))).getPageCount(), 5, 'MAT: add APQA 3+1 pages')
fixture.data.nz_lepto_method = null
assert.equal((await rt.generateNzInfectionPack(fixture.id, { destination: fixture.destination })).ok, false)
console.log('PASS: real PDF generation; lab requests; specimen; no date fallback; route/14-day warnings; treatment grouping; conditional pack')

if (privateInput) {
  const input = JSON.parse(await readFile(path.resolve(root, privateInput), 'utf8'))
  // Actual organization settings, preserving the active veterinarian and registered products.
  const settings = Object.fromEntries(input.settings.map(s => [s.key, s.value]))
  globalThis.__nzVet = rt.withActiveVetApplied(settings.company_info ?? {})
  const products = rt.emptyVaccineProductsData()
  for (const p of input.products ?? []) if (p.category in products) products[p.category].push({
    id: p.parasite_id, vaccine: p.vaccine, product: p.product, manufacturer: p.manufacturer, batch: p.batch, expiry: p.expiry,
    year: p.year, weightMin: p.weight_min, weightMax: p.weight_max, size: p.size, createdAt: p.created_at,
  })
  globalThis.__nzLookups = rt.createVaccineLookups(products, settings.vaccine_defaults)
  const excluded = new Set(input.excludedCaseIds ?? [])
  const cases = input.cases.filter(c => c.destination === '뉴질랜드' && !excluded.has(c.id))
  globalThis.__nzCases = cases
  const audit = []
  for (const raw of cases) {
    const row = rt.flattenCaseForDestination(raw, '뉴질랜드')
    const missing = await rt.inspectMissingPdfFields('NZ', [row.id], '뉴질랜드')
    const formChecks = []
    const docs = rt.resolveRequiredDocs('뉴질랜드', raw)
    for (const key of ['VBDDL', 'NZ26', 'NZ_ID', 'RCF', 'VBC', 'NZ_DESEX', 'NZ_LEPTO']) {
      const result = await rt.fillPdf(key, row, { includeSignature: false, includeVet: true })
      assert(result.ok, result.error)
      await writeFile(path.join(out, `${row.id}-${key}.private.pdf`), Buffer.from(result.pdf, 'base64'))
      const checked = await rt.inspectMissingPdfFields(key, [row.id], '뉴질랜드')
      formChecks.push({ form: key, missing: checked.cases?.[0]?.missingLabels ?? [] })
    }
    audit.push({ id: row.id, pet: row.pet_name, owner: row.customer_name, departure: row.departure_date, checkedAt: new Date().toISOString(),
      missing: missing.cases?.[0]?.missingLabels, formChecks, supplementary: ['NZ_DESEX', 'NZ_LEPTO'].map(key => ({ form: key, missing: rt.nz2026MissingLabels(key, row) })),
      documents: docs?.filter(d => /nz-|form25/.test(d.id)), attachments: row.data.documents ?? [],
      nextAction: '중성화 증빙 확보, 렙토스피라 경로 선택 및 실제 처방/투약 기록 입력, 수의사 서명 후 최종 발급' })
  }
  await writeFile(path.join(out, 'audit.private.json'), JSON.stringify(audit, null, 2))
  console.log(`Audited ${audit.length} current new-IHS cases; excluded the previously designated self-service case. No case writes.`)
}

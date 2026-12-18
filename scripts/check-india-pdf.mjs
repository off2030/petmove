// Offline end-to-end certificate/config regression. No live customers or DB writes.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const admin = path.join(root, 'apps/admin')
const out = path.join(root, 'node_modules/.cache/india-pdf')
await mkdir(out, { recursive: true })
const runtime = path.join(out, 'runtime.mjs')
await build({
  stdin: { contents: `export {fillPdf} from './lib/pdf-fill';
    export {inspectMissingPdfFields} from './lib/actions/inspect-missing-pdf-fields';
    export {mergeCertDefaults} from './lib/cert-config';
    export {resolveCerts, DEFAULT_CERT_CONFIG, getEffectiveVaccineEntries, getHardcodedDestinationsAsCustom,
      flattenCaseForDestination, todayKst} from '@petmove/domain';`, resolveDir: admin, loader: 'ts' },
  outfile: runtime, bundle: true, platform: 'node', format: 'esm', tsconfig: path.join(admin, 'tsconfig.json'),
  external: ['pdf-lib', '@pdf-lib/fontkit', 'react'],
  plugins: [{ name: 'offline', setup(b) {
    b.onResolve({ filter: /^(@\/lib\/vaccine-data|@\/lib\/vet-info|server-only|@petmove\/auth\/server|@\/lib\/supabase\/active-org)$/ }, a => ({ path: a.path, namespace: 'offline' }))
    b.onLoad({ filter: /.*/, namespace: 'offline' }, a => ({ contents:
      a.path === '@/lib/vaccine-data' ? `export async function getOrgVaccineLookups(){return undefined}`
      : a.path === '@/lib/vet-info' ? `export const VET_INFO={name_en:'DO NOT PRINT CLINIC VET',license_no:'DO NOT PRINT LICENSE'}`
      : a.path === '@petmove/auth/server' ? `export function createClient(){return {from(table){if(table!=='cases')throw Error('Unexpected DB table');return {select:()=>({in:(_key,ids)=>({data:globalThis.__indiaRows.filter(r=>ids.includes(r.id)),error:null})})}}}}`
      : a.path === 'server-only' ? '' : `export function getActiveOrgId(){throw Error('No live org access')}`,
      loader: 'ts', resolveDir: admin,
    }))
  } }],
})
const rt = await import(pathToFileURL(runtime).href)
const require = createRequire(path.join(admin, 'package.json'))
const { PDFDocument, PDFName } = require('pdf-lib')
const mappings = JSON.parse(await readFile(path.join(admin, 'data/pdf-field-mappings.json'), 'utf8')).IN
const template = await PDFDocument.load(await readFile(path.join(admin, 'data/pdf-templates/IN.pdf')))
assert.equal(template.getPageCount(), 1)
assert.deepEqual(template.getForm().getFields().map(f => f.getName()).sort(), Object.keys(mappings.fields).sort())
for (const f of template.getForm().getFields()) {
  assert(!f.getText(), 'Public template must be blank')
  assert(f.acroField.getWidgets()[0].dict.has(PDFName.of('AP')))
}
const certKeys = (destination, species = 'dog', config = rt.DEFAULT_CERT_CONFIG) => rt.resolveCerts(destination, config, species).map(c => c.key)
assert(certKeys('인도').includes('in'))
assert(certKeys('인도 (2차)').includes('in'))
assert(!certKeys('인도네시아').includes('in'))
assert(!certKeys('인도', 'cat').includes('in'))
const saved = { defaultCerts: ['form25'], rules: [{ countries: ['일본'], certs: ['formAC'] }] }
const beforeSaved = JSON.stringify(saved)
assert(certKeys('인도', 'dog', rt.mergeCertDefaults(saved)).includes('in'))
assert.equal(JSON.stringify(saved), beforeSaved)
assert(rt.getHardcodedDestinationsAsCustom().some(d => d.id === 'india'))
const vaccineKeys = rt.getEffectiveVaccineEntries('인도', [], null).map(v => v.key)
for (const key of ['rabies', 'general', 'kennel', 'covid']) assert(vaccineKeys.includes(key), `Missing required Work procedure ${key}`)

const row = { id: 'fixture', org_id: 'offline', destination: '인도', customer_name_en: 'Alice Kim', pet_name_en: 'Test Dog', microchip: '999000000000001', data: {
  species: 'dog', sex: 'neutered_male', breed_en: 'Long Coat Chihuahua', color_en: 'Brown', birth_date: '2017-12-11',
  address_en: '117-dong 130-ho, 1800 Example Road, Test City, Republic of Korea', phone: '01012345678', email: 'test@example.com',
  in_coat_markings: 'Long coat', in_travel_history: 'None - Republic of Korea only during the past two years.',
  heartworm_dates: [{ date: '2020-12-18', product: 'Test Medicine', manufacturer: 'Test Manufacturer', lot: 'TEST-LOT', other_hospital: true }],
} }
const before = JSON.stringify(row)
globalThis.__indiaRows = [row]
process.chdir(admin)
async function generate(r = row, options = {}) {
  const result = await rt.fillPdf('IN', r, { includeVet: true, includeSignature: true, ...options })
  assert(result.ok, result.error)
  const bytes = Buffer.from(result.pdf, 'base64')
  const pdf = await PDFDocument.load(bytes)
  const fields = Object.fromEntries(pdf.getForm().getFields().map(f => [f.getName(), f.getText() ?? '']))
  for (const f of pdf.getForm().getFields()) assert(f.acroField.getWidgets()[0].dict.has(PDFName.of('AP')))
  return { bytes, pdf, fields }
}
const result = await generate()
assert.equal(result.pdf.getPageCount(), 1)
assert.equal(result.fields.owner_name, 'Alice Kim')
assert.equal(result.fields.owner_phone, '+82-10-1234-5678')
assert.equal(result.fields.date_of_birth, '11/12/2017')
assert.equal(result.fields.microchip, row.microchip)
assert.equal(result.fields.coat_markings, 'Long coat')
assert.equal(result.fields.countries_visited_past_two_years, row.data.in_travel_history)
assert.equal(result.fields.issue_date, rt.todayKst().split('-').reverse().join('/'))
assert(result.fields.medication.includes('Test Medicine'))
assert(result.fields.medication.includes('TEST-LOT'))
assert(!JSON.stringify(result.fields).includes('DO NOT PRINT'))
assert.equal(JSON.stringify(row), before, 'Generating must not mutate the case')
await writeFile(path.join(out, 'fixture-IN.pdf'), result.bytes)
const missing = { ...row, data: { ...row.data, in_travel_history: '', in_coat_markings: '', heartworm_dates: [] } }
const blank = await generate(missing)
assert.equal(blank.fields.countries_visited_past_two_years, '', 'Never assume no travel')
assert.equal(blank.fields.medication, '', 'Never assume treatment')
assert.equal(blank.fields.treatment_type, '')
assert.equal((await generate(row, { includeVet: false })).fields.issue_date, '')
assert.equal((await generate(row, { allowedVaccines: ['rabies', 'general', 'kennel', 'covid'] })).fields.medication, '')
assert.equal((await generate({ ...row, data: { ...row.data, heartworm_dates: [{ date: '2099-01-01', product: 'FUTURE MEDICINE' }] } })).fields.medication, '')
assert.equal((await rt.fillPdf('IN', { ...row, data: { ...row.data, species: 'cat' } })).ok, false)
const multi = { ...row, destination: '일본,인도 (2차)', data: { ...row.data, in_travel_history: 'MUST NOT LEAK', by_dest: { '인도 (2차)': { in_travel_history: 'Scoped declaration', in_coat_markings: 'Scoped coat' } } } }
const scoped = await generate(rt.flattenCaseForDestination(multi, '인도 (2차)'))
assert.equal(scoped.fields.countries_visited_past_two_years, 'Scoped declaration')
assert.equal(scoped.fields.coat_markings, 'Scoped coat')
globalThis.__indiaRows = [missing]
const checked = await rt.inspectMissingPdfFields('IN', ['fixture'], '인도')
assert(checked.ok)
assert(checked.cases[0].missingLabels.includes('최근 2년 방문국가·기간 (영문)'))
assert(checked.cases[0].missingLabels.includes('인도 증명서 피모·특징 (영문)'))
console.log('India: Work procedures, saved settings, actual editable PDF, missing fields, species, dates and trip isolation passed')

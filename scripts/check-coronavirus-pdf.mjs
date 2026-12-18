// Actual certificate regression with an isolated clinic catalog; no live customer data or DB.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const admin = path.join(root, 'apps/admin')
const dir = path.join(root, '.codex-temp/coronavirus-pdf')
await mkdir(dir, { recursive: true })
const runtime = path.join(dir, 'runtime.mjs')
const product = { id: 'test-product', category: 'covid', vaccine: 'Canishot CV', product: null, manufacturer: 'CAVAC', batch: '325 CV 04', expiry: null, year: null, weight_min: null, weight_max: null, size: null, parasite_id: null, created_at: '2026-12-18T00:00:00Z' }
await build({
  stdin: { contents: `export {fillPdf} from './lib/pdf-fill';export {orgProductsToData} from './lib/vaccine-data';export {createVaccineLookups} from '@petmove/domain'`, resolveDir: admin, loader: 'ts' },
  outfile: runtime, bundle: true, platform: 'node', format: 'esm', tsconfig: path.join(admin, 'tsconfig.json'), external: ['pdf-lib', '@pdf-lib/fontkit', 'react'],
  plugins: [{ name: 'offline', setup(b) {
    b.onResolve({ filter: /^(@\/lib\/vaccine-data|server-only|@petmove\/auth\/server|@\/lib\/supabase\/active-org)$/ }, a => ({ path: a.path, namespace: 'offline' }))
    b.onLoad({ filter: /.*/, namespace: 'offline' }, a => ({ contents: a.path === '@/lib/vaccine-data' ? `import {orgProductsToData} from './lib/vaccine-data';import {createVaccineLookups} from '@petmove/domain';export async function getOrgVaccineLookups(){return createVaccineLookups(orgProductsToData([${JSON.stringify(product)}]))}` : a.path === 'server-only' ? '' : `export function createClient(){throw Error('DB access forbidden')}export function getActiveOrgId(){throw Error('Org access forbidden')}`, loader: 'ts', resolveDir: admin }))
  } }],
})
const { fillPdf, orgProductsToData, createVaccineLookups } = await import(pathToFileURL(runtime).href)
const data = orgProductsToData([product])
assert.equal(data.covid.length, 1, 'DB loader must keep the new category')
const lookups = createVaccineLookups(data)
assert.equal(lookups.lookupCovid('2026-11-10').batch, '325 CV 04')
assert.equal(lookups.lookupCovid('2026-11-10').expiry, null, 'Unknown expiry must stay unknown')
assert(lookups.getAllProducts().some(p => p.category === 'covid'), 'Product management summary must include corona')
const row = { id: 'sample', org_id: 'test-org', pet_name_en: 'Test Dog', customer_name_en: 'Test Owner', destination: '인도', microchip: '999000000000001', data: {
  species: 'dog', general_vaccine_dates: [{ date: '2026-11-10', product: 'Test General' }], covid_dates: [{ date: '2026-11-10' }],
} }
const before = JSON.stringify(row)
process.chdir(admin)
async function renderText(name, testRow, allowedVaccines) {
  const result = await fillPdf(name.startsWith('Form25') ? name : 'VHC', testRow, { includeSignature: false, includeVet: false, allowedVaccines })
  assert(result.ok, result.error)
  const file = path.join(dir, `${name}.pdf`)
  await writeFile(file, Buffer.from(result.pdf, 'base64'))
  return execFileSync(process.env.PYTHON ?? 'python', ['-X', 'utf8', '-c', 'import fitz,sys;d=fitz.open(sys.argv[1]);print("\\n".join(p.get_text() for p in d))', file], { encoding: 'utf8' })
}
for (const form of ['Form25', 'Form25AuNz', 'VHC']) {
  const values = await renderText(form, row, ['general', 'covid'])
  for (const value of ['Canishot CV', 'CAVAC', '325 CV 04']) assert(values.includes(value), `${form} missing ${value}`)
  assert(values.includes('2026/11/10') || values.includes('10/11/2026'), `${form} missing vaccination date`)
  if (form === 'VHC') assert(values.includes('Canine Coronavirus'))
}
assert(!(await renderText('disabled', row, ['general'])).includes('Canishot CV'), 'Hidden vaccination must stay off the certificate')
assert(!(await renderText('cat', { ...row, data: { ...row.data, species: 'cat' } }, ['covid'])).includes('Canishot CV'), 'Dog coronavirus product must not print for cats')
const overridden = await renderText('override', { ...row, data: { ...row.data, covid_dates: [{ date: '2026-11-10', product: 'Other CV', manufacturer: 'Other Maker', lot: 'OTHER-LOT', other_hospital: true }] } }, ['covid'])
assert(overridden.includes('Other CV') && overridden.includes('OTHER-LOT') && !overridden.includes('325 CV 04'), 'Explicit outside-clinic product must override the catalog')
assert.equal(JSON.stringify(row), before)
process.chdir(root)
console.log('PASS: Corona catalog normalization, unknown expiry, and actual Form25/Form25 EX/VHC output')

// Exercise the production PDF renderer and templates with synthetic records only.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const admin = path.join(root, 'apps/admin')
const dir = path.join(root, '.codex-temp/japan-lab-name')
await mkdir(dir, { recursive: true })
const runtime = path.join(dir, 'runtime.mjs')
await build({
  stdin: { contents: `export {fillPdf} from './lib/pdf-fill'`, resolveDir: admin, loader: 'ts' },
  outfile: runtime, bundle: true, platform: 'node', format: 'esm', tsconfig: path.join(admin, 'tsconfig.json'), external: ['pdf-lib', '@pdf-lib/fontkit', 'react'],
  plugins: [{ name: 'offline', setup(b) {
    b.onResolve({ filter: /^(@\/lib\/vaccine-data|server-only|@petmove\/auth\/server|@\/lib\/supabase\/active-org)$/ }, a => ({ path: a.path, namespace: 'offline' }))
    b.onLoad({ filter: /.*/, namespace: 'offline' }, a => ({ contents: a.path === '@/lib/vaccine-data'
      ? `import {createVaccineLookups,emptyVaccineProductsData} from '@petmove/domain';export async function getOrgVaccineLookups(){return createVaccineLookups(emptyVaccineProductsData())}`
      : a.path === 'server-only' ? '' : `export function createClient(){throw Error('DB access forbidden')}export function getActiveOrgId(){throw Error('Org access forbidden')}`, loader: 'ts', resolveDir: admin }))
  } }],
})
const { fillPdf } = await import(pathToFileURL(runtime).href)
const row = { id: 'test', org_id: 'test', pet_name_en: 'Test Dog', customer_name_en: 'Test Owner', destination: '일본', microchip: '999000000000001', data: {
  species: 'dog', rabies_titer_records: [{ date: '2026-10-01', value: '3.46', lab: 'apqa_seoul' }, { date: '2025-10-01', value: '2.35', lab: 'ksvdl_r' }],
} }
const before = JSON.stringify(row)
process.chdir(admin)
for (const form of ['FormAC', 'FormRE']) {
  const result = await fillPdf(form, row, { includeSignature: false, includeVet: false })
  assert(result.ok, result.error)
  await writeFile(path.join(dir, `${form}.pdf`), Buffer.from(result.pdf, 'base64'))
}
assert.equal(JSON.stringify(row), before)
execFileSync(process.env.PYTHON ?? 'python', ['-X', 'utf8', '-c', String.raw`
import fitz,sys,pathlib
from pypdf import PdfReader
root=pathlib.Path(sys.argv[1]);admin=pathlib.Path(sys.argv[2])
expected='Infectious Disease Inspection Division, Seoul Regional Office of Animal and Plant Quarantine Agency (APQA)'
for form,field in [('FormAC','titer1_lab_name'),('FormRE','titer_lab_name_1')]:
 file=root/(form+'.pdf');d=fitz.open(file)
 text=' '.join(' '.join(p.get_text() for p in d).split())
 assert expected in text,(form,'Full lab name clipped',text)
 assert 'Inspection Division, Seoul Regional Office of APQA' not in text
 assert not any(list(p.widgets() or []) for p in d)
 assert not (PdfReader(file).get_fields() or {})
 template=fitz.open(admin/'data/pdf-templates'/(form+'.pdf'))
 for i,p in enumerate(template):
  for w in p.widgets() or []:
   if w.field_name!=field:continue
   clip=fitz.Rect(w.rect.x0-2,w.rect.y0-12,w.rect.x1+2,w.rect.y1+12)
   actual=' '.join(d[i].get_text(clip=clip).split())
   assert expected in actual,(form,'Lab name escaped its row',actual)
   d[i].get_pixmap(matrix=fitz.Matrix(3,3),clip=fitz.Rect(clip.x0-60,clip.y0-30,clip.x1+75,clip.y1+30)).save(str(root/(form+'-lab.png')))
print('PASS: Form AC and Form RE full lab name, row bounds, flattened field trees and no source mutations')
`, dir, admin], { stdio: 'inherit' })
process.chdir(root)

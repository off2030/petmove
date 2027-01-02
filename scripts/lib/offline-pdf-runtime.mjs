import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function offlinePdfRuntime(name) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const admin = path.join(root, 'apps/admin')
  const out = path.join(root, 'node_modules/.cache', name + '-pdf')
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
        : a.path === '@petmove/auth/server' ? `export function createClient(){return {from(table){if(table!=='cases')throw Error('Unexpected DB table');return {select:()=>({in:(_key,ids)=>({data:globalThis.__pdfFixtureRows.filter(r=>ids.includes(r.id)),error:null})})}}}}`
        : a.path === 'server-only' ? '' : `export function getActiveOrgId(){throw Error('No live org access')}`,
        loader: 'ts', resolveDir: admin,
      }))
    } }],
  })
  const rt = await import(pathToFileURL(runtime).href)
  const require = createRequire(path.join(admin, 'package.json'))
  const { PDFDocument, PDFName } = require('pdf-lib')
  return { admin, out, rt, PDFDocument, PDFName }
}

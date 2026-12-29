// Offline public registration regression. All database, auth and verification calls are mocked.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cache = path.join(root, 'node_modules/.cache')
await mkdir(cache, { recursive: true })
const temp = await mkdtemp(path.join(cache, 'apply-submission-'))
const previousFetch = globalThis.fetch
const previousSecret = process.env.TURNSTILE_SECRET_KEY
const previousBase = process.env.NEXT_PUBLIC_PM_APP_BASE
try {
  process.env.TURNSTILE_SECRET_KEY = 'offline-test-only'
  delete process.env.NEXT_PUBLIC_PM_APP_BASE
  const runtime = path.join(temp, 'runtime.cjs')
  await build({
    stdin: { contents: `export {applyCase} from '../../packages/screens/lib/actions/apply-case'`, resolveDir: path.join(root, 'apps/portal'), loader: 'ts' },
    outfile: runtime, bundle: true, platform: 'node', format: 'cjs',
    plugins: [{ name: 'offline', setup(b) {
      b.onResolve({ filter: /^(next\/cache|next\/headers|@petmove\/auth|@petmove\/screens\/lib\/supabase\/server)$/ }, a => ({ path: a.path, namespace: 'offline' }))
      b.onLoad({ filter: /.*/, namespace: 'offline' }, a => ({ contents:
        a.path === 'next/cache' ? `export function revalidatePath(){}`
          : a.path === 'next/headers' ? `export async function headers(){return new Headers()}`
          : a.path === '@petmove/screens/lib/supabase/server' ? `export async function getCurrentUser(){return null}`
          : `export function createAdminClient(){return globalThis.__applyDatabase}`, loader: 'ts' }))
    } }],
  })
  const { applyCase } = createRequire(import.meta.url)(runtime)
  const orgId = '00000000-0000-0000-0000-000000000001'
  const caseId = '99999999-1111-4444-8888-111111111111'
  const input = { org_id: orgId, destination: '미국', customer_name: 'Test Owner', customer_first_name_en: 'Test', customer_last_name_en: 'Owner', phone: '01000000000', email: 'test@example.com', address_kr: 'Test Address', cf_turnstile_token: 'offline-token', pets: [{ pet_name: 'Test Pet', pet_name_en: 'Test Pet', birth_date: '2020-01-01', species: 'dog', breed: 'Test Breed', breed_en: '', color: '', color_en: '', sex: 'male', weight: '', microchip: '999000000000001' }] }
  let writes = [], fetchCalls = 0, dbError = null, verification = true, networkError = false
  globalThis.__applyDatabase = { from(table) {
    const chain = {
      select() { return chain }, eq() { return chain }, not() { return chain },
      async maybeSingle() { assert.equal(table, 'organizations'); return { data: { id: orgId, org_type: 'hospital', slug: 'test-clinic' } } },
      insert(record) { assert.equal(table, 'cases'); return { select() { return { async single() {
        if (dbError) return { data: null, error: dbError }
        writes.push(record)
        return { data: { id: caseId }, error: null }
      } } } } },
    }
    return chain
  } }
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify')
    assert.equal(options.body.get('secret'), 'offline-test-only')
    fetchCalls++
    if (networkError) throw Error('Offline simulated outage')
    return { json: async () => ({ success: verification }) }
  }
  const assertNotSaved = result => {
    assert.equal(result.ok, false, 'An unpersisted request must not report success')
    assert(!('caseIds' in result), 'Rejected requests must never return fake case IDs')
    assert.equal(writes.length, 0)
  }
  assertNotSaved(await applyCase({ ...input, website: 'autofilled-value' }))
  assert.equal(fetchCalls, 0)
  assertNotSaved(await applyCase({ ...input, cf_turnstile_token: undefined }))
  assert.equal(fetchCalls, 0)
  verification = false
  assertNotSaved(await applyCase(input))
  verification = true; networkError = true
  assertNotSaved(await applyCase(input))
  networkError = false
  assert.deepEqual(await applyCase(input), { ok: true, caseIds: [caseId] })
  assert.equal(writes[0].org_id, orgId)
  assert.equal(writes[0].microchip, '999 000 000 000 001')
  writes = []
  dbError = { code: '23505', message: 'duplicate key value violates unique constraint "cases_microchip_global_unique"' }
  const duplicate = await applyCase(input)
  assertNotSaved(duplicate)
  assert(duplicate.error.includes('마이크로칩') && duplicate.error.includes('기존 기록'))
  assert(!duplicate.error.includes('cases_microchip_global_unique'), 'Public error must describe the next action')
  dbError = { code: 'SIMULATED', message: 'Storage unavailable' }
  assertNotSaved(await applyCase(input))
  console.log('PASS: public registration rejects unpersisted requests, verifies before writing, returns real IDs only, and explains an existing microchip')
} finally {
  globalThis.fetch = previousFetch
  delete globalThis.__applyDatabase
  if (previousSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
  else process.env.TURNSTILE_SECRET_KEY = previousSecret
  if (previousBase === undefined) delete process.env.NEXT_PUBLIC_PM_APP_BASE
  else process.env.NEXT_PUBLIC_PM_APP_BASE = previousBase
  const relative = path.relative(cache, temp)
  assert(relative && !relative.startsWith('..') && !path.isAbsolute(relative), 'Cleanup must stay in the test cache')
  await rm(temp, { recursive: true, force: true })
}

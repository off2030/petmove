// pnpm exec tsx --tsconfig apps/www/tsconfig.json scripts/check-demo-session.ts
import assert from 'node:assert/strict'
import { checkProof, signProof, WEBSITE, PORTAL } from '../packages/screens/lib/supabase/demo-proof'
import { OPTIONS, POST } from '../apps/portal/app/api/auth/demo-session/route'

async function main() {
  // 단독 테스트 프로세스 안에서만 사용한다. 외부 인증 요청·고객 데이터 접근 없음.
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test-only'
  process.env.NEXT_PUBLIC_PM_APP_BASE = '/lab/demo/my'
  const { POST: demoSession } = await import('../apps/www/app/lab/demo/my/auth/session/route')
  const demo = (action: string, origin = WEBSITE) => demoSession(new Request(
    WEBSITE + '/lab/demo/my/auth/session/', {
      method: 'POST', headers: { origin, 'x-petmove-demo': action, authorization: 'Bearer fixture' },
    }))
  assert.equal((await demo('sync', PORTAL)).status, 403)
  assert.equal((await demo('other')).status, 400)
  const stored = (await demo('store')).headers.get('set-cookie')!
  assert.match(stored, /HttpOnly/i)
  assert.match(stored, /Secure;/i)
  assert.match(stored, /Path=\/lab\/demo\/my\//i)
  assert.doesNotMatch(stored, /Domain=/i)
  assert.match((await demo('clear')).headers.get('set-cookie')!, /Max-Age=0/i)
  const { proof } = await (await demo('sync')).json()
  assert.equal(checkProof(proof)?.action, 'sync')
  assert.equal(checkProof(signProof('sync', '', Date.now() - 60000)), null)
  assert.equal(checkProof(proof.replace('sync', 'logout')), null)
  assert.equal(checkProof(signProof('logout')), null)
  assert.equal(checkProof(signProof('logout', 'A'))?.user, 'A')
  const request = (origin: string) => new Request(PORTAL + '/api/auth/demo-session', { headers: { origin } })
  assert.equal(OPTIONS(request(WEBSITE)).status, 204)
  assert.equal(OPTIONS(request('https://work.petmove.co.kr')).status, 403)
  assert.equal((await POST(request(WEBSITE))).status, 403)
  assert.equal((await POST(request('https://example.org'))).status, 403)

  const { bindDemoUser, syncSession, demoSignOut, demoLogin } = await import('../packages/screens/lib/supabase/demo-session')
  assert.equal(new URL(demoLogin).searchParams.get('next'), '/api/auth/demo-return')
  const events: string[] = []
  let status = 200
  let account = 'A'
  globalThis.fetch = async (input, init) => {
    const action = new Headers(init?.headers).get('X-Petmove-Demo')!
    assert.equal(init?.method, 'POST')
    assert.equal(init?.cache, 'no-store')
    if (input === PORTAL + '/api/auth/demo-session') {
      assert.equal(init.credentials, 'include')
      const intent = checkProof(action)!
      events.push('portal:' + intent.action)
      if (intent.action === 'logout') {
        assert.equal(intent.user, account)
        return new Response(null, {status:204})
      }
      return status === 200 ? Response.json({ access: 'test', user: account })
        : new Response(null, {status})
    }
    assert.equal(input, '/lab/demo/my/auth/session/')
    events.push(action)
    if (action === 'logout') assert.equal(new Headers(init?.headers).get('X-Petmove-Account'), account)
    if (action === 'store') assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test')
    return action === 'sync' || action === 'logout'
      ? Response.json({proof: signProof(action, action === 'logout' ? account : '')})
      : new Response(null, {status:204})
  }
  const first = await Promise.all([syncSession(), syncSession()])
  assert.equal(first[0]?.user, 'A')
  assert.deepEqual(events, ['sync', 'portal:sync', 'store'])
  status = 503
  await assert.rejects(syncSession)
  assert.equal(events.at(-1), 'portal:sync')
  status = 401
  assert.equal(await syncSession(), null)
  assert.equal(events.at(-1), 'clear')
  account = 'B'
  status = 200
  assert.equal((await syncSession())?.user, 'B')
  Object.defineProperty(globalThis, 'location', {value:{replace: (path: string) => events.push(path)}})
  bindDemoUser('B')
  await demoSignOut()
  assert.deepEqual(events.slice(-4), ['logout','portal:logout','clear','/lab/demo/my/login/'])
  console.log('Demo session checks passed')
}
main().catch(e => { console.error(e); process.exitCode = 1 })

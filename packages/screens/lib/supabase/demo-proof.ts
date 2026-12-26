import { createHmac, timingSafeEqual } from 'node:crypto'

// 양쪽 서버에서만 사용. /lab 게이트를 통과한 www 요청에만 발급한다.
export const WEBSITE = 'https://www.petmove.co.kr'
export const PORTAL = 'https://app.petmove.co.kr'

export function signProof(action: 'sync' | 'logout', user = '', now = Date.now()) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('Missing server key')
  const body = [action, user, now].join('.')
  return body + '.' + createHmac('sha256', secret)
    .update('petmove:demo-session:v1:' + WEBSITE + ':' + PORTAL + ':' + body).digest('base64url')
}

export function checkProof(proof: string) {
  if (!proof || proof.length > 160) return null
  const [action, user, time] = proof.split('.')
  if (action !== 'sync' && action !== 'logout') return null
  if (action === 'logout' && !user) return null
  const now = Number(time)
  if (!Number.isSafeInteger(now) || Math.abs(Date.now() - now) > 30_000) return null
  const expected = Buffer.from(signProof(action, user, now))
  const input = Buffer.from(proof)
  return input.length === expected.length && timingSafeEqual(input, expected) ? { action, user } : null
}

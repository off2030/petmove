'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { createAdminClient } from '@petmove/auth'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { formatMicrochip } from '@petmove/domain'

// 신청서 2종:
//   - 직영 /apply (로그인) → 계정 이메일 사용, 작성 본인(user_id)에 즉시 링크
//   - 조직별 /apply/<slug> (공개·미로그인) → 입력 이메일 사용, 익명 생성(링크 없음).
//     나중에 같은 이메일로 펫무브 가입 시 case_customer_links 트리거가 'email-match' 로 연결.
// 케이스 INSERT 와 case_customer_links INSERT 모두 admin client 로 수행:
//   - cases INSERT 는 org 멤버 RLS 만 허용
//   - case_customer_links INSERT 도 org 멤버 RLS 만 허용 (보호자 본인이 임의 케이스에
//     셀프 링크 못 하게 막는 의도된 설계). 신뢰된 server action 이라 우회 안전.
// 신청 대상 org: 조직별 링크(/apply/<slug>)면 그 org, 표시 없으면 직영(펫무브).
const DIRECT_ORG_ID = '00000000-0000-0000-0000-000000000002' // 펫무브 직영(platform)

// 저장되지 않은 요청은 완료로 표시하지 않는다. 보안 검증은 그대로 유지한다.
const APPLY_NOT_SAVED = '신청이 접수되지 않았습니다. 입력 내용은 유지되니 잠시 후 다시 등록해 주세요.'

// 입력 길이 상한 — 정상 사용자는 한참 못 미치는 값. 초과 = 비정상(봇/오버사이즈 페이로드) → 거부.
const MAX_LEN = { short: 120, medium: 300, email: 254 }
function over(v: string | undefined | null, max: number): boolean {
  return typeof v === 'string' && v.length > max
}

/**
 * Cloudflare Turnstile token 검증.
 *   - secret 미설정(dev/키 미입력): true 반환(검증 스킵 — graceful degrade).
 *   - token 누락 또는 검증 실패: false (호출 측이 미접수 안내).
 *   - 네트워크 에러는 fail-closed(false) — 봇 친화적 fail-open 회피.
 */
async function verifyTurnstile(
  token: string | undefined,
  remoteIp: string | null,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return true
  if (!token) return false
  const formData = new URLSearchParams()
  formData.append('secret', secret)
  formData.append('response', token)
  if (remoteIp) formData.append('remoteip', remoteIp)
  try {
    const res = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(5_000),
      },
    )
    const data = (await res.json()) as { success?: boolean }
    return data.success === true
  } catch {
    return false
  }
}

// 동물 1마리 단위 정보 (한 신청에 여러 마리 = 여러 case).
interface PetInput {
  pet_name: string
  pet_name_en: string
  birth_date: string
  species: string
  breed: string
  breed_en: string
  color: string
  color_en: string
  sex: string
  weight: string
  // 선택 항목
  microchip?: string
  microchip_implant_date?: string
  rabies_date?: string
}

interface ApplyInput {
  // 신청 대상 조직 id (조직별 링크면 그 org, 없으면 직영). 서버에서 존재 검증 후 사용.
  org_id?: string
  // 1. 목적지
  plannedDeparture?: string
  destination: string
  trip_type?: 'round' | 'one_way'
  // 2. 고객정보 (한 신청 = 한 보호자, 여러 동물 공유)
  customer_name: string
  customer_last_name_en: string
  customer_first_name_en: string
  phone: string
  email?: string  // 공개(조직별) 폼 — 계정이 없으니 직접 입력. 직영은 계정 이메일 사용.
  address_kr: string
  address_en?: string
  address_zipcode?: string
  address_sido?: string
  address_sigungu?: string
  // 3. 동물정보 — 1마리 이상.
  pets: PetInput[]
  // ── anti-abuse (공개 신청폼 전용) ──
  // honeypot — 사람에겐 숨김 필드. 봇이 채우면 저장하지 않고 미접수 안내.
  website?: string
  // Cloudflare Turnstile token — 공개(미로그인) 제출만 검증. 1회용이라 제출당 1회만 검증.
  cf_turnstile_token?: string
}

export async function applyCase(input: ApplyInput): Promise<
  { ok: true; caseIds: string[] } | { ok: false; error: string }
> {
  // ── 봇·악용 차단 (공개 신청폼 /apply/<slug> 대상) ──────────────────────────
  // honeypot — DB 쓰기 없이 거부하되, 접수 완료로 위장하지 않는다.
  if (input.website && input.website.trim().length > 0) {
    return { ok: false, error: APPLY_NOT_SAVED }
  }

  // 직영(로그인) 이면 user, 조직별 공개폼이면 null — 둘 다 허용.
  const user = await getCurrentUser()

  // Cloudflare Turnstile — 미로그인(공개) 제출만 검증. 로그인 직영 흐름은 위젯도 없고
  // 검증도 스킵. secret 미설정 시엔 검증 스킵(graceful degrade) — honeypot 만 동작.
  // 검증 실패는 저장하지 않고 미접수 안내 — 정상 고객에게 완료로 오인시키지 않는다.
  if (!user) {
    const hdrs = await headers()
    const remoteIp =
      hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      hdrs.get('x-real-ip') ||
      null
    const turnstileOk = await verifyTurnstile(input.cf_turnstile_token, remoteIp)
    if (!turnstileOk) {
      console.warn('[applyCase] public form verification rejected; no case saved')
      return { ok: false, error: APPLY_NOT_SAVED }
    }
  } else {
    // 로그인 사용자 반복 제한(2026-08-01 보안 리뷰) — 봇 검증이 미로그인만 대상이라
    // 로그인 계정으로는 호출당 5마리 × 무제한 반복 케이스 양산 + 봇 알림 스팸이 가능했다.
    // 24시간 내 이 계정에 링크된 신규 케이스 15건 초과면 거부(정상 최대치: 다둥이
    // 재신청까지 넉넉히 포함 — 진짜 필요하면 상담으로).
    const { createAdminClient } = await import('@petmove/auth')
    const rlAdmin = createAdminClient()
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count } = await rlAdmin
      .from('case_customer_links')
      .select('case_id, cases!inner(created_at)', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('cases.created_at', since)
    const requested = Array.isArray(input.pets) ? input.pets.length : 0
    if ((count ?? 0) + requested > 15) {
      return {
        ok: false,
        error: '하루에 등록할 수 있는 신청 수를 넘었어요. 내일 다시 시도하거나 고객센터로 문의해 주세요.',
      }
    }
  }

  // ── 서버측 입력 검증 — 클라이언트 검증의 백스톱 + 오버사이즈 페이로드 차단 ──────
  // (봇은 위 honeypot/Turnstile 에서 이미 걸러지므로 여기 도달한 건 정상 경로.)
  const pets = Array.isArray(input.pets) ? input.pets : []
  if (pets.length === 0 || pets.length > 5) {
    return { ok: false, error: '반려동물 정보가 올바르지 않습니다.' }
  }
  // Apple 로그인 사용자는 영문 이름을 필수에서 제외(App Store Guideline 4.0 — 클라이언트
  // 검증과 동일한 백스톱). 영문 이름은 로그인 후 '내 정보 > 보호자 정보'에서 입력·수정 가능.
  const isAppleLogin = user?.app_metadata?.provider === 'apple'
  // 펫무브 앱(직영·로그인)은 보호자 정보를 등록에서 받지 않는다 — 폼에서 그 단계를 없앴고
  // (2026-08-06), 서버 검증도 같이 풀어야 제출이 통과한다. 보호자 정보는 서류 만들 때 받는다.
  // 조직 공개 신청서(/apply/<slug>)는 접수 창구라 종전대로 전부 필수.
  // 펫무브 앱 = 직영 창구 + 로그인 계정. 조직 신청서를 로그인 상태로 열어도 그쪽은 종전대로.
  const isPetmoveApp = !!user && input.org_id === DIRECT_ORG_ID
  const hosted = !!process.env.NEXT_PUBLIC_PM_APP_BASE
  if (hosted && !isPetmoveApp) return { ok: false, error: '로그인 상태를 확인해 주세요.' }
  const planned = hosted ? input.plannedDeparture : undefined
  if (planned && (!/^\d{4}-\d{2}-\d{2}$/.test(planned) ||
    !Number.isFinite(Date.parse(planned)) || new Date(planned).toISOString().slice(0, 10) !== planned)) {
    return { ok: false, error: '출국 예정일을 다시 확인해 주세요.' }
  }
  const ownerRequired = !isPetmoveApp
  const sharedMissing =
    !input.destination?.trim() ||
    (ownerRequired &&
      (!input.customer_name?.trim() ||
        (!isAppleLogin &&
          (!input.customer_last_name_en?.trim() || !input.customer_first_name_en?.trim())) ||
        !input.phone?.trim() ||
        !input.address_kr?.trim()))
  const petMissing = pets.some(
    (p) =>
      !p.pet_name?.trim() ||
      !p.pet_name_en?.trim() ||
      !p.birth_date?.trim() ||
      !p.species?.trim() ||
      !p.breed?.trim() ||
      !p.sex?.trim(),
  )
  if (sharedMissing || petMissing) {
    return { ok: false, error: '필수 항목이 누락되었습니다.' }
  }
  // 이메일 — 계정 이메일이 없는 접수(조직 공개폼, 익명)에서는 필수.
  // 비어 있으면 나중에 보호자가 가입해도 case_customer_links 의 email-match 가
  // 돌지 않아 여정이 앱에 연결되지 않는다. 클라이언트 검증의 백스톱.
  if (ownerRequired && !user?.email) {
    const e = input.email?.trim() ?? ''
    if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
      return { ok: false, error: '이메일을 정확히 입력해주세요.' }
    }
  }
  const lengthChecks: Array<[string | undefined, number]> = [
    [input.destination, MAX_LEN.short],
    [input.customer_name, MAX_LEN.short],
    [input.customer_last_name_en, MAX_LEN.short],
    [input.customer_first_name_en, MAX_LEN.short],
    [input.phone, MAX_LEN.short],
    [input.email, MAX_LEN.email],
    [input.address_kr, MAX_LEN.medium],
    [input.address_en, MAX_LEN.medium],
    [input.address_zipcode, MAX_LEN.short],
    [input.address_sido, MAX_LEN.short],
    [input.address_sigungu, MAX_LEN.short],
  ]
  for (const p of pets) {
    lengthChecks.push(
      [p.pet_name, MAX_LEN.short],
      [p.pet_name_en, MAX_LEN.short],
      [p.birth_date, MAX_LEN.short],
      [p.species, MAX_LEN.short],
      [p.breed, MAX_LEN.short],
      [p.breed_en, MAX_LEN.short],
      [p.color, MAX_LEN.medium],
      [p.color_en, MAX_LEN.medium],
      [p.sex, MAX_LEN.short],
      [p.weight, MAX_LEN.short],
      [p.microchip, MAX_LEN.short],
      [p.microchip_implant_date, MAX_LEN.short],
      [p.rabies_date, MAX_LEN.short],
    )
  }
  if (lengthChecks.some(([v, max]) => over(v, max))) {
    return { ok: false, error: '입력값이 너무 깁니다.' }
  }

  // 날짜 형식 — 다른 액션들(ISO_DATE_RE)과 동일 규칙. 신규 생성 경로만 형식 검증이
  // 빠져 있어 깨진 날짜가 여정 계산에 그대로 들어가던 구멍(2026-08-01 보안 리뷰).
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
  for (const p of pets) {
    for (const d of [p.birth_date, p.microchip_implant_date, p.rabies_date]) {
      if (d && d.trim() && !ISO_DATE_RE.test(d.trim())) {
        return { ok: false, error: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' }
      }
    }
  }

  const supabase = createAdminClient()

  // 신청 조직의 org_type 에 따라 슬롯 분기 (docs/org-model-refactor.md 4단계):
  //   hospital → 담당 병원(org_id)
  //   transport → 운송(transport_org_id), 담당 병원은 미정(platform 유지)
  //   both → 둘 다 그 조직
  //   조직 미지정·기타 → 직영(platform) 유지 = 담당 미정
  let orgId = DIRECT_ORG_ID
  let transportOrgId: string | null = null
  if (input.org_id) {
    // slug 가 있는 조직만 공개 신청 귀속 허용(2026-08-01 보안 리뷰) — org_id 는 클라이언트
    // 값이라, 공개 신청 링크(/apply/<slug>)를 발행한 적 없는 조직에 임의로 케이스를 밀어
    // 넣는 것을 막는다. 정상 경로(slug 페이지 → prop)는 항상 slug 보유 조직이다.
    const { data: org } = await supabase
      .from('organizations')
      .select('id, org_type, slug')
      .eq('id', input.org_id)
      .not('slug', 'is', null)
      .maybeSingle()
    if (org) {
      const o = org as { id: string; org_type: string }
      if (o.org_type === 'hospital') {
        orgId = o.id
      } else if (o.org_type === 'transport') {
        transportOrgId = o.id
      } else if (o.org_type === 'both') {
        orgId = o.id
        transportOrgId = o.id
      }
    }
  }

  // 고객 단위 담당 (docs/org-model-refactor.md 6단계) — 직영(담당 미지정) + 로그인이고
  // 기존 담당이 있으면 그 담당을 승계한다. 한 보호자의 동물은 같은 담당을 공유.
  // 공개 신청폼(input.org_id 지정)은 명시 병원이라 위 분기를 그대로 따른다.
  // (다른 병원 신청 시 기존 담당이 그 병원으로 이동하는 충돌 규칙은 둘째 병원 생길 때.)
  if (orgId === DIRECT_ORG_ID && transportOrgId === null && user) {
    const { data: links } = await supabase
      .from('case_customer_links')
      .select('case_id')
      .eq('user_id', user.id)
      .limit(50)
    const ids = (links ?? []).map((l) => (l as { case_id: string }).case_id)
    if (ids.length > 0) {
      const { data: existing } = await supabase
        .from('cases')
        .select('org_id, transport_org_id')
        .in('id', ids)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
      const e = existing?.[0] as
        | { org_id: string; transport_org_id: string | null }
        | undefined
      if (e) {
        orgId = e.org_id
        transportOrgId = e.transport_org_id
      }
    }
  }

  // 동물별로 case 생성 (한 신청 = 여러 동물 = 여러 case). 공통 보호자 정보 공유.
  const caseIds: string[] = []
  for (const p of pets) {
    const data: Record<string, unknown> = {
      customer_last_name_en: input.customer_last_name_en,
      customer_first_name_en: input.customer_first_name_en,
      phone: input.phone,
      email: user?.email ?? input.email?.trim() ?? null,
      address_kr: input.address_kr,
      address_en: input.address_en || null,
      address_zipcode: input.address_zipcode || null,
      address_sido: input.address_sido || null,
      address_sigungu: input.address_sigungu || null,
      address_country: 'Republic of Korea',
      // 출국 희망일은 확정 항공일과 구분한다. 항공권 구매 완료로 계산되지 않는다.
      ...(planned ? { planned_departure: planned } : {}),
      birth_date: p.birth_date,
      species: p.species,
      breed: p.breed,
      breed_en: p.breed_en,
      color: p.color,
      color_en: p.color_en,
      sex: p.sex,
      weight: p.weight ? Number(p.weight) : null,
    }

    // 왕복/편도 — admin 의 case.data.trip_type 컨벤션과 동일. 목적지 키로 매핑.
    if (input.trip_type) {
      data.trip_type = { [input.destination]: input.trip_type }
    }

    // 선택 항목
    if (p.microchip_implant_date) {
      data.microchip_implant_date = p.microchip_implant_date
    }
    if (p.rabies_date) {
      // 신청폼으로 들어온 광견병 접종은 본 병원에서 이뤄지지 않았으므로 타병원 접종으로 표시.
      data.rabies_dates = [{ date: p.rabies_date, other_hospital: true }]
    }

    const { data: row, error } = await supabase
      .from('cases')
      .insert({
        org_id: orgId,
        transport_org_id: transportOrgId,
        // 공개 신청폼 출처 표시 — DB 트리거가 이 값으로 운영자 봇 알림을 발송한다.
        source: 'apply_form',
        customer_name: input.customer_name,
        // 영문 이름 미입력(Apple 로그인 후 나중 입력) 시 빈 문자열로 저장 — 외톨이 공백 방지.
        customer_name_en: `${input.customer_first_name_en} ${input.customer_last_name_en}`.trim(),
        pet_name: p.pet_name,
        pet_name_en: p.pet_name_en,
        destination: input.destination,
        microchip: formatMicrochip(p.microchip),
        data,
      })
      .select('id')
      .single()

    if (error) {
      if (error.code === '23505' && error.message.includes('cases_microchip_global_unique')) {
        return { ok: false, error: '이 마이크로칩 번호로 이미 등록된 동물이 있습니다. 병원에 기존 기록 확인을 요청해 주세요.' }
      }
      return { ok: false, error: error.message }
    }
    caseIds.push(row.id as string)

    // 케이스 ↔ 보호자 링크 — 로그인(직영) 이면 작성 본인 user_id 에 즉시 묶는다.
    // 공개(조직별) 폼은 익명이라 링크 생략 — 나중에 같은 이메일로 가입 시 트리거가 'email-match' 로 연결.
    if (user) {
      const { error: linkError } = await supabase
        .from('case_customer_links')
        .insert({
          case_id: row.id,
          user_id: user.id,
          linked_via: 'self-apply',
        })
      if (linkError) {
        // 링크 실패해도 case 자체는 생성되어 있으므로 계속 진행. 운영자가 후속 수동 링크 가능.
        console.warn('[applyCase] case_customer_links insert failed:', linkError.message)
      }
    }
  }

  // 제출 직후 /cases 로 이동했을 때 새 케이스가 바로 보이도록 라우터 캐시 무효화.
  // (안 하면 0건일 때 캐시된 '환영(EmptyState)' 화면이 그대로 떠서 새 케이스가 안 보임.)
  revalidatePath('/cases')
  revalidatePath('/', 'layout')

  return { ok: true, caseIds }
}

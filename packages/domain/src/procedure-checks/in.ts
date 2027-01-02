import { buildDateRuleContext, validateImportPermitNotAfterDeparture } from '../journey-steps/date-rules'
import type { ProcedureCheck } from './types'
import { buildCaseJourneyContext } from '../journey-steps/applicability'
import {
  addMonths, daysBetween, findRabiesValidityBreaks, readRabiesEntries,
  readDepartureDate, readScopedImportPermitFiled, readVetVisitDate, SKIP,
} from './utils'

// https://aqcsindia.gov.in/pdfs/india-dogs-guidance.pdf
// https://aqcsindia.gov.in/pdfs/india-cats-guidance.pdf
// https://www.cbic.gov.in/resources/htdocs-cbec/travellerguide_atithi.pdf#page=33
export const IN_CHECKS: ProcedureCheck[] = [
  {
    id: 'in.rabies-before-embarkation',
    country: 'india',
    category: '광견병',
    title: '인도 탑승 전 광견병 접종 시점',
    description: '세관 수하물 기준은 탑승일에 접종 후 1개월 초과, 12개월 미만이에요.',
    severity: 'warning',
    addedAt: '2027-01-02',
    run: ({ caseRow, destination }) => {
      const dep = readDepartureDate(caseRow, destination)?.slice(0, 10)
      const latest = readRabiesEntries(caseRow).sort((a, b) => b.date.localeCompare(a.date))[0]
      if (!latest || !dep) return SKIP
      const firstMonth = addMonths(latest.date, 1)
      const firstYear = addMonths(latest.date, 12)
      if (!firstMonth || !firstYear) return SKIP
      if (dep <= firstMonth || dep >= firstYear) {
        return {
          ok: false,
          message: '인도 세관 기준은 탑승일에 광견병 접종 후 1개월 초과, 12개월 미만이에요. 접종 기록을 AQCS에 확인하세요.',
          offendingPaths: ['rabies_dates', 'departure_date'],
        }
      }
      return { ok: true, message: '광견병 접종 시점을 확인했어요.' }
    },
  },
  {
    id: 'in.cat-examination',
    country: 'india',
    category: '검역',
    title: '고양이 임상검사 시점',
    description: '선적 전 7일 이내에 실시한 고양이 검진 기록을 확인해요.',
    severity: 'warning',
    addedAt: '2027-01-02',
    run: ({ caseRow, destination }) => {
      if (buildCaseJourneyContext(caseRow).species !== 'cat') return SKIP
      const vet = readVetVisitDate(caseRow, destination)?.slice(0, 10)
      const dep = readDepartureDate(caseRow, destination)?.slice(0, 10)
      if (!vet || !dep) return SKIP
      const gap = daysBetween(vet, dep)
      if (gap === null || gap < 0) return SKIP
      if (gap > 7) {
        return {
          ok: false,
          message: '인도행 고양이는 선적 전 7일 이내에 검진을 받아야 해요. AQCS에 서류 보완 일정을 확인하세요.',
          offendingPaths: ['vet_visit_date', 'departure_date'],
        }
      }
      return { ok: true, message: '고양이 임상검사 시점을 확인했어요.' }
    },
  },
  {
    id: 'in.rabies-booster-within-prime-validity',
    country: 'india',
    category: '광견병',
    title: '광견병 추가 접종의 연속성',
    description: '직전 접종의 유효기간과 추가 접종일을 대조해요.',
    severity: 'warning',
    addedAt: '2027-01-02',
    run: ({ caseRow }) => {
      const entries = readRabiesEntries(caseRow)
      if (entries.length < 2) return SKIP
      const offendingPaths = findRabiesValidityBreaks(entries)
      return offendingPaths.length
        ? { ok: false, message: '직전 광견병 접종의 유효기간이 지난 뒤 접종했어요. 탑승 전 접종 시점을 다시 확인하세요.', offendingPaths }
        : { ok: true, message: '접종 유효기간이 이어져요.' }
    },
  },
  {
    id: 'in.import-permit-not-after-departure',
    country: 'india',
    category: '수입허가',
    title: '인도 사전 승인 신청일',
    description: '출국 전에 사전 승인을 신청해야 해요.',
    severity: 'warning',
    addedAt: '2027-01-02',
    run: ({ caseRow, destination }) => {
      const filed = readScopedImportPermitFiled(caseRow.data ?? {}, destination)
      const dep = readDepartureDate(caseRow, destination)?.slice(0, 10)
      if (!filed || !dep) return SKIP
      const message = validateImportPermitNotAfterDeparture(filed, dep)
      return message
        ? { ok: false, message, offendingPaths: ['import_permit_application_date', 'departure_date'] }
        : { ok: true, message: '신청일이 출국일보다 앞서요.' }
    },
  },
  {
    id: 'in.import-quarantine-date-valid',
    country: 'india',
    category: '검역',
    title: '인도 수입 검역일',
    description: '인도 수입 검역은 인도 입국일 이후에 진행해요.',
    severity: 'warning',
    addedAt: '2027-01-02',
    run: ({ caseRow, destination }) => {
      const { data } = buildDateRuleContext(caseRow, destination)
      const inspection = data.in_import_quarantine_date
      const entry = data.entry_date
      if (typeof inspection !== 'string' || typeof entry !== 'string' ||
          inspection.length < 10 || entry.length < 10) return SKIP
      if (inspection.slice(0, 10) < entry.slice(0, 10)) {
        return {
          ok: false,
          message: '인도 수입 검역일이 입국일보다 빨라요. 날짜를 확인하세요.',
          offendingPaths: ['in_import_quarantine_date'],
        }
      }
      return { ok: true, message: '인도 수입 검역일을 확인했어요.' }
    },
  },
]

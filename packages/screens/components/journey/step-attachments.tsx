'use client'


import { C } from '@petmove/screens/lib/palette'
import { useRef, useState, useTransition } from 'react'
import { useCases } from '@petmove/screens/components/portal-shell/case-data-provider'
import {
  deleteStepDocument,
  getStepDocumentUrl,
  uploadStepDocument,
} from '@petmove/screens/lib/actions/documents'
import { downloadFile } from '@petmove/screens/lib/native/download'
import { useConfirm } from '@petmove/ui'
import { useMediaViewer } from '@petmove/screens/components/portal-shell/media-viewer'
import { type CaseDocument, formatFileSize, MAX_DOCUMENT_BYTES } from '@petmove/screens/lib/documents'

/**
 * journey step '첨부' 영역 — 파일(사진·PDF) 업로드·열람·삭제.
 *
 * 업로드 결과는 case.data.documents 에 기록되어 서류 탭(보관 중인 서류)에도 노출된다.
 * 모든 storage 작업은 lib/actions/documents.ts 의 service-role server action 경유.
 */


export function StepAttachments({
  caseId,
  stepId,
  documents,
  hint,
  hideList = false,
  destination,
}: {
  caseId: string
  stepId: string
  documents: CaseDocument[]
  hint?: string
  /** true 면 파일명 리스트를 숨기고 업로드 버튼만 — 미리보기를 따로 그리는 화면용. */
  hideList?: boolean
  /**
   * 화면의 활성 목적지(?dest= 토큰) — 업로드 파일에 목적지 태깅(다중 목적지 교차 누수 차단).
   * 미전달이면 서버가 첫 토큰으로 해석(단일 목적지·?dest 없는 화면과 뷰 일치).
   */
  destination?: string | null
}) {
  const { updateCase } = useCases()
  const { openImage } = useMediaViewer()
  const confirm = useConfirm()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // 같은 파일 재선택 허용
    if (!file) return
    setError(null)
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError('파일 크기는 12MB 이하여야 해요.')
      return
    }
    const fd = new FormData()
    fd.set('caseId', caseId)
    fd.set('stepId', stepId)
    if (destination) fd.set('destination', destination)
    fd.set('file', file)
    startTransition(async () => {
      const res = await uploadStepDocument(fd)
      if (res.ok) updateCase(res.value)
      else setError(res.error)
    })
  }

  function handleOpen(doc: CaseDocument) {
    if (openingId) return
    setError(null)
    setOpeningId(doc.id)
    // 이미지 = 앱 내장 뷰어로 보기, 그 외(PDF) = 다운로드(네이티브는 저장·공유 시트).
    const isImage = doc.mime.startsWith('image/')
    getStepDocumentUrl(caseId, doc.id, isImage ? 'view' : 'download').then((res) => {
      setOpeningId(null)
      if (!res.ok) {
        setError(res.error)
        return
      }
      if (isImage) openImage(res.value, doc.name)
      else void downloadFile(res.value, doc.name)
    })
  }

  async function handleDelete(docId: string) {
    if (busy) return
    // 시스템 window.confirm 대신 앱 공용 확인창 — 다른 삭제 확인과 디자인 통일.
    const ok = await confirm({
      message: '이 파일을 삭제할까요?',
      okLabel: '삭제',
      cancelLabel: '취소',
      variant: 'destructive',
    })
    if (!ok) return
    setError(null)
    startTransition(async () => {
      const res = await deleteStepDocument(caseId, docId, destination)
      if (res.ok) updateCase(res.value)
      else setError(res.error)
    })
  }

  return (
    <div>
      {!hideList && documents.length > 0 && (
        <div
          style={{
            background: C.surface,
            border: `.5px solid ${C.line}`,
            borderRadius: 16,
            overflow: 'hidden',
            marginBottom: 10,
          }}
        >
          {documents.map((doc, i) => (
            <div
              key={doc.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 14px',
                borderTop: i === 0 ? undefined : `.5px solid ${C.line}`,
              }}
            >
              <FileBadge mime={doc.mime} />
              <button
                type="button"
                onClick={() => handleOpen(doc)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'left',
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    color: C.ink,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {doc.name}
                </div>
                <div style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>
                  {openingId === doc.id ? '여는 중…' : formatFileSize(doc.size)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(doc.id)}
                aria-label="삭제"
                disabled={busy}
                style={{
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  borderRadius: '50%',
                  border: `.5px solid ${C.line}`,
                  background: 'transparent',
                  color: C.ink3,
                  cursor: busy ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        style={{
          width: '100%',
          borderRadius: 14,
          padding: 14,
          background: 'transparent',
          border: `1px dashed color-mix(in srgb, ${C.accent} 50%, transparent)`,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          cursor: busy ? 'not-allowed' : 'pointer',
          fontFamily: 'inherit',
          textAlign: 'left',
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            flexShrink: 0,
            background: C.soft,
            color: C.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v14M5 10l7-7 7 7M3 21h18" />
          </svg>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 500, color: C.ink }}>
            {busy ? '처리 중…' : '파일 추가'}
          </div>
          <div style={{ fontSize: 12, color: C.ink3, marginTop: 2, lineHeight: 1.5 }}>
            {hint ?? '관련 서류를 사진·PDF로 보관하세요.'}
          </div>
        </div>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleFile}
        style={{ display: 'none' }}
      />

      {error && (
        <p style={{ marginTop: 8, fontSize: 12, color: C.danger, lineHeight: 1.5 }}>{error}</p>
      )}
    </div>
  )
}

function FileBadge({ mime }: { mime: string }) {
  return (
    <div
      style={{
        width: 30,
        height: 38,
        flexShrink: 0,
        borderRadius: 4,
        background: C.soft,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 9,
        fontWeight: 600,
        letterSpacing: '0.06em',
        color: C.accent,
      }}
    >
      {mime === 'application/pdf' ? 'PDF' : 'IMG'}
    </div>
  )
}

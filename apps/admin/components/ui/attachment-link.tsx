'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Loader2, X } from 'lucide-react'

interface Props {
  name: string
  url?: string | null
  className?: string
}

/** Image attachments open inline; the original URL remains the explicit download action. */
export function AttachmentLink({ name, url, className }: Props) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const isImage = /\.(avif|bmp|gif|jpe?g|png|svg|webp|heic|heif)$/i.test(name)

  return (
    <>
      <a
        href={url || undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={!url}
        title={isImage ? `${name} · 이미지 보기` : name}
        className={className}
        onClick={(event) => {
          if (!url) { event.preventDefault(); return }
          if (isImage) { event.preventDefault(); event.currentTarget.focus(); setPreviewOpen(true) }
        }}
      >
        {name}
      </a>
      {previewOpen && url && (
        <ImagePreview key={url} name={name} url={url} onClose={() => setPreviewOpen(false)} />
      )}
    </>
  )
}

function ImagePreview({ name, url, onClose }: { name: string; url: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  // The download disposition is a query option, separate from the existing access token.
  const imageUrl = new URL(url)
  imageUrl.searchParams.delete('download')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    closeRef.current?.focus()
    return () => { dialog?.close() }
  }, [])

  function closePreview() {
    // Close while still mounted so the native dialog restores focus to the attachment.
    dialogRef.current?.close()
    onClose()
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="m-auto w-[min(96vw,1100px)] max-w-none max-h-[94dvh] overflow-hidden rounded-lg border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/70"
      onCancel={(event) => { event.preventDefault(); closePreview() }}
      onClick={(event) => { if (event.target === event.currentTarget) closePreview() }}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 id={headingId} className="min-w-0 truncate text-sm font-medium" title={name}>{name}</h2>
        <div className="flex shrink-0 items-center gap-2">
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} 다운로드`} title="다운로드"
            className="rounded-md p-2 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            <Download size={18} />
          </a>
          <button ref={closeRef} type="button" onClick={closePreview} aria-label="이미지 닫기" title="닫기 (Esc)"
            className="rounded-md p-2 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            <X size={18} />
          </button>
        </div>
      </div>
      <div className="flex max-h-[calc(94dvh-4.5rem)] min-h-48 items-center justify-center overflow-auto bg-accent/20 p-3">
        {!loaded && !failed && <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={18} className="animate-spin" />이미지 불러오는 중…</span>}
        {failed ? (
          <p role="alert" className="max-w-sm p-6 text-center text-sm text-muted-foreground">이미지를 표시할 수 없습니다. 상단 다운로드 버튼으로 원본을 확인해 주세요.</p>
        ) : (
          // Signed private attachments must load directly, without the public image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl.href} alt={name} className={`${loaded ? 'block' : 'hidden'} max-h-[calc(94dvh-6rem)] max-w-full object-contain`}
            onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
        )}
      </div>
    </dialog>,
    document.body,
  )
}

import { createClient } from '@supabase/supabase-js'

// Keep demo photos behind the same /lab gate as the page (proxy.ts).
// Only expose the approved WebP derivatives, never a caller-supplied storage path.
const photos = new Set(['lobby', 'ringo', 'bomi', 'gunyu', 'jiman-lake', 'jiman-city', 'poodle'])

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  if (!photos.has(name)) return new Response(null, { status: 404 })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return new Response(null, { status: 503 })

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.storage.from('www-lab-photos').download(`home-a/${name}.webp`)
  if (error) return new Response(null, { status: 502 })
  return new Response(data, {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' },
  })
}

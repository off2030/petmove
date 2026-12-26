import { WEBSITE } from '@petmove/screens/lib/supabase/demo-proof'

export function GET() {
  return Response.redirect(WEBSITE + '/lab/demo/my/login/?resume=1', 303)
}

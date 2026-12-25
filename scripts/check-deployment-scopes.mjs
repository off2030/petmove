// Guard against missed deployments: every app must redeploy when a workspace package it depends on changes.
// (WWW used to depend only on the transport directory; since it renders the customer screens from
// packages/screens it depends on the same packages as the portal.)
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const ts = createRequire(path.join(root, 'apps/www/package.json'))('typescript')
const read = (file) => readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')
const workflows = Object.fromEntries(['admin', 'portal', 'www'].map((app) => {
  const text = read(`.github/workflows/deploy-${app}.yml`)
  const block = text.split('    paths:\n')[1]?.split('  workflow_dispatch:')[0]
  assert(block, `Missing paths filter for ${app}`)
  return [app, [...block.matchAll(/^\s+- '([^']+)'/gm)].map((m) => m[1])]
}))
function matches(pattern, file) {
  return new RegExp('^' + pattern.split('**').map((p) => p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$').test(file)
}
function targets(file) {
  return Object.keys(workflows).filter((app) => {
    let included = false
    for (const rule of workflows[app]) {
      if (matches(rule.replace(/^!/, ''), file)) included = !rule.startsWith('!')
    }
    return included
  })
}
for (const [file, expected] of [
  ['apps/admin/lib/pdf-fill.ts', ['admin']],
  ['apps/portal/app/page.tsx', ['portal']],
  ['apps/www/content/docs/japan.json', ['www']],
  ['packages/domain/src/co-owner.ts', ['admin', 'portal', 'www']],
  ['packages/domain/src/transport-partners.ts', ['admin', 'portal', 'www']],
  ['packages/auth/src/server.ts', ['admin', 'portal', 'www']],
  ['packages/screens/lib/route-base.ts', ['portal', 'www']],
  ['packages/db/src/types.ts', []],
  ['docs/work-management/README.md', []],
  ['apps/www/README.md', []],
  ['package.json', ['admin', 'portal', 'www']],
  ['.npmrc', ['admin', 'portal', 'www']],
  ['pnpm-lock.yaml', ['admin', 'portal', 'www']],
  ['pnpm-workspace.yaml', ['admin', 'portal', 'www']],
  ['turbo.json', ['admin', 'portal', 'www']],
]) assert.deepEqual(targets(file), expected, file)

for (const app of ['admin', 'portal', 'www']) {
  const pkg = JSON.parse(read(`apps/${app}/package.json`))
  for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
    if (version.startsWith('workspace:')) {
      const folder = name.replace('@petmove/', '')
      assert(workflows[app].includes(`packages/${folder}/**`), `${app}: missing deployment path for ${name}`)
    }
  }
}

console.log('Deployment paths cover every workspace dependency: passed')

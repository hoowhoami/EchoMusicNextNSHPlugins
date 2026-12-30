// No write credentials are used on pull requests or check-only runs.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
const { BUILD_TARGET: target, DRAFT_ID: draft, GITHUB_REPOSITORY: repo } = process.env
const previous = new Map(json('echo-plugins.json').plugins.map((p) => [p.id, p.build]))
const packages = json('dist/echo-plugins.json').plugins
if (!packages.length) throw Error('Empty build')
for (const row of packages) {
  const native = row.requires.includes('process')
  const expected = row.id + (native ? '-' + target : '') + '.echomod'
  const dist = native ? row.distribution.targets[target] : row.distribution
  const path = 'dist/' + expected
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex')
  if (dist.artifact !== expected || dist.sha256 !== hash) throw Error('Bad package: ' + expected)
  execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['scripts/release.py', 'inspect', path], {
    stdio: 'inherit',
  })
  if (!draft || previous.get(row.id) === row.build) continue
  if (!/^\d+$/.test(draft)) throw Error('Invalid draft')
  const result = await fetch(
    'https://uploads.github.com/repos/' + repo + '/releases/' + draft + '/assets?name=' + expected,
    {
      method: 'POST',
      redirect: 'error',
      body: readFileSync(path),
      headers: {
        Authorization: 'Bearer ' + process.env.GH_TOKEN,
        'Content-Type': 'application/octet-stream',
      },
    },
  )
  if (!result.ok) throw Error('Upload failed: ' + result.status + ' ' + expected)
  const asset = await result.json()
  if (asset.state !== 'uploaded' || asset.digest !== 'sha256:' + hash)
    throw Error('Unverified upload: ' + expected)
  console.log('Staged', expected, hash)
}

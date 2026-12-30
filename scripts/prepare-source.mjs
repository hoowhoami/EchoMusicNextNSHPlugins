// Merge local build manifests only. Publishing the files is a separate author action.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, basename } from 'node:path'
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const builds = new Map()
const plugins = json('echo-plugins.json').plugins.filter((p) => !p.repo)
for (const directory of process.argv.slice(2)) {
  for (const row of json(join(directory, 'echo-plugins.json')).plugins) {
    const targets = row.distribution.targets
    const entries = targets ?? { universal: row.distribution }
    const distribution = builds.get(row.id) ?? (targets ? { targets: {} } : {})
    if (Boolean(targets) !== Boolean(distribution.targets)) throw Error('Inconsistent targets for ' + row.id)
    const dest = targets ? distribution.targets : distribution
    for (const [target, artifact] of Object.entries(entries)) {
      const url = new URL(artifact.artifact)
      if (url.protocol !== 'https:' || url.username || url.password)
        throw Error('Expected an HTTPS artifact URL')
      const file = join(directory, basename(url.pathname))
      if (createHash('sha256').update(readFileSync(file)).digest('hex') !== artifact.sha256)
        throw Error('Digest mismatch: ' + file)
      if (targets) {
        if (dest[target] && dest[target].sha256 !== artifact.sha256)
          throw Error('Conflicting platform builds')
        dest[target] = artifact
      } else {
        if (dest.sha256 && dest.sha256 !== artifact.sha256) throw Error('Conflicting universal builds')
        Object.assign(dest, artifact)
      }
    }
    builds.set(row.id, distribution)
    const plugin = plugins.find((p) => p.id === row.id)
    if (!plugin) throw Error('Unknown plugin: ' + row.id)
    const src = json(join(plugin.path, 'manifest.json'))
    if (src.version !== row.version || src.build !== row.build || src.id !== row.id)
      throw Error('Version mismatch: ' + row.id)
  }
}
const files = plugins.map(({ id, path }) => {
  const distribution = builds.get(id)
  if (!distribution) throw Error('Missing package ' + id)
  const file = join(path, 'manifest.json')
  const m = json(file)
  if (distribution.targets) m.platforms = Object.keys(distribution.targets).sort()
  return [file, JSON.stringify({ ...m, distribution }, null, 2) + '\n']
})
for (const [file, body] of files) writeFileSync(file, body)

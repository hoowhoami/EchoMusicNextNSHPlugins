import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const write = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n')
const platform = { darwin: 'macos', win32: 'windows' }[process.platform] ?? process.platform
const target = platform + '-' + process.arch
if (process.env.BUILD_TARGET && process.env.BUILD_TARGET !== target)
  throw Error('Wrong runner architecture: ' + target)
const packages = []
for (const { path, repo } of read('plugins.json').plugins) {
  if (repo) continue
  const manifest = read(path + '/manifest.json')
  if (process.env.NATIVE_ONLY === 'true' && !manifest.requires.includes('process')) continue
  delete manifest.distribution
  const stage = mkdtempSync(join(tmpdir(), 'noxus-bundle-'))
  try {
    for (const f of manifest.files) {
      mkdirSync(resolve(stage, f, '..'), { recursive: true })
      copyFileSync(join(path, f), join(stage, f))
    }
    if (manifest.requires.includes('process')) {
      execFileSync('cargo', ['build', '--release', '--locked', '--target-dir', 'target'], {
        cwd: resolve(path, 'helper'),
        stdio: 'inherit',
      })
      mkdirSync(join(stage, 'native'))
      copyFileSync(
        join(path, 'helper/target/release/xiaomi-cast-helper' + (platform === 'windows' ? '.exe' : '')),
        join(stage, 'native/helper'),
      )
      manifest.files.push('native/helper')
      manifest.platforms = [target]
    }
    write(join(stage, 'manifest.json'), manifest)
    await build({
      entryPoints: [path + '/src/index.ts'],
      outfile: join(stage, 'entry.js'),
      bundle: true,
      platform: 'neutral',
      format: 'iife',
      globalName: 'plugin',
      target: 'es2020',
      footer: { js: 'function onEvent(event){return plugin.onEvent(event)}' },
    })
    const dir = resolve('dist', manifest.id, String(manifest.build))
    const name = manifest.id + (manifest.platforms ? '-' + target : '') + '.echomod'
    const args = ['scripts/plugin.py', stage, '--out', 'dist']
    if (process.env.ARTIFACT_BASE)
      args.push('--url', process.env.ARTIFACT_BASE.replace(/\/$/, '') + '/' + name)
    execFileSync(platform === 'windows' ? 'python' : 'python3', args, { stdio: 'inherit' })
    copyFileSync(join(dir, manifest.id + '.echomod'), join('dist', name))
    const info = read(join(dir, 'manifest.json'))
    if (!process.env.ARTIFACT_BASE) info.distribution.artifact = name
    if (manifest.platforms) info.distribution = { targets: { [target]: info.distribution } }
    packages.push(info)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
write('dist/echo-plugins.json', { schemaVersion: 2, plugins: packages })

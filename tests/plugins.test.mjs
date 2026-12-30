import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
const index = JSON.parse(readFileSync('echo-plugins.json'))
async function plugin(key) {
  const entryPoints = ['plugins/' + key + '/src/index.ts']
  const output = await build({
    entryPoints,
    bundle: true,
    write: false,
    platform: 'neutral',
    format: 'iife',
    globalName: 'plugin',
    target: 'es2020',
  })
  const context = {}
  runInNewContext(output.outputFiles[0].text, context, { timeout: 1000 })
  return (type, fields = {}) => JSON.parse(JSON.stringify(context.plugin.onEvent({ type, ...fields })))
}
test('五个独立插件只引用公开 SDK 和包内资源', async () => {
  assert.equal(index.plugins.length, 5)
  for (const row of index.plugins) {
    const m = JSON.parse(readFileSync(row.path + '/manifest.json'))
    assert.equal(row.id, m.id)
    assert.equal(m.runtime, 'noxus-js')
    for (const file of m.files) assert.ok(readFileSync(row.path + '/' + file).length)
    const emit = await plugin(row.path.split('/')[1])
    assert.ok(emit('start'))
    emit('dispose')
  }
})
test('频谱默认只在歌词显示，各种模式、独立区域和持久化', async () => {
  const emit = await plugin('spectrum-visualizer')
  const start = emit('start')
  assert.equal(start.surfaces['lyrics.aboveControls'].length, 1)
  assert.equal(start.surfaces['mini.background'].length, 0)
  emit('action', { id: 'showMiniPlayer', value: true })
  for (const mode of ['bars', 'wave', 'hybrid', 'mist', 'centered']) {
    const r = emit('action', { id: 'mode', value: mode })
    assert.equal(r.surfaces['mini.background'][0].spectrum.mode, mode)
    assert.equal(JSON.parse(r.storage).mode, mode)
  }
  assert.deepEqual(emit('action', { id: 'reset' }).surfaces, start.surfaces)
})
test('多主题的图集、两种着色器和玻璃材质', async () => {
  const { themes } = (await plugin('dynamic-themes'))('start')
  assert.equal(themes.length, 5)
  assert.equal(themes.filter((t) => t.scene.effect).length, 2)
  assert.equal(themes.flatMap((t) => t.scene.layers || []).length, 28)
  for (const t of themes) {
    for (const k of [t.preview, t.background, t.scene.atlas, t.scene.particle].filter(Boolean))
      assert.ok(readFileSync('plugins/dynamic-themes/' + k).length)
  }
  assert.equal((await plugin('liquid-glass'))('start').themes[0].material, 'liquidGlass')
})
test('WebDAV 拒绝目录穿越、取消后忽略旧响应，密码不会进入通用设置', async () => {
  const send = await plugin('webdav-backup')
  send('start')
  const form = {
    url: 'https://dav.example.com/a/',
    directory: '../private',
    username: 'abc',
    password: 'secret',
  }
  assert.ok(!send('action', { id: 'test', form }).request)
  form.directory = 'Noxus'
  const test = send('action', { id: 'test', form })
  assert.equal(test.request.method, 'PROPFIND')
  assert.ok(send('cancel', { id: 'settings.closed' }).cancel)
  assert.ok(!send('result', { id: test.request.id, result: { status: 200, data: '' } }).request)
  send('action', { id: 'enabled', value: true, form })
  let saved = send('action', { id: 'save', form })
  assert.equal(saved.accountStorage, null)
  assert.ok(!saved.storage.includes('secret'))
  send('action', { id: 'rememberPassword', value: true, form })
  saved = send('action', { id: 'save', form })
  assert.equal(saved.accountStorage, 'secret')
  assert.ok(!saved.storage.includes('secret'))
})
test('音箱扫码、设备刷新、直链与中转、地址校验、账号隔离', async () => {
  const send = await plugin('xiaomi-cast')
  assert.equal(send('start').helper, undefined)
  assert.equal(send('action', { id: 'login' }).helper.op, 'start')
  const msg = (type, extra = {}) => send('message', { message: { type, ...extra } })
  assert.equal(msg('started').helper.message.action, 'login')
  assert.ok(msg('qr', { image: 'data:image/png;base64,AAAA' }).settings.some((b) => b.image))
  msg('scanned')
  msg('signedIn')
  assert.equal(msg('saveSession', { text: 'test-session' }).accountStorage, 'test-session')
  const rows = [
    { id: 'a', model: 'L05B', title: 'A', address: '192.168.0.4' },
    { id: 'b', model: 'test', title: 'B', address: '' },
  ]
  assert.deepEqual(
    msg('devices', { rows }).devices.map((d) => [d.direct, d.maxQuality]),
    [
      [false, 1],
      [true, 2],
    ],
  )
  assert.equal(send('action', { id: 'mode', value: 'relay' }).devices.length, 1)
  assert.equal(send('action', { id: 'address.1', form: { 'ip.1': '127.0.0.1' } }).devices.length, 1)
  assert.equal(send('action', { id: 'address.1', form: { 'ip.1': '10.0.0.9' } }).devices.length, 2)
  assert.ok(send('action', { id: 'mode', value: 'direct' }).devices.every((d) => d.direct))
  assert.ok(send('action', { id: 'standard', value: true }).devices.every((d) => d.maxQuality === 0))
  assert.equal(send('action', { id: 'refresh' }).helper.message.action, 'refresh')
  assert.equal(send('action', { id: 'logout' }).accountStorage, null)
  const again = await plugin('xiaomi-cast')
  assert.equal(again('start', { accountStorage: 'test-session' }).helper.op, 'start')
  assert.equal(again('message', { message: { type: 'started' } }).helper.message.action, 'restore')
  assert.equal(again('message', { message: { type: 'invalidSession' } }).accountStorage, null)
})

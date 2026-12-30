import type { PluginEvent, PluginView, Block, NetworkRequest } from '../../../sdk/echomod'
import {
  normalizeConfig,
  persistedConfig,
  resolveConfig,
  basicAuthorization,
  directoryUrl,
  fileUrl,
  PROPFIND,
  status,
  parseEntries,
  validateDavXml,
} from './webdav'
let saved = normalizeConfig(null),
  draft = saved,
  notice = '',
  ticket = 0
type Job = NonNullable<PluginEvent['backup']> | { action: 'test' }
type Response = NonNullable<PluginEvent['result']>
type Result = NonNullable<PluginView['backupResult']>
function* run(job: Job): Generator<NetworkRequest, Result, Response> {
  const cfg = resolveConfig(job.action === 'test' ? draft : saved)
  const auth = basicAuthorization(cfg.username, cfg.password)
  function send(method: NetworkRequest['method'], url: string, body?: string, depth = 0): NetworkRequest {
    return {
      id: String(++ticket),
      url,
      method,
      body,
      archive: method === 'PUT' ? 'upload' : method === 'GET' ? 'download' : undefined,
      headers: {
        ...(auth ? { Authorization: auth } : {}),
        ...(method === 'PROPFIND'
          ? { Depth: String(depth), 'Content-Type': 'application/xml; charset=utf-8' }
          : method === 'PUT'
            ? { 'Content-Type': 'application/octet-stream' }
            : {}),
      },
    }
  }
  let url = cfg.url
  let res = yield send('PROPFIND', url, PROPFIND)
  status(res, [200, 207], '访问 WebDAV 服务')
  validateDavXml(res.data)
  for (const part of cfg.directory.split('/')) {
    url += encodeURIComponent(part) + '/'
    res = yield send('PROPFIND', url, PROPFIND)
    if (res.status === 404) {
      res = yield send('MKCOL', url)
      if (res.status !== 405) {
        status(res, [200, 201, 204], '创建远端目录')
        continue
      }
      res = yield send('PROPFIND', url, PROPFIND)
    }
    status(res, [200, 207], '访问远端目录')
    validateDavXml(res.data)
  }
  if (job.action === 'test') return {}
  if (job.action === 'list') {
    res = yield send('PROPFIND', directoryUrl(cfg), PROPFIND, 1)
    status(res, [200, 207], '读取备份列表')
    return { entries: parseEntries(res.data, url) }
  }
  const target = fileUrl(cfg, job.id)
  if (job.action === 'save') status(yield send('PUT', target), [200, 201, 204], '上传备份')
  if (job.action === 'remove') status(yield send('DELETE', target), [200, 202, 204, 404], '删除备份')
  if (job.action === 'load') {
    res = yield send('GET', target)
    status(res, [200], '下载备份')
    return {}
  }
  return {}
}
let task: ReturnType<typeof run> | undefined,
  testing = false
export function onEvent(e: PluginEvent): PluginView {
  const out: PluginView = {}
  if (e.type === 'start') {
    const config = normalizeConfig(JSON.parse(e.storage || 'null'))
    draft = saved = { ...config, password: config.rememberPassword ? e.accountStorage || '' : '' }
  }
  try {
    if (e.type === 'action' && (!task || e.id === 'cancel')) {
      if (e.id === 'cancel') {
        if (!testing) out.backupResult = { error: '已取消' }
        out.cancel = true
        task = undefined
        notice = '已取消'
      }
      if (!task) {
        draft = normalizeConfig({ ...draft, ...e.form, ...(e.id ? { [e.id]: e.value } : {}) })
        if (e.id === 'save') {
          if (draft.enabled) resolveConfig(draft)
          saved = draft
          out.storage = JSON.stringify({ ...persistedConfig(saved), password: '' })
          out.accountStorage = saved.rememberPassword ? saved.password : null
          notice = saved.enabled ? '已接入，可在备份与恢复中选择此位置。' : '已停用远端备份'
        }
        if (e.id === 'test') {
          testing = true
          notice = '正在测试连接…'
          task = run({ action: 'test' })
        }
      }
    }
    if (e.type === 'cancel' && task && (testing || e.id !== 'settings.closed')) {
      out.cancel = true
      task = undefined
      notice = '已取消'
    }
    if (e.type === 'backup' && e.backup) {
      if (task) return { backupResult: { error: '请等待连接测试结束' }, settings: settings() }
      testing = false
      task = run(e.backup)
    }
    if (
      task &&
      ((e.type === 'result' && e.id === String(ticket)) ||
        e.type === 'backup' ||
        (e.type === 'action' && e.id === 'test' && testing && out.cancel !== true))
    ) {
      if (e.result?.error) throw Error(e.result.error)
      const step = task.next(e.result!)
      if (step.done) {
        task = undefined
        if (testing) notice = '连接成功，远端目录可访问。'
        else out.backupResult = step.value
      } else out.request = step.value
    }
  } catch (err) {
    notice = String(err)
    if (task && !testing) out.backupResult = { error: notice }
    task = undefined
  }
  try {
    const cfg = resolveConfig(saved)
    out.backupProvider = cfg.enabled
      ? 'WebDAV 备份 · ' + (cfg.url.replace(/^https?:\/\//, '') + cfg.directory).slice(0, 176)
      : ''
  } catch {
    out.backupProvider = ''
    if (saved.enabled && !notice) notice = '请补充密码并保存'
  }
  out.settings = settings()
  return out
}
function settings(): Block[] {
  return [
    {
      banner: 'WebDAV 备份存储',
      icon: 'cloud',
      detail: notice || (saved.enabled ? '已接入' : '未启用 · 启用并保存后，可在备份与恢复中选择此位置。'),
    },
    { toggle: '启用存储位置', id: 'enabled', value: draft.enabled },
    { field: 'WebDAV 服务地址', placeholder: 'https://example.com/dav/', id: 'url', value: draft.url },
    {
      fields: [
        { field: '用户名', id: 'username', value: draft.username },
        { field: '密码或应用专用密码', id: 'password', secret: true, value: draft.password },
      ],
    },
    { toggle: '记住密码', id: 'rememberPassword', value: draft.rememberPassword },
    { text: '建议使用 HTTPS。记住密码会将凭据写入本机插件私有存储。' },
    { field: '远端备份目录', id: 'directory', value: draft.directory },
    { text: '支持多级相对目录。测试连接或首次使用时会创建缺失目录。' },
    {
      actions: task
        ? [{ label: '取消', id: 'cancel' }]
        : [
            { label: '测试连接', id: 'test' },
            { label: '保存并应用', id: 'save', primary: true },
          ],
    },
  ]
}

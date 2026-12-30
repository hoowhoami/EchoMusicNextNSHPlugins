import type { Block, PluginEvent, PluginView, RemoteDevice } from '../../../sdk/echomod'
type Speaker = { id: string; title: string; model: string; address: string }
let retry = false
let speakers: Speaker[] = [],
  session = '',
  phase = 'idle',
  notice = '',
  qr = '',
  mode = 'auto',
  standard = false
let overrides: Record<string, string> = Object.create(null)
function ip(s: string) {
  return (
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s) &&
    s.split('.').length === 4 &&
    s.split('.').every((v) => /^\d{1,3}$/.test(v) && Number(v) <= 255)
  )
}
function device(s: Speaker): RemoteDevice {
  const address = overrides[s.id] || s.address
  const direct = mode === 'direct' || (mode === 'auto' && !address)
  const mp3 = ['L05B', 'L05C', 'LX05', 'LX06', 'L16A'].includes(s.model.toUpperCase())
  return {
    id: s.id,
    title: s.title || s.model || '小爱音箱',
    detail: [
      s.model,
      direct ? '公网直链' : address ? '局域网中转' : '待填地址',
      direct && standard ? '标准音质' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    address,
    direct,
    maxQuality: direct && standard ? 0 : mp3 ? 1 : 2,
  }
}
export function onEvent(e: PluginEvent): PluginView {
  const out: PluginView = {}
  function begin() {
    retry = false
    phase = 'request'
    qr = ''
    notice = session ? '正在恢复登录…' : '正在获取二维码…'
    out.helper = { op: 'start' }
  }
  function stop(message: string) {
    phase = 'idle'
    qr = ''
    notice = message
    speakers = []
    overrides = Object.create(null)
    out.devices = []
    out.helper = { op: 'close' }
  }
  function send(action: string) {
    out.helper = { op: 'send', message: { action, text: session } }
  }
  if (e.type === 'start') {
    const cfg = JSON.parse(e.storage || '{}')
    mode = cfg.mode || 'auto'
    standard = !!cfg.standard
    session = e.accountStorage || ''
    if (session) begin()
  }
  if (e.type === 'message') {
    const m = e.message!
    switch (m.type) {
      case 'started':
        send(session ? 'restore' : 'login')
        break
      case 'exit':
        stop(String(m.error || '音箱服务已断开，请重新登录。'))
        break
      case 'saveSession':
        session = String(m.text)
        out.accountStorage = session
        break
      case 'invalidSession':
        session = ''
        out.accountStorage = null
        stop('本机登录信息无效，请重新扫码。')
        break
      case 'loginFailed':
      case 'authFailed':
        retry = true
        stop('二维码失效或登录失败，请重新扫码。')
        break
      case 'qr':
        qr = String(m.image)
        phase = 'scan'
        notice = '请使用小米账号扫码登录'
        break
      case 'scanned':
        phase = 'confirm'
        notice = '请在手机上确认登录'
        break
      case 'signedIn':
        qr = ''
        phase = 'loading'
        notice = '正在读取音箱…'
        break
      case 'listFailed':
        phase = 'ready'
        notice = '读取设备失败，请刷新或重新登录。'
        break
      case 'devices':
        speakers = m.rows as Speaker[]
        phase = 'ready'
        notice = speakers.length ? '已登录，请在播放器投放菜单中选择音箱。' : '该账号下没有可用音箱。'
        break
      case 'output':
        if (m.event === 'connected') out.toast = '若投放断续或无声，请手动断开电脑与这台小爱音箱的蓝牙连接。'
        break
    }
  }
  if (e.type === 'action') {
    const id = e.id || ''
    if (id === 'login' && phase === 'idle') begin()
    if (id === 'back') {
      retry = false
      notice = ''
    }
    if (id === 'logout') {
      session = ''
      out.accountStorage = null
      stop('已清除本机登录信息')
    }
    if (id === 'cancel') stop('已取消，请重新扫码。')
    if (id === 'refresh' && phase === 'ready') {
      send('refresh')
      notice = '正在刷新音箱…'
      phase = 'loading'
    }
    if (id === 'mode' || id === 'standard') {
      if (id === 'mode') mode = String(e.value)
      else standard = !!e.value
      out.storage = JSON.stringify({ mode, standard })
    }
    if (id.startsWith('address.')) {
      const index = Number(id.slice(8)),
        s = speakers[index],
        address = (e.form?.['ip.' + index] || '').trim()
      if (s) {
        if (address && !ip(address)) notice = '请填写有效的局域网 IPv4 地址。'
        else {
          overrides[s.id] = address
          notice = address ? '地址已更新' : '已恢复自动检测'
        }
      }
    }
  }
  const b: Block[] = [
    {
      banner: phase === 'ready' ? '已登录小米账号' : phase === 'idle' ? '连接小爱音箱' : '登录小米账号',
      icon: 'cast',
      detail: notice || '使用米家 App 扫码登录小米账号，同步你的音箱',
    },
  ]
  if (qr) b.push({ image: qr, size: 208 })
  if (phase === 'idle')
    b.push({
      actions: [
        ...(retry ? [{ id: 'back', label: '返回' }] : []),
        { label: retry ? '重新获取二维码' : session ? '恢复登录' : '扫码登录', id: 'login', primary: true },
      ],
    })
  if (phase === 'request' || phase === 'scan' || phase === 'confirm')
    b.push({ button: '取消登录', id: 'cancel' })
  if (phase === 'ready') b.push({ button: '刷新音箱', id: 'refresh' })
  if (phase === 'ready' || phase === 'loading' || session)
    b.push({ button: phase === 'ready' ? '退出登录' : '清除本机登录信息', id: 'logout' })
  if (phase === 'ready' || phase === 'idle')
    b.push(
      { heading: '投放方式' },
      {
        select: '传输模式',
        id: 'mode',
        value: mode,
        choices: [
          { id: 'auto', label: '自动' },
          { id: 'relay', label: '局域网中转' },
          { id: 'direct', label: '公网直链' },
        ],
      },
      {
        text:
          mode === 'relay'
            ? '电脑中转音频，可拖动进度。电脑和音箱需在同一局域网。'
            : mode === 'direct'
              ? '音箱直接播放在线歌曲，支持异地投放。本地歌曲仍需局域网中转。'
              : '自动模式优先局域网中转。公网直链会将临时播放地址发送至小米服务，连接前需单独确认。',
      },
    )
  if (phase === 'ready' && mode !== 'relay')
    b.push(
      { toggle: '公网直链使用标准音质', id: 'standard', value: standard },
      { text: '异地播放卡顿时可开启，下一首生效。' },
    )
  if (phase === 'idle') b.push({ text: '登录信息以明文保存在本机，退出登录后清除。' })
  if (speakers.length) {
    b.push({ heading: '可用音箱' })
    speakers.forEach((s, i) => {
      const d = device(s)
      b.push(
        { text: d.title + ' · ' + d.detail },
        {
          field: '局域网 IPv4 地址',
          id: 'ip.' + i,
          value: overrides[s.id] || '',
          placeholder: s.address || '留空自动检测',
        },
        { button: '应用地址', id: 'address.' + i },
      )
    })
  }
  if (e.type === 'action' || e.message?.type === 'devices')
    out.devices = speakers.map(device).filter((d) => d.direct || !!d.address)
  out.settings = b
  return out
}

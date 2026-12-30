import type { PluginEvent, PluginView, Block, Spectrum } from '../../../sdk/echomod'
import { DEFAULT_SETTINGS, normalizeSettings } from './config'
let cfg = normalizeSettings(null)
export function onEvent(e: PluginEvent): PluginView {
  if (e.type === 'start') cfg = normalizeSettings(JSON.parse(e.storage || 'null'))
  if (e.type === 'action' && e.id) {
    if (e.id === 'reset') cfg = normalizeSettings(null)
    else if (Object.hasOwn(DEFAULT_SETTINGS, e.id)) cfg = normalizeSettings({ ...cfg, [e.id]: e.value })
  }
  const settings: Block[] = [
    {
      banner: '让频谱融入播放器',
      icon: 'wave-sine',
      detail: '使用播放器的实时音频信号，在不同区域显示频谱。',
    },
    { heading: '显示位置' },
    { text: '选择频谱参与界面的范围' },
  ]
  const toggle = (id: string, label: string) => settings.push({ toggle: label, id, value: !!cfg[id] })
  const select = (id: string, title: string, values: string[], names = values) =>
    settings.push({
      select: title,
      id,
      value: String(cfg[id]),
      choices: values.map((id, i) => ({ id, label: names[i] })),
    })
  const slider = (id: string, label: string, min: number, max: number, suffix = '%') =>
    settings.push({ slider: label, id, min, max, value: Number(cfg[id]), suffix })
  toggle('enabled', '启用频谱')
  toggle('showPlayerBar', '播放栏背景')
  toggle('showMiniPlayer', 'Mini 播放器背景')
  toggle('showLyricControls', '歌词页控制栏上方')
  toggle('showBackdrop', '背景光晕')
  settings.push({ heading: '外观样式' }, { text: '调整样式、色彩与空间占比' })
  select(
    'mode',
    '显示样式',
    ['bars', 'wave', 'hybrid', 'mist', 'centered'],
    ['柱状', '波形', '混合', '雾状', '中心频谱'],
  )
  if (cfg.mode === 'mist') {
    slider('mistIntensity', '雾气浓度', 35, 100)
    slider('mistSoftness', '雾化柔度', 20, 100)
    slider('mistMotion', '流动速度', 0, 100)
  }
  if (cfg.mode === 'centered') slider('centeredBarWidth', '频谱条宽度', 1, 8, ' px')
  select(
    'palette',
    '配色方案',
    ['theme', 'aurora', 'ember', 'ice', 'mono'],
    ['主题', '极光', '余烬', '冰川', '单色'],
  )
  slider('opacity', '不透明度', 18, 92)
  slider('fill', '填充高度', 35, 100)
  slider('lyricHeight', '歌词页高度', 48, 150, ' px')
  settings.push(
    { text: 'HDR 峰值高光 · 当前渲染后端不支持局部 HDR。' },
    { heading: '采样与性能' },
    { text: '较高参数会增加多区域同时绘制时的负担' },
  )
  select('fps', '刷新率', ['15', '24', '30', '0'], ['15 FPS', '24 FPS', '30 FPS', '不限制'])
  select('binCount', '频段数量', ['32', '64', '96', '128'])
  select('fftSize', 'FFT 精度', ['1024', '2048', '4096', '8192'])
  slider('smoothing', '平滑度', 0, 95)
  select('scale', '频率分布', ['log', 'mel', 'linear'], ['对数', '梅尔', '线性'])
  settings.push({ text: '恢复样式、显示位置和采样参数的初始设置。' }, { button: '恢复默认', id: 'reset' })
  const layer = (visible: boolean): Block[] => (cfg.enabled && visible ? [{ spectrum: cfg as Spectrum }] : [])
  return {
    settings,
    managedSpectrum: true,
    commands: [{ id: 'reset', label: '恢复频谱默认设置' }],
    storage: e.type === 'action' ? JSON.stringify(cfg) : undefined,
    surfaces: {
      'playerbar.background': layer(cfg.showPlayerBar),
      'mini.background': layer(cfg.showMiniPlayer),
      'lyrics.aboveControls': layer(cfg.showLyricControls),
    },
  }
}

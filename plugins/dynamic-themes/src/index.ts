import type { PluginView, Theme, Sprite } from '../../../sdk/echomod'
import { scenes } from '../SceneData.mjs'
const themes = [
  {
    id: 'autumn',
    title: '秋日枫叶',

    poster: 'autumn.png',
    shell: '#d07a00',
    accent: '#F1CF0B',
    dark: true,
    description: '暖橙秋景中，枫叶缓缓飘落。',
  },
  {
    id: 'prism',
    title: '幻彩',

    poster: 'prism.png',
    shell: '#29292b',
    accent: '#11BE71',
    dark: true,
    description: '柔和彩光实时交织，随窗口尺寸自然铺展。',
  },
  {
    id: 'golden-ribbon',
    title: '金丝带',

    poster: 'golden-ribbon.png',
    shell: '#010101',
    accent: '#CD8038',
    dark: true,
    description: '深色背景上，金色丝带舒缓流转。',
  },
  {
    id: 'willow',
    title: '杨柳依依',

    poster: 'preview.png',
    shell: '#318BA4',
    accent: '#FFDE00',
    dark: false,
    description: '柳枝轻摆，列车驶过远方。',
  },
  {
    id: 'ferris-wheel',
    title: '旋转摩天轮',

    poster: 'preview.png',
    shell: '#f2c0c3',
    accent: '#a52656',
    dark: false,
    description: '粉色游乐园里，摩天轮与气球轻轻转动。',
  },
]

const definitions = themes.map<Theme>((t) => {
  const base = 'assets/' + t.id + '/'
  const preview = base + t.poster
  const scene: Theme['scene'] =
    t.id === 'autumn'
      ? { particle: base + 'leaf.png' }
      : t.id === 'prism'
        ? { effect: 'flow' }
        : t.id === 'golden-ribbon'
          ? { effect: 'ribbon' }
          : {
              atlas: base + 'sprites.png',
              width: 1384,
              height: t.id === 'willow' ? 870 : 566,
              layers: scenes[t.id as keyof typeof scenes].map((v) => ({
                linear: false,
                travel: [0, 0],
                ...v,
              })) as Sprite[],
            }
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    dark: t.dark,
    accent: t.accent,
    shade: t.dark ? 0 : 30,
    preview,
    scene,
    background: 'atlas' in scene ? base + 'background.png' : preview,
  }
})
export function onEvent(): PluginView {
  return { themes: definitions }
}

import type { PluginView } from '../../../sdk/echomod'
export function onEvent(): PluginView {
  return {
    themes: [
      {
        id: 'glass',
        title: '液态玻璃',
        description: '沿用 Echo 背景，控件随滚动折射。',
        material: 'liquidGlass',
      },
    ],
  }
}

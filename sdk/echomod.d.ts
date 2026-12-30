/** Public .echomod contract for runtime "noxus-js", API "1.0".
 * Bundle your plugin as one script with a synchronous function onEvent(event).
 * Fields requiring permissions are omitted unless declared and granted.
 */
export type Permission =
  | 'playback.read'
  | 'playback.control'
  | 'lyrics.read'
  | 'storage'
  | 'audio.spectrum'
  | 'assets'
  | 'themes'
  | 'network'
  | 'backups'
  | 'process'
  | 'remoteOutput'
  | 'remoteDirect'

export type Slot = 'playerbar.background' | 'mini.background' | 'lyrics.aboveControls' | 'titlebar'

export interface PluginEvent {
  type: 'start' | 'change' | 'action' | 'result' | 'message' | 'backup' | 'cancel' | 'dispose'
  id?: string
  colors: { text: string; accent: string; panel: string; secondary: string }
  playback?: { title: string; artist: string; playing: boolean } | null
  clock?: { position: number; duration: number }
  lyrics?: { time: number; text: string; translation?: string }[]
  storage?: string | null
  spectrum?: readonly number[]
  frame?: SpectrumFrame
}

export type Block =
  | FormBlock
  | { spectrum: Spectrum }
  | { text: string }
  | { button: string; id: string }
  | { bars: number[]; color: string }
  | { background: string }

export interface PluginView {
  settings?: Block[]
  page?: Block[]
  theme?: string
  surfaces?: Partial<Record<Slot, Block[]>>
  commands?: { id: string; label: string }[]
  /** Accepted only in response to a user action with playback.control. */
  control?: 'toggle' | 'previous' | 'next'
  /** A private string. Return null to clear. Omit to leave unchanged. */
  storage?: string | null
}

export type Feature =
  | 'ui.forms'
  | 'ui.themes'
  | 'ui.spectrum'
  | 'backups.providers'
  | 'net.request'
  | 'process.messages'
  | 'playback.remoteOutput'
  | 'assets.images'
  | 'storage.account'
export type FormBlock =
  | { banner: string; detail: string; icon: 'cast' | 'wave-sine' | 'cloud' }
  | { actions: { id: string; label: string; primary?: boolean }[] }
  | { fields: { field: string; id: string; value: string; secret?: boolean; placeholder?: string }[] }
  | { heading: string }
  | { image: string; size?: number }
  | { field: string; id: string; value: string; secret?: boolean; placeholder?: string }
  | { toggle: string; id: string; value: boolean }
  | { slider: string; id: string; value: number; min: number; max: number; step?: number; suffix?: string }
  | { select: string; id: string; value: string; choices: { id: string; label: string }[] }
export interface SpectrumFrame {
  bins: readonly number[]
  waveform: readonly number[] | null
  timestamp: number
  peak: number
  rms: number
  sampleRate: number
  fftSize: number
}
export interface Spectrum {
  mode: 'bars' | 'wave' | 'hybrid' | 'mist' | 'centered'
  palette: 'theme' | 'aurora' | 'ember' | 'ice' | 'mono'
  fftSize: number
  binCount: number
  scale: 'log' | 'mel' | 'linear'
  fps: number
  smoothing: number
  fill: number
  opacity: number
  lyricHeight: number
  showBackdrop: boolean
  mistIntensity: number
  mistSoftness: number
  mistMotion: number
  centeredBarWidth: number
}
export interface Sprite {
  crop: [number, number, number, number]
  x: number
  y: number
  duration: number
  mode: 'translate' | 'rotate' | 'skew' | 'static'
  start: number
  end: number
  pivot: [number, number]
  travel: [number, number]
  linear: boolean
}
export interface Theme {
  id: string
  title: string
  description: string
  preview?: string
  background?: string
  accent?: string
  dark?: boolean
  shade?: number
  material?: 'liquidGlass'
  scene?:
    | { effect: 'flow' | 'ribbon' }
    | { particle: string }
    | { atlas: string; width: number; height: number; layers: Sprite[] }
}
export interface RemoteDevice {
  id: string
  title: string
  detail: string
  address: string
  direct: boolean
  maxQuality: 0 | 1 | 2
}
export interface BackupEntry {
  id: string
  name: string
  size?: number
  createdAt?: string
}
export interface NetworkRequest {
  id: string
  url: string
  method: 'PROPFIND' | 'MKCOL' | 'GET' | 'PUT' | 'DELETE' | 'POST' | 'HEAD'
  headers?: Record<string, string>
  body?: string
  /** Stream the pending user-selected backup through the host, outside the script heap. */
  archive?: 'upload' | 'download'
}
export interface PluginEvent {
  value?: string | number | boolean
  form?: Record<string, string>
  accountStorage?: string | null
  result?: { status: number; data: string; error?: string }
  message?: Record<string, unknown>
  backup?: { action: 'list' | 'save' | 'load' | 'remove'; id: string }
}
export interface PluginView {
  themes?: Theme[]
  /** Capture only while a spectrum block is mounted. */
  managedSpectrum?: boolean
  accountStorage?: string | null
  request?: NetworkRequest
  cancel?: boolean
  backupProvider?: string
  backupResult?: { entries?: BackupEntry[]; data?: string; error?: string }
  helper?: { op: 'start' | 'send' | 'close'; message?: Record<string, unknown> }
  devices?: RemoteDevice[]
  toast?: string
}

/** JSON lines on native/helper stdin. Treat session and generation as opaque strings. */
export type RemoteCommand = { session: string; generation: string; device: string } & (
  | { action: 'connect' | 'play' | 'pause' | 'stop' | 'disconnect' }
  | { action: 'load'; url: string; durationMs: number; positionMs: number }
  | { action: 'volume'; volume: number }
)

/** JSON lines on stdout. Echo the current command's session and generation. */
export type RemoteEvent = { type: 'output'; session: string; generation: string } & (
  | { event: 'connected' | 'ended' }
  | { event: 'ready' | 'stopped'; positionMs: number }
  | { event: 'state'; playing: boolean; positionMs: number }
  | { event: 'volume'; volume: number }
  | { event: 'disconnected' | 'error'; message?: string }
)

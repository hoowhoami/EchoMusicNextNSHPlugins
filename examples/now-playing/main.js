// Each activation gets its own JS state. No imports or host access are needed.
let showArtist = false
function onEvent(event) {
  if (event.type === 'action' && event.id === 'toggle-artist') showArtist = !showArtist
  const song = event.playback
  const caption = song
    ? (song.playing ? '播放中 · ' : '暂停 · ') + song.title + (showArtist ? ' / ' + song.artist : '')
    : '暂无曲目'
  const settings = [
    { text: caption },
    { button: showArtist ? '隐藏歌手' : '显示歌手', id: 'toggle-artist' },
  ]
  return { settings, page: settings }
}

export function youtubeFeedSource(value:string):string|null {
  let input=value.trim()
  if (/^https?:\/\//i.test(input)) {
    try {
      const url=new URL(input)
      if (!['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)) return null
      const playlist=url.searchParams.get('list') || url.searchParams.get('playlist_id')
      input=playlist?'playlist:'+playlist:url.searchParams.get('channel_id') || url.pathname.match(/^\/channel\/([^/]+)/)?.[1] || ''
    } catch { return null }
  }
  if(/^playlist:[\w-]{8,100}$/.test(input))return 'playlist_id='+encodeURIComponent(input.slice(9))
  if(/^UC[\w-]{12,100}$/.test(input))return 'channel_id='+encodeURIComponent(input)
  return null
}

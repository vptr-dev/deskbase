import { useEffect, useState } from 'react'
import { setOverlay, useApp, useData } from '../store'
import { api, type PageVersion } from '../lib/api'
import { restoreVersion } from '../lib/history'
import { plainText } from '../lib/links'
import type { Block } from '../types'
import { flatBlocks } from './Widgets'
import { Button, Empty, Modal } from './ui'
import { Glyph } from './Icon'

/** A plain look at a version's blocks. */
function VersionText({ blocks }: { blocks: Block[] }): JSX.Element {
  const list = flatBlocks(blocks)
  return (
    <div className="version-text">
      {list.map((b) => {
        const t = plainText(b.text ?? '')
        if (b.type === 'divider') return <hr key={b.id} />
        if (/^h1|toggle-h1/.test(b.type)) return <h2 key={b.id}>{t}</h2>
        if (/^h[23]|toggle-h[23]/.test(b.type)) return <h4 key={b.id}>{t}</h4>
        if (b.type === 'todo') return <div key={b.id} className="version-todo">{b.checked ? '☑' : '☐'} {t}</div>
        if (b.type === 'bullet' || b.type === 'number') return <div key={b.id} className="version-li">• {t}</div>
        if (!t) return null
        return <p key={b.id}>{t}</p>
      })}
    </div>
  )
}

export function HistoryDialog(): JSX.Element {
  const arg = useApp((s) => s.overlayArg) as { pageId: string } | null
  const page = useData((d) => (arg ? d.pages[arg.pageId] : undefined))
  const [list, setList] = useState<PageVersion[] | null>(null)
  const [pick, setPick] = useState(0)
  const [keep,setKeep]=useState(10)
  const [workspace,setWorkspace]=useState(false)
  const [workspacePreview,setWorkspacePreview]=useState<Awaited<ReturnType<typeof api.history.workspacePreview>>>([])
  const [age,setAge]=useState(0)
  const [confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(() => { if (arg) api.history.list(arg.pageId).then((l) => setList([...l].reverse())).catch(() => setList([])) }, [arg?.pageId])
  const v = list?.[pick]
  const discard=list?.filter((version,index)=>index>0&&(index>=keep||(age>0&&version.at<Date.now()-age*86400000)))??[]
  return (
    <Modal onClose={() => setOverlay(null)} width={860} className="history">
      <div className="modal-head"><h3>Page history</h3></div>
      {arg&&<details className="modal-body"><summary>Clean up version history</summary>
        <label>Scope <select className="input" value={workspace?'workspace':'page'} onChange={event=>{setWorkspace(event.target.value==='workspace');setConfirmed(false)}}><option value="page">This page</option><option value="workspace">Whole workspace</option></select></label>
        <div className="row wrap gap-sm">
          <label>Keep latest <input className="input" type="number" min={1} max={40} value={keep} onChange={event=>{setKeep(Math.min(40,Math.max(1,Number(event.target.value)||1)));setConfirmed(false)}}/></label>
          <label>Maximum age <select className="input" value={age} onChange={event=>{setAge(Number(event.target.value));setConfirmed(false)}}><option value={0}>Any age</option>{[7,30,90].map(days=><option key={days} value={days}>{days} days</option>)}</select></label>
        </div>
        {!workspace&&<p>{discard.length} of {list?.length??0} versions match. The newest version is always kept.</p>}
        {confirmed&&workspace&&<><p>{workspacePreview.reduce((sum,page)=>sum+page.bytes,0).toLocaleString()} bytes of history on disk. Each page keeps its newest version.</p><ul>{workspacePreview.filter(page=>page.stamps.length).map(page=><li key={page.id}>{page.title} · {page.stamps.length} versions</li>)}</ul></>}
        {confirmed&&!workspace&&<ul>{discard.map((version,i)=><li key={i}>{new Date(version.at).toLocaleString()} · {version.title||'Untitled'}</li>)}</ul>}
        <Button disabled={busy||(!workspace&&!discard.length)||(workspace&&confirmed&&!workspacePreview.some(page=>page.stamps.length))} onClick={async()=>{
          if(!confirmed){
            if(workspace){setBusy(true);setError('');try{setWorkspacePreview(await api.history.workspacePreview(keep,age))}catch{setError('Could not preview workspace cleanup.');return}finally{setBusy(false)}}
            setConfirmed(true);return
          }
          setBusy(true);setError('')
          try{
            if(workspace)await api.history.workspaceCleanup(workspacePreview.filter(page=>page.stamps.length))
            const kept=workspace?await api.history.list(arg.pageId):await api.history.cleanup(arg.pageId,discard.map(version=>version.at))
            setList(kept.reverse());setPick(0);setConfirmed(false)
          }
          catch{setError('Could not clean up page history.')}
          finally{setBusy(false)}
        }}>{confirmed?'Remove listed versions':'Preview removal'}</Button>
        {error&&<p role="alert">{error}</p>}
      </details>}
      {!page || !list ? <div className="modal-body muted">…</div> : list.length === 0 ? (
        <div className="modal-body"><Empty icon="history" title="No earlier versions yet" /></div>
      ) : (
        <div className="history-layout">
          <div className="history-list">
            {list.map((x, i) => (
              <button key={x.at + ':' + i} className={pick === i ? 'active' : ''} onClick={() => setPick(i)}>
                <span className="strong">{new Date(x.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="muted small ellipsis">{x.title || 'Untitled'}</span>
              </button>
            ))}
          </div>
          <div className="history-view">
            {v && <>
              <div className="row between gap-sm history-head">
                <span className="row gap-sm min0"><Glyph value={v.icon} fallback="file-text" size={16} /><span className="strong ellipsis">{v.title || 'Untitled'}</span></span>
                <Button small kind="primary" icon="restore" onClick={async () => { await restoreVersion(page.id, v); setOverlay(null) }}>Restore this version</Button>
              </div>
              <div className="history-body"><VersionText blocks={v.blocks as Block[]} /></div>
            </>}
          </div>
        </div>
      )}
    </Modal>
  )
}

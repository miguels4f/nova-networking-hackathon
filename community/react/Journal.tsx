import { useState } from 'react'
import { postAuthed } from './api'
import type { JournalEntry } from './data'
import type { Phone } from './phone'
import { avatar, icon } from './ui'
import './journal.css'

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function SharedEntries({p}: {p: Phone}) {
  return <div className="journalEntries">
    {p.circle.journal?.entries.map(entry => (
      <article key={entry.id}>
        <time dateTime={new Date(entry.at).toISOString()}>{date.format(entry.at)}</time>
        {entry.title && <h3>{entry.title}</h3>}
        <p>{entry.note}</p>
      </article>
    ))}
  </div>
}

export function Journal({p}: {p: Phone}) {
  const journal = p.circle.journal
  const mentor = p.members[p.otherId()]
  const [writing, setWriting] = useState(!journal?.entries.length)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [id, setId] = useState(() => crypto.randomUUID())
  if (!journal) return <p>Your journal will be available after your first call.</p>

  async function send() {
    if (!journal || busy || !note.trim()) return
    setBusy(true)
    setError(false)
    try {
      const response = await postAuthed('/api/community/journal', {
        callId: journal.callId, id, title: title.trim(), note: note.trim(),
      })
      if (!response.ok) throw new Error()
      const {entry}: {entry: JournalEntry} = await response.json()
      if (entry?.id !== id) throw new Error()
      journal.entries = [entry, ...journal.entries.filter(item => item.id !== id)]
      p.onJournalShared(entry.title || entry.note.slice(0, 60))
      setId(crypto.randomUUID())
      setNote('')
      setTitle('')
      setWriting(false)
      p.render()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return <section className="journal">
    <div className="row">
      {avatar(p, mentor.id, 42)}
      <span className="identity"><strong>{mentor.name}</strong>
        <small>{icon('lock-keyhole', 13)} Only you and {mentor.first}</small>
      </span>
    </div>
    {writing ? <form onSubmit={event => {
      event.preventDefault()
      event.stopPropagation()
      void send()
    }}>
      <input aria-label="Title (optional)" placeholder="Title (optional)" value={title} maxLength={100}
        disabled={busy} onChange={event => setTitle(event.target.value)} />
      <textarea required aria-label="Your update" placeholder="What’s on your mind? Share something you tried, a question or a thank you."
        value={note} maxLength={3000} disabled={busy} onChange={event => setNote(event.target.value)} />
      {error && <p role="alert">Couldn’t confirm delivery. Your text is still here. Try again.</p>}
      <button className="primary" disabled={busy || !note.trim()}>
        {busy ? 'Sending…' : 'Send to ' + mentor.first} {icon('send', 17)}
      </button>
    </form> : <button className="primary" onClick={() => setWriting(true)}>Write an update {icon('plus', 17)}</button>}
    {journal.entries.length > 0 && <>
      <h2>Shared with {mentor.first}</h2>
      <SharedEntries p={p}/>
    </>}
  </section>
}

import type { Phone } from './phone'
import { action, avatar, icon, on, stack, type View } from './ui'
import './question.css'
import { Dictate } from './Questions'

function audience(p: Phone) {
  return 3 + Number(!!p.otherAccount().joined)
}

export function SharedQuestion({ p }: { p: Phone }) {
  const other = p.otherAccount()
  const count = audience(p)
  const preferAnswer = p.career ? p.primaryMentor() || !!p.state.arrival : p.isMentor()
  const canAnswer = p.career || p.isMentor()
  const answers = [p.otherId(), p.me].filter(id => p.accounts[id].reply)
  return <article className="sharedQuestion">
    <button className="questionAudience" {...on(p,'groupedQuestions')}>{stack(p, [3, 4, 6])}
      <span>{p.state.joined ? 'You and ' + count + ' others' : count + ' people'} asked this</span>{icon('chevron-right',16)}
    </button>
    <h2>{p.circle.question}</h2>
    <div aria-live="polite">
      {answers.map(id => <div key={id} className="sharedAnswer">
        <div className="row">{avatar(p, id, 34)}
          <div className="identity"><strong>{id === p.me ? 'You' : p.members[id].first}</strong><small>{p.members[id].role}</small></div>
          {id === p.me && <button className="link" {...on(p,'reply')}>Edit</button>}
        </div>
        <p>{p.accounts[id].reply}</p>
        {id === p.me
          ? <small className="answerThanks">{icon('circle-check', 16)}{other.thanked ? 'Someone found your answer helpful' : 'Shared with the community'}</small>
          : p.state.thanked
            ? <small className="answerThanks">{icon('circle-check', 16)}Thanks sent anonymously</small>
            : action(p, 'thank', 'This helped me', 'sparkles', 'link')}
      </div>)}
    </div>
    {!answers.length && <div className="questionActions">
      {preferAnswer && !p.state.joined && action(p, 'reply', 'Answer ' + count + ' people', 'message-circle-plus')}
      {!p.isPersonalizedMentor && (p.career || !canAnswer) && <button aria-pressed={!!p.state.joined} className={preferAnswer && !p.state.joined ? 'link' : 'primary'} {...on(p, 'join')}>
        {p.state.joined ? 'Following this question' : 'I’m curious too'}{icon(p.state.joined ? 'check' : 'plus', 18)}
      </button>}
      {canAnswer && (!preferAnswer || p.state.joined) && action(p, 'reply', 'Share an answer', 'message-circle-plus', 'link')}
    </div>}
    {answers.length > 0 && !p.state.reply && p.career && action(p, 'reply', 'Add my answer', 'plus', 'secondary')}
  </article>
}

export function groupedQuestions(p: Phone): View {
  if (p.circle.personalized) {
    const askers = [3, 4, 6].map((id) => p.members[id]).filter(Boolean)
    return ['One answer for everyone', <>
      <p>These members in {p.circle.title} are all asking the same question.</p>
      {askers.map((m) => <div key={m.id} className="networkRow">
        {avatar(p, m.id, 35)}<span className="identity"><strong>{m.name}</strong><small>{m.role} · {m.topic}</small></span>
      </div>)}
      {(p.state.joined || p.otherAccount().joined) && <p>{Number(!!p.state.joined)+Number(!!p.otherAccount().joined)} more following privately</p>}
      <div className="impactIntro"><small>Shared question</small><h3>{p.circle.question}</h3></div>
      {!p.state.reply && !p.otherAccount().reply && (p.career || p.isMentor()) && action(p,'reply','Answer '+audience(p)+' people','send')}
      {!p.isPersonalizedMentor && !p.state.reply && !p.otherAccount().reply && (p.career || !p.isMentor()) && action(p,'join',p.state.joined?'Unfollow':'I’m curious too','users','secondary')}
      {(p.state.reply || p.otherAccount().reply) && action(p,'close','Back to the answer','arrow-right')}
    </>]
  }
  const versions = p.founders ? ['When did you quit your job?', 'How much traction was enough to leave?', 'When did you go full time?'] : p.career
    ? ['Which patient care skills belong on a research CV?', 'What should I keep from nursing on my CV?', 'How do I put hospital work on a clinical research CV?']
    : ['How can I rehearse a client interview?', 'Can I practice interviewing a client with a friend?', 'How do I simulate a client interview for an FDE role?']
  return ['One answer for everyone', <>
    <p>These members asked the same thing in different ways.</p>
    {versions.map((text,i)=><div key={text} className="networkRow">
      {avatar(p,[3,4,6][i],35)}<span className="identity">{text}</span>
    </div>)}
    {(p.state.joined || p.otherAccount().joined) && <p>{Number(!!p.state.joined)+Number(!!p.otherAccount().joined)} more following privately</p>}
    <div className="impactIntro"><small>Shared question</small><h3>{p.circle.question}</h3></div>
    {!p.state.reply && !p.otherAccount().reply && (p.career || p.isMentor()) && action(p,'reply','Answer '+audience(p)+' people','send')}
    {!p.isPersonalizedMentor && !p.state.reply && !p.otherAccount().reply && (p.career || !p.isMentor()) && action(p,'join',p.state.joined?'Unfollow':'I’m curious too','users','secondary')}
    {(p.state.reply || p.otherAccount().reply) && action(p,'close','Back to the answer','arrow-right')}
  </>]
}

export function answerSheet(p: Phone): View {
  const example = p.circle.personalized
    ? (p.primaryMentor() ? p.members[0].story : p.circle.sample)
    : p.founders ? (p.primaryMentor() ? p.members[0].story : 'I’m waiting for a second paying customer before deciding.') : p.career
      ? !p.primaryMentor() && !p.state.arrival
        ? 'I’m still exploring research. On my CV I replaced a list of ward duties with an example of checking records during handover.'
        : 'I kept one handover example. I explained how I caught a missing detail, checked it and changed our checklist.'
      : 'I asked a friend to play the client. I watched them use my app without explaining it. Their first mistake became my interview story.'
  return ['Answer ' + audience(p) + ' people', <>
    <h2>{p.circle.question}</h2>
    <form id="advice">
      <label>Your answer<textarea name="advice" required maxLength={500} placeholder="What worked for you?" defaultValue={p.state.reply || ''} /></label>
      <Dictate/>
      {!p.state.reply && <button className="link" type="button" onClick={e => {
        const field = e.currentTarget.form!.querySelector('textarea')!
        if (field.value.trim()) field.setRangeText(example, field.selectionStart, field.selectionEnd, 'end')
        else field.value = example
        field.setCustomValidity('')
        field.focus()
      }}>Use a demo example</button>}
      <button className="primary">{p.state.reply ? 'Update answer' : 'Share answer'} {icon('send', 17)}</button>
      <small className="center">Visible to this community with your name</small>
    </form>
  </>]
}

import { RoutesLogo } from './RoutesLogo'
import comillas from '../assets/comillas.svg'
import { mentorPeers } from './data'
import type { Phone } from './phone'
import { action, avatar, icon, on, stack } from './ui'

export function Invitation({p}: {p: Phone}) {
  const guide = p.isMentor() || (!!p.circle.personalized && p.primaryMentor())
  const switching = p.career && !p.primaryMentor()
  const contact = p.members[p.otherId()].first
  const personalized = !!p.circle.personalized
  const reason = personalized
    ? (p.circle.inviteReason || `Connect with people in ${p.circle.title} after your call with ${contact}.`)
    : p.founders ? (p.primaryMentor() ? 'Swap launch stories with other founders and help someone find their first customer.' : 'Meet founders who tested their idea while working and compare notes on your first pilot.') : guide
      ? '“' + p.circle.question + '”'
      : p.career
        ? p.primaryMentor()
          ? 'Compare experiences with others working in clinical research.'
          : 'See how former nurses landed their first trial role and swap CV feedback with people making the same move.'
        : 'Ask alumni how they got their first job as a Forward Deployed Engineer.'
  const headline = personalized
    ? (p.circle.headline || (p.primaryMentor() ? `Keep helping people reach ${p.circle.title}` : `Your path to ${p.circle.title}`))
    : p.founders ? (switching ? 'From operations to founder' : 'Want to keep helping and meet other founders?') : switching ? 'From ICU nursing to clinical research' : guide ? `Want to keep helping and connect with ${mentorPeers(p.circle)}?` : 'Want to join the circle?'
  const insight = personalized ? (p.circle.callSummary || p.circle.context) : switching ? (p.founders ? p.circle.context : 'María suggested turning one handover from your 10 years in the ICU into a line for your CV.') : ''
  return <section className={switching ? 'afterCall transitionInvite' : 'afterCall'}>
    <div className="bar"><strong><RoutesLogo/> Routes</strong>
      <button className="switcher" {...on(p,p.fixedProfile?'profile':'switcher')}>{avatar(p,p.me,30)}{p.members[p.me].first}{icon('chevron-right',14)}</button>
    </div>
    <div className="callDone">{icon('circle-check',18)} Call with {contact} ended</div>
    <h1 className={guide ? 'mentorInviteTitle' : undefined}>{headline}</h1>
    {insight && <p className="callInsight">{insight}</p>}
    <article className="invitationCard">
      <div className="inviteArt"><span>{p.scenario === 0 ? <img src={comillas} alt="Comillas Universidad Pontificia" /> : personalized && p.primaryMentor() ? 'Mentor community' : 'Career change'}</span></div>
      <div className="inviteText">
        <h2>{p.circle.title}</h2>
        <div className="row">{stack(p,guide ? [3, 4, 6] : [3, 1, 4])}<small>{guide?'Peers and people asking':p.career?'Professionals and career changers':'Students and alumni'}</small></div>
        <p>{reason}</p>
      </div>
    </article>
    <p className="invitePrivacy">{icon('lock-keyhole',16)}<span>Members will see your name and profile. Your call and notes stay private.</span></p>
    {action(p,'joinAfterCall','Join the Community','arrow-right')}
    {action(p,'laterAfterCall','Not now','','link')}
  </section>
}

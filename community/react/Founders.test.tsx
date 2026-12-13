import {expect, test} from 'vitest'

test('both demo pairs join independently, keep notes private and share answers and messages',async()=>{
  document.documentElement.setAttribute('data-founders','')
  try {
    const {Phone}=await import('./phone')
    for (const [index,size,title] of [[1,55,'Founders'],[0,35,'FDEs at Comillas']] as const) {
      const seeker=new Phone(true), guide=new Phone(true)
      seeker.selected=index*10+7
      guide.selected=index*10
      expect(seeker.circle.title).toBe(title)
      const roster=()=>seeker.participants(seeker.homeGroup())
      expect(roster()).toHaveLength(size)
      if (!index) expect(roster().filter(id=>seeker.members[id].alum)).toHaveLength(6)
      expect(new Set(roster().map(id=>seeker.members[id].name)).size).toBe(size)
      seeker.state.reflection={takeaway:'private',rating:'Helpful',deferred:false}
      seeker.act('joinAfterCall')
      guide.receiveWorlds(seeker.sharedWorlds())
      expect(guide.hasCircle()).toBe(false)
      expect(guide.otherAccount().reflection).toBeUndefined()
      guide.act('joinAfterCall')
      guide.state.reply='Start small'
      guide.state.sent=[{text:'How did it go?',at:1}]
      seeker.receiveWorlds(guide.sharedWorlds())
      expect(roster()).toHaveLength(size+2)
      expect(seeker.state.reflection?.takeaway).toBe('private')
      expect(seeker.otherAccount().reply).toBe('Start small')
      expect(seeker.thread().at(-1)?.text).toBe('How did it go?')
    }
  } finally {document.documentElement.removeAttribute('data-founders')}
})

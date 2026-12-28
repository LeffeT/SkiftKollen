(() => {
  const endpoint = 'https://skiftkollen-api.k8d65djrgp.workers.dev'
  const codeKey = 'skiftkollen.ledighet.kod'
  const followKey = 'skiftkollen.follow.v1'
  function get(key) { try { return localStorage.getItem(key) } catch { return null } }
  function remember(value) { try { localStorage.setItem(followKey,JSON.stringify(value)) } catch {} }
  let state
  try { state = JSON.parse(get(followKey)) } catch {}
  let busy = false, message = ''
  const team = () => Number($('lag').value)
  const following = () => state && state.team === team()
  function snapshot() {
    const n = Number($('count').value)
    if (!currentSnapshot || !Number.isInteger(n) || n<1 || n>40) return null
    return {start:$('start').value,lengthMin,minutes:+$('minutes').value,rest:+$('rest').value,
      names:Array.from({length:n},(_,i)=>roster[i] || '')}
  }
  const signature = () => JSON.stringify(snapshot())
  let confirmed = 0
  function show(text,ok=false) {
    if (text!==undefined) {
      message=text
      confirmed=ok ? Date.now() : 0
    }
    const label=$('syncLabel')
    const valid=confirmed && Date.now()-confirmed<35000 && following() && get(codeKey) && navigator.onLine!==false
    label.dataset.ok=String(!!valid)
    const hint=!get(codeKey) ? 'Ange lagkod' : navigator.onLine===false ? 'Offline' :
      !team() ? 'Välj Mitt lag' : following() ? 'Lag '+team() : 'Dela pass eller följ laget'
    label.textContent=valid ? '✓ Synkad · Lag '+team() : 'Ej synkad · '+(/^(Fel lagkod|Kontrollera lagkoden|Kunde inte kontrollera)/.test(message)?'Kontrollera lagkoden':message.includes('Väntar på')?'Väntar på pass':message.startsWith('Lagkod godkänd')?'Lagkod godkänd':hint)
    $('homeCode').disabled=busy
    if (!$('groupShare')) return
    $('groupShare').disabled = $('groupFollow').disabled = busy
    $('groupFollow').textContent = following() ? 'Sluta följa' : 'Följ laget'
    $('groupStatus').textContent = message || (!get(codeKey) ? 'Ange lagkoden högst upp först.' :
      !team() ? 'Välj Lag 1 eller Lag 2 under Mitt lag för att dela pass.' :
      following() ? 'Följer Lag '+team() : 'Lag '+team()+' · Dela tider och namn i platsordning. Min plats är personlig.')
  }
  window.alignFollowing = () => {
    if (!following() || !window.daily) return
    const old=JSON.parse(state.base), next=snapshot()
    if (!old || !next || !daily.start || daily.source==='Manuellt') return
    if (JSON.stringify({...old,start:next.start,lengthMin:next.lengthMin})===signature()){
      state.base=signature()
      remember(state)
    }
  }
  window.alignFollowing()
  window.groupControls = () => {
    if (following() && signature() !== state.base) {
      state=null
      remember(null)
      show('Lokala ändringar. Välj Dela pass eller Följ laget igen.')
    } else show()
  }
  function apply(shift) {
    const mine=roster[person]
    const {start,minutes,rest,names}=shift
    const slot=mine ? names.indexOf(mine) : -1
    person=slot>=0 ? slot : Math.min(person,names.length-1)
    lengthMin=shift.lengthMin
    roster=names.slice()
    namePool=uniqueNames([...namePool,...names])
    selectedName=''
    const count=names.length
    for (const [id,value] of Object.entries({start,minutes,rest,count})) $(id).value=value
    saveSettings({start,minutes,rest,count,lengthMin,person})
    saveTeam()
    window.rememberPass?.("Delat pass")
    render()
    return slot<0
  }
  async function sync(mode) {
    if (busy) return
    if (navigator.onLine===false) return show('Ej synkad · Offline')
    const lag=team(), code=get(codeKey), base=signature(), date=defaultHistoryDate()
    if (!lag) return show('Välj Lag 1 eller Lag 2 under Mitt lag först.')
    if (!code) return show('Ange lagkoden högst upp först.')
    if (mode==='auto' && (!following() || document.hidden || drag || $('personal').open ||
        $('names').open || document.activeElement?.matches('input,textarea,select'))) return
    if (mode==='auto' && state.base!==base) { state=null;remember(null);show('Lokala ändringar. Välj Dela pass eller Följ laget igen.');return }
    const body={action:'group',team:lag,date}
    if (mode==='send') {
      if(window.daily && !daily.start)return show('Välj manuella tider för extraskift först.')
      body.shift=snapshot()
      if (!body.shift) return show('Kontrollera skifttiderna.')
      if (!confirm('Dela passet för Lag '+lag+' den '+date+' kl. '+body.shift.start+'? Tider och gruppens namn ersätter lagets senast delade pass.')) return
    }
    if (mode==='join' && $('names').open) return show('Stäng Dagens lag innan du följer laget.')
    if (mode==='join' && !confirm('Följ Lag '+lag+'? Delade pass ersätter dina lokala tider och platser. Din namnlista behålls.')) return
    busy=true
    show(mode==='auto' ? undefined : 'Ansluter…')
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
      if (response.status===401) throw Error('Kontrollera lagkoden högst upp.')
      if (response.status===400) throw Error('Kontrollera att Cloudflare har den nya gruppkoden.')
      if (!response.ok) throw Error()
      const data=await response.json()
      if (!Object.hasOwn(data,'group') || navigator.onLine===false) throw Error()
      if (lag!==team() || code!==get(codeKey) || base!==signature()) {show('');return}
      const group=data.group
      if (mode==='join') { state={team:lag,base}; remember(state) }
      if (!following() && mode!=='send') return
      let check=false
      if (group) {
        const s=group.shift, now=new Date()
        if (!group.revision || !s || !Array.isArray(s.names)) throw Error()
        if (group.date!==localDateKey(now) && activeShiftDay(s,now)!==group.date && mode!=='send')
          return show('Följer Lag '+lag+' · Väntar på dagens pass.')
        if (mode!=='send' && state.revision!==group.revision) {
          if (drag || $('personal').open || $('names').open || document.activeElement?.matches('input,textarea,select'))
            return show('Stäng redigeringen för att hämta passet.')
          state=null
          check=apply(s)
        }
        state={team:lag,base:signature(),revision:group.revision,check:check || (state?.revision===group.revision && state.check)}
        remember(state)
        show('Lag '+lag+' · '+group.date+' · '+s.start+' · '+(mode==='send'?'Pass delat':'Synkad')+(state.check?' · Välj Min plats.':''),true)
      } else show('Följer Lag '+lag+' · Väntar på ett delat pass.')
    } catch(e) { show(e.message?.startsWith('Kontrollera') ? e.message : 'Kunde inte synka passet. Kontrollera anslutningen.') }
    finally { busy=false; show() }
  }
  document.addEventListener('click',event=>{
    if (event.target.id==='groupShare') sync('send')
    if (event.target.id==='groupFollow') {
      if (following()) {state=null;remember(null);show('')}
      else sync('join')
    }
  })
  $('lag').addEventListener('change',()=>{state=null;remember(null);show('')})
  $('me').addEventListener('change',()=>{if(following()){state.check=false;remember(state);show()}})
  $('homeCode').onclick=async()=>{
    const old=get(codeKey)
    const code=prompt(old ? 'Ange en ny lagkod. Lämna tomt och tryck OK för att koppla från.' : 'Ange lagkoden för både grupp och ledighet. Den sparas på denna enhet.')?.trim()
    if (old && code==='' && confirm('Koppla från grupp och ledighet på denna enhet?')) {
      try { localStorage.removeItem(codeKey) } catch {return show('Kunde inte radera koden.')}
      state=null;remember(null);show('');return
    }
    if(!code) return
    busy=true
    show('Kontrollerar lagkod…')
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},
        body:JSON.stringify({start:localDateKey(new Date())}),signal:AbortSignal.timeout(10000)})
      if(response.status===401) return show('Fel lagkod. Försök igen.')
      if(!response.ok || !Array.isArray(await response.json())) throw Error()
      localStorage.setItem(codeKey,code)
      if(old!==code){state=null;remember(null)}
      show('Lagkod godkänd. '+(team()?'Välj Dela pass eller Följ laget.':'Välj Lag 1 eller Lag 2 under Mitt lag.'))
    } catch {show('Kunde inte kontrollera eller spara lagkoden.')}
    finally {busy=false;show()}
    if(following()) sync('auto')
  }
  window.addEventListener('offline',()=>show('Ej synkad · Offline'))
  window.addEventListener('online',refresh)
  window.addEventListener('storage',e=>{
    if(e.key===codeKey || e.key===null){state=null;remember(null);show('')}
  })
  function refresh(){show('');if(following() && get(codeKey)) sync('auto');else show('')}
  window.addEventListener('pageshow',refresh)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
  setInterval(()=>{if(following()){if(confirmed && Date.now()-confirmed>=35000)show('Ej synkad · Väntar på uppdatering.');sync('auto')}},15000)
  window.groupControls()
})()


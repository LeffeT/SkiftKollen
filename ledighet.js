(() => {
  const endpoint = 'https://skiftkollen-api.k8d65djrgp.workers.dev'
  const byId = id => document.getElementById(id)
  const status = byId('leaveStatus'), form = byId('leaveForm')
  const input = byId('leaveName'), team = byId('leaveTeam')
  const storageKey = 'skiftkollen.ledighet.kod'
  let code = '', rows = [], sequence = 0, busy = false, first = ''
  try { code = localStorage.getItem(storageKey) || '' } catch {}

  function paint() {
    for (const cell of document.querySelectorAll('#days [data-lag]')) {
      const day = cell.closest('tr').querySelector('[data-date]').dataset.date
      cell.querySelectorAll('.leaveTag').forEach(tag => tag.remove())
      cell.dataset.originalLabel ??= cell.getAttribute('aria-label')
      let label = cell.dataset.originalLabel
      for (const row of rows.filter(r => r.day === day && r.team === +cell.dataset.lag)) {
        const tag = document.createElement('span')
        tag.className = 'leaveTag'
        tag.textContent = row.name + ' ledig'
        cell.append(tag)
        label += ', ' + tag.textContent
      }
      cell.setAttribute('aria-label', label)
    }
    const list = byId('leaveList')
    list.replaceChildren()
    for (const row of rows.filter(r => r.day === openDay && (!openLag || r.team === openLag))) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = row.name + ' ledig · Lag ' + row.team + ' ×'
      button.setAttribute('aria-label', 'Ta bort ' + button.textContent.slice(0,-2))
      button.onclick = () => {
        if (confirm('Ta bort ledigheten för ' + row.name + ' den ' + row.day + ' i Lag ' + row.team + '?')) sync({remove:row.id})
      }
      list.append(button)
    }
  }

  async function sync(change = {}) {
    if (busy) return
    const token = ++sequence
    const start = first
    const writing = !!(change.name || change.remove)
    if (endpoint === "WORKER_URL") { status.textContent = "Ledighet är inte ansluten ännu."; return }
    if (!code) {
      status.textContent = 'Anslut för att se ledighet.'
      return
    }
    busy = writing
    byId('leaveSave').disabled = writing
    byId('leaveConnect').disabled = writing
    if (writing) byId('leaveMsg').textContent = 'Sparar…'
    try {
      const response = await fetch(endpoint, {
        method:'POST', headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},
        body:JSON.stringify({start,...change}), signal:AbortSignal.timeout(10000)
      })
      if (token !== sequence) return
      if (response.status === 401) throw Error('Kontrollera lagkoden.')
      if (!response.ok) throw Error()
      const data = await response.json()
      if (token !== sequence) return
      rows = data
      paint()
      status.textContent = 'Ledighet synkad'
      if (writing) {
        if (change.name && change.day === openDay) input.value = ''
        byId('leaveMsg').textContent = 'Sparat för alla med lagkoden.'
      }
      try { localStorage.setItem(storageKey,code) } catch {}
    } catch (error) {
      if (token !== sequence) return
      status.textContent = error.message === 'Kontrollera lagkoden.' ? error.message : 'Ledighet kan vara inaktuell. Försöker igen.'
      if (writing) byId('leaveMsg').textContent = 'Kunde inte bekräfta ändringen. ' + status.textContent
    } finally {
      if (token === sequence) {
        busy = false
        byId('leaveSave').disabled = byId('leaveConnect').disabled = false
        if (first !== start) sync()
      }
    }
  }
  byId('leaveConnect').onclick = () => {
    if (code && confirm('Koppla från ledighet på den här enheten?')) {
      code = ''
      try { localStorage.removeItem(storageKey) } catch {}
      rows = []
      paint()
      sync()
      return
    }
    const value = prompt('Ange den gemensamma lagkoden. Den sparas på denna enhet.')
    if (!value?.trim()) return
    code = value.trim()
    rows = []
    paint()
    sync()
  }
  form.onsubmit = event => {
    event.preventDefault()
    const name = input.value.trim().replace(/\s+ledig$/i,'').trim()
    if (!code) byId('leaveMsg').textContent = 'Stäng rutan och tryck på Lagkod högst upp på schemasidan.'
    else if (name) sync({day:openDay,team:+team.value,name})
  }
  window.leaveDay = () => {
    if (form.dataset.day !== openDay || form.dataset.team !== String(openLag)) {
      input.value = ''
      team.value = String(openLag || 1)
      team.disabled = !!openLag
      form.dataset.day = openDay
      form.dataset.team = String(openLag)
      byId('leaveMsg').textContent = ''
    }
    paint()
  }
  window.leaveWeek = () => {
    first = document.querySelector('#days [data-date]').dataset.date
    paint()
    sync()
  }
  setInterval(() => { if (!document.hidden && code) sync() }, 15000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() })
})()

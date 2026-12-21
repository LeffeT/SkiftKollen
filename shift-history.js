/* Shared shift calculation and local history storage. */
window.ShiftHistory=(()=>{
function schedule(n,r,w,L,i,coverage){
let a=[],total=0,cycle=w+r,offset=Math.ceil(i*cycle/n)
for(let t=0;t<L;t++){
let on=(t-offset+cycle)%cycle<w
if(on)coverage[t]++
if(on)total++
if(a.at(-1)?.on!==on)a.push({on,start:t})
a.at(-1).end=t+1
}
return {a,total}}
const codes={F:['FM','07:00–14:00'],X:['FM 1','07:00–15:00'],D:['FM12','06:00–18:00'],E:['EM','14:00–00:00'],N:['NATT12','18:00–06:00'],S:['NATT 7,5','18:00–01:30']}
const rotation=[['EEEE','FFFFF'],['FFFFF','EEEE'],['NNS','DDD'],['FFFFX','EEEE'],['EEEE','FFFFX'],['FFFFF','EEEE'],['EEEE','FFFFF'],['DDD','NNS'],['EEEE','FFFFX'],['FFFFX','EEEE']]
const plannedWeeks=Array.from({length:40},(_,i)=>i<10?44+i:i-9)
// Derive a team only when the scheduled date, start and duration match uniquely.
function inferTeam(date,start,lengthMin){
 const d=new Date(date+'T12:00:00Z')
 if(!Number.isFinite(d.getTime()))return null
 const weekday=(d.getUTCDay()+6)%7,thursday=new Date(d)
 thursday.setUTCDate(d.getUTCDate()+3-weekday)
 const week=Math.ceil(((thursday-Date.UTC(thursday.getUTCFullYear(),0,1))/86400000+1)/7)
 const i=plannedWeeks.indexOf(week)
 if(i<0)return null
 const toMin=t=>{const [h,m]=t.split(':').map(Number);return h*60+m}
 const matches=rotation[i%10].flatMap((t,j)=>{
  const range=codes[t[weekday]]?.[1]
  if(!range)return []
  const [s,e]=range.split('–')
  return start===s&&lengthMin===(toMin(e)-toMin(s)+1440)%1440?[j+1]:[]
 })
 return matches.length===1?matches[0]:null
}
function teamFor(record){
 return record?.team===1||record?.team===2?record.team:inferTeam(record?.date,record?.start,record?.lengthMin)
}
function chooseTeam(preferred,date,snapshot){
 return preferred===1||preferred===2?preferred:inferTeam(date,snapshot.start,snapshot.lengthMin)
}
const pad=n=>String(n).padStart(2,'0')
const historyKey='skiftkollen.shiftHistory.v1'
function localDateKey(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function historyRecords(){
 const raw=localStorage.getItem(historyKey)
 if(raw===null)return []
 const data=JSON.parse(raw)
 if(!Array.isArray(data))throw Error('Ogiltig historik')
 return data
}
// An active shift is keyed to the local start date, including an overnight shift.
function activeShiftDay(snapshot,now=new Date()){
 if(!snapshot)return ''
 const [h,m]=snapshot.start.split(':').map(Number)
 const start=h*60+m,current=now.getHours()*60+now.getMinutes()+now.getSeconds()/60
 const elapsed=(current-start+1440)%1440
 if(elapsed>=snapshot.lengthMin)return ''
 const d=new Date(now)
 if(current<start)d.setDate(d.getDate()-1)
 return localDateKey(d)
}
function comparable(item){
 return JSON.stringify([item.date,item.team,item.start,item.lengthMin,item.workMin,item.restMin,item.selected,item.people])
}
function upsertHistory(snapshot,day,source,now=new Date()){
 const records=historyRecords()
 const team=chooseTeam(snapshot.team,day,snapshot)
 if(!team)throw Error('Välj lag')
 let index=records.findIndex(x=>x?.date===day&&x?.start===snapshot.start&&teamFor(x)===team)
 // Adjustments to the start time of an already active automatic shift should
 // replace that ongoing entry, not create a second overlapping entry.
 if(index<0&&source==='auto'){
  const overlapping=records.map((record,i)=>({record,i})).filter(({record})=>record?.source==='auto'&&record.date===day&&teamFor(record)===team&&activeShiftDay(record,now)===day)
  if(overlapping.length===1)index=overlapping[0].i
 }
 const old=index>=0?records[index]:null
 const item={...snapshot,team,date:day,source:source==='manual'||old?.source==='manual'||(old&&!old.source)?'manual':'auto',savedAt:now.toISOString()}
 if(old&&old.source===item.source&&comparable(old)===comparable(item))return {updated:false,existed:true,item:old}
 if(index>=0)records[index]=item;else records.push(item)
 localStorage.setItem(historyKey,JSON.stringify(records))
 return {updated:true,existed:index>=0,item}
}
function buildSnapshot(start,lengthMin,workMin,restMin,selected,roster){
 const n=roster.length,coverage=Array(lengthMin).fill(0)
 const rows=Array.from({length:n},(_,i)=>schedule(n,restMin,workMin,lengthMin,i,coverage)).sort((x,y)=>{
  const a=x.a[0],b=y.a[0]
  return a.on!==b.on?Number(b.on)-Number(a.on):a.on?b.end-a.end:a.end-b.end
 })
 return {start,lengthMin,workMin,restMin,selected,people:rows.map(({a,total},i)=>({name:roster[i]?.trim()||'Person '+(i+1),total,periods:a}))}
}
function captureStoredShift(now=new Date()){
 const saved=JSON.parse(localStorage.getItem('skiftkollen.shift')||'{}')
 const team=JSON.parse(localStorage.getItem('skiftkollen.dailyTeam')||'null')
 const slots=team?team.slots:JSON.parse(localStorage.getItem('skiftkollen.names')||'null')
 if(!Array.isArray(slots)||!saved||typeof saved!=='object')return false
 const {start='06:00',lengthMin=720,count=5,minutes=60,rest=90,person=0,lag=0}=saved
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start)||![420,450,480,600,720].includes(lengthMin)||!Number.isInteger(count)||count<1||count>40||!Number.isInteger(minutes)||minutes<1||minutes>720||!Number.isInteger(rest)||rest<0||rest>1440)return false
 const roster=Array.from({length:count},(_,i)=>typeof slots[i]==='string'?slots[i].trim().slice(0,45):'')
 if(roster.some(n=>!n)||new Set(roster).size!==count|| (Array.isArray(team?.pool)&&roster.some(n=>!team.pool.some(p=>typeof p==='string'&&p.trim().slice(0,45)===n))))return false
 const day=activeShiftDay({start,lengthMin},now)
 if(!day)return false
 const selectedTeam=chooseTeam(lag,day,{start,lengthMin})
 if(!selectedTeam)return false
 // A calendar visit can recover a missing current shift, but must never
 // overwrite a snapshot already written from the active editor.
 if(historyRecords().some(x=>x?.date===day&&teamFor(x)===selectedTeam&&(x.start===start||(x.source==='auto'&&typeof x.start==='string'&&activeShiftDay(x,now)===day))))return false
 upsertHistory({...buildSnapshot(start,lengthMin,minutes,rest,Number.isInteger(person)?Math.max(0,Math.min(person,count-1)):0,roster),team:selectedTeam},day,'auto',now)
 return true
}
return {codes,rotation,plannedWeeks,inferTeam,teamFor,chooseTeam,schedule,localDateKey,activeShiftDay,upsertHistory,captureStoredShift,buildSnapshot}
})();

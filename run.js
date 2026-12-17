const {search,listing,day}=require('./creative')
const {scan}=require('./municipal')
const fs=require('node:fs')
const extra=[
 {id:'parachute-3260174',title:'Downtown mural at 120 W. 1st Street',provider:'Parachute Renewal Partnership',city:'Parachute',type:'RFP',amount:'$10,000 anticipated',url:'https://www.parachute.gov/article/3260174',cutoff:'2027-01-20T19:00:00Z',details:'Experienced muralists. Proposals due at noon Mountain time.',marker:/Proposal Deadline:\s*January 20, 2027/i},
 {id:'rise-2027',title:'RISE 2027 group exhibition',provider:'40 West Arts and The Blue Bench',city:'Lakewood',type:'Exhibition',amount:'Free entry · artists retain sales',url:'https://40westarts.org/special-calls-for-art/2026/call-for-artists-rise',cutoff:'2027-02-16T06:59:59Z',details:'General submissions. Featured artist applications close January 17.',marker:/February 15, 2027/i},
 {id:'nine-dot-arts',title:'Artist roster',provider:'NINE dot ARTS',city:'Denver',type:'Artist roster',amount:'Project dependent',url:'https://ninedotarts.com/for-artists/',cutoff:'',details:'Submit available work for consideration through Artlogic Connect.',marker:/Artlogic/i}
]
const edits={
 'CAFE-18604':{amount:'$75 entry fee',details:'Plein air painting and drawing competition. Artists cover travel expenses.'},
 'CAFE-18493':{type:'RFQ',amount:'$25,000 minimum per site',url:'https://denverpublicart.org/for-artists/open-call-for-muralists/'},
 'CAFE-18445':{type:'RFP',amount:'Up to $70,000'},
 'CAFE-18514':{url:'https://denverpublicart.org/for-artists/dpd6-station/'},
 'CAFE-18494':{type:'Art acquisition',amount:'Up to $5,000 per work',url:'https://denverpublicart.org/for-artists/hampden-library-call-for-existing-two-dimensional-artwork/'},
 'ZAPP-15408':{amount:'$45 jury fee',details:'Artist applications require five images, including a booth photo.'},
 'CAFE-18645':{amount:'$25 entry fee per work',details:'National call for 2D and 3D work. Up to two submissions.'}
}
const active=(x,now)=>x.cutoff?Date.parse(x.cutoff)>now:!x.closeDate||x.closeDate>=day(now)
const output='listings.json'
async function run(){
 const now=Date.now()
 const previous=fs.existsSync(output)?JSON.parse(fs.readFileSync(output)).calls:[]
 const direct=Promise.all(extra.filter(x=>active(x,now)).map(async({marker,...c})=>{
  try{
   const r=await fetch(c.url,{signal:AbortSignal.timeout(18000)})
   if(!r.ok)throw Error('HTTP '+r.status)
   const t=require('cheerio').load(await r.text()).text().replace(/\s+/g,' ')
   if(!marker.test(t))throw Error('Check source')
   return {...c,closeDate:c.cutoff?day(c.cutoff):'',verifiedOn:day(now)}
  }catch(e){console.warn(c.id,e.message);return previous.find(x=>x.id===c.id)}
 }))
 const [rows,local,special]=await Promise.all([search().catch(e=>{console.warn(e.message);return null}),scan(now),direct])
 const creative=rows?.map(x=>listing(x,now)).filter(Boolean)||[]
 const carry=previous.filter(x=>active(x,now)&&((!creative.length&&x.id.startsWith('cw27-'))||(x.id.startsWith('mun27-')&&local.stats.failed.includes(x.id.slice(6).split('_')[0]))))
 if(!creative.length&&!carry.some(x=>x.id.startsWith('cw27-')))throw Error('No statewide results')
 const dedup=new Map(),names=new Set()
 for(const item of [...special,...creative,...local.calls,...carry].filter(Boolean)){
   const c={...item,...edits[item.id.slice(5)]}
   const {id,title,provider,city,type,amount,url,cutoff,closeDate,verifiedOn,details}=c
   const key=title.toLowerCase().replace(/[^a-z0-9]/g,'')+'|'+city+'|'+closeDate
   if(!active(c,now)||dedup.has(url)||names.has(key)||!/^https:\/\//.test(url))continue
   names.add(key)
   dedup.set(url,{id,title,provider,city,type,amount,url,cutoff,closeDate,verifiedOn,details})
 }
 const calls=[...dedup.values()].sort((a,b)=>(a.closeDate||'9999').localeCompare(b.closeDate||'9999')||a.id.localeCompare(b.id))
 const stats={...local.stats,creative:creative.length,retained:carry.length}
 console.log(stats,calls.length,calls.filter(x=>/^RF[PQ]$/.test(x.type)).map(c=>c.title))
 if(!creative.length&&!local.ok.size)throw Error('Sources unavailable')
 fs.writeFileSync(output,JSON.stringify({asOf:new Date(now).toISOString(),stats,calls},null,2)+'\n')
}
run()

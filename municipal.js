const boards=require('./boards.json'),cheerio=require('cheerio')
const clean=s=>s.replace(/\s+/g,' ').trim()
const art=/\b(?:artists?|artwork[s]?|public arts?|murals?|muralists?|sculptures?|sculptors?|art installations?|art commissions?|art in public places|creative placemaking|graphic design|artistic|arts? festivals?|exhibition design|photography|videography|art conservation|art restoration)\b/i
const day=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Denver'}).format(t)
function deadline(s){
 const m=clean(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d\d) (AM|PM))?$/i)
 if(!m)return
 const [,mo,d,y,h,min,ap]=m,closeDate=[y,mo.padStart(2,'0'),d.padStart(2,'0')].join('-')
 if(!h)return {closeDate,cutoff:''}
 const hr=+h%12+(ap.toUpperCase()==='PM'?12:0)
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Denver',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 for(const offset of [6,7]){
 const t=Date.UTC(+y,+mo-1,+d,hr+offset,+min)
 if(day(t)===closeDate&&fmt.format(t)===String(hr).padStart(2,'0')+':'+min)return {closeDate,cutoff:new Date(t).toISOString()}
 }
}
function parse(host,s,now){
 const $=cheerio.load(s),city=boards[host],bn=!!$('form#solHomepageFrom').length
 const rows=$(bn?'.sol-table tr[data-index]':'.listItemsRow.bid')
 if(!rows.length&&!/there are no open (?:bid postings|contract postings|bids) at this time/i.test($.root().text()))throw Error('Unknown board')
 let calls=[]
 rows.each((_,el)=>{
 const row=$(el),a=row.find(bn?'.sol-title a':'.bidTitle a').first()
 const title=clean(a.text()),ref=a.attr('href')||''
 const bid=bn?ref.match(/^\/colorado\/solicitations\/open-bids\/[^/?]+\/(\d+)/i)?.[1]:ref.match(/bidID=(\d+)/i)?.[1]
 const info=clean(bn?row.find('.sol-num').text():row.find('.bidTitle').text())
 if(!art.test(title+' '+info)||/\b(cancelled|canceled|awarded|closed|artificial turf|state.of.the.art)\b/i.test(title))return
 if(!bid||!title)throw Error('Unknown notice')
 if(!bn&&clean(row.find('.bidStatus span').eq(-2).text())!=='Open')return
 const due=deadline(row.find(bn?'.sol-closing-date.open .date-value':'.bidStatus span:last').text())
 if(!due)throw Error('Unknown deadline')
 if(due.cutoff?Date.parse(due.cutoff)<=now:due.closeDate<=day(now))return
 const text=title+' '+info
 const type=/\bRFQ\b|request for qualifications/i.test(text)?'RFQ':/\bRFP\b|request for proposals?/i.test(text)?'RFP':'Artist opportunity'
 const url=bn?'https://www.bidnetdirect.com'+ref.split('?')[0]:'https://www.'+host+'/bids.aspx?bidID='+bid
 calls.push({id:'mun27-'+host+'_'+bid,title,city,provider:city+' procurement',url,type,amount:'See bid notice',openDate:'',...due,status:'Open',isPublic:true,isCommunityPost:false,verifiedOn:day(now),description:'Review the official solicitation for scope, budget, addenda and submission time.'+(bn?' BidNet registration may be required.':''),whoShouldApply:'Check eligibility and vendor requirements with the issuing agency.'})
 })
 return {calls,count:rows.length}
}
async function scan(now){
 const hosts=Object.keys(boards),ok=new Set(),failed=[],calls=[],end=Date.now()+105000
 const retried=new Set()
 let notices=0
 await Promise.all(Array.from({length:7},async()=>{
 while(hosts.length){
 const host=hosts.shift()
 try{
 if(Date.now()>end)throw Error('Time limit')
 // Elbert County publishes this alternate board at /340/Bid-Notices.
 const backup=host==='elbertcounty-co.gov'&&retried.has(host)
 const url=backup?'https://www.bidnetdirect.com/colorado/solicitations/open-bids?keywords=elbert+county&selectedContent=BUYER&target=g_139':host.includes('.')?'https://www.'+host+'/bids.aspx':'https://www.bidnetdirect.com/colorado/'+host
 const r=await fetch(url,{signal:AbortSignal.timeout(11500)})
 if(!r.ok)throw Error('HTTP '+r.status)
 const html=await r.text()
 if(backup&&!/keywords=elbert(?: |\+|%20)county/i.test(html))throw Error('County filter unavailable')
 const result=parse(host,html,now)
 if(backup)console.log('Elbert County purchasing portal',result.count)
 ok.add(host);notices+=result.count;calls.push(...result.calls)
 }catch(e){
   if(!retried.has(host)&&Date.now()<end-14000){
    retried.add(host)
    await new Promise(resolve=>setTimeout(resolve,2000))
    hosts.push(host)
   }else{failed.push(host);console.warn(host,e.message)}
 }
 }
 }))
 return {calls,ok,stats:{boards:ok.size,notices,matched:calls.length,failed}}
}
module.exports={scan,parse}

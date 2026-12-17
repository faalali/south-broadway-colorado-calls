const cheerio=require('cheerio')
const day=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Denver'}).format(new Date(d))
const plain=s=>cheerio.load(String(s||'')).text().replace(/\s+/g,' ').trim()
async function search(){
 const found=new Map()
 for(let page=1;page<=30;page++){
 const input={states:['COLORADO'],status:['OPEN'],pagination:{page,limit:100},sort:{field:'_SCORE',direction:'ASC'}}
 const res=await fetch('https://opportunities-api.wearecreativewest.org/graphql',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({variables:{input},query:'query GetSearchOpportunities($input: SearchOpportunitiesInput!) { searchOpportunities(input:$input){ total items { id name applyUrl budget city source state status type rollingDeadline invitationOnly applicationDeadline openDate providerName eligibilityLocation shortDescription description eligibilityDescription } } }'})})
 const j=await res.json()
 if(!res.ok||j.errors)throw Error('Search failed '+JSON.stringify(j.errors).slice(0,220))
 const {total,items}=j.data.searchOpportunities
 for(const x of items){
 if(x.state!=='COLORADO'||x.status!=='OPEN')throw Error('Unexpected filter result')
 found.set(x.source+'-'+x.id,x)
 }
 if(total>0&&found.size===total)return [...found.values()]
 if(!items.length||page*100>=total)break
 }
 throw Error('Incomplete Colorado search')
}
function listing(x,now){
 const cutoff=x.applicationDeadline||'',title=plain(x.name),provider=plain(x.providerName)
 if(!title||!provider||x.invitationOnly||!/^https:\/\//i.test(x.applyUrl)||!/^\d+$/.test(x.id)||!['ZAPP','CAFE'].includes(x.source))return
 if(cutoff?!(Date.parse(cutoff)>now):!x.rollingDeadline)return
 if(x.openDate&&Date.parse(x.openDate)>now)return
 const text=title+' '+plain(x.shortDescription)+' '+plain(x.description)
 const type=/\bRFQ\b|request for qualifications/i.test(text)?'RFQ':/\bRFP\b|request for proposals?/i.test(text)?'RFP':x.type==='COMMISSION'?'Public commission':x.type.replaceAll('_',' ').toLowerCase()
 return {id:'cw27-'+x.source+'-'+x.id,title,provider,city:plain(x.city)||'Colorado',type,
 amount:x.budget>0?'$'+Number(x.budget).toLocaleString('en-US'):'See listing',
 description:(plain(x.shortDescription)||plain(x.description)).slice(0,550),
 whoShouldApply:(plain(x.eligibilityDescription)||plain(x.eligibilityLocation)||'See listing').slice(0,400),
 url:'https://opportunities.wearecreativewest.org/opportunity/'+x.id+'/'+x.source,
 openDate:x.openDate?day(x.openDate):'',closeDate:cutoff?day(cutoff):'',cutoff,
 status:cutoff?'Open':'Rolling',isPublic:true,isCommunityPost:false,verifiedOn:day(now)}
}
module.exports={search,listing,day}

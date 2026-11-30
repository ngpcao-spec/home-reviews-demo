import { getEncoding } from 'npm:js-tiktoken@1.0.21'
import { prepareDirectAi } from '../supabase/functions/_shared/recommendation-ai.ts'
import { prepare, providerRequest, readSearch, results, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import type { SheetRow } from '../supabase/functions/_shared/restaurant-recommendation-engine-v1.ts'

const catalogue: Catalogue = JSON.parse(await Deno.readTextFile(Deno.args[0]))
const now = new Date('2026-11-30T03:30:00Z')
const origin = {latitude:12.244,longitude:109.193}
const tokenizer = getEncoding('o200k_base')
const allSheets = catalogue.restaurants.map(r=>r.sheet).filter((r):r is SheetRow=>Boolean(r))
const organization = allSheets[0]?.organization_id
if (!organization) throw Error('No Light source is available for the comparison')
const rows = allSheets.filter(r=>r.organization_id===organization)
const base = {organizationId:organization,language:'vi',rows,
  establishments:rows.map(row=>({id:row.establishment_id,name:'',organization_id:organization}))}
const tokens = (req: {instructions:string;input:string;text:unknown})=>tokenizer.encode(req.instructions).length
  + tokenizer.encode(req.input).length + tokenizer.encode(JSON.stringify(req.text)).length
const v11Reference = prepareDirectAi(base,{geography:'not_requested'},'Bún bò')
const cases = [
  {name:'Bún bò',wish:'Bún bò'}, {name:'Fruits de mer',wish:'Hải sản'},
  {name:'Famille',wish:'Bữa ăn gia đình'}, {name:'Professionnel',wish:'Repas professionnel au calme',locale:'fr'},
  {name:'Anniversaire',wish:'Tổ chức sinh nhật cho gia đình'}, {name:'Calme',wish:'Quán yên tĩnh, có máy lạnh'},
  {name:'Grand groupe',wish:'Quán nhậu phù hợp cho 8 người',party:8},
  {name:'Sans plat',wish:''}, {name:'Vue mer',wish:'Quán có view biển'},
  {name:'Climatisation obligatoire',wish:'Quán bắt buộc có máy lạnh'},
  {name:'Zone Nha Trang',wish:'',mode:'zone',zone:'Nha Trang'},
]
const report = cases.map(({name,...fields})=>{
  const search = readSearch({party:4,locale:'vi',mode:'gps',origin,moment:'lunch',...fields})
  const p = prepare(catalogue,search,now)
  const v11 = prepareDirectAi(base,search.mode==='gps'
    ? {origin,area:{kind:'radius',metres:5000},visit_at:p.visit.instant}
    : {geography:'not_requested',visit_at:p.visit.instant},search.wish)
  const response = results(p,null,'presel')
  const choices = [...response.main,...response.alternatives]
  return {name,v11_candidates:v11.proposals.length,v11_tokens:v11.proposals.length?tokens(v11.request):0,
    v12_candidates:p.candidates.length,main:response.main.length,alternatives:response.alternatives.length,
    documented:response.main.filter(item=>item.match==='documented').length,
    without_report:choices.filter(item=>!item.report).length,unknown_hours:choices.filter(item=>item.opening==='unknown').length,
    radius_km:p.radius,tokens:p.candidates.length?tokens(providerRequest(p)):0}
})
console.log(JSON.stringify({restaurants:catalogue.restaurants.length,reports:allSheets.length,legacyOrgReports:rows.length,
  legacyReference:{candidates:v11Reference.proposals.length,tokens:tokens(v11Reference.request)},report},null,2))

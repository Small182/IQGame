import {norm,initAI} from "./ai.js";
// Source-backed templates, no model-generated facts. One bounded WDQS request per scheduled run.
const entity=(key,category,property,difficulty,type,links,label,maxOffset)=>({key,category,property,difficulty,maxOffset,pattern:`?item wdt:P31 wd:${type}; wdt:${property} ?fact; wikibase:sitelinks ?links. FILTER(?links >= ${links}) FILTER NOT EXISTS { ?item wdt:${property} ?other. FILTER(?other != ?fact) }`,question:r=>label.replace("{item}",r.itemLabel.value),answer:r=>r.factLabel?.value});
const templates=[
 {key:"elements",category:"Наука",property:"P246",difficulty:2,maxOffset:120,pattern:`?item wdt:P31 wd:Q11344; wdt:P246 ?fact. FILTER NOT EXISTS { ?item wdt:P246 ?other. FILTER(?other != ?fact) }`,question:r=>"Який хімічний елемент має символ "+r.fact.value+"?",answer:r=>r.itemLabel.value},
 {key:"capitals",category:"Географія",property:"P36",difficulty:1,maxOffset:210,pattern:`?item wdt:P463 wd:Q1065; wdt:P36 ?fact. FILTER NOT EXISTS { ?item wdt:P36 ?other. FILTER(?other != ?fact) }`,question:r=>"Яка столиця країни «"+r.itemLabel.value+"»?",answer:r=>r.factLabel?.value},
 {key:"currencies",category:"Економіка",property:"P38",difficulty:1,maxOffset:210,pattern:`?item wdt:P463 wd:Q1065; wdt:P38 ?fact. FILTER NOT EXISTS { ?item wdt:P38 ?other. FILTER(?other != ?fact) }`,question:r=>"Яка офіційна валюта країни «"+r.itemLabel.value+"»?",answer:r=>r.factLabel?.value},
 entity("paintings","Мистецтво","P170",2,"Q3305213",15,"Хто створив картину «{item}»?",6000),
 entity("novels","Література","P50",1,"Q8261",12,"Хто написав роман «{item}»?",12000),
 entity("films","Кіно","P57",1,"Q11424",18,"Хто режисер фільму «{item}»?",20000),
 entity("operas","Музика","P86",2,"Q1344",10,"Хто написав музику до опери «{item}»?",4000),
 entity("cities","Географія","P17",0,"Q515",28,"У якій країні розташоване місто «{item}»?",10000),
 entity("mountains","Природа","P17",2,"Q8502",15,"У якій країні розташована гора «{item}»?",8000),
 entity("universities","Освіта","P131",2,"Q3918",24,"У якому адміністративному регіоні розташований університет «{item}»?",4000),
 entity("museums","Культура","P131",1,"Q33506",15,"Де розташований музей «{item}» (адміністративна одиниця)?",8000),
 entity("olympics","Спорт","P276",1,"Q159821",12,"Де відбулися «{item}»?",1000)
].filter(t=>!["universities","museums","olympics"].includes(t.key)); // avoid ambiguous administrative-location answers
const BATCH=30;
async function tables(db){
 await initAI(db);
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS wiki_progress(template TEXT PRIMARY KEY, next_offset INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0, last_status TEXT NOT NULL DEFAULT 'pending', updated_at TEXT)"),
 db.prepare("CREATE TABLE IF NOT EXISTS question_sources(draft_id TEXT PRIMARY KEY, source_url TEXT NOT NULL, property_id TEXT NOT NULL, retrieved_at TEXT NOT NULL)")
 ]);
}
function qid(value){return typeof value==="string"?value.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9][0-9]*)$/)?.[1]:null}
export function convertRows(rows,t){
 const valid=v=>typeof v==="string"&&v.trim().length>0&&v.length<=150&&!/^Q\d+$/.test(v)&&!v.includes("|")&&/[А-Яа-яІіЇїЄєҐґ]/.test(v);
 const result=[],seen=new Set();
 for(const r of rows){
  const id=qid(r.item?.value);if(!id||r.itemLabel?.["xml:lang"]!=="uk"||!valid(r.itemLabel?.value))continue;
  if(t.key==="elements"){if(!/^[A-Z][a-z]?$/.test(r.fact?.value||""))continue;}
  else if(!qid(r.fact?.value)||r.factLabel?.["xml:lang"]!=="uk")continue;
  const answer=t.answer(r);if(!valid(answer))continue;
  const question=t.question(r);if(question.length>300||seen.has(id))continue;seen.add(id);
  result.push({id:"wd-"+t.key+"-"+id,category:t.category,difficulty:t.difficulty,question,answers:answer,source_url:"https://www.wikidata.org/wiki/"+id,property:t.property});
 }
 return result;
}
export async function importWikidata(env){
 const db=env.DB;await tables(db);
 const now=new Date(),t=templates[Math.floor(now.getTime()/1800000)%templates.length];
 const progress=await db.prepare("SELECT next_offset FROM wiki_progress WHERE template=?").bind(t.key).first();
 const offset=progress?.next_offset||0,stamp=now.toISOString();
 const status=async(next,count,code)=>db.prepare("INSERT INTO wiki_progress(template,next_offset,imported,last_status,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(template) DO UPDATE SET next_offset=excluded.next_offset,imported=imported+excluded.imported,last_status=excluded.last_status,updated_at=excluded.updated_at").bind(t.key,next,count,code,stamp).run();
 const query=`PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
 SELECT ?item ?itemLabel ?fact ?factLabel WHERE { { SELECT DISTINCT ?item ?fact WHERE { ${t.pattern} } ORDER BY ?item ?fact LIMIT ${BATCH} OFFSET ${offset} } ?item rdfs:label ?itemLabel. FILTER(LANG(?itemLabel)="uk") OPTIONAL { ?fact rdfs:label ?factLabel. FILTER(LANG(?factLabel)="uk") } } ORDER BY ?item ?fact`;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const r=await fetch("https://query.wikidata.org/sparql?query="+encodeURIComponent(query)+"&format=json",{headers:{Accept:"application/sparql-results+json","User-Agent":"IQGame/0.2 (https://github.com/Small182/IQGame) Wikidata trivia importer"},signal:controller.signal});
  if(!r.ok){await status(offset,0,"http_"+r.status);return 0;}
  const data=await r.json(),rows=data.results?.bindings;
  if(!Array.isArray(rows)){await status(offset,0,"invalid_response");return 0;}
  const base=(await db.prepare("SELECT question FROM questions WHERE category=?").bind(t.category).all()).results;
  const seen=new Set(base.map(x=>norm(x.question)));
  const records=convertRows(rows,t).filter(x=>{const n=norm(x.question);if(seen.has(n))return false;seen.add(n);return true;});
  let changes=0;
  if(records.length){
   const payload=JSON.stringify(records);
   const done=await db.batch([
    db.prepare("INSERT OR IGNORE INTO ai_drafts(id,category,difficulty,question,answers,wrong,created_at,approved) SELECT json_extract(value,'$.id'),json_extract(value,'$.category'),json_extract(value,'$.difficulty'),json_extract(value,'$.question'),json_extract(value,'$.answers'),'[]',?,1 FROM json_each(?)").bind(stamp,payload),
    db.prepare("INSERT OR IGNORE INTO question_sources(draft_id,source_url,property_id,retrieved_at) SELECT d.id,json_extract(j.value,'$.source_url'),json_extract(j.value,'$.property'),? FROM json_each(?) j JOIN ai_drafts d ON d.id=json_extract(j.value,'$.id')").bind(stamp,payload)
   ]);
   changes=done[0].meta?.changes||0;
  }
  // Ukrainian labels may be absent; always advance the bounded page. Periodically cycle over the data.
  await status(offset>=t.maxOffset?0:offset+BATCH,changes,"ok");
  return changes;
 }catch(e){console.error("Wikidata import failed",String(e));await status(offset,0,"error");return 0;}finally{clearTimeout(timer);}
}
export async function wikiStatus(env){
 await tables(env.DB);
 const [p,n]=await Promise.all([env.DB.prepare("SELECT template,next_offset,imported,last_status,updated_at FROM wiki_progress ORDER BY template").all(),env.DB.prepare("SELECT COUNT(*) AS count FROM question_sources s JOIN ai_drafts d ON d.id=s.draft_id WHERE d.approved=1").first()]);
 return {source:"Wikidata",enabled:true,approved:n?.count||0,templates:p.results};
}

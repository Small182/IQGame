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
 entity("sculptures","Мистецтво","P170",1,"Q860861",16,"Хто створив скульптуру «{item}»?",5000),
 entity("plays","Література","P50",2,"Q25379",15,"Хто написав п'єсу «{item}»?",6000),
 entity("albums","Музика","P175",1,"Q482994",20,"Хто є виконавцем альбому «{item}»?",15000),
 entity("symphonies","Музика","P86",2,"Q9730",15,"Хто написав симфонію «{item}»?",5000),
 entity("bridges","Архітектура","P17",1,"Q12280",18,"У якій країні розташований міст «{item}»?",7000),
 entity("castles","Історія","P17",1,"Q23413",18,"У якій країні розташований замок «{item}»?",7000),
 entity("monuments","Культура","P17",1,"Q4989906",18,"У якій країні розташований пам'ятник «{item}»?",7000),
 entity("museums_country","Культура","P17",0,"Q33506",22,"У якій країні розташований музей «{item}»?",7000),
 entity("towers","Архітектура","P17",2,"Q12518",18,"У якій країні розташована вежа «{item}»?",7000),
 entity("universities_country","Освіта","P17",1,"Q3918",28,"У якій країні розташований університет «{item}»?",6000),
 entity("stadiums","Спорт","P17",1,"Q483110",22,"У якій країні розташований стадіон «{item}»?",8000)
];
const BOOTSTRAP_TARGET=4950, BATCH=20, FAST_BATCH=30;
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
 const now=new Date(),stamp=now.toISOString();
 const totals=await db.prepare("SELECT (SELECT COUNT(*) FROM questions WHERE active=1)+(SELECT COUNT(*) FROM ai_drafts WHERE approved=1) AS n").first();
 const fast=totals.n<BOOTSTRAP_TARGET;
 const batch=fast?Math.min(FAST_BATCH,BOOTSTRAP_TARGET-totals.n):BATCH;
 const prior=(await db.prepare("SELECT template,next_offset,imported,last_status,updated_at FROM wiki_progress").all()).results;
 const lookup=new Map(prior.map(x=>[x.template,x]));
 const counts=(await db.prepare("SELECT category,difficulty,COUNT(*) AS n FROM (SELECT category,difficulty FROM questions WHERE active=1 AND is_final=0 UNION ALL SELECT category,difficulty FROM ai_drafts WHERE approved=1) GROUP BY category,difficulty").all()).results;
 const bySlot=new Map(counts.map(x=>[x.category+":"+x.difficulty,x.n]));
 const eligible=templates.filter(x=>{const p=lookup.get(x.key);if(!p?.updated_at)return true;const delay=p.last_status==="http_429"?120:p.last_status==="timeout"?60:fast?30:120;return now-Date.parse(p.updated_at)>=delay*60000;});
 if(!eligible.length)return {status:"cooldown",added:0};
 const t=eligible.sort((a,b)=>{const pa=lookup.get(a.key),pb=lookup.get(b.key);const exhausted=x=>x?.last_status==="exhausted"?100000:x?.last_status==="timeout"||x?.last_status==="http_429"?1000:0;return (exhausted(pa)+(bySlot.get(a.category+":"+a.difficulty)||0))-(exhausted(pb)+(bySlot.get(b.category+":"+b.difficulty)||0))||(pa?.updated_at||"").localeCompare(pb?.updated_at||"");})[0];
 const progress=lookup.get(t.key),offset=progress?.next_offset||0;
 const status=async(next,count,code)=>db.prepare("INSERT INTO wiki_progress(template,next_offset,imported,last_status,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(template) DO UPDATE SET next_offset=excluded.next_offset,imported=imported+excluded.imported,last_status=excluded.last_status,updated_at=excluded.updated_at").bind(t.key,next,count,code,stamp).run();
 // Bound the candidate scan before the expensive uniqueness and Ukrainian-label filters.
 // The outer check still excludes entities with multiple different answers.
 const multiFactFilter="FILTER NOT EXISTS { ?item wdt:"+t.property+" ?other. FILTER(?other != ?fact) }";
 const candidatePattern=t.pattern.replace(multiFactFilter,"");
 const query=`PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
 SELECT ?item ?itemLabel ?fact ?factLabel WHERE { { SELECT ?item ?fact WHERE { ${candidatePattern} } LIMIT ${batch} OFFSET ${offset} } ${multiFactFilter} ?item rdfs:label ?itemLabel. FILTER(LANG(?itemLabel)="uk") OPTIONAL { ?fact rdfs:label ?factLabel. FILTER(LANG(?factLabel)="uk") } } ORDER BY ?item ?fact`;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const r=await fetch("https://query.wikidata.org/sparql?query="+encodeURIComponent(query)+"&format=json",{headers:{Accept:"application/sparql-results+json","User-Agent":"IQGame/0.2 (https://github.com/Small182/IQGame) Wikidata trivia importer"},signal:controller.signal});
  if(!r.ok){await status(offset,0,"http_"+r.status);return {status:"http_"+r.status,added:0,template:t.key};}
  const data=await r.json(),rows=data.results?.bindings;
  if(!Array.isArray(rows)){await status(offset,0,"invalid_response");return {status:"invalid_response",added:0,template:t.key};}
  const [base,existing]=await Promise.all([db.prepare("SELECT question FROM questions WHERE category=?").bind(t.category).all(),db.prepare("SELECT question FROM ai_drafts WHERE category=?").bind(t.category).all()]);
  const seen=new Set([...base.results,...existing.results].map(x=>norm(x.question)));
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
  await status(offset+batch>t.maxOffset?0:offset+batch,changes,offset+batch>t.maxOffset?"exhausted":!rows.length?"no_uk_labels":!records.length?"filtered_or_duplicate":!changes?"already_imported":"ok");
  return {status:changes?"ok":rows.length?"filtered_or_duplicate":"no_uk_labels",added:changes,template:t.key,received:rows.length};
 }catch(e){console.error("Wikidata import failed",String(e));await status(offset,0,e?.name==="AbortError"?"timeout":"error");return {status:e?.name==="AbortError"?"timeout":"error",added:0,template:t.key};}finally{clearTimeout(timer);}
}
export async function wikiStatus(env){
 await tables(env.DB);
 const [p,n]=await Promise.all([env.DB.prepare("SELECT template,next_offset,imported,last_status,updated_at FROM wiki_progress ORDER BY template").all(),env.DB.prepare("SELECT COUNT(*) AS count FROM question_sources s JOIN ai_drafts d ON d.id=s.draft_id WHERE d.approved=1").first()]);
 return {source:"Wikidata",enabled:true,initialTarget:BOOTSTRAP_TARGET,bootstrapBatch:FAST_BATCH,approved:n?.count||0,templates:p.results};
}

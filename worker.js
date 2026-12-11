const json=(data,status=200,cache="no-store")=>Response.json(data,{status,headers:{"Cache-Control":cache,"X-Content-Type-Options":"nosniff"}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  if(!["/api/health","/api/questions"].includes(url.pathname)) return json({error:"not_found"},404);
  if(request.method!=="GET")return json({error:"method_not_allowed"},405);
  if(!env.DB || typeof env.DB.prepare!=="function")return json({error:"database_binding_missing"},503);
  try{
   if(url.pathname==="/api/health"){
    const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM questions WHERE active=1").first();
    return json({status:count.count>0?"ok":"empty",version:"0.1.1",questions:count.count},count.count>0?200:503);
   }
   const {results}=await env.DB.prepare("SELECT category, position, question, answers, is_final FROM questions WHERE active=1 ORDER BY is_final, category, position, id LIMIT 2000").all();
   const grouped=new Map(),finals=[];
   for(const row of results){
    if(row.is_final){finals.push([row.category,row.question,row.answers]);continue;}
    if(!grouped.has(row.category)) grouped.set(row.category,new Map());
    const slots=grouped.get(row.category);
    if(row.position>=0&&row.position<15&&!slots.has(row.position))slots.set(row.position,[row.question,row.answers]);
   }
   const raw=Object.fromEntries([...grouped].filter(([,slots])=>slots.size===15).map(([cat,slots])=>[cat,Array.from({length:15},(_,i)=>slots.get(i))]));
   if(Object.keys(raw).length<10||!finals.length)return json({error:"bank_not_ready"},503);
   return json({version:1,raw,finals},200,"public, max-age=300");
  }catch(err){const message=String(err);console.error("IQGame database unavailable",message);if(/no such table:\s*(?:main\.)?questions/i.test(message))return json({error:"database_schema_missing"},503);return json({error:"database_unavailable"},503);}
 }
};

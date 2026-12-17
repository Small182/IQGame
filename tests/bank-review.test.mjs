import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {reviewDrafts,initAI,aiStatus,generateDrafts} from '../ai.js';
import {importWikidata} from '../wikidata.js';
class D1 {
 constructor(){this.sql=new DatabaseSync(':memory:');}
 prepare(sql){const db=this.sql;return make([]);function make(params){return {bind:(...p)=>make(p),first:async()=>db.prepare(sql).get(...params),all:async()=>({results:db.prepare(sql).all(...params)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...params).changes)}})}}}
 async batch(stmts){this.sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());this.sql.exec('COMMIT');return r}catch(e){this.sql.exec('ROLLBACK');throw e}}
}
const db=new D1();await initAI(db);
db.sql.exec("CREATE TABLE questions(category TEXT,difficulty INTEGER,question TEXT,answers TEXT,active INTEGER,is_final INTEGER)");
const time=new Date().toISOString(),day=time.slice(0,10);
let workersCalls=0,groqCalls=0,geminiCalls=0,workerAnswer='{"accepted":[0]}';
const env={DB:db,GROQ_API_KEY:'test',GEMINI_API_KEY:'test',AI:{run:async()=>{workersCalls++;return {response:workerAnswer}}}};
globalThis.fetch=async url=>{
 if(url.includes('groq')){groqCalls++;return Response.json({choices:[{message:{content:'{"accepted":[0]}'}}]})}
 if(url.includes('googleapis')){geminiCalls++;return Response.json({candidates:[{content:{parts:[{text:'{"accepted":[0]}'}]}}]})}
 throw Error('unexpected URL');
};
await aiStatus(env);
db.sql.prepare("INSERT INTO ai_provider_usage(day,provider,calls,successes,last_status) VALUES(?,?,?,?,?)").run(day,'gemini',12,12,'ok');
function draft(id,generator){db.sql.prepare("INSERT INTO ai_drafts VALUES(?,?,?,?,?,?,?,0)").run(id,'Наука',0,'Питання '+id,'Так','["Ні","А","Б"]',time);db.sql.prepare("INSERT INTO ai_review_queue(draft_id,generator,next_at) VALUES(?,?,?)").run(id,generator,time)}
draft('one','groq');
let r=await reviewDrafts(env);assert.equal(r.status,'ok');assert.equal(r.verifier,'workers');assert.equal(r.approved,1);assert.equal(geminiCalls,0);assert.equal(groqCalls,0);
draft('bad','groq');workerAnswer='{"accepted":[99]}';
r=await reviewDrafts(env); assert.equal(r.status,'retry');assert.deepEqual(r.tried,['gemini','workers']);assert.equal(db.sql.prepare("SELECT approved FROM ai_drafts WHERE id='bad'").get().approved,0);
draft('two','gemini');r=await reviewDrafts(env);assert.equal(r.verifier,'groq');assert.equal(r.approved,1);assert.equal(groqCalls,1);
draft('legacy','legacy');r=await reviewDrafts(env);assert.equal(r.status,'legacy_first_review');assert.equal(db.sql.prepare("SELECT generator FROM ai_review_queue WHERE draft_id='legacy'").get().generator,'groq');
workerAnswer='{"accepted":[0]}';r=await reviewDrafts(env);assert.equal(r.verifier,'workers');assert.equal(r.approved,1);
for(let i=0;i<100;i++)draft('pending-'+i,'groq');
assert.equal(await generateDrafts(env),0);
let querySeen=false;
globalThis.fetch=async url=>{
 const q=new URL(url).searchParams.get('query');
 assert(q.includes('LIMIT 30 OFFSET 0 } FILTER NOT EXISTS'));assert(!q.includes('ORDER BY ?item ?fact LIMIT'));
 querySeen=true;
 return Response.json({results:{bindings:[]}});
};
r=await importWikidata(env);assert.equal(r.status,'no_uk_labels');assert(querySeen);
console.log('PASS: independent verification fallback when Gemini quota exhausted, invalid response retained, legacy gets two providers, backlog gate, bounded wiki query');

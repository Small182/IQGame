import {starter} from "./starter.js";
import {initAI,norm} from "./ai.js";
export const TARGET=100000;
const profilePattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const validProfile=x=>typeof x==="string"&&profilePattern.test(x);
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
export async function initBank(db){
 await initAI(db);
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS player_questions(profile TEXT NOT NULL, fingerprint TEXT NOT NULL, question_id TEXT NOT NULL, match_id TEXT NOT NULL, reserved_at TEXT NOT NULL, PRIMARY KEY(profile,fingerprint))"),
 db.prepare("CREATE INDEX IF NOT EXISTS player_questions_id ON player_questions(profile,question_id)"),
 db.prepare("CREATE INDEX IF NOT EXISTS bank_base_category ON questions(active,is_final,category,difficulty,id)"),
 db.prepare("CREATE INDEX IF NOT EXISTS bank_draft_category ON ai_drafts(approved,category,difficulty,id)"),
 db.prepare("CREATE VIEW IF NOT EXISTS quiz_pool AS SELECT id,category,difficulty,question,answers,'[]' AS wrong,is_final FROM questions WHERE active=1 UNION ALL SELECT 'ai-'||id,category,difficulty,question,answers,wrong,0 AS is_final FROM ai_drafts WHERE approved=1")
 ]);
 await db.prepare("CREATE TABLE IF NOT EXISTS bank_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)").run();
 const done=await db.prepare("SELECT value FROM bank_meta WHERE key='starter-v3'").first();
 if(!done){
  const chunks=[];
  for(let i=0;i<starter.length;i+=75){
   chunks.push(db.prepare("INSERT OR IGNORE INTO questions(id,category,position,difficulty,question,answers,is_final,active) SELECT json_extract(value,'$.id'),json_extract(value,'$.category'),json_extract(value,'$.position'),json_extract(value,'$.difficulty'),json_extract(value,'$.question'),json_extract(value,'$.answers'),0,1 FROM json_each(?)").bind(JSON.stringify(starter.slice(i,i+75))));
  }
  await db.batch([...chunks,db.prepare("INSERT OR IGNORE INTO bank_meta(key,value) VALUES('starter-v3','300')")]);
 }

}
const notSeen="NOT EXISTS (SELECT 1 FROM player_questions h WHERE h.profile IN (SELECT value FROM json_each(?)) AND h.question_id=p.id)";
async function knownFingerprints(db,profiles,rows){
 const keys=[...new Set(rows.map(q=>norm(q.question)))];
 if(!keys.length)return new Set();
 const r=await db.prepare("SELECT DISTINCT fingerprint FROM player_questions WHERE profile IN (SELECT value FROM json_each(?)) AND fingerprint IN (SELECT value FROM json_each(?))").bind(JSON.stringify(profiles),JSON.stringify(keys)).all();
 return new Set(r.results.map(x=>x.fingerprint));
}
export async function reservePack(env,{profiles,rounds=1,difficulty="medium"}){
 const db=env.DB;
 profiles=[...new Set(profiles||[])];
 if(!profiles.length||profiles.length>4||!profiles.every(validProfile))throw Error("invalid_profiles");
 rounds=rounds===2?2:1;if(!["easy","medium","hard","mixed"].includes(difficulty))throw Error("invalid_difficulty");
 await initBank(db);
 const cats=shuffle((await db.prepare("SELECT DISTINCT category FROM quiz_pool WHERE is_final=0").all()).results.map(x=>x.category));
 const level=["easy","medium","hard"].indexOf(difficulty);
 // One query per category/level, batched to keep round trips small. Bound candidate count independent of bank size.
 const levels=level<0?[0,1,2]:[level];
 const stmts=cats.slice(0,24).map(cat=>db.prepare(levels.map(()=> "SELECT * FROM (SELECT p.* FROM quiz_pool p WHERE p.is_final=0 AND p.category=? AND p.difficulty=? AND "+notSeen+" ORDER BY p.id LIMIT 24)").join(" UNION ALL ")).bind(...levels.flatMap(d=>[cat,d,JSON.stringify(profiles)])));
 if(!stmts.length)throw Error("bank_not_ready");
 const results=await db.batch(stmts),all=results.flatMap(x=>x.results);
 const seen=await knownFingerprints(db,profiles,all),groups=[],used=new Set(seen);
 for(const cat of cats){
  const tiles=[],local=new Set();
  for(const d of level<0?[0,0,1,2,2]:[level,level,level,level,level]){
   const q=shuffle(all.filter(q=>q.category===cat&&q.difficulty===d)).find(q=>!used.has(norm(q.question))&&!local.has(norm(q.question)));
   if(q){tiles.push(q);local.add(norm(q.question));}
  }
  if(tiles.length===5){groups.push({category:cat,tiles});for(const k of local)used.add(k);}
  if(groups.length===rounds*5)break;
 }
 if(groups.length!==rounds*5)throw Error("bank_not_ready");
 // Prefer dedicated finals; then any unseen unused general question (including approved imports).
 let finals=(await db.prepare("SELECT p.* FROM quiz_pool p WHERE p.is_final=1 AND "+notSeen+" ORDER BY p.id LIMIT 32").bind(JSON.stringify(profiles)).all()).results;
 let finalSeen=await knownFingerprints(db,profiles,finals);
 let final=shuffle(finals).find(q=>!used.has(norm(q.question))&&!finalSeen.has(norm(q.question)));
 if(!final)final=shuffle(all).find(q=>!used.has(norm(q.question)));
 if(!final)throw Error("bank_not_ready");
 const questions=[...groups.flatMap(g=>g.tiles),final].map(q=>({id:q.id,fingerprint:norm(q.question)}));
 const matchId=crypto.randomUUID(),stamp=new Date().toISOString();
 // Single SQLite statement: either all profile/question pairs are reserved or none.
 // Concurrent starts cannot both claim the same question for the same profile.
 let result;
 try{result=await db.prepare(`INSERT INTO player_questions(profile,fingerprint,question_id,match_id,reserved_at)
 SELECT p.value,json_extract(q.value,'$.fingerprint'),json_extract(q.value,'$.id'),?,?
 FROM json_each(?) p CROSS JOIN json_each(?) q RETURNING question_id`).bind(matchId,stamp,JSON.stringify(profiles),JSON.stringify(questions)).all();}
 catch(e){if(/unique|constraint/i.test(String(e)))throw Error("bank_busy");throw e;}
 if(result.results.length!==profiles.length*questions.length)throw Error("bank_busy");
 return {groups,final,matchId};
}
export async function bankStatus(env){
 const db=env.DB;await initBank(db);
 const [total,byCategory,reserved]=await Promise.all([
 db.prepare("SELECT COUNT(*) AS count FROM quiz_pool").first(),
 db.prepare("SELECT category,difficulty,COUNT(*) AS count FROM quiz_pool WHERE is_final=0 GROUP BY category,difficulty ORDER BY category,difficulty").all(),
 db.prepare("SELECT COUNT(*) AS count FROM player_questions").first()
 ]);
 return {target:TARGET,initialTarget:4950,available:total.count,remainingToInitialTarget:Math.max(0,4950-total.count),initialTargetReached:total.count>=4950,profileQuestionReservations:reserved.count,categories:byCategory.results,policy:"per_player_no_repeat"};
}

import {judge,exact,initAI} from "./ai.js";
const pick=a=>a[Math.floor(Math.random()*a.length)];
const shuffle=a=>[...a].map(x=>[Math.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
const json=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
const odds={easy:.35,medium:.6,hard:.83},H=3600000;
export class GameRoom {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.s=null;this.queue=Promise.resolve();ctx.blockConcurrencyWhile(async()=>{this.s=await ctx.storage.get("room")||null;});}
 serial(fn){let p=this.queue.then(fn,fn);this.queue=p.catch(()=>{});return p;}
 fetch(req){return this.serial(()=>this.handle(req));}
 player(id){return this.s?.players.find(p=>p.id===id);}
 send(ws,x){try{ws.send(JSON.stringify(x))}catch{}}
 async handle(req){
 let path=new URL(req.url).pathname;
 if(path.endsWith("/socket")){
  if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"websocket_required"},426);
  if(!this.s)return json({error:"room_not_found"},404);
  if(this.ctx.getWebSockets().length>=12)return json({error:"too_many_connections"},429);
  let pair=new WebSocketPair(),[client,server]=Object.values(pair);this.ctx.acceptWebSocket(server);server.serializeAttachment({id:null});return new Response(null,{status:101,webSocket:client});
 }
 if(req.method!=="POST")return json({error:"method_not_allowed"},405);
 let b;try{let t=await req.text();if(t.length>1000)return json({error:"too_large"},413);b=JSON.parse(t)}catch{return json({error:"bad_json"},400)}
 let name=typeof b?.name==="string"?b.name.trim().slice(0,28):"";
 if(!name)return json({error:"name_required"},400);
 if(path.endsWith("/create")){
  if(this.s)return json({error:"room_exists"},409);
  this.s={code:path.split("/")[3],host:null,players:[],phase:"lobby",rev:0,deadline:Date.now()+6*H,history:[],message:"Запросіть друзів за кодом кімнати."};
 }else if(!path.endsWith("/join"))return json({error:"not_found"},404);
 if(!this.s)return json({error:"room_not_found"},404);
 if(this.s.phase!=="lobby")return json({error:"game_started"},409);
 if(this.s.players.length>=4)return json({error:"room_full"},409);
 let id=crypto.randomUUID(),token=crypto.randomUUID()+crypto.randomUUID();
 this.s.players.push({id,token,name,type:"human",score:0});this.s.host||=id;await this.commit();return json({code:this.s.code,token,id});
 }
 snapshot(id){
 let s=this.s,p=this.player(id);if(!s||!p)return null;
 let q=s.q,f=s.final;
 return {code:s.code,rev:s.rev,me:id,host:s.host===id,phase:s.phase,message:s.message,deadline:s.deadline,serverNow:Date.now(),round:(s.round||0)+1,rounds:s.rounds||1,chooser:s.chooser,active:s.active,blocked:s.blocked||[],players:s.players.map(x=>({id:x.id,name:x.name,type:x.type,score:x.score,host:x.id===s.host})),board:(s.board||[]).map(c=>({category:c.category,tiles:c.tiles.map(x=>({id:x.id,value:x.value,used:!!x.used}))})),question:q?{id:q.id,text:q.question,category:q.category,value:q.value,answer:["review","reveal"].includes(s.phase)?q.answers.split("|")[0]:undefined}:null,feedback:s.feedback||null,final:f&&["finalwager","finalanswer","finalreview","finished"].includes(s.phase)?{category:f.category,text:s.phase==="finalwager"?undefined:f.question,answer:["finalreview","finished"].includes(s.phase)?f.answers.split("|")[0]:undefined}:null,submitted:s.phase==="finalwager"?Object.hasOwn(s.wagers||{},id):Object.hasOwn(s.finalAnswers||{},id),finalResults:["finalreview","finished"].includes(s.phase)?s.players.map(x=>({id:x.id,name:x.name,wager:s.wagers?.[x.id]||0,answer:s.finalAnswers?.[x.id]?.answer||"",verdict:s.finalAnswers?.[x.id]?.verdict||"wrong"})):undefined,historyReset:!!s.historyReset};
 }
 async commit(){
 let s=this.s;if(!s)return;s.rev++;await this.ctx.storage.put("room",s);await this.ctx.storage.setAlarm(Math.max(Date.now()+20,Math.min(s.deadline,s.botAt||Infinity)));
 for(let ws of this.ctx.getWebSockets()){let id=ws.deserializeAttachment()?.id;if(id&&this.player(id))this.send(ws,{type:"state",state:this.snapshot(id)});}
 }
 webSocketMessage(ws,message){return this.serial(async()=>{
 try{
 if(typeof message!=="string"||message.length>2000)return;
 let b=JSON.parse(message);if(!this.s){this.send(ws,{type:"error",error:"room_not_found"});return;}
 let id=ws.deserializeAttachment()?.id;
 if(!id){if(b.type!=="auth"||typeof b.token!=="string")return;let p=this.s.players.find(x=>x.token===b.token);if(!p){this.send(ws,{type:"error",error:"invalid_token"});ws.close(1008,"Invalid token");return;}ws.serializeAttachment({id:p.id});this.send(ws,{type:"state",state:this.snapshot(p.id)});return;}
 if(!this.player(id))return;
 if(b.type==="sync"){this.send(ws,{type:"state",state:this.snapshot(id)});return;}
 if(this.s.deadline<=Date.now()||(this.s.botAt&&this.s.botAt<=Date.now())){await this.advance();if(!this.s)return;}
 if(b.phase!==this.s.phase||(!["wager","final"].includes(b.type)&&b.rev!==this.s.rev)){this.send(ws,{type:"state",state:this.snapshot(id)});return;}
 await this.action(id,b);
 }catch(e){console.error("Room",String(e));this.send(ws,{type:"error",error:"action_failed"});}
 });}
 webSocketClose(ws){try{ws.close(1000,"Closed")}catch{}}
 webSocketError(ws){try{ws.close(1011,"Error")}catch{}}
 alarm(){return this.serial(()=>this.advance());}
 phase(p,ms,msg){let s=this.s;s.phase=p;s.deadline=Date.now()+ms;s.botAt=null;s.message=msg;}
 async start(b){
 let s=this.s,humans=s.players.filter(p=>p.type==="human"),bots=Math.max(0,Math.min(4-humans.length,Math.floor(Number(b.bots)||0)));
 if(humans.length+bots<2)throw Error("At least two players");
 let rounds=b.rounds===2?2:1,difficulty=["easy","medium","hard","mixed"].includes(b.difficulty)?b.difficulty:"medium",botLevel=Object.hasOwn(odds,b.botLevel)?b.botLevel:"medium";
 await initAI(this.env.DB);
 let base=await this.env.DB.prepare("SELECT id,category,difficulty,question,answers,is_final FROM questions WHERE active=1").all();
 let drafts=await this.env.DB.prepare("SELECT id,category,difficulty,question,answers,wrong,0 AS is_final FROM ai_drafts WHERE approved=1 LIMIT 5000").all();
 let all=[...base.results,...drafts.results.map(x=>({...x,id:"ai-"+x.id}))];
 function plan(exclude){
 let pool=all.filter(q=>!exclude.has(q.id)),groups=[];
 for(let cat of shuffle([...new Set(pool.filter(q=>!q.is_final).map(q=>q.category))])){
 let qs=pool.filter(q=>!q.is_final&&q.category===cat),chosen=[];
 if(difficulty==="mixed"){for(let d of [0,0,1,2,2]){let x=pick(qs.filter(q=>q.difficulty===d&&!chosen.some(y=>y.id===q.id)));if(x)chosen.push(x);}}
 else chosen=shuffle(qs.filter(q=>q.difficulty===["easy","medium","hard"].indexOf(difficulty))).slice(0,5);
 if(chosen.length===5)groups.push({category:cat,tiles:chosen});
 }
 let final=pick(pool.filter(q=>q.is_final));return groups.length>=rounds*5&&final?{groups:groups.slice(0,rounds*5),final}:null;
 }
 let pack=plan(new Set(s.history)),reset=!pack;if(!pack)pack=plan(new Set());if(!pack)throw Error("Not enough questions");
 if(reset)s.history=[];s.historyReset=reset;s.players=humans.map(p=>({...p,score:0}));for(let i=0;i<bots;i++)s.players.push({id:"bot-"+i,name:["Професор","Софія","Нейрон"][i],type:"bot",score:0});
 Object.assign(s,{rounds,difficulty,botLevel,plan:pack.groups,final:pack.final,round:0,chooser:s.host,active:null,q:null,feedback:null,wagers:{},finalAnswers:{},blocked:[]});this.board();
 }
 board(){let s=this.s;s.board=s.plan.slice(s.round*5,s.round*5+5).map(c=>({category:c.category,tiles:c.tiles.map((q,i)=>({...q,value:(i+1)*100*(s.round+1),used:false}))}));this.boardTurn();}
 boardTurn(){let s=this.s;s.q=null;s.active=null;s.feedback=null;s.blocked=[];this.phase("board",30000,(this.player(s.chooser)?.name||"Гравець")+", обирайте тему.");if(this.player(s.chooser)?.type==="bot")s.botAt=Date.now()+1000;}
 remember(id){let s=this.s;if(!s.history.includes(id))s.history.push(id);if(s.history.length>5000)s.history=s.history.slice(-5000);}
 open(id){let s=this.s,q=s.board.flatMap(c=>c.tiles).find(x=>x.id===id&&!x.used);if(!q)return false;q.used=true;s.q=q;this.remember(q.id);s.blocked=[];this.buzzPhase();return true;}
 buzzPhase(){let s=this.s;s.active=null;s.feedback=null;this.phase("buzz",12000,"Хто знає відповідь?");let candidates=s.players.filter(p=>p.type==="bot"&&!s.blocked.includes(p.id)).map(p=>({id:p.id,know:Math.random()<odds[s.botLevel],delay:({easy:5,medium:3,hard:1.5}[s.botLevel]+Math.random()*3)*1000})).filter(x=>x.know||Math.random()<.28).sort((a,b)=>a.delay-b.delay);if(candidates.length){s.botId=candidates[0].id;s.botKnow=candidates[0].know;s.botAt=Date.now()+candidates[0].delay;}}
 buzz(id){let s=this.s;if(!this.player(id)||s.blocked.includes(id))return false;s.active=id;this.phase("answer",20000,this.player(id).name+", вам слово!");if(this.player(id).type==="bot")s.botAt=Date.now()+1500;return true;}
 wrongBot(){let q=this.s.q;try{let wrong=JSON.parse(q.wrong);if(Array.isArray(wrong)&&wrong.length)return pick(wrong)}catch{}return pick(this.s.plan.flatMap(c=>c.tiles).filter(x=>x.category===q.category&&x.id!==q.id).map(x=>x.answers.split("|")[0]).filter(x=>!exact(q,x)))||"Не впевнений";}
 feedback(correct,answer,close=false){let s=this.s,p=this.player(s.active);p.score+=correct?s.q.value:-s.q.value;s.blocked.push(p.id);if(correct)s.chooser=p.id;s.feedback={id:p.id,correct,answer,delta:correct?s.q.value:-s.q.value,close};this.phase("feedback",2400,correct?"Абсолютно правильно!":"На жаль, неправильна відповідь.");}
 reveal(){this.s.active=null;this.phase("reveal",3500,"Правильна відповідь.");}
 next(){let s=this.s;if(s.board.flatMap(c=>c.tiles).some(x=>!x.used)){this.boardTurn();return;}s.round++;if(s.round<s.rounds){this.board();return;}s.round=s.rounds-1;this.remember(s.final.id);s.q=null;s.active=null;s.feedback=null;s.wagers={};s.finalAnswers={};for(let p of s.players.filter(p=>p.type==="bot"))s.wagers[p.id]=Math.floor(Math.max(0,p.score)*(.3+Math.random()*.6));this.phase("finalwager",25000,"Фінал! Зробіть ставки.");}
 finalAnswerPhase(){let s=this.s;for(let p of s.players){if(!Object.hasOwn(s.wagers,p.id))s.wagers[p.id]=0;if(p.type==="bot"){let correct=Math.random()<odds[s.botLevel];s.finalAnswers[p.id]={answer:correct?s.final.answers.split("|")[0]:"Не впевнений",verdict:correct?"correct":"wrong"};}}this.phase("finalanswer",30000,"Фінальне запитання. Відповідайте таємно.");}
 finalReview(){let s=this.s;for(let p of s.players)if(!Object.hasOwn(s.finalAnswers,p.id))s.finalAnswers[p.id]={answer:"",verdict:"wrong"};this.phase("finalreview",20000,"Фінальні відповіді відкриті.");}
 finish(){let s=this.s;for(let p of s.players)p.score+=(s.finalAnswers[p.id]?.verdict==="correct"?1:-1)*(s.wagers[p.id]||0);this.phase("finished",6*H,"Вітаємо переможців!");}
 async action(id,b){
 let s=this.s,host=id===s.host,p=this.player(id),changed=false,answer=typeof b.answer==="string"?b.answer.trim().slice(0,160):"";
 if(b.type==="start"&&host&&["lobby","finished"].includes(s.phase)){await this.start(b);changed=true;}
 else if(b.type==="select"&&s.phase==="board"&&s.chooser===id)changed=this.open(b.id);
 else if(b.type==="buzz"&&s.phase==="buzz"&&b.question===s.q?.id)changed=this.buzz(id);
 else if(b.type==="answer"&&s.phase==="answer"&&s.active===id&&answer){let v=await judge(this.env,s.q,answer);if(v==="uncertain"){s.feedback={id,answer,correct:null};this.phase("review",20000,"Потрібне рішення ведучого.");}else this.feedback(v==="correct",answer);changed=true;}
 else if(b.type==="review"&&host&&s.phase==="review"){this.feedback(b.correct===true,s.feedback.answer,true);changed=true;}
 else if(b.type==="wager"&&s.phase==="finalwager"&&!Object.hasOwn(s.wagers,id)){s.wagers[id]=Math.max(0,Math.min(Math.max(0,p.score),Math.floor(Number(b.value)||0)));if(s.players.every(x=>Object.hasOwn(s.wagers,x.id)))this.finalAnswerPhase();changed=true;}
 else if(b.type==="final"&&s.phase==="finalanswer"&&!Object.hasOwn(s.finalAnswers,id)){s.finalAnswers[id]={answer,verdict:await judge(this.env,s.final,answer)};if(s.players.every(x=>Object.hasOwn(s.finalAnswers,x.id)))this.finalReview();changed=true;}
 else if(b.type==="finalreview"&&host&&s.phase==="finalreview"&&s.finalAnswers[b.id]?.verdict==="uncertain"){s.finalAnswers[b.id].verdict=b.correct===true?"correct":"wrong";changed=true;}
 else if(b.type==="finish"&&host&&s.phase==="finalreview"){this.finish();changed=true;}
 if(changed)await this.commit();
 }
 async advance(){
 let s=this.s;if(!s)return;let now=Date.now();
 if(s.botAt&&s.botAt<=now&&s.botAt<s.deadline){s.botAt=null;if(s.phase==="board")this.open(pick(s.board.flatMap(c=>c.tiles).filter(x=>!x.used)).id);else if(s.phase==="buzz")this.buzz(s.botId);else if(s.phase==="answer")this.feedback(!!s.botKnow,s.botKnow?s.q.answers.split("|")[0]:this.wrongBot());await this.commit();return;}
 if(s.deadline>now){await this.commit();return;}
 if(["lobby","finished"].includes(s.phase)){for(let ws of this.ctx.getWebSockets())try{ws.close(1000,"Expired")}catch{}await this.ctx.storage.deleteAll();await this.ctx.storage.deleteAlarm();this.s=null;return;}
 switch(s.phase){
 case "board":this.open(pick(s.board.flatMap(c=>c.tiles).filter(x=>!x.used)).id);break;
 case "buzz":this.reveal();break;
 case "answer":this.feedback(false,"Час вичерпано.");break;
 case "review":this.feedback(false,s.feedback.answer,true);break;
 case "feedback":if(s.feedback.correct||s.feedback.close)this.next();else if(s.blocked.length===s.players.length)this.reveal();else this.buzzPhase();break;
 case "reveal":this.next();break;
 case "finalwager":this.finalAnswerPhase();break;
 case "finalanswer":this.finalReview();break;
 case "finalreview":this.finish();break;
 }
 await this.commit();
 }
}

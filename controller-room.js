const TTL=6*3600000;
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const token=()=>crypto.randomUUID()+crypto.randomUUID();
export class ControllerRoom{
 constructor(ctx){this.ctx=ctx;}
 async get(){const s=await this.ctx.storage.get("controller");return s&&s.expires>Date.now()?s:null;}
 sockets(){return this.ctx.getWebSockets().filter(w=>w.deserializeAttachment()?.controller);}
 snapshot(s,me,exclude=null){const present=new Set(this.sockets().filter(w=>w!==exclude).map(w=>w.deserializeAttachment()?.role));return {type:"state",code:s.code,me,phase:s.phase,epoch:s.epoch,winner:s.winner,allowed:s.allowed,hostOnline:present.has("host"),players:s.players.map(p=>({slot:p.slot,name:p.name,type:p.type,joined:!!p.token,online:present.has(p.slot)}))};}
 send(w,d){try{w.send(JSON.stringify(d))}catch{}}
 broadcast(s,exclude=null){for(const w of this.sockets()){if(w===exclude)continue;const role=w.deserializeAttachment()?.role;if(role=== "host"||s.players.some(p=>p.slot===role&&p.token))this.send(w,this.snapshot(s,role,exclude));}}
 async save(s){s.expires=Date.now()+TTL;await this.ctx.storage.put("controller",s);await this.ctx.storage.setAlarm(s.expires);this.broadcast(s);}
 async handle(req){
  const path=new URL(req.url).pathname,code=path.split("/")[3],action=path.split("/")[4];let s=await this.get();
  if(action==="socket"){
   if(!s)return json({error:"room_not_found"},404);
   if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"websocket_required"},426);
   if(this.sockets().length>=16)return json({error:"too_many_connections"},429);
   const [client,server]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(server);server.serializeAttachment({controller:true,role:null});return new Response(null,{status:101,webSocket:client});
  }
  if(action==="lobby"&&req.method==="GET"){if(!s)return json({error:"room_not_found"},404);return json({code,players:s.players.filter(p=>p.type==="human").map(p=>({slot:p.slot,name:p.name,joined:!!p.token}))});}
  if(req.method!=="POST")return json({error:"method_not_allowed"},405);
  let b;try{const raw=await req.text();if(raw.length>2000)return json({error:"too_large"},413);b=JSON.parse(raw);}catch{return json({error:"bad_json"},400);}
  if(action==="create"){
   if(s)return json({error:"room_exists"},409);
   if(!Array.isArray(b?.players)||b.players.length<2||b.players.length>4||!b.players.some(p=>p.type==="human")||!b.players.every((p,i)=>p.slot===i&&["human","bot"].includes(p.type)&&typeof p.name==="string"&&p.name.trim()&&p.name.length<=28))return json({error:"invalid_players"},400);
   s={code,hostToken:token(),players:b.players.map(p=>({slot:p.slot,name:p.name.trim(),type:p.type,token:null})),phase:"lobby",epoch:null,allowed:[],winner:null,expires:Date.now()+TTL};
   await this.save(s);return json({code,token:s.hostToken});
  }
  if(!s)return json({error:"room_not_found"},404);
  if(action==="join"){
   const p=s.players.find(p=>p.type==="human"&&p.slot===b?.slot);if(!p)return json({error:"invalid_player"},400);
   if(p.token&&p.token!==b.token)return json({error:"player_taken"},409);
   p.token||=token();await this.save(s);return json({code,token:p.token,slot:p.slot});
  }
  if(action==="leave"){
   const p=s.players.find(p=>p.token&&p.token===b?.token);if(!p)return json({error:"invalid_token"},403);
   p.token=null;await this.save(s);for(const w of this.sockets())if(w.deserializeAttachment()?.role===p.slot)try{w.close(1000,"Left")}catch{}return json({ok:true});
  }
  return json({error:"not_found"},404);
 }
 async message(w,raw){
  if(typeof raw!=="string"||raw.length>2000)return;let b;try{b=JSON.parse(raw)}catch{return}
  const s=await this.get();if(!s){this.send(w,{type:"error",error:"room_not_found"});try{w.close(1008,"Expired")}catch{}return;}
  const a=w.deserializeAttachment();let role=a?.role;
  if(role===null||role===undefined){
   if(b.type!=="auth"||typeof b.token!=="string")return;
   role=b.token===s.hostToken?"host":s.players.find(p=>p.token===b.token)?.slot;
   if(role===undefined){this.send(w,{type:"error",error:"invalid_token"});try{w.close(1008,"Invalid token")}catch{}return;}
   w.serializeAttachment({controller:true,role});this.broadcast(s);return;
  }
  if(role!=="host"&&!s.players.some(p=>p.slot===role&&p.token))return;
  if(role==="host"&&b.type==="open"&&typeof b.epoch==="string"&&b.epoch.length<=80&&Array.isArray(b.allowed)){
   if(s.epoch===b.epoch){this.send(w,this.snapshot(s,role));return;}
   s.phase="buzz";s.epoch=b.epoch;s.allowed=[...new Set(b.allowed.filter(i=>s.players.some(p=>p.slot===i)))];s.winner=null;await this.save(s);return;
  }
  if(role==="host"&&b.type==="close"&&b.epoch===s.epoch){
   s.phase="waiting";s.allowed=[];if(Number.isInteger(b.winner)&&s.players.some(p=>p.slot===b.winner))s.winner=b.winner;else s.winner=null;await this.save(s);return;
  }
  if(role==="host"&&b.type==="end"){s.phase="ended";s.allowed=[];s.winner=null;await this.save(s);return;}
  const candidate=role==="host"&&b.type==="claim"?b.slot:role!=="host"&&b.type==="buzz"?role:null;
  if(candidate!==null&&b.epoch===s.epoch&&s.phase==="buzz"&&s.winner===null&&s.allowed.includes(candidate)){
   s.winner=candidate;s.phase="answer";await this.save(s);return;
  }
  this.send(w,this.snapshot(s,role));
 }
 async disconnected(w){const s=await this.get();if(s)this.broadcast(s,w);}
 async expire(){const s=await this.ctx.storage.get("controller");if(!s)return false;if(s.expires>Date.now()){await this.ctx.storage.setAlarm(s.expires);return true;}for(const w of this.sockets())try{w.close(1000,"Expired")}catch{}await this.ctx.storage.delete("controller");await this.ctx.storage.deleteAlarm();return true;}
}

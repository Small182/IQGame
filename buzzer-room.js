const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const TTL=6*3600000;
export class BuzzerRoom{
 constructor(ctx){this.ctx=ctx;}
 async state(){const s=await this.ctx.storage.get("buzzer");return s&&s.expires>Date.now()?s:null;}
 snapshot(s,id){return {type:"state",code:s.code,round:s.round,winner:s.winner,me:id,players:s.players.map(({id,name})=>({id,name}))};}
 send(ws,data){try{ws.send(JSON.stringify(data))}catch{}}
 async save(s){s.expires=Date.now()+TTL;await this.ctx.storage.put("buzzer",s);await this.ctx.storage.setAlarm(s.expires);for(const ws of this.ctx.getWebSockets()){const a=ws.deserializeAttachment();if(a?.buzzer&&s.players.some(p=>p.id===a.id))this.send(ws,this.snapshot(s,a.id));}}
 async handle(request){
  const path=new URL(request.url).pathname,code=path.split("/")[3],action=path.split("/")[4];
  let s=await this.state();
  if(action==="socket"){
   if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"websocket_required"},426);
   if(!s)return json({error:"room_not_found"},404);
   if(this.ctx.getWebSockets().length>=8)return json({error:"too_many_connections"},429);
   const [client,server]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(server);server.serializeAttachment({buzzer:true,id:null});return new Response(null,{status:101,webSocket:client});
  }
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  let b;try{const t=await request.text();if(t.length>500)return json({error:"too_large"},413);b=JSON.parse(t);}catch{return json({error:"bad_json"},400);}
  if(action==="leave"){
   if(!s)return json({ok:true});
   const player=s.players.find(p=>p.token===b?.token);if(!player)return json({error:"invalid_token"},403);
   s.players=s.players.filter(p=>p.id!==player.id);s.winner=null;s.round++;await this.save(s);
   for(const ws of this.ctx.getWebSockets())if(ws.deserializeAttachment()?.id===player.id)try{ws.close(1000,"Left room")}catch{}
   return json({ok:true});
  }
  const name=typeof b?.name==="string"?b.name.trim().slice(0,24):"";
  if(!name)return json({error:"name_required"},400);
  if(action==="create"){if(s)return json({error:"room_exists"},409);s={code,players:[],round:1,winner:null,expires:Date.now()+TTL};}
  else if(action!=="join")return json({error:"not_found"},404);
  if(!s)return json({error:"room_not_found"},404);
  if(s.players.length>=2)return json({error:"room_full"},409);
  const p={id:crypto.randomUUID(),token:crypto.randomUUID()+crypto.randomUUID(),name};s.players.push(p);await this.save(s);
  return json({code,token:p.token});
 }
 async message(ws,message){
  if(typeof message!=="string"||message.length>500)return;
  let b;try{b=JSON.parse(message);}catch{return;}
  const s=await this.state();if(!s){this.send(ws,{type:"error",error:"room_not_found"});try{ws.close(1008,"Room expired")}catch{}return;}
  const a=ws.deserializeAttachment();
  if(!a?.id){
   if(b.type!=="auth"||typeof b.token!=="string")return;
   const p=s.players.find(p=>p.token===b.token);
   if(!p){this.send(ws,{type:"error",error:"invalid_token"});try{ws.close(1008,"Invalid token")}catch{}return;}
   ws.serializeAttachment({buzzer:true,id:p.id});this.send(ws,this.snapshot(s,p.id));return;
  }
  if(!s.players.some(p=>p.id===a.id))return;
  if(b.type==="buzz"&&b.round===s.round&&s.players.length===2&&!s.winner){s.winner=a.id;await this.save(s);return;}
  if(b.type==="reset"&&b.round===s.round&&s.winner){s.winner=null;s.round++;await this.save(s);return;}
  this.send(ws,this.snapshot(s,a.id));
 }
 async expire(){const s=await this.ctx.storage.get("buzzer");if(!s)return;if(s.expires>Date.now()){await this.ctx.storage.setAlarm(s.expires);return;}for(const ws of this.ctx.getWebSockets())try{ws.close(1000,"Room expired")}catch{}await this.ctx.storage.delete("buzzer");await this.ctx.storage.deleteAlarm();}
}

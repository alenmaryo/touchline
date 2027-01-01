globalThis.FM=undefined;
require('../data.js'); require('../people.js'); require('../world.js'); require('../scout.js'); require('../deals.js'); require('../club.js'); require('../engine.js');
const FM=globalThis.FM;
function mkPlayer(id,pos,q){const p={id,name:'P'+id+' X'+id,pos,form:6.5,fit:95,num:id%30,age:25};
 const pr=FM.PROFILE[pos]; for(const k of ['pac','sho','pas','dri','def','phy','gk']) p[k]=Math.max(20,Math.min(99,q+pr[k])); p.ovr=FM.calcOvr(p,pos); return p;}
function team(name,q,base,form='4-4-2'){const roles=FM.FORMATIONS[form].map(s=>s[0]);return {name,short:name,color:'#f00',formation:form,tactics:{},lineup:roles.map((r,i)=>mkPlayer(base+i,r,q)),bench:['GK','CB','CM','ST','LW'].map((r,i)=>mkPlayer(base+20+i,r,q-6))};}
for(let i=0;i<200;i++){const m=new FM.Match(team('A',66,1),team('B',66,100));
 try{let g=0;while(m.state!=='ended'){if(m.state==='halftime')m.startSecondHalf();m.step();}}catch(e){console.log('crash',i,e.message);
  for(const T of m.teams)console.log(T.name,T.players.map(p=>p.role+':'+(p.onPitch?1:0)).join(' '));console.log(m.events.slice(-6).map(e=>e.text));break;}}

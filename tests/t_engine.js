globalThis.FM=undefined;
require('../data.js'); require('../people.js'); require('../world.js'); require('../scout.js'); require('../deals.js'); require('../club.js'); require('../engine.js');
const FM=globalThis.FM;
function mkPlayer(id,pos,q){const p={id,name:'P'+id+' X'+id,pos,pac:q,sho:q,pas:q,dri:q,def:q,phy:q,gk:q,form:6.5,fit:95,num:id%30,age:25};
 const pr=FM.PROFILE[pos]; for(const k of ['pac','sho','pas','dri','def','phy','gk']) p[k]=Math.max(20,Math.min(99,q+pr[k])); p.ovr=FM.calcOvr(p,pos); return p;}
function team(name,q,base,form='4-4-2'){const roles=FM.FORMATIONS[form].map(s=>s[0]);const lineup=roles.map((r,i)=>mkPlayer(base+i,r,q));
 const bench=['GK','CB','CM','ST','LW'].map((r,i)=>mkPlayer(base+20+i,r,q-6));
 return {name,short:name.slice(0,3),color:'#f00',formation:form,tactics:{mentality:0,tempo:0,press:1,width:0},lineup,bench};}
function run(qa,qb,n){let agg={g:[0,0],sh:[0,0],sot:[0,0],poss:[0,0],pass:[0,0],pok:[0,0],tk:[0,0],fl:[0,0],yc:[0,0],rc:[0,0],co:[0,0],w:[0,0,0]};
 const t0=Date.now();
 for(let i=0;i<n;i++){const m=new FM.Match(team('A',qa,1),team('B',qb,100));let guard=0;while(m.state!=='ended'){ if(m.state==='halftime') m.startSecondHalf(); m.step(); if(++guard>200000) throw new Error('stuck '+m.t+' '+m.state);} const r=m.result();
  for(let s=0;s<2;s++){agg.g[s]+=r.score[s];const st=r.stats[s];agg.sh[s]+=st.shots;agg.sot[s]+=st.sot;agg.poss[s]+=st.poss;agg.pass[s]+=st.passes;agg.pok[s]+=st.passOk;agg.tk[s]+=st.tackles;agg.fl[s]+=st.fouls;agg.yc[s]+=st.yellow;agg.rc[s]+=st.red;agg.co[s]+=st.corners;}
  for(const k in m.dbg){agg.dbg=agg.dbg||{};agg.dbg[k]=(agg.dbg[k]||0)+m.dbg[k];}
  agg.w[r.score[0]>r.score[1]?0:r.score[0]<r.score[1]?2:1]++;}
 const f=v=>v.map(x=>(x/n).toFixed(2)).join(' / ');
 console.log(`q ${qa} vs ${qb} (${n} matches, ${((Date.now()-t0)/n).toFixed(0)}ms each)`);
 console.log('   dbg',JSON.stringify(Object.fromEntries(Object.entries(agg.dbg).map(([k,v])=>[k,Math.round(v/n)]))));delete agg.dbg;
 for(const k of Object.keys(agg)) console.log('  ',k.padEnd(5),k==='w'?agg.w.map(x=>(x/n*100).toFixed(0)+'%').join(' / '):f(agg[k]));
}
const n=+process.argv[2]||30;
run(66,66,n); run(76,60,n);
// stamina check
{const m=new FM.Match(team('A',66,1),team('B',66,100));while(m.state!=='ended'){if(m.state==='halftime')m.startSecondHalf();m.step();}
const r=m.result(); console.log('end stam (outfield avg):',(r.players.filter(p=>p.mins>=85).reduce((a,p)=>a+p.stam,0)/r.players.filter(p=>p.mins>=85).length).toFixed(1));}

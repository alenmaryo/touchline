globalThis.FM=undefined;
require('../data.js'); require('../people.js'); require('../world.js'); require('../scout.js'); require('../deals.js'); require('../club.js'); require('../engine.js'); require('../game.js');
const FM=globalThis.FM;
const S=FM.newGame(3,'Tester');
console.log('squad sizes',S.teams.map(t=>t.squad.length).join(','), 'players',Object.keys(S.players).length);
console.log('team ratings',S.teams.map(t=>t.short+':'+FM.teamRating(S,t).toFixed(1)).join(' '));
function playSeason(){
 const t0=Date.now();
 for(let r=0;r<FM.ROUNDS;r++){
  const prep=FM.prepareUserMatch(S); const m=prep.match;
  while(m.state!=='ended'){ if(m.state==='halftime')m.startSecondHalf(); m.step(); }
  FM.finishMatchday(S,prep,m.result());
  if(S.phase==='sacked'){console.log('sacked at',r);return;}
 }
 console.log('season done in',Date.now()-t0,'ms');
}
playSeason();
const tab=FM.table(S);
console.log(tab.map(r=>`${r.pos}. ${r.short} P${r.p} ${r.w}-${r.d}-${r.l} ${r.gf}:${r.ga} ${r.pts}`).join('\n'));
const tot=tab.reduce((a,r)=>a+r.gf,0); console.log('goals/match',(tot/(12*22/2)).toFixed(2));
console.log('top scorers',FM.scorers(S,'goals').slice(0,5).map(p=>p.name+' '+p.stats.goals).join(', '));
console.log('user cash',S.teams[3].cash,'board',S.board.toFixed(1),'phase',S.phase,'summary pos',S.seasonSummary&&S.seasonSummary.pos);
console.log('ledger',S.ledger.slice(0,4));
console.log('avg fit of user squad', (S.teams[3].squad.reduce((a,id)=>a+S.players[id].fit,0)/S.teams[3].squad.length).toFixed(0), 'injured', S.teams[3].squad.filter(id=>S.players[id].inj>0).length);
// transfers
const mk=FM.market(S,{grp:'FWD',limit:5}); console.log('market',mk.map(p=>p.name+' '+p.ovr+' '+FM.fmtM(FM.askPrice(S,p))).join(' | '));
const t=mk[0]; console.log(FM.makeOffer(S,t.id,FM.askPrice(S,t)*0.5), FM.makeOffer(S,t.id,FM.askPrice(S,t)));
console.log('inbox',S.inbox.length);
FM.startNextSeason(S);
console.log('season',S.season,'round',S.round,'squads',S.teams.map(t=>t.squad.length).join(','),'ratings',S.teams.map(t=>FM.teamRating(S,t).toFixed(0)).join(' '));
playSeason(); const tab2=FM.table(S); console.log(tab2.slice(0,3).map(r=>r.short+' '+r.pts).join(', '), 'user pos', S.seasonSummary&&S.seasonSummary.pos);
const j=FM.serialize(); console.log('save size KB',(j.length/1024).toFixed(0)); console.log(FM.load(j));

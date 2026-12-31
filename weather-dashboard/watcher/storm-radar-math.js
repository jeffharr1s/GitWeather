// Shared browser/Node radar math.
// A frame is {t, dbz} where dbz is STORM_N x STORM_N radar strength (dBZ) centered on the user, north up.
const STORM_N=240,STORM_HALF_MI=60,STORM_MI_PX=2*STORM_HALF_MI/STORM_N;
const STORM_RAIN_DBZ=20,STORM_MIN_PX=8,STORM_STALE_MIN=10,STORM_OVER_MI=0.75,STORM_MAX_ETA=90;
const STORM_LEVELS=[20,15,10,9,8,7,6,5,4,3,2,1],STORM_PUSH_LEVELS=[10,5,1];
// Sampled from NOAA's own color legend for conus_bref_qcd: [dBZ, r, g, b].
const STORM_PALETTE=[[-20,165,162,109],[-17.5,180,180,134],[-15,195,196,157],[-12.5,208,210,180],[-10,191,195,180],[-7.5,174,180,180],[-5,161,167,180],[-2.5,145,152,180],[0,121,135,174],[2.5,97,116,167],[5,82,105,163],[7.5,68,98,161],[10,81,136,184],[12.5,93,175,204],[15,87,195,183],[17.5,78,214,153],[20,45,214,85],[22.5,14,209,20],[25,12,172,17],[27.5,10,133,14],[30,9,113,11],[32.5,24,102,8],[35,142,165,4],[37.5,253,223,2],[40,243,200,24],[42.5,235,179,43],[45,245,178,21],[47.5,249,0,1],[50,204,8,9],[52.5,163,15,16],[55,170,7,8],[57.5,253,246,254],[60,239,180,253],[62.5,229,116,252],[65,242,116,253],[67.5,167,0,249],[70,127,0,229]];
function stormDbz(r,g,b,a){
  if(a<128)return -99;
  let best=-99,bd=Infinity;
  for(const[d,pr,pg,pb]of STORM_PALETTE){const e=(r-pr)**2+(g-pg)**2+(b-pb)**2;if(e<bd){bd=e;best=d}}
  return best;
}
// Retain small local echoes while filtering isolated specks elsewhere.
function stormRain(dbz){
  const n=STORM_N,seen=new Uint8Array(n*n),out=[];
  for(let i=0;i<n*n;i++){
    if(seen[i]||dbz[i]<STORM_RAIN_DBZ)continue;
    const cell=[i];seen[i]=1;
    for(let k=0;k<cell.length;k++){
      const x=cell[k]%n,y=(cell[k]-x)/n;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const X=x+dx,Y=y+dy,j=Y*n+X;
        if(X>=0&&Y>=0&&X<n&&Y<n&&!seen[j]&&dbz[j]>=STORM_RAIN_DBZ){seen[j]=1;cell.push(j)}
      }
    }
    const local=cell.length>=2&&cell.some(j=>Math.hypot((j%n+0.5)*STORM_MI_PX-STORM_HALF_MI,STORM_HALF_MI-(Math.floor(j/n)+0.5)*STORM_MI_PX)<=STORM_OVER_MI);
    if(cell.length>=STORM_MIN_PX||local)for(const j of cell)out.push({x:(j%n+0.5)*STORM_MI_PX-STORM_HALF_MI,y:STORM_HALF_MI-(Math.floor(j/n)+0.5)*STORM_MI_PX,dbz:dbz[j],j});
  }
  return out;
}
// How far the rain shifted between two frames, as miles per minute east (vx) and north (vy).
// Tries every shift up to 80 mph and keeps the one where the two pictures overlap best.
function stormPairMotion(oldF,newF){
  const mins=(newF.t-oldF.t)/60000,n=STORM_N;if(!(mins>0))return null;
  let pts=stormRain(newF.dbz);if(pts.length<20)return null;
  const step=Math.ceil(pts.length/1500);pts=pts.filter((_,i)=>i%step===0);
  const max=Math.ceil(80/60*mins/STORM_MI_PX),w=d=>d>=STORM_RAIN_DBZ?d-15:0,all=pts.reduce((s,p)=>s+w(p.dbz),0);
  let best=null;
  for(let dy=-max;dy<=max;dy++)for(let dx=-max;dx<=max;dx++){
    let hit=0,tot=0,seen=0;
    for(const p of pts){
      const px=p.j%n,x=px-dx,y=(p.j-px)/n-dy;if(x<0||y<0||x>=n||y>=n)continue;
      const a=w(p.dbz),b=w(oldF.dbz[y*n+x]);hit+=Math.min(a,b);tot+=Math.max(a,b);seen+=a;
    }
    if(seen<all*0.5)continue; // most of the rain would have come from outside the picture: no evidence
    const score=hit/tot-0.0005*Math.hypot(dx,dy);
    if(!best||score>best.score)best={score,dx,dy};
  }
  if(!best||best.score<0.25||Math.abs(best.dx)===max||Math.abs(best.dy)===max)return null;
  return{vx:best.dx*STORM_MI_PX/mins,vy:-best.dy*STORM_MI_PX/mins,score:best.score};
}
// Averages the ~10 and ~20 minute comparisons; if they disagree badly, trusts the recent one.
function stormMotion(frames){
  const last=frames[frames.length-1];if(!last)return null;
  const got=[];
  for(const lag of[10,20]){
    const old=frames.filter(f=>f!==last).reduce((b,f)=>{const e=Math.abs((last.t-f.t)/60000-lag);return e<=4&&(!b||e<b.e)?{f,e}:b},null);
    const m=old&&stormPairMotion(old.f,last);if(m)got.push(m);
  }
  if(!got.length)return null;
  if(got.length>1&&Math.hypot(got[0].vx-got[1].vx,got[0].vy-got[1].vy)>20/60)return got[0];
  return{vx:got.reduce((s,m)=>s+m.vx,0)/got.length,vy:got.reduce((s,m)=>s+m.vy,0)/got.length};
}
function stormBearing(x,y){return(Math.atan2(x,y)*180/Math.PI+360)%360}
// What the rain is doing relative to the user. state: clear | nearby | miss | approaching | here
function stormAssess(dbz,motion,ageMin=0){
  const pts=stormRain(dbz);
  if(!pts.length)return{state:'clear'};
  const info=p=>({dist:Math.hypot(p.x,p.y),bearing:stormBearing(p.x,p.y),dbz:p.dbz,x:p.x,y:p.y});
  const near=pts.reduce((a,b)=>Math.hypot(b.x,b.y)<Math.hypot(a.x,a.y)?b:a);
  if(Math.hypot(near.x,near.y)<=STORM_OVER_MI)return{state:'here',...info(near),dist:0};
  const speed=motion?Math.hypot(motion.vx,motion.vy):0,mph=speed*60;
  if(mph<5)return{state:'nearby',...info(near),mph:motion?mph:null};
  let best=null,bestT=Infinity;
  for(const p of pts){
    const t=-(p.x*motion.vx+p.y*motion.vy)/(speed*speed);if(t<=0||t>=bestT)continue;
    const miss=Math.abs(p.x*motion.vy-p.y*motion.vx)/speed;
    if(miss<=1.5+0.08*Math.hypot(p.x,p.y)){best=p;bestT=t}
  }
  if(!best)return{state:'miss',...info(near),mph};
  if(bestT>STORM_MAX_ETA)return{state:'nearby',...info(near),mph}; // showers rarely last that long: no countdown
  const eta=Math.max(0,bestT-ageMin);
  return{state:'approaching',...info(best),mph,eta};
}
function stormStrength(dbz){return dbz>=50?'very heavy rain':dbz>=40?'heavy rain':dbz>=30?'moderate rain':'light rain'}
function stormEtaText(a){return a.eta<2?'any minute':`in about ${Math.round(a.eta)} minutes`}
const STORM_DIRS=['north','northeast','east','southeast','south','southwest','west','northwest'];
function stormDirWord(a){return STORM_DIRS[Math.round(a.bearing/45)%8]}
function stormMiles(d){const n=Math.max(1,Math.round(d));return n+(n===1?' mile':' miles')}
function stormNewTalk(){return{level:Infinity,pushed:Infinity,near:Infinity,far:0,lastSpoke:0,arrived:false,dryMs:0,lastTs:0,missRun:0,passed:false,staleSaid:false}}
// Decides what to say for this reading. Changes the talk state; returns {say, push, end} (say may be null).
function stormTalk(s,a,now,stale=false){
  const out={say:null,push:false,end:false},speak=(t,push=false)=>{out.say=t;out.push=push;s.lastSpoke=now};
  if(stale){ // unknown, so the time doesn't count as dry
    s.lastTs=0;
    if(!s.staleSaid){s.staleSaid=true;speak("Radar data is not updating. I can't track the rain right now.")}
    return out;
  }
  const since=s.lastTs?now-s.lastTs:0,gap=since>5*60000?0:since;s.lastTs=now; // asleep or suspended: unseen time isn't dry time
  s.staleSaid=false;
  if(a.state==='here'){
    s.dryMs=0;s.missRun=0;
    if(!s.arrived){s.arrived=true;s.passed=false;speak(`Radar detects ${stormStrength(a.dbz)} near your selected location. Ground conditions may differ.`,true)}
  }else if(s.arrived||s.passed){
    s.dryMs+=gap;
    if(s.arrived&&s.dryMs>=10*60000&&(a.state!=='approaching'||a.dist>5)){s.passed=true;s.arrived=false;s.level=s.pushed=s.near=Infinity;s.far=0;speak('Radar no longer detects rain at your selected location.')}
  }
  if(!s.arrived&&a.state==='approaching'){
    // Two readings in a row well beyond the closest so far: a different shower, so every alert starts over.
    // One reading isn't enough, or two showers trading places would repeat the messages.
    if(a.dist>s.near+5){if(++s.far>=2){s.level=s.pushed=Infinity;s.near=a.dist;s.far=0}}
    else{s.far=0;s.near=Math.min(s.near,a.dist)}
    s.missRun=0;
    if(s.passed&&a.dist<=10){s.passed=false;s.dryMs=0}
    const lvl=STORM_LEVELS.filter(l=>a.dist<=l).pop();
    if(lvl!==undefined&&lvl<s.level){
      s.level=lvl;
      const pl=STORM_PUSH_LEVELS.filter(l=>a.dist<=l).pop(),push=pl!==undefined&&pl<s.pushed;if(push)s.pushed=pl;
      const tail=lvl<=1?' Get ready.':lvl<=5?' Get your umbrella.':'';
      speak(`Rain is ${stormMiles(a.dist)} away, ${stormEtaText(a)}, from the ${stormDirWord(a)}.${tail}`,push);
    }
  }else if(a.state==='miss'&&!s.arrived&&s.level<Infinity){
    if(++s.missRun===2){s.level=Infinity;speak('That rain now looks likely to miss you.')}
  }
  if(!out.say&&now-s.lastSpoke>=15*60000)speak(stormSummary(a));
  if(s.passed&&s.dryMs>=30*60000&&a.state!=='approaching')out.end=true;
  return out;
}
function stormSummary(a){
  const at=a.dist!==undefined?`${stormMiles(a.dist)} away, to the ${stormDirWord(a)}`:'';
  if(a.state==='clear')return`No rain detected on radar within ${STORM_HALF_MI} miles. Radar can miss rain at the ground.`;
  if(a.state==='here')return`Radar detects ${stormStrength(a.dbz)} near your selected location. Ground conditions may differ.`;
  if(a.state==='miss')return`Nearest rain is ${at}. Likely to miss you.`;
  if(a.state==='nearby')return`Nearest rain is ${at}. Its arrival is not clear yet.`;
  return`Rain is ${at}. Arriving ${stormEtaText(a)}.`;
}
// Forecast hazards are independent of radar availability. Thresholds are personal preferences.
if(typeof module!=='undefined'&&module.exports)module.exports={STORM_N,STORM_HALF_MI,stormDbz,stormMotion,stormAssess,stormTalk,stormNewTalk,stormSummary};

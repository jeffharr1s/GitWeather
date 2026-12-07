const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('weather-dashboard/weather-dashboard.html','utf8');
const from=html.indexOf('// STORM-MATH-START'),to=html.indexOf('// STORM-MATH-END');
const {stormHazards}=vm.runInNewContext(html.slice(from,to)+';({stormHazards})');
const now=Date.UTC(2026,11,7,12),t=now/1000;
const prefs={wind:true,uv:true,heat:true,cold:true};
function data(fields){return {hourly:{time:[t,t+3600,t+7200],...fields}}}
test('wind alone and gusts alone trigger strictly above 10 mph',()=>{
 assert.equal(stormHazards(data({wind_speed_10m:[10,10.1,9]}),prefs,now)[0].at,now+3600000);
 assert.match(stormHazards(data({wind_gusts_10m:[11]}),prefs,now)[0].text,/gusts 11 mph now/);
 assert.equal(stormHazards(data({wind_speed_10m:[10],wind_gusts_10m:[10]}),prefs,now).length,0);
});
test('simultaneous hazards and independent switches',()=>{
 const d=data({wind_speed_10m:[20],uv_index:[6],apparent_temperature:[95]});
 assert.deepEqual(Array.from(stormHazards(d,prefs,now),x=>x.key),['wind','uv','heat']);
 assert.deepEqual(Array.from(stormHazards(d,{...prefs,wind:false,heat:false},now),x=>x.key),['uv']);
 assert.equal(stormHazards(data({apparent_temperature:[32]}),prefs,now)[0].key,'cold');
});
test('missing, null and nonnumeric readings never become safe or hazardous measurements',()=>{
 for(const value of [null,undefined,NaN,'100'])assert.equal(stormHazards(data({wind_speed_10m:[value],wind_gusts_10m:[value],uv_index:[value],apparent_temperature:[value]}),prefs,now).length,0);
});
test('past hours excluded, current hour included, six hour boundary enforced',()=>{
 const d={hourly:{time:[t-3600,t-1800,t+6*3600,t+7*3600],wind_speed_10m:[99,11,20,30]}};
 assert.equal(stormHazards(d,prefs,now)[0].at,now+6*3600000,'unaligned past timestamps cannot masquerade as current-hour model data');
 d.hourly.wind_speed_10m=[99,0,20,30];assert.equal(stormHazards(d,prefs,now)[0].at,now+6*3600000);
 d.hourly.wind_speed_10m=[99,0,0,30];assert.equal(stormHazards(d,prefs,now).length,0);
});
function page(){
 const start=html.indexOf('function stormPreferences()'),end=html.indexOf('async function stormModel(s)',start);
 const els={},sent=[];
 const ctx={Date,console,localStorage:{getItem(){return null},setItem(){}},document:{getElementById:id=>els[id]||=( {})},storm:null,stormHandle(s,o){sent.push(o.say)},renderStorm(){},log(){},nwsAlertLive(a,n){return Date.parse(a.expires)>n}};
 vm.createContext(ctx);vm.runInContext(html.slice(from,to)+html.slice(start,end),ctx);
 ctx.storm={prefs:{...prefs,official:true},hazardData:data({wind_speed_10m:[20]}),hazardTs:Date.now(),hazardSent:{},officialAlerts:[],officialTs:Date.now()};
 ctx.storm.hazardData.hourly.time=[Math.floor(Date.now()/3600000)*3600];
 return {ctx,els,sent,check(){vm.runInContext('stormCheckHazards(storm)',ctx)}};
}
test('repeated checks do not repeat alerts, stale data stops claims, recovery re-alerts',()=>{
 const p=page();p.check();p.check();assert.equal(p.sent.length,1);
 p.ctx.storm.hazardTs=Date.now()-31*60000;p.check();assert.match(p.els.stormHazards.textContent,/unavailable or stale/);
 p.ctx.storm.hazardTs=Date.now();p.check();assert.equal(p.sent.length,2);
});
test('official alerts coexist, expire, and missing official check is disclosed',()=>{
 const p=page();p.ctx.storm.officialAlerts=[{event:'High Wind Warning',headline:'Damaging winds',expires:new Date(Date.now()+60000).toISOString()}];
 p.check();assert.equal(p.sent.length,2);p.check();assert.equal(p.sent.length,2);
 p.ctx.storm.officialAlerts[0].expires=new Date(0).toISOString();p.check();assert.doesNotMatch(p.els.stormHazards.textContent,/NWS/);
 p.ctx.storm.officialTs=0;p.check();assert.match(p.els.stormHazards.textContent,/Official alert check unavailable/);
});

test('official warning updates are announced without repeating unchanged warnings',()=>{
 const p=page();p.ctx.storm.officialAlerts=[{event:'High Wind Warning',headline:'Winds increasing',expires:new Date(Date.now()+60000).toISOString()}];
 p.check();const before=p.sent.length;p.ctx.storm.officialAlerts[0].headline='Damaging winds expected';p.check();assert.equal(p.sent.length,before+1);
});

test('forecast requests reject malformed data and retry failure, guard same-latitude location changes',async()=>{
 const begin=html.indexOf('async function stormModel(s)'),end=html.indexOf('async function stormTick()',begin);
 const ctx={Date,Math,Number,Array,storm:null,cooldownReason(){return false},recordApiUsage(){},omCost(){return 1},windVector(){return {u:1,v:1}},stormCheckHazards(){},renderStorm(){},log(){},omFailed(){throw Error('HTTP failure')}};
 vm.createContext(ctx);vm.runInContext(html.slice(begin,end),ctx);
 const s=ctx.storm={lat:33,lon:-117,modelTs:0};
 ctx.fetchWithTimeout=async()=>({ok:true,json:async()=>({})});await ctx.stormModel(s);
 assert.equal(s.hazardData,undefined);assert.ok(Date.now()-s.modelTs>=14*60000);
 let resolve;s.modelTs=0;ctx.fetchWithTimeout=()=>new Promise(r=>{resolve=r});const pending=ctx.stormModel(s);s.lon=-118;
 resolve({ok:true,json:async()=>({hourly:{time:[Math.floor(Date.now()/3600000)*3600]}})});await pending;assert.equal(s.hazardData,undefined);
});

test('AQI fetch skips disabled monitoring, rejects old-location responses and retries failure',async()=>{
 const begin=html.indexOf('async function stormAir(s)'),end=html.indexOf('// One model request',begin);
 let requested=0;
 const ctx={Date,Array,Math,storm:null,cooldownReason(){return false},recordApiUsage(){},omCost(){return 1},stormCheckHazards(){},renderStorm(){},log(){},omFailed(){throw Error('HTTP failure')}};
 vm.createContext(ctx);vm.runInContext(html.slice(begin,end),ctx);
 const s=ctx.storm={prefs:{aqi:false},lat:33,lon:-117};ctx.fetchWithTimeout=async()=>{requested++;return {ok:true,json:async()=>({hourly:{time:[]}})}};
 await ctx.stormAir(s);assert.equal(requested,0);
 s.prefs.aqi=true;let resolve;ctx.fetchWithTimeout=()=>new Promise(r=>{resolve=r});const pending=ctx.stormAir(s);s.lon=-118;
 resolve({ok:true,json:async()=>({hourly:{time:[]}})});await pending;assert.equal(s.airData,undefined);
 s.airCheck=0;ctx.fetchWithTimeout=async()=>{throw Error('offline')};await ctx.stormAir(s);assert.ok(Date.now()-s.airCheck>=14*60000);
});

test('failed browser storage does not replace active thresholds',()=>{
 const p=page();p.ctx.storm.thresholds={windMph:10,uv:6,heatF:95,coldF:32,aqi:101,rainPct:20};
 for(const [key,value] of Object.entries(p.ctx.storm.thresholds))p.els['stormThreshold-'+key]={value:String(value)};
 p.els['stormThreshold-windMph'].value='30';p.ctx.localStorage.setItem=()=>{throw Error('storage unavailable')};
 vm.runInContext('saveStormThresholds()',p.ctx);assert.equal(p.ctx.storm.thresholds.windMph,10);assert.match(p.els.stormSettingsStatus.textContent,/Not saved: storage unavailable/);
});

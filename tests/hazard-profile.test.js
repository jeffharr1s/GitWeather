const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const H=require('../weather-dashboard/watcher/hazard-profile');
const W=require('../weather-dashboard/watcher/weather-watcher');
const NOW=Date.UTC(2026,11,7,23,30),BASE=Math.floor(NOW/3600000)*3600;
const profile=(enabled={},thresholds={})=>H.validateHazardProfile({schemaVersion:1,location:{lat:33.7879,lon:-117.8531},enabled:{...H.HAZARD_DEFAULT_ENABLED,...enabled},thresholds:{...H.HAZARD_DEFAULT_THRESHOLDS,...thresholds}});
const only=key=>Object.fromEntries(Object.keys(H.HAZARD_DEFAULT_ENABLED).map(k=>[k,k===key]));
const hourly=(over={})=>({time:Array.from({length:7},(_,i)=>BASE+i*3600),wind_speed_10m:Array(7).fill(5),wind_gusts_10m:Array(7).fill(8),uv_index:Array(7).fill(0),apparent_temperature:Array(7).fill(65),us_aqi:Array(7).fill(20),precipitation_probability:Array(7).fill(0),...over});
test('validated numeric ranges, step sizes, zero wind, temperature ordering and profile schema',()=>{
 assert.equal(profile({}, {windMph:0,uv:0,coldF:-100,heatF:160,aqi:500,rainPct:100}).thresholds.windMph,0);
 for(const [key,value] of [['windMph',NaN],['windMph',201],['uv',-1],['uv',6.01],['aqi',0],['aqi',101.5],['heatF','95'],['coldF',95]])assert.throws(()=>profile({}, {[key]:value}));
 assert.throws(()=>H.validateHazardProfile({...profile(),schemaVersion:2}));
 assert.throws(()=>H.validateHazardProfile({...profile(),enabled:{}}));
 assert.throws(()=>H.validateHazardProfile({...profile(),location:{lat:91,lon:0}}));
});
test('numeric customization and AQI boundaries match the configured switches',()=>{
 const h=hourly({wind_speed_10m:Array(7).fill(20),wind_gusts_10m:Array(7).fill(20),us_aqi:Array(7).fill(101)});
 const p=profile({...only('aqi'),wind:true},{windMph:20});
 assert.deepEqual(H.evaluateHazards(h,p,NOW).items.map(x=>x.key),['aqi']);
 p.thresholds.windMph=19.9;assert.deepEqual(H.evaluateHazards(h,p,NOW).items.map(x=>x.key),['wind','aqi']);
 p.enabled.aqi=false;assert.deepEqual(H.evaluateHazards(h,p,NOW).items.map(x=>x.key),['wind']);
 p.enabled.aqi=true;p.thresholds.aqi=102;assert.deepEqual(H.evaluateHazards(h,p,NOW).items.map(x=>x.key),['wind']);
});
test('every slot and both wind channels are required for a six-hour all-clear',()=>{
 const p=profile(only('wind'));
 const sparse=hourly({wind_speed_10m:[5,null,null,null,null,null,null],wind_gusts_10m:[8,null,null,null,null,null,null]});
 assert.deepEqual(H.evaluateHazards(sparse,p,NOW),{items:[],missing:['wind']});
 assert.deepEqual(H.evaluateHazards(hourly(),p,NOW).missing,[]);
 assert.deepEqual(H.evaluateHazards(hourly({time:[BASE]}),p,NOW).missing,['wind']);
 assert.deepEqual(H.evaluateHazards(hourly({wind_gusts_10m:Array(7).fill(null)}),p,NOW).missing,['wind']);
 const active=H.evaluateHazards(hourly({wind_speed_10m:[12,null],wind_gusts_10m:[20,null]}),p,NOW);
 assert.equal(active.items[0].key,'wind');assert.deepEqual(active.missing,['wind']);
});
test('midnight window excludes prior-hour spikes and detects six-hour horizon',()=>{
 const p=profile(only('wind')),h=hourly();h.wind_speed_10m[6]=20;
 h.time.unshift(BASE-3600);h.wind_speed_10m.unshift(100);h.wind_gusts_10m.unshift(100);
 const result=H.evaluateHazards(h,p,NOW);assert.equal(result.items[0].at,(BASE+6*3600)*1000);
});
test('official warnings filter expiry, unknown validity, test and cancellation at evaluation time',()=>{
 const a={event:'Wind Warning',expires:new Date(NOW+1000).toISOString()};
 const feed={features:[a,{...a,status:'Test'},{...a,messageType:'Cancel'},{...a,expires:new Date(NOW-1).toISOString()},{event:'Unknown'}].map(properties=>({properties}))};
 assert.equal(H.officialHazards(feed,NOW).length,1);assert.equal(H.officialHazards(feed,NOW+1001).length,0);
});
function rig(p,options={}){
 let state=options.state||{};const sent=[],requests=[];
 return {sent,requests,get state(){return state},async run(){return W.runHazardAlerts({telegramToken:'unused',telegramChatId:'unused',alertCooldownMinutes:180},p,{radar:async()=>({assessment:{state:'clear'},latest:NOW}),now:NOW,loadState:()=>structuredClone(state),saveState:s=>{state=structuredClone(s)},send:async t=>{if(options.failSendAt===sent.length)throw Error('transport failed');sent.push(t)},getJson:async url=>{requests.push(url);if(url.includes('air-quality')){if(options.airFail)throw Error('offline');return {hourly:hourly({us_aqi:Array(7).fill(120)})}}if(url.includes('api.weather.gov'))return options.official||{features:[]};return {hourly:options.weather||hourly({wind_speed_10m:Array(7).fill(20),wind_gusts_10m:Array(7).fill(25)})}}})}};
}
test('background uses imported switches, thresholds and location with independent forecast/now cooldowns',async()=>{
 const p=profile({...only('wind'),aqi:true}),r=rig(p);await r.run();
 assert.equal(r.sent.length,2);assert.ok(r.requests.every(url=>url.includes('latitude=33.7879&longitude=-117.8531')));
 await r.run();assert.equal(r.sent.length,2);
 p.enabled.wind=false;await r.run();assert.match(r.sent.at(-1),/US AQI/);
});
test('AQI failure does not suppress wind, and produces a cooldown-gated missing-data warning',async()=>{
 const r=rig(profile({...only('wind'),aqi:true}),{airFail:true});await r.run();
 assert.match(r.sent[0],/Wind 20/);assert.match(r.sent[1],/incomplete for: aqi/);await r.run();assert.equal(r.sent.length,2);
});
test('disabled sources are not requested, incomplete enabled hours never produce an all-clear',async()=>{
 const r=rig(profile(only('wind')),{weather:hourly({wind_speed_10m:[5],wind_gusts_10m:[8]})});await r.run();
 assert.equal(r.requests.length,1);assert.match(r.sent[0],/incomplete for: wind/);
 const disabled=rig(profile(Object.fromEntries(Object.keys(H.HAZARD_DEFAULT_ENABLED).map(k=>[k,false]))));await disabled.run();assert.equal(disabled.requests.length,0);assert.equal(disabled.sent.length,0);
});
test('a later send failure persists earlier successful delivery and retries only unsent categories',async()=>{
 const p=profile({...only('wind'),aqi:true}),r=rig(p,{failSendAt:1});await assert.rejects(r.run());
 assert.ok(r.state.hazardAlerts['wind:now']);assert.equal(r.state.hazardAlerts['aqi:now'],undefined);
 const retry=rig(p,{state:r.state});await retry.run();assert.equal(retry.sent.length,1);assert.match(retry.sent[0],/US AQI/);
});
test('import validates before write, strips credentials, and leaves config and cooldown state untouched',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gw-profile-'));
 try{
  const source=path.join(dir,'export.json'),target=path.join(dir,'hazards.json');
  const config=path.join(dir,'config.json'),state=path.join(dir,'state.json');fs.writeFileSync(config,'private config sentinel');fs.writeFileSync(state,'cooldown sentinel');
  fs.writeFileSync(source,JSON.stringify({...profile(),telegramToken:'must-not-copy'}));W.importHazardProfile(source,target);
  assert.equal(JSON.parse(fs.readFileSync(target)).telegramToken,undefined);const saved=fs.readFileSync(target,'utf8');
  fs.writeFileSync(source,JSON.stringify({...profile(),thresholds:{...H.HAZARD_DEFAULT_THRESHOLDS,aqi:-1}}));assert.throws(()=>W.importHazardProfile(source,target));assert.equal(fs.readFileSync(target,'utf8'),saved);
  assert.equal(fs.readFileSync(config,'utf8'),'private config sentinel');assert.equal(fs.readFileSync(state,'utf8'),'cooldown sentinel');assert.equal(fs.existsSync(target+'.tmp'),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('browser and background share thresholds while rain stays radar versus forecast',()=>{
 const h=hourly({precipitation_probability:Array(7).fill(20)}),p=profile(only('rain'));
 assert.equal(H.evaluateHazards(h,p,NOW).items.length,0);
 assert.equal(H.evaluateHazards(h,p,NOW,true).items[0].key,'rain');
 p.thresholds.rainPct=21;assert.equal(H.evaluateHazards(h,p,NOW,true).items.length,0);
});

test('a forecast hazard reaching the current hour bypasses the forecast phase cooldown',async()=>{
 const p=profile(only('wind')),h=hourly();h.wind_gusts_10m[1]=35;
 const first=rig(p,{weather:h});await first.run();assert.ok(first.state.hazardAlerts['wind:forecast']);
 const sent=[];let saved;
 await W.runHazardAlerts({alertCooldownMinutes:180},p,{now:NOW+3600000,loadState:()=>structuredClone(first.state),saveState:s=>{saved=s},send:async t=>sent.push(t),getJson:async()=>({hourly:h})});
 assert.ok(sent.some(t=>/gusts 35 mph now/.test(t)));assert.ok(saved.hazardAlerts['wind:now']);
});

const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
function installAcceptance(root,profilePath){
 const H=require(path.resolve(root,'weather-dashboard/watcher/hazard-profile.js'));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gw-installed-'));
 try{
  for(const name of ['weather-watcher.js','hazard-profile.js','background-radar.js','storm-radar-math.js'])fs.copyFileSync(path.join(root,'weather-dashboard/watcher',name),path.join(dir,name));
  const profile=profilePath?H.validateHazardProfile(JSON.parse(fs.readFileSync(profilePath,'utf8'))):H.validateHazardProfile({schemaVersion:1,location:{lat:33.7879,lon:-117.8531},enabled:H.HAZARD_DEFAULT_ENABLED,thresholds:H.HAZARD_DEFAULT_THRESHOLDS});
  const source=path.join(dir,'import.json');fs.writeFileSync(source,JSON.stringify(profile));
  const config=JSON.stringify({lat:0,lon:0,telegramToken:'fixture-only',telegramChatId:'fixture-only',alertCooldownMinutes:180});fs.writeFileSync(path.join(dir,'config.json'),config);
  const run=(args)=>{const r=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout};
  run([path.join(dir,'weather-watcher.js'),'--import-hazards',source]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'hazards.json'))),profile);
  assert.equal(fs.readFileSync(path.join(dir,'config.json'),'utf8'),config);
  const now=Date.UTC(2026,11,7,12,30),base=Math.floor(now/3600000)*3600;
  const hourly={time:Array.from({length:7},(_,i)=>base+i*3600),wind_speed_10m:Array(7).fill(22),wind_gusts_10m:Array(7).fill(35),uv_index:Array(7).fill(7),apparent_temperature:Array(7).fill(98),us_aqi:Array(7).fill(120),precipitation_probability:Array(7).fill(0)};
  fs.writeFileSync(path.join(dir,'stub.cjs'),`const Module=require('module'),load=Module._load;Module._load=function(id,...args){return id==='./background-radar'?{readRadar:async()=>({assessment:{state:'clear'},latest:${now}})}:load.call(this,id,...args)};Date.now=()=>${now};global.fetch=async(url,opts)=>{if(url.includes('api.telegram.org')){console.log('CAPTURE '+JSON.parse(opts.body).text);return {ok:true}}if(!url.includes('point=${profile.location.lat},${profile.location.lon}')&&!url.includes('latitude=${profile.location.lat}&longitude=${profile.location.lon}'))throw Error('wrong location');return {ok:true,json:async()=>url.includes('api.weather.gov')?{features:[]}:{hourly:${JSON.stringify(hourly)}}}};`);
  const args=['-r',path.join(dir,'stub.cjs'),path.join(dir,'weather-watcher.js')];
  const output=run(args),sent=output.split('\n').filter(l=>l.startsWith('CAPTURE '));
  const expected=H.evaluateHazards(hourly,profile,now,true).items;
  assert.equal(sent.length,expected.length);
  for(const item of expected)assert.ok(sent.some(t=>t.includes(item.text)),item.text);
  assert.equal(run(args).includes('CAPTURE '),false,'re-running must respect persisted cooldowns');
  // A new import must take effect on the next check without editing the credential config.
  const disabled={...profile,enabled:Object.fromEntries(Object.keys(profile.enabled).map(k=>[k,false]))};
  fs.writeFileSync(source,JSON.stringify(disabled));run([path.join(dir,'weather-watcher.js'),'--import-hazards',source]);
  assert.equal(run(args).includes('CAPTURE '),false);assert.equal(fs.readFileSync(path.join(dir,'config.json'),'utf8'),config);
  fs.writeFileSync(source,'{"schemaVersion":99}');const invalid=spawnSync(process.execPath,[path.join(dir,'weather-watcher.js'),'--import-hazards',source],{encoding:'utf8'});assert.notEqual(invalid.status,0);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'hazards.json'))),disabled);
  console.log(`PASS installed watcher: profile import, ${sent.length} matching captured alerts, credentials preserved, persistent cooldown, re-import, invalid-file rejection`);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={installAcceptance};
if(require.main===module)installAcceptance(path.resolve(process.argv[2]||'.'),process.argv[3]);

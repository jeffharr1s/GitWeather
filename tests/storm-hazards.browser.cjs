const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {installAcceptance}=require('./hazard-install.cjs');
const root=path.resolve(process.argv[2]||'.');
const html=fs.readFileSync(path.join(root,'weather-dashboard/weather-dashboard.html'),'utf8');
const panel=html.match(/<div class="storm-panel" id="stormPanel">[\s\S]*?<\/div><\/div><\/div>/)[0];
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(html.replace(/\ninit\(\);/,'\n// Startup disabled for deterministic hazard fixture.'));});
async function setup(page){
 await page.evaluate(panel=>{
  document.getElementById('mainContent').innerHTML='<div class="radar-section radar-storm"><div class="radar-map-wrap" style="height:700px">'+panel+'</div></div>';
  window.fixturePush=[];stormPush=t=>window.fixturePush.push(t);stormSay=()=>{};
  const time=Array.from({length:7},(_,i)=>Math.floor(Date.now()/3600000)*3600+i*3600);
  storm={prefs:stormPreferences(),thresholds:stormThresholds(),voice:false,frames:[],startTs:Date.now(),next:Date.now(),hint:'',said:'',hazardTs:Date.now(),hazardSent:{},hazardData:{hourly:{time,wind_speed_10m:Array(7).fill(22),wind_gusts_10m:Array(7).fill(35),uv_index:Array(7).fill(7),apparent_temperature:Array(7).fill(98)}},airTs:Date.now(),airData:{hourly:{time,us_aqi:Array(7).fill(120)}},officialTs:Date.now(),officialAlerts:[]};
  renderStormSettings();stormCheckHazards(storm);renderStorm();
 },panel);
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gw-browser-profile-'));
 try{for(const width of [1480,375]){
  const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);await setup(page);
  assert.match(await page.locator('#stormHazards').innerText(),/gusts 35 mph now/);
  assert.match(await page.locator('#stormHazards').innerText(),/US AQI 120/);
  assert.match(await page.locator('#stormBig').innerText(),/WIND ALERT/);
  assert.equal(await page.evaluate(()=>fixturePush.length),4);
  await page.locator('#stormPanel > details > summary').click();
  await page.locator('#stormThreshold-windMph').fill('40');
  await page.getByRole('button',{name:'Export for background watcher'}).click();
  assert.match(await page.locator('#stormSettingsStatus').innerText(),/Save your threshold changes/);
  await page.getByRole('button',{name:'Save thresholds',exact:true}).click();
  assert.doesNotMatch(await page.locator('#stormHazards').innerText(),/gusts/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.wk_storm_thresholds).windMph),40);
  await page.locator('#stormThreshold-heatF').fill('20');
  await page.getByRole('button',{name:'Save thresholds',exact:true}).click();
  assert.match(await page.locator('#stormSettingsStatus').innerText(),/Cold threshold must be below/);
  assert.equal(await page.evaluate(()=>storm.thresholds.heatF),95);
  await page.locator('#stormThreshold-heatF').fill('95');
  await page.getByRole('button',{name:'Save thresholds',exact:true}).click();
  await page.locator('#stormPref-wind').uncheck();
  assert.equal(await page.evaluate(()=>fixturePush.length),4,'settings must not repeat unchanged hazards');
  await page.locator('#stormPref-aqi').uncheck();
  assert.doesNotMatch(await page.locator('#stormHazards').innerText(),/US AQI/);
  await page.locator('#stormPref-aqi').check();
  assert.match(await page.locator('#stormHazards').innerText(),/US AQI/);
  const downloadReady=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export for background watcher'}).click();
  const download=await downloadReady,profilePath=path.join(dir,`profile-${width}.json`);await download.saveAs(profilePath);
  const profile=JSON.parse(fs.readFileSync(profilePath));assert.equal(profile.schemaVersion,1);assert.equal(profile.enabled.wind,false);assert.equal(profile.thresholds.windMph,40);assert.equal(profile.telegramToken,undefined);
  installAcceptance(root,profilePath);
  await page.evaluate(()=>{storm.hazardData.hourly.wind_speed_10m=[5];storm.hazardData.hourly.wind_gusts_10m=[8];storm.prefs.wind=true;stormCheckHazards(storm)});
  assert.match(await page.locator('#stormHazards').innerText(),/incomplete forecast data: wind/);
  await page.evaluate(()=>{storm.airTs=Date.now()-31*60000;stormCheckHazards(storm)});
  assert.match(await page.locator('#stormHazards').innerText(),/Air quality unavailable or stale/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.locator('#stormPanel').evaluate(el=>el.getBoundingClientRect().right<=innerWidth),true);
  await page.reload();await setup(page);
  assert.equal(await page.locator('#stormPref-wind').isChecked(),false);
  assert.equal(await page.locator('#stormThreshold-windMph').inputValue(),'40');
  assert.deepEqual(errors,[]);
  console.log(`PASS ${width}px: combined hazards/AQI, valid/invalid thresholds, switches, reload persistence, browser export → installed watcher, incomplete/stale data, layout, zero page errors`);
  await context.close();
 }}finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

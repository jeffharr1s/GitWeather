const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(process.argv[2]||'.');
const html=fs.readFileSync(path.join(root,'weather-dashboard/weather-dashboard.html'),'utf8');
// Exercise the real page script and Storm Mode controls with controlled weather and map boundaries.
const panel=html.match(/<div class="storm-panel" id="stormPanel">[\s\S]*?<\/div><\/div><\/div>/)[0];
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(html.replace(/\ninit\(\);/,'\n// Startup disabled for deterministic hazard fixture.'));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 try{for(const width of [1480,375]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.evaluate(panel=>{
 document.getElementById('mainContent').innerHTML='<div class="radar-section radar-storm"><div class="radar-map-wrap" style="height:700px">'+panel+'</div></div>';
 // All alert transports are captured; no account messages or real audio are sent.
 window.fixturePush=[];stormPush=t=>window.fixturePush.push(t);stormSay=()=>{};
 storm={prefs:stormPreferences(),voice:false,frames:[],startTs:Date.now(),next:Date.now(),hint:'',said:'',hazardTs:Date.now(),hazardSent:{},hazardData:{hourly:{time:[Math.floor(Date.now()/1000)],wind_speed_10m:[22],wind_gusts_10m:[35],uv_index:[7],apparent_temperature:[98]}},officialTs:Date.now(),officialAlerts:[]};
 for(const key of Object.keys(storm.prefs))document.getElementById('stormPref-'+key).checked=storm.prefs[key];
 stormCheckHazards(storm);renderStorm();
 },panel);
 await page.locator('#stormHazards').filter({hasText:'gusts 35 mph now'}).waitFor();
 assert.match(await page.locator('#stormHazards').innerText(),/High UV 7/);
 assert.match(await page.locator('#stormBig').innerText(),/WIND ALERT/);
 assert.equal(await page.evaluate(()=>fixturePush.length),3);
 await page.locator('#stormPanel summary').click();
 await page.locator('#stormPref-wind').uncheck();
 assert.doesNotMatch(await page.locator('#stormHazards').innerText(),/gusts/);
 assert.equal(await page.evaluate(()=>fixturePush.length),3,'unrelated switches must not repeat alerts');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.wk_storm_hazards).wind),false);
 await page.evaluate(()=>{storm.hazardTs=Date.now()-31*60000;stormCheckHazards(storm)});
 assert.match(await page.locator('#stormHazards').innerText(),/unavailable or stale/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await page.locator('#stormPanel').evaluate(el=>el.getBoundingClientRect().right<=innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log(`PASS ${width}px: combined hazards, wind toggle, persistence, deduplication, stale data, layout, zero page errors`);
 await context.close();
 }}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

const fs=require('node:fs');
const file='weather-dashboard/weather-dashboard.html';
let html=fs.readFileSync(file,'utf8');
for(const [prefix,name] of [['HAZARD-PROFILE','hazard-profile'],['RADAR-MATH','storm-radar-math']]){
 const start='// '+prefix+'-START',end='// '+prefix+'-END';
 const source=fs.readFileSync('weather-dashboard/watcher/'+name+'.js','utf8').trimEnd();
 const from=html.indexOf(start),to=html.indexOf(end,from);
 if(from<0||to<from)throw new Error('Missing '+prefix+' markers');
 const generated=start+'\n'+source+'\n';
 if(process.argv.includes('--check')){if(html.slice(from,to)!==generated)throw new Error(prefix+' stale; run node scripts/sync-hazards.cjs');}
 else html=html.slice(0,from)+generated+html.slice(to);
}
if(process.argv.includes('--check'))console.log('PASS shared hazard/radar source matches inline blocks');
else fs.writeFileSync(file,html);

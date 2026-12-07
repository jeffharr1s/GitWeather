const fs=require('node:fs');
const file='weather-dashboard/weather-dashboard.html';
const start='// HAZARD-PROFILE-START',end='// HAZARD-PROFILE-END';
const html=fs.readFileSync(file,'utf8'),source=fs.readFileSync('weather-dashboard/watcher/hazard-profile.js','utf8').trimEnd();
const from=html.indexOf(start),to=html.indexOf(end,from);
if(from<0||to<from)throw new Error('Missing inline hazard profile markers');
const generated=start+'\n'+source+'\n';
if(process.argv.includes('--check')){
  if(html.slice(from,to)!==generated)throw new Error('Inline hazard profile is stale. Run node scripts/sync-hazards.cjs');
  console.log('PASS shared/inline hazard logic match');
}else fs.writeFileSync(file,html.slice(0,from)+generated+html.slice(to));

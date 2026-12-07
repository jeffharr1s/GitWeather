const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('weather-dashboard/weather-dashboard.html','utf8');
let count=0;
for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)){new vm.Script(script[1]);count++}
for(const file of ['vercel.json','weather-dashboard/vercel.json','weather-dashboard/watcher/config.example.json'])JSON.parse(fs.readFileSync(file,'utf8'));
const version=html.match(/const APP_VERSION='(\d+\.\d+\.\d+)'/)[1];
for(const file of ['CHANGELOG.md','RELEASE-NOTES.md'])if(!fs.readFileSync(file,'utf8').includes(version))throw Error(`${file} missing ${version}`);
console.log(`PASS: ${count} inline scripts compile, three JSON files parse, release documents match v${version}`);

require('node:child_process').execFileSync(process.execPath,['scripts/sync-hazards.cjs','--check'],{stdio:'inherit'});

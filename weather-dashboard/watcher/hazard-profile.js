// Shared source for Node and the dashboard's generated inline hazard block.
const HAZARD_DEFAULT_THRESHOLDS = Object.freeze({windMph:10,uv:6,heatF:95,coldF:32,aqi:101,rainPct:10});
const HAZARD_DEFAULT_ENABLED = Object.freeze({rain:true,wind:true,uv:true,heat:true,cold:true,aqi:true,official:true});
const HAZARD_LIMITS = Object.freeze({windMph:[0,200,0.1],uv:[0,30,0.1],heatF:[-100,160,1],coldF:[-100,160,1],aqi:[1,500,1],rainPct:[1,100,1]});
const HAZARD_RULES = Object.freeze({wind:{field:'wind_speed_10m',threshold:'windMph'},uv:{field:'uv_index',threshold:'uv'},heat:{field:'apparent_temperature',threshold:'heatF'},cold:{field:'apparent_temperature',threshold:'coldF'},aqi:{field:'us_aqi',threshold:'aqi'},rain:{field:'precipitation_probability',threshold:'rainPct'}});

function validateHazardThresholds(input){
  if(!input||Array.isArray(input)||typeof input!=='object')throw new Error('Thresholds must be an object.');
  const out={};
  for(const [key,[min,max,step]] of Object.entries(HAZARD_LIMITS)){
    const v=input[key];
    if(!Number.isFinite(v)||v<min||v>max||Math.abs(v/step-Math.round(v/step))>1e-7)throw new Error(`${key} must be ${min}–${max}, in steps of ${step}.`);
    out[key]=v;
  }
  if(out.coldF>=out.heatF)throw new Error('Cold threshold must be below heat threshold.');
  return out;
}
function validateHazardProfile(input){
  if(input?.schemaVersion!==1)throw new Error('Unsupported hazard profile schema; expected 1.');
  const enabled={};
  for(const key of Object.keys(HAZARD_DEFAULT_ENABLED)){
    if(typeof input.enabled?.[key]!=='boolean')throw new Error(`Missing or invalid ${key} switch.`);
    enabled[key]=input.enabled[key];
  }
  const lat=input.location?.lat,lon=input.location?.lon;
  if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180)throw new Error('Profile location must contain valid latitude and longitude.');
  // Return an allowlist: credentials and unknown properties never reach an export or saved profile.
  return {schemaVersion:1,location:{lat,lon},enabled,thresholds:validateHazardThresholds(input.thresholds)};
}
function hazardTimeText(at,now){
  return at<=now?'now':`around ${new Date(at).toLocaleString('en-US',{weekday:'short',hour:'numeric',minute:'2-digit'})}`;
}
function evaluateHazards(hourly,profile,now=Date.now(),includeRain=false){
  const items=[],missing=[],base=Math.floor(now/3600000)*3600;
  const times=Array.isArray(hourly?.time)?hourly.time:[];
  // Seven hourly model slots cover the current hour through the six-hour horizon.
  const indexes=Array.from({length:7},(_,i)=>times.indexOf(base+i*3600));
  for(const [key,rule] of Object.entries(HAZARD_RULES)){
    if(!profile.enabled[key]||(key==='rain'&&!includeRain))continue;
    let incomplete=false,hit=null;
    for(const i of indexes){
      const v=i>=0?hourly[rule.field]?.[i]:null,gust=i>=0?hourly.wind_gusts_10m?.[i]:null;
      if(!Number.isFinite(v)||(key==='wind'&&!Number.isFinite(gust)))incomplete=true;
      const limit=profile.thresholds[rule.threshold];
      const matches=key==='wind'?(Number.isFinite(v)&&v>limit)||(Number.isFinite(gust)&&gust>limit):Number.isFinite(v)&&(key==='cold'?v<=limit:v>=limit);
      if(hit||!matches)continue;
      const at=times[i]*1000,round=n=>Number.isFinite(n)?Math.round(n*10)/10:'unknown';
      const value=key==='wind'?`Wind ${round(v)} mph; gusts ${round(gust)} mph`:key==='uv'?`UV index ${round(v)}`:key==='aqi'?`Air quality: US AQI ${round(v)}`:key==='rain'?`Rain chance ${round(v)}%`:`${key==='heat'?'Heat alert':'Cold alert'}: feels like ${round(v)}°F`;
      const tip={wind:'Secure loose items and use caution outdoors.',uv:'Use sun protection and seek shade.',heat:'Keep cool and limit exertion.',cold:'Dress warmly and limit exposure.',aqi:'Consider reducing outdoor exposure, especially if sensitive.',rain:'Prepare for possible rain.'}[key];
      hit={key,at,text:`${value} ${hazardTimeText(at,now)}. ${tip} Hourly model forecast.`};
    }
    if(incomplete)missing.push(key);
    if(hit)items.push(hit);
  }
  return {items,missing};
}
function officialHazards(json,now=Date.now()){
  const seen=new Set();
  return (Array.isArray(json?.features)?json.features:[]).flatMap(f=>{
    const a=f?.properties;
    if(!a?.event||a.status==='Test'||a.messageType==='Cancel')return [];
    const end=Date.parse(a.ends||a.expires||'');
    if(!Number.isFinite(end)||end<=now)return [];
    const key='official:'+a.event+':'+(a.headline||'')+':'+(a.onset||a.effective||'');
    if(seen.has(key))return [];seen.add(key);
    return [{key,at:Date.parse(a.onset||a.effective)||now,text:`NWS ${a.event}: ${a.headline||'Check the official warning details.'}`}];
  });
}
if(typeof module!=='undefined'&&module.exports)module.exports={HAZARD_DEFAULT_THRESHOLDS,HAZARD_DEFAULT_ENABLED,HAZARD_LIMITS,validateHazardThresholds,validateHazardProfile,evaluateHazards,officialHazards};

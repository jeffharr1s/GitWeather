const {inflateSync}=require('node:zlib');
const M=require('./storm-radar-math');
const ENDPOINT='https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS';
function crc32(data){let c=0xffffffff;for(const b of data){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
// NOAA's small noninterlaced, 8-bit RGB/RGBA/indexed PNGs. Reject unsupported or corrupt data.
function decodePng(buffer){
  if(buffer.length>2*1024*1024||!buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid radar PNG');
  let width,height,type,palette,alpha,ended=false;const chunks=[];
  for(let at=8;at+12<=buffer.length;){
    const n=buffer.readUInt32BE(at),tag=buffer.toString('ascii',at+4,at+8),end=at+8+n;
    if(end+4>buffer.length||crc32(buffer.subarray(at+4,end))!==buffer.readUInt32BE(end))throw Error('Corrupt PNG chunk');
    const data=buffer.subarray(at+8,end);
    if(tag==='IHDR'){
      if(width||n!==13)throw Error('Invalid PNG header');
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);type=data[9];
      if(width!==M.STORM_N||height!==M.STORM_N||data[8]!==8||![2,3,6].includes(type)||data[10]||data[11]||data[12])throw Error('Unsupported radar PNG format');
    }else if(tag==='PLTE')palette=data;
    else if(tag==='tRNS')alpha=data;
    else if(tag==='IDAT')chunks.push(data);
    else if(tag==='IEND'){ended=true;break}
    else if(tag[0]===tag[0].toUpperCase())throw Error('Unsupported critical PNG chunk');
    at=end+4;
  }
  if(!width||!ended||!chunks.length||(type===3&&(!palette||palette.length%3)))throw Error('Incomplete PNG');
  const channels=type===6?4:type===2?3:1,stride=width*channels;
  const raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*height});
  if(raw.length!==(stride+1)*height)throw Error('Invalid PNG raster length');
  const pixels=Buffer.alloc(stride*height),dbz=new Float32Array(width*height);
  const paeth=(a,b,c)=>{const p=a+b-c,aa=Math.abs(p-a),bb=Math.abs(p-b),cc=Math.abs(p-c);return aa<=bb&&aa<=cc?a:bb<=cc?b:c};
  for(let y=0;y<height;y++){
    const filter=raw[y*(stride+1)];if(filter>4)throw Error('Invalid PNG filter');
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x>=channels?pixels[i-channels]:0,b=y?pixels[i-stride]:0,c=y&&x>=channels?pixels[i-stride-channels]:0;
      const predictor=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter];pixels[i]=(raw[y*(stride+1)+1+x]+predictor)&255;
    }
  }
  for(let i=0;i<dbz.length;i++){
    const at=i*channels;
    if(type===3){const k=pixels[at];if(k*3+2>=palette.length)throw Error('Invalid palette index');dbz[i]=M.stormDbz(palette[k*3],palette[k*3+1],palette[k*3+2],alpha?.[k]??255)}
    else {const r=pixels[at],g=pixels[at+1],b=pixels[at+2];const transparent=type===2&&alpha?.length===6&&r===alpha.readUInt16BE(0)&&g===alpha.readUInt16BE(2)&&b===alpha.readUInt16BE(4);dbz[i]=M.stormDbz(r,g,b,transparent?0:type===6?pixels[at+3]:255)}
  }
  return dbz;
}
function radarBox(lat,lon){
  const R=6378137,r=Math.PI/180,x=R*lon*r,y=R*Math.log(Math.tan(Math.PI/4+lat*r/2)),h=M.STORM_HALF_MI*1609.344/Math.cos(lat*r);
  if(!Number.isFinite(y)||Math.abs(lat)>80)throw Error('Radar map unsupported at this latitude');
  return [x-h,y-h,x+h,y+h].map(Math.round).join(',');
}
async function radarBytes(url,maxBytes,fetcher=fetch){
  const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error(`Radar HTTP ${response.status}`);
  const reader=response.body.getReader(),parts=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes)throw Error('Radar response too large');parts.push(Buffer.from(value))}}
  finally{await reader.cancel().catch(()=>{})}
  return Buffer.concat(parts);
}
async function readRadar(lat,lon,now=Date.now(),get=radarBytes){
  const started=Date.now();
  const text=(await get(ENDPOINT+'&version=1.3.0&request=GetCapabilities',2*1024*1024)).toString('utf8');
  const dimension=text.match(/<Dimension[^>]*name="time"[^>]*>([^<]+)</);
  const times=(dimension?.[1].split(',')||[]).map(t=>Date.parse(t.trim())).filter(Number.isFinite).sort((a,b)=>a-b);
  const latest=times.at(-1);if(!latest||latest>now+120000||now-latest>10*60000)throw Error('Radar stale or unavailable');
  const wanted=[20,10,0].map(lag=>times.reduce((best,t)=>Math.abs(t-(latest-lag*60000))<Math.abs(best-(latest-lag*60000))?t:best));
  const bbox=radarBox(lat,lon),frames=await Promise.all([...new Set(wanted)].map(async t=>{
    const url=ENDPOINT+`&version=1.1.1&request=GetMap&layers=conus_bref_qcd&styles=&srs=EPSG:3857&bbox=${bbox}&width=240&height=240&format=image/png&transparent=true&time=${encodeURIComponent(new Date(t).toISOString())}`;
    return {t,dbz:decodePng(await get(url,2*1024*1024))};
  }));
  if(Date.now()-started>10*60000)throw Error('Radar check took too long');
  const assessment=M.stormAssess(frames.at(-1).dbz,M.stormMotion(frames),(now-latest)/60000);
  return {assessment,latest};
}
module.exports={decodePng,crc32,radarBox,radarBytes,readRadar};

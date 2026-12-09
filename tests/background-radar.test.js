const test=require('node:test'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const R=require('../weather-dashboard/watcher/background-radar'),M=require('../weather-dashboard/watcher/storm-radar-math');
function chunk(name,data){const n=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(R.crc32(Buffer.concat([n,data])));return Buffer.concat([size,n,data,crc])}
function png(filter=0){
 const n=240,bpp=4,stride=n*bpp,raw=Buffer.alloc((stride+1)*n),pixels=Buffer.alloc(n*n*bpp),header=Buffer.alloc(13);
 header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=6;
 for(let i=0;i<n*n;i++){pixels[i*4]=14;pixels[i*4+1]=209;pixels[i*4+2]=20;pixels[i*4+3]=i%5===0?0:255}
 const paeth=(a,b,c)=>{const p=a+b-c,aa=Math.abs(p-a),bb=Math.abs(p-b),cc=Math.abs(p-c);return aa<=bb&&aa<=cc?a:bb<=cc?b:c};
 for(let y=0;y<n;y++){raw[y*(stride+1)]=filter;for(let x=0;x<stride;x++){const i=y*stride+x,a=x>=bpp?pixels[i-bpp]:0,b=y?pixels[i-stride]:0,c=y&&x>=bpp?pixels[i-stride-bpp]:0;raw[y*(stride+1)+1+x]=(pixels[i]-[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter])&255}}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
test('Node PNG decoder matches NOAA palette with every PNG row filter and transparency',()=>{
 for(let f=0;f<=4;f++){const d=R.decodePng(png(f));assert.equal(d.length,57600);assert.equal(d[0],-99);assert.equal(d[1],22.5);assert.equal(d[5000],-99)}
});
test('PNG decoder rejects corrupt, truncated, oversized and unsupported input',()=>{
 const p=png();p[40]^=1;assert.throws(()=>R.decodePng(p),/Corrupt/);assert.throws(()=>R.decodePng(png().subarray(0,50)));assert.throws(()=>R.decodePng(Buffer.alloc(3*1024*1024)));assert.throws(()=>R.decodePng(Buffer.from('not a PNG')));
});
test('stale radar never produces a distance or countdown; one scan yields no fabricated motion',async()=>{
 const now=Date.now();await assert.rejects(R.readRadar(33,-117,now,async()=>Buffer.from(`<Dimension name="time">${new Date(now-11*60000).toISOString()}</Dimension>`)),/stale/);
 const one=await R.readRadar(33,-117,now,async url=>url.includes('GetCapabilities')?Buffer.from(`<Dimension name="time">${new Date(now).toISOString()}</Dimension>`):png());assert.equal(one.assessment.state,'here');assert.equal(one.assessment.eta,undefined);
});
test('radar stream limits and HTTP failures are bounded',async()=>{
 await assert.rejects(R.radarBytes('fixture',10,async()=>({ok:false,status:503})),/503/);
 let cancelled=false;await assert.rejects(R.radarBytes('fixture',2,async()=>({ok:true,body:{getReader(){return {read:async()=>({done:false,value:Buffer.alloc(3)}),cancel:async()=>{cancelled=true}}}}})),/too large/);assert.ok(cancelled);
 assert.throws(()=>R.radarBox(89,0),/unsupported/);
});
test('shared storm math persists and restores alert distance sentinels',()=>{
 const talk=JSON.parse(JSON.stringify(M.stormNewTalk()));for(const k of ['level','pushed','near'])if(talk[k]===null)talk[k]=Infinity;
 const out=M.stormTalk(talk,{state:'approaching',dist:5,bearing:270,dbz:30,mph:20,eta:15,lo:10,hi:20},Date.now());assert.ok(out.push);assert.match(out.say,/5 miles/);
});

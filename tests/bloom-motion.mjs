import assert from 'node:assert/strict';
import {createBloom,floatBloom} from '../source/blooms.mjs';
import {WaterField} from '../source/field.mjs';
const dt=1/120, w=2560,h=1355,x=w*.925,y=h*.27, still=()=>0;
const p=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const flowers=[0,1,2,3].map(i=>createBloom(w/2,h/2,41,i));
for(let i=1;i<=240;i++)for(const a of flowers)floatBloom(a,dt,i*dt,still,w,h);
const paths=flowers.map(a=>[a.x-w/2,a.y-h/2]);
console.log('quiet paths in 2 s',paths.map(a=>a.map(x=>+x.toFixed(2))));
assert.ok(paths.every(v=>Math.hypot(...v)>=14 && Math.hypot(...v)<25),'visible, gentle idle drift');
assert.ok(paths.some(v=>v[0]>0)&&paths.some(v=>v[0]<0)&&paths.some(v=>v[1]>0)&&paths.some(v=>v[1]<0),'different directions');
function reaction(w,h,dx,dy,low=false,kind='click'){
 const x=w*.78,y=h*.28, f=new WaterField(w,h,low),a=createBloom(x,y,41,1),b=createBloom(x,y,41,1);
 if(kind==='click')f.drop(x+dx,y+dy);else f.stroke(x-70,y+22,x+70,y+22,360);
 const sample=f.heightAt.bind(f);let peak={tilt:0,lift:0,drift:0,jump:0,first:0,forward:0,rebound:0};let last={x,y};
 for(let i=1;i<=480;i++){
  if(!f.quiet)f.step();
  floatBloom(a,dt,i*dt,sample,w,h);floatBloom(b,dt,i*dt,still,w,h);
  const tilt=Math.hypot(a.tiltX,a.tiltY);
  peak.tilt=Math.max(peak.tilt,tilt);peak.lift=Math.max(peak.lift,Math.abs(a.lift));
  peak.drift=Math.max(peak.drift,p(a,b));peak.jump=Math.max(peak.jump,p(a,last));
  peak.forward=Math.max(peak.forward,((a.x-b.x)*-dx+(a.y-b.y)*-dy)/Math.hypot(dx,dy)||0);
  if(i===1)peak.first=tilt;
  last={x:a.x,y:a.y};
 }
 peak.tail=p(a,b);peak.finalTilt=Math.hypot(a.tiltX,a.tiltY);peak.finalLift=Math.abs(a.lift);
 console.log(kind,w,low,dx,dy,JSON.stringify(peak));
 return peak;
}
const close=reaction(w,h,28,12);
assert.ok(close.tilt>=.10 && close.tilt<=.32 && close.lift>=2 && close.lift<=8,'nearby ripple should noticeably lean and lift the bloom');
assert.ok(close.drift>=3 && close.drift<=25 && close.tail>=2 && close.forward>=2,'ripple should leave a visible outward trajectory change');
assert.ok(close.first<.004 && close.jump<1.1 && close.finalTilt<.02 && close.finalLift<.3,'no jump or lasting tilt');
const mid=reaction(w,h,70,30);
const far=reaction(w,h,190,0);
assert.ok(mid.drift>=2 && mid.drift<close.drift && far.drift<mid.drift,'response fades with distance');
const opposite=reaction(w,h,-28,-12);
assert.ok(opposite.forward>=1.5,'approach from opposite side also pushes outward');
const sweep=reaction(w,h,0,1,false,'wake');
assert.ok(sweep.drift>=2&&sweep.jump<1.1,'wake should shift flower without jump');
const phone=reaction(390,844,28,12,true);
assert.ok(phone.drift>=1.5&&phone.jump<1.1,'phone gets visible bounded movement');
const edge=createBloom(24,24,45,1);
let prev={...edge};
for(let i=1;i<=2400;i++){
 floatBloom(edge,dt,i*dt,still,320,680);
 assert.ok(edge.x>=23.85 && edge.x<=320-23.85 && edge.y>=23.85 && edge.y<=680-23.85);
 assert.ok(p(edge,prev)<1.1,'edge turnaround must not snap location');
 prev={x:edge.x,y:edge.y};
}

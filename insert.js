import * as THREE from 'three';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {decalSection,Manifold,CrossSection,toGeometry} from './cut.js';

const app=window.app, $=id=>document.getElementById(id);

// Optional handling frame: a thin border around the insert with a grip tab,
// joined to every piece by two breakaway bridges at half thickness.
function frameSolid(cs,t){
 const gap=2, fw=3, bw=0.6; // gap to insert, frame width, bridge width (mm)
 const b=cs.bounds();
 const x0=b.min[0]-gap,x1=b.max[0]+gap,y0=b.min[1]-gap,y1=b.max[1]+gap,ym=(y0+y1)/2;
 const rect=(ax,ay,bx,by)=>CrossSection.square([bx-ax,by-ay]).translate([ax,ay]);
 const frame=rect(x0-fw,y0-fw,x1+fw,y1+fw).subtract(rect(x0,y0,x1,y1))
  .add(rect(x1+fw,ym-6,x1+fw+20,ym+6)); // 20 x 12 mm grip tab
 const bars=[];
 for(const piece of cs.decompose()){ // each letter or separate part
  const pts=piece.toPolygons().flat();
  const top=pts.reduce((a,p)=>p[1]>a[1]?p:a), bot=pts.reduce((a,p)=>p[1]<a[1]?p:a);
  bars.push(rect(top[0]-bw/2,top[1]-0.3,top[0]+bw/2,y1+0.5)); // to the frame above
  bars.push(rect(bot[0]-bw/2,y0-0.5,bot[0]+bw/2,bot[1]+0.3)); // to the frame below
 }
 return Manifold.union([Manifold.extrude(frame,t),Manifold.extrude(CrossSection.union(bars),t*0.5)]);
}

// Recommended insert thickness: about 1/25 of the tube radius,
// never under 0.6 mm (3-4 solid layers) and capped at 1.5 mm. Rule of thumb only.
function recommendThickness(){
 const el=$('recThick');
 if($('mode').value!=='cyl'||!app.hitPoint){
  el.textContent='Recommended thickness: place the decal on a tube first.';el.style.color='#aaa';return null;
 }
 const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
 const r=Math.hypot(app.hitPoint.x-c.x,app.hitPoint.y-c.y);
 const rec=Math.min(1.5,Math.max(0.6,r/25));
 const t=+$('thick').value;
 const warn=t>rec*1.3?' Warning: thicker than recommended, may be hard to bend.'
  :t<0.6?' Warning: under 0.6 mm may be fragile.':'';
 el.textContent=`Recommended: ${rec.toFixed(2)} mm (tube radius ${r.toFixed(1)} mm).${warn}`;
 el.style.color=warn?'#fb4':'#9f9';
 return rec;
}
setInterval(recommendThickness,500); // keeps the readout current as you select and place decals
$('useRec').onclick=()=>{
 const rec=recommendThickness();if(!rec)return;
 $('thick').value=rec.toFixed(2);
 $('depth').value=rec.toFixed(2); // pocket depth follows, so the insert sits flush
};

// Flat outline at model scale, with bend compensation on a cylinder.
function flatSection(){
 let cs=decalSection();
 // Optional test flag: pull every edge of the insert in by a set amount.
 if($('shrinkOn').checked)cs=cs.offset(-(+$('shrink').value),'Round');
 const t=+$('thick').value;
 if($('mode').value==='cyl' && $('neutral').checked && app.hitPoint){
  const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
  const hp=app.hitPoint, r=Math.hypot(hp.x-c.x,hp.y-c.y);
  cs=cs.scale([(r-t/2)/r,1]); // shorten along the wrap direction only
 }
 return cs;
}

function download(data,name,type){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data],{type}));
 a.download=name; a.click();
}

// The printable insert for the selected decal, with the frame if ticked.
export function buildInsert(){
 const t=+$('thick').value, cs=flatSection();
 const insert=Manifold.extrude(cs,t);
 const frame=$('frameOn').checked?frameSolid(cs,t):null;
 return {insert,frame};
}

$('insStl').onclick=()=>{
 if(!app.svgShapes)return app.status('Load an SVG first.');
 const {insert,frame}=buildInsert();
 const solid=frame?Manifold.union([insert,frame]):insert;
 const data=new STLExporter().parse(new THREE.Mesh(toGeometry(solid)),{binary:true});
 download(data,'insert.stl','model/stl');
};

$('insSvg').onclick=()=>{
 if(!app.svgShapes)return app.status('Load an SVG first.');
 const cs=flatSection(), b=cs.bounds();
 const w=b.max[0]-b.min[0], h=b.max[1]-b.min[1];
 // Flip y back to SVG's downward axis and shift to the origin.
 const d=cs.toPolygons().map(poly=>'M'+poly.map(([x,y])=>
  `${(x-b.min[0]).toFixed(3)},${(b.max[1]-y).toFixed(3)}`).join('L')+'Z').join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(3)}mm" height="${h.toFixed(3)}mm" viewBox="0 0 ${w.toFixed(3)} ${h.toFixed(3)}"><path d="${d}" fill="black" fill-rule="nonzero"/></svg>`;
 download(svg,'insert.svg','image/svg+xml');
 app.status(`Insert: ${w.toFixed(2)} x ${h.toFixed(2)} mm, ${$('thick').value} mm thick.`);
};

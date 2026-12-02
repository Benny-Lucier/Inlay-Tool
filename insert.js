import * as THREE from 'three';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {decalSection,colourSections,Manifold,CrossSection,toGeometry,conformParts} from './cut.js';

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
  // Points come back as {x,y} in this Manifold version ([x,y] in others): read both.
  const pts=piece.toPolygons().flat().map(q=>[q.x??q[0],q.y??q[1]]);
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

// Bend compensation: shorten along the wrap direction so the middle of the insert
// matches the pocket once bent. Returns the x scale factor (1 when off).
function bendFactor(){
 const t=+$('thick').value;
 if($('mode').value!=='cyl'||!$('neutral').checked||!app.hitPoint)return 1;
 const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
 const hp=app.hitPoint, r=Math.hypot(hp.x-c.x,hp.y-c.y);
 return (r-t/2)/r;
}
// Flat outline at model scale, with the shrink option and bend compensation.
function flatSection(){
 let cs=decalSection();
 // Optional test flag: pull every edge of the insert in by a set amount.
 if($('shrinkOn').checked)cs=cs.offset(-(+$('shrink').value),'Round');
 return cs.scale([bendFactor(),1]);
}
// Colour regions inside the flat outline: no overlaps, and any hairline gaps
// left by tracing go to the largest colour, so together they fill the outline exactly.
function colourParts(flat){
 const cols=colourSections();if(!cols)return null;
 const k=bendFactor();let taken=null;const parts=[];
 for(const c of cols){
  let cs=c.cs.scale([k,1]).intersect(flat);
  if(taken)cs=cs.subtract(taken);
  taken=taken?taken.add(cs):cs;
  parts.push({name:c.name,hex:c.hex,cs});
 }
 const gap=taken?flat.subtract(taken):flat;
 if(parts.length&&!gap.isEmpty()){
  const big=parts.reduce((a,p)=>p.cs.area()>a.cs.area()?p:a);
  big.cs=big.cs.add(gap);
 }
 return parts.filter(p=>p.cs.area()>1e-4);
}
// Share of each colour's area that is narrower than the nozzle (lost when printed).
export function thinReport(parts){
 const w=+$('nozzle').value||0.4;
 return parts.map(p=>{
  const a=p.cs.area(); if(a<=0)return null;
  const kept=p.cs.offset(-w/2,'Round').offset(w/2,'Round').area();
  const lost=Math.max(0,(a-kept)/a*100);
  return lost>2?`${p.name}: ${lost.toFixed(0)}% of it is narrower than the ${w} mm nozzle`:null;
 }).filter(Boolean);
}

function download(data,name,type){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data],{type}));
 a.download=name; a.click();
}

// The printable insert for the selected decal as named, coloured parts:
// one part for a plain decal; a base plus colour layers (or full-depth colours)
// for a colour decal; plus the handling frame if ticked.
export function buildInsert(){
 const t=+$('thick').value, cs=flatSection(), parts=[];
 const cols=colourParts(cs);
 if($('conform').checked&&app.hitPoint){
  // Takes the model's shape: the decal's piece of the model unrolled flat, bumps on top.
  // Colours go full depth, each with its region of the outline (gaps to the largest colour).
  let cs0=decalSection();
  if($('shrinkOn').checked)cs0=cs0.offset(-(+$('shrink').value),'Round');
  let secs=[{name:'Insert',hex:'#ff8a1f',cs:cs0}];
  const cc=colourSections();
  if(cc){
   let taken=null;
   secs=cc.map(c=>{let s=c.cs.intersect(cs0);if(taken)s=s.subtract(taken);taken=taken?taken.add(s):s;return{name:c.name,hex:c.hex,cs:s};})
    .filter(s=>s.cs.area()>1e-4);
   const gap=cs0.subtract(taken);
   if(secs.length&&!gap.isEmpty()){const big=secs.reduce((a,s)=>s.cs.area()>a.cs.area()?s:a);big.cs=big.cs.add(gap);}
  }
  parts.push(...conformParts(secs,t,bendFactor()));
 }else if(cols){
  if($('colFull').checked){
   cols.forEach(c=>parts.push({name:c.name,hex:c.hex,m:Manifold.extrude(c.cs,t),cs:c.cs}));
  }else{
   const d=Math.min(Math.max(0.1,+$('colDepth').value||0.6),t-0.2); // keep at least 0.2 mm of base
   parts.push({name:'Base',hex:'#d9d9d9',m:Manifold.extrude(cs,t-d)});
   cols.forEach(c=>parts.push({name:c.name,hex:c.hex,m:Manifold.extrude(c.cs,d).translate([0,0,t-d]),cs:c.cs}));
  }
 }else parts.push({name:'Insert',hex:'#ff8a1f',m:Manifold.extrude(cs,t)});
 const frame=$('frameOn').checked?frameSolid(cs,t):null;
 if(frame)parts.push({name:'Frame',hex:'#8d9aa6',m:frame});
 const insert=Manifold.union(parts.filter(p=>p.name!=='Frame').map(p=>p.m));
 return {insert,frame,parts,colours:cols};
}

$('insStl').onclick=()=>{
 if(!app.svgShapes)return app.status('Load an SVG first.');
 const {insert,frame}=buildInsert();
 const solid=frame?Manifold.union([insert,frame]):insert;
 const data=new STLExporter().parse(new THREE.Mesh(toGeometry(solid)),{binary:true});
 download(data,'insert.stl','model/stl');
};

// ---- 3MF: one object made of named parts, so the slicer can give each part a filament ----
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
export function zip(files){ // stored (uncompressed) zip
 const enc=new TextEncoder(),chunks=[],central=[];let off=0;
 for(const [name,data] of files){
  const nb=enc.encode(name),db=typeof data==='string'?enc.encode(data):data,crc=crc32(db);
  const h=new DataView(new ArrayBuffer(30));
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint32(14,crc,true);
  h.setUint32(18,db.length,true);h.setUint32(22,db.length,true);h.setUint16(26,nb.length,true);
  chunks.push(new Uint8Array(h.buffer),nb,db);
  const c=new DataView(new ArrayBuffer(46));
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint32(16,crc,true);
  c.setUint32(20,db.length,true);c.setUint32(24,db.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
  central.push(new Uint8Array(c.buffer),nb);
  off+=30+nb.length+db.length;
 }
 const size=central.reduce((a,b)=>a+b.length,0),e=new DataView(new ArrayBuffer(22));
 e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);
 e.setUint32(12,size,true);e.setUint32(16,off,true);
 return new Blob([...chunks,...central,new Uint8Array(e.buffer)],{type:'model/3mf'});
}
function model3mf(parts,title="Insert"){
 const esc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
 const objs=parts.map((p,i)=>{
  const m=p.m.getMesh(),n=m.numProp,V=m.vertProperties,T=m.triVerts,v=[],t=[];
  for(let k=0;k<V.length/n;k++)v.push(`<vertex x="${V[k*n].toFixed(4)}" y="${V[k*n+1].toFixed(4)}" z="${V[k*n+2].toFixed(4)}"/>`);
  for(let k=0;k<T.length;k+=3)t.push(`<triangle v1="${T[k]}" v2="${T[k+1]}" v3="${T[k+2]}"/>`);
  return `<object id="${i+1}" name="${esc(p.name)}" type="model" pid="100" pindex="${i}"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`;
 });
 const mats=parts.map(p=>`<base name="${esc(p.name)}" displaycolor="${p.hex.toUpperCase()}FF"/>`).join('');
 const parent=parts.length+1;
 const comps=parts.map((_,i)=>`<component objectid="${i+1}"/>`).join('');
 return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<resources><basematerials id="100">${mats}</basematerials>${objs.join('')}
<object id="${parent}" name="${esc(title)}" type="model"><components>${comps}</components></object></resources>
<build><item objectid="${parent}"/></build></model>`;
}
// A 3MF file (as a Blob) of named parts.
export function insert3mf(parts,title){
 return zip([
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
  ['3D/3dmodel.model',model3mf(parts,title)],
 ]);
}
$('ins3mf').onclick=()=>{
 if(!app.svgShapes)return app.status('Load an SVG first.');
 const {parts,colours}=buildInsert();
 download(insert3mf(parts),'insert.3mf','model/3mf');
 const thin=colours?thinReport(colours):[];
 app.status(`Insert 3MF: ${parts.map(p=>p.name).join(', ')}.\nIn Orca, load it as one object with multiple parts and give each part a filament.`+(thin.length?'\nThin detail: '+thin.join('; ')+'.':''));
};

// The flat insert outline as an SVG in true millimetres.
export function insertSvg(){
 const cs=flatSection(), b=cs.bounds();
 const w=b.max[0]-b.min[0], h=b.max[1]-b.min[1];
 // Flip y back to SVG's downward axis and shift to the origin.
 const d=cs.toPolygons().map(poly=>'M'+poly.map(q=>[q.x??q[0],q.y??q[1]]).map(([x,y])=>
  `${(x-b.min[0]).toFixed(3)},${(b.max[1]-y).toFixed(3)}`).join('L')+'Z').join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(3)}mm" height="${h.toFixed(3)}mm" viewBox="0 0 ${w.toFixed(3)} ${h.toFixed(3)}"><path d="${d}" fill="black" fill-rule="nonzero"/></svg>`;
 return {svg,w,h};
}
$('insSvg').onclick=()=>{
 if(!app.svgShapes)return app.status('Load an SVG first.');
 const {svg,w,h}=insertSvg();
 download(svg,'insert.svg','image/svg+xml');
 app.status(`Insert: ${w.toFixed(2)} x ${h.toFixed(2)} mm, ${$('thick').value} mm thick.`);
};

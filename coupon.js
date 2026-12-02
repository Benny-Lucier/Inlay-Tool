import * as THREE from 'three';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {decalSection,Manifold,CrossSection,toGeometry,pocketDepth} from './cut.js';
import {zip} from './insert.js';

// Test coupon: a flat plate with one pocket per clearance and matching inserts,
// so one small print tells you which clearance fits your printer and filament.
const app=window.app, $=id=>document.getElementById(id);

export const stlBytes=m=>new Uint8Array(new STLExporter().parse(new THREE.Mesh(toGeometry(m)),{binary:true}).buffer);

function testShape(){
 if($('coupShape').value==='decal'&&app.svgShapes){
  let cs=decalSection();
  const b=cs.bounds(),w=Math.max(b.max[0]-b.min[0],b.max[1]-b.min[1]);
  if(w>30)cs=cs.scale([30/w,30/w]); // keep the coupon small; clearance is what's being tested
  return cs;
 }
 // 10 mm five-point star: sharp inner and outer corners show fit problems clearly.
 const pts=[];
 for(let i=0;i<10;i++){const r=i%2?2.2:5,a=Math.PI/2+i*Math.PI/5;pts.push([r*Math.cos(a),r*Math.sin(a)]);}
 return new CrossSection([pts]);
}

$('coupon').onclick=()=>{
 const clears=$('coupClear').value.split(/[,\s]+/).map(Number).filter(v=>v>=0&&isFinite(v));
 if(!clears.length)return app.status('Enter at least one clearance, e.g. 0.05, 0.1, 0.15, 0.2');
 const cs0=testShape(),b0=cs0.bounds();
 const cs=cs0.translate([-(b0.min[0]+b0.max[0])/2,-(b0.min[1]+b0.max[1])/2]);
 const w=b0.max[0]-b0.min[0],h=b0.max[1]-b0.min[1];
 const t=+$('thick').value, depth=pocketDepth(), plateT=depth+1.2, cell=w+6, n=clears.length;

 // Plate with one pocket per clearance; dots under each pocket count 1, 2, 3...
 let plate=Manifold.cube([n*cell,h+12,plateT]).translate([-cell/2,-h/2-8,0]);
 const cuts=[];
 clears.forEach((c,i)=>{
  cuts.push(Manifold.extrude(cs.offset(c,'Round'),depth+1).translate([i*cell,0,plateT-depth]));
  for(let k=0;k<=i;k++)cuts.push(Manifold.cylinder(1,0.45,0.45,16).translate([i*cell+(k-i/2)*1.4,-h/2-4.5,plateT-0.4]));
 });
 plate=plate.subtract(Manifold.union(cuts));

 // One nominal insert per pocket (the shrink option applies, as on the real insert).
 let ins=cs;
 if($('shrinkOn').checked)ins=ins.offset(-(+$('shrink').value),'Round');
 const inserts=Manifold.union(clears.map((_,i)=>Manifold.extrude(ins,t).translate([i*cell,h+14,0])));

 const a=document.createElement('a');
 a.href=URL.createObjectURL(zip([['coupon_plate.stl',stlBytes(plate)],['coupon_inserts.stl',stlBytes(inserts)]]));
 a.download='test_coupon.zip';a.click();
 app.status(`Test coupon: ${n} pockets, ${depth.toFixed(2)} mm deep.\n`+clears.map((c,i)=>`${i+1} dot${i?'s':''}: ${c} mm`).join(', ')
  +'.\nPress an insert into each pocket; use the loosest clearance that still goes in without forcing.');
};

import * as THREE from 'three';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {decalSection,Manifold,toGeometry} from './cut.js';

const app=window.app, $=id=>document.getElementById(id);

// Build the forming mold (and optional top press) for the selected decal.
// Returns {mold, press, R, H, warn} as Manifolds sitting on the bed, or {error}.
export function buildMold(){
 if($('mode').value!=='cyl')return {error:'Flat placements need no mold.'};
 if(!app.hitPoint||!app.svgShapes)return {error:'Place the decal first.'};

 const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
 const hp=app.hitPoint, r=Math.hypot(hp.x-c.x,hp.y-c.y);
 const depth=+$('depth').value, m=+$('margin').value;
 const base=+$('base').value, over=+$('overbend').value;
 const R=r-depth-over; // radius of the mold's forming face

 // Decal size at model scale: L wraps around the tube, H runs along it.
 const b=decalSection().bounds();
 const L=b.max[0]-b.min[0], H=b.max[1]-b.min[1]+2*m;
 const maxAngle=THREE.MathUtils.degToRad(80);
 const theta=Math.min((L/2+m)/R,maxAngle); // half the wrap angle

 // Slice of a cylinder: keep the cap of the arc plus a solid base under it.
 const x0=R*Math.cos(theta)-base, hw=R*Math.sin(theta);
 const cyl=Manifold.cylinder(H,R,R,256);
 const box=Manifold.cube([R-x0+1,2*hw,H]).translate([x0,-hw,0]);
 const mold=onBed(cyl.intersect(box).rotate([0,-90,0])); // curved face up

 // Optional top press: hollow face of radius R + thickness, so the warm insert
 // is sandwiched evenly between press and mold.
 let press=null;
 if($('pressOn').checked){
  const t=+$('thick').value, Rp=R+t;
  const hwp=Rp*Math.sin(theta), xb=Rp*Math.cos(theta);
  const block=Manifold.cube([Rp+base-xb,2*hwp,H]).translate([xb,-hwp,0]);
  press=onBed(block.subtract(Manifold.cylinder(H,Rp,Rp,256)).rotate([0,90,0])); // hollow face up
 }
 const warn=(theta>=maxAngle?'\nWarning: the decal wraps over 160°, so the mold covers only the middle of it.':'')
  +(press&&$('conform').checked?'\nNote: the press is smooth, so it bears on any bumps on top of the insert. Press around them, or skip the press.':'');
 return {mold,press,R,H,warn};
}
function onBed(m){
 const bb=m.boundingBox();
 return m.translate([-bb.min[0],-bb.min[1],-bb.min[2]]);
}

function save(manifold,name){
 const data=new STLExporter().parse(new THREE.Mesh(toGeometry(manifold)),{binary:true});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data],{type:'model/stl'}));
 a.download=name; a.click();
}

$('mold').onclick=()=>{
 const r=buildMold();
 if(r.error)return app.status(r.error);
 save(r.mold,'mold.stl');
 if(r.press)save(r.press,'press.stl');
 app.status(`Mold: forming radius ${r.R.toFixed(2)} mm, ${r.H.toFixed(1)} mm long.${r.warn}`);
};

import * as THREE from 'three';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {decalSection,Manifold} from './cut.js';

const app=window.app, $=id=>document.getElementById(id);

$('mold').onclick=()=>{
 if($('mode').value!=='cyl')return app.status('Flat placements need no mold.');
 if(!app.hitPoint||!app.svgShapes)return app.status('Place the decal first.');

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
 let mold=cyl.intersect(box).rotate([0,-90,0]); // curved face up
 const bb=mold.boundingBox();
 mold=mold.translate([-bb.min[0],-bb.min[1],-bb.min[2]]); // sit on the bed

 const mesh=mold.getMesh(), g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(mesh.vertProperties,mesh.numProp));
 g.setIndex(new THREE.BufferAttribute(mesh.triVerts,1));
 const data=new STLExporter().parse(new THREE.Mesh(g),{binary:true});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data],{type:'model/stl'}));
 a.download='mold.stl'; a.click();

 // Optional top press: a block with a hollow face of radius R + thickness,
 // so the warm insert is sandwiched evenly between press and mold.
 if($('pressOn').checked){
  const t=+$('thick').value, Rp=R+t;
  const hwp=Rp*Math.sin(theta), xb=Rp*Math.cos(theta);
  const block=Manifold.cube([Rp+base-xb,2*hwp,H]).translate([xb,-hwp,0]);
  let press=block.subtract(Manifold.cylinder(H,Rp,Rp,256)).rotate([0,90,0]); // hollow face up
  const pb=press.boundingBox();
  press=press.translate([-pb.min[0],-pb.min[1],-pb.min[2]]);
  const pm=press.getMesh(), pg=new THREE.BufferGeometry();
  pg.setAttribute('position',new THREE.BufferAttribute(pm.vertProperties,pm.numProp));
  pg.setIndex(new THREE.BufferAttribute(pm.triVerts,1));
  const pdata=new STLExporter().parse(new THREE.Mesh(pg),{binary:true});
  const pa=document.createElement('a');
  pa.href=URL.createObjectURL(new Blob([pdata],{type:'model/stl'}));
  pa.download='press.stl'; pa.click();
 }

 const warn=theta>=maxAngle?'\nWarning: the decal wraps over 160°, so the mold covers only the middle of it.':'';
 app.status(`Mold: forming radius ${R.toFixed(2)} mm, ${H.toFixed(1)} mm long.${warn}`);
};

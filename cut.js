import * as THREE from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import Module from 'https://cdn.jsdelivr.net/npm/manifold-3d@2.5.1/manifold.js';

const wasm=await Module(); wasm.setup();
export const {Manifold,CrossSection,Mesh}=wasm;
window.cutReady=true;
const app=window.app, $=id=>document.getElementById(id);
let original=null;
addEventListener('modelchanged',()=>{original=null;}); // new, turned or rescaled model
window.uncutGeometry=()=>original; // used when saving a project

// Raw outline of a set of SVG shapes, in SVG units.
function rawSection(shapes){
 const polys=[];
 const orient=(pts,cw)=>{
  const p=pts.map(v=>[v.x,-v.y]); // SVG y points down
  const isCw=THREE.ShapeUtils.isClockWise(p.map(([x,y])=>new THREE.Vector2(x,y)));
  return isCw===cw?p:p.reverse();
 };
 for(const sh of shapes){
  const {shape,holes}=sh.extractPoints(12);
  polys.push(orient(shape,false));       // outlines counter-clockwise
  holes.forEach(h=>polys.push(orient(h,true))); // holes clockwise
 }
 return new CrossSection(polys,'NonZero');
}
// Size and turn a section exactly like the preview, using the whole decal's bounds.
function placeSection(cs,full){
 const b=full.bounds(), w=b.max[0]-b.min[0];
 const realW=$('sizeMode').value==='native'?w*25.4/+$('dpi').value:parseFloat($('realWidth').value);
 const s=(app.scale??1)*realW/w;
 return cs.translate([-(b.min[0]+b.max[0])/2,-(b.min[1]+b.max[1])/2]).scale([s,s]).rotate(parseFloat($('rot').value));
}
// Decal outline at model scale. Colour decals are traced per colour, so hairline gaps
// between colours are closed to give one clean outline.
export function decalSection(){
 const full=rawSection(app.svgShapes);
 const cs=placeSection(full,full);
 return app.colors?cs.offset(0.03,'Miter').offset(-0.03,'Miter'):cs;
}
// Each colour's region at model scale (null for one-colour decals).
export function colourSections(){
 if(!app.colors)return null;
 const full=rawSection(app.svgShapes);
 return app.colors.filter(c=>c.shapes.length).map(c=>({name:c.name,hex:c.hex,cs:placeSection(rawSection(c.shapes),full)}));
}

// Pocket depth = insert depth + glue allowance, so the insert sits flush on a glue layer.
export const pocketDepth=()=>+$('depth').value+(+$('glue').value||0);

// Wall left under the pocket: sample a 3x3 grid over the decal, cast inward through
// the uncut model and measure wall thickness minus pocket depth. Returns the thinnest.
function wallLeft(geom){
 const mesh=new THREE.Mesh(geom,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 const ray=new THREE.Raycaster(), depth=pocketDepth(), b=decalSection().bounds();
 const cu=(b.min[0]+b.max[0])/2, cv=(b.min[1]+b.max[1])/2, w=b.max[0]-b.min[0], h=b.max[1]-b.min[1];
 const hp=app.hitPoint, cyl=$('mode').value==='cyl';
 const c=geom.boundingBox.getCenter(new THREE.Vector3());
 const r=Math.hypot(hp.x-c.x,hp.y-c.y), a0=Math.atan2(hp.y-c.y,hp.x-c.x);
 const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),(app.hitNormal||new THREE.Vector3(0,0,1)).clone().normalize());
 let worst=Infinity;
 for(const fu of [-0.35,0,0.35])for(const fv of [-0.35,0,0.35]){
  const u=cu+fu*w, v=cv+fv*h;
  let P,D;
  if(cyl){const a=a0+u/r;P=new THREE.Vector3(c.x+r*Math.cos(a),c.y+r*Math.sin(a),hp.z+v);D=new THREE.Vector3(-Math.cos(a),-Math.sin(a),0);}
  else{P=hp.clone().add(new THREE.Vector3(u,v,0).applyQuaternion(q));D=new THREE.Vector3(0,0,-1).applyQuaternion(q);}
  ray.set(P.clone().addScaledVector(D,-0.5),D);
  const hits=ray.intersectObject(mesh);
  if(hits.length<2)continue;
  const wall=hits[1].distance-hits[0].distance;
  worst=Math.min(worst,wall-depth);
 }
 return worst;
}

// How far the cut reaches above the base surface. Normally 1 mm, so the cut opens cleanly.
// When the decal takes the model's shape, it reaches past everything above the base inside the
// decal's footprint (bumps, raised details), so all of it becomes part of the decal.
const conform=()=>$('conform').checked;
function reach(cs){
 if(!conform())return 1;
 const g=original??app.model.geometry, pos=g.attributes.position, hp=app.hitPoint, b=cs.bounds();
 g.computeBoundingBox();
 if($('mode').value!=='cyl'){ // flat: as far as the model goes along the face normal
  const n=app.hitNormal.clone().normalize();let mx=0;
  for(let i=0;i<pos.count;i++){const d=(pos.getX(i)-hp.x)*n.x+(pos.getY(i)-hp.y)*n.y+(pos.getZ(i)-hp.z)*n.z;if(d>mx)mx=d;}
  return mx+1;
 }
 const c=g.boundingBox.getCenter(new THREE.Vector3());
 const r=Math.hypot(hp.x-c.x,hp.y-c.y), a0=Math.atan2(hp.y-c.y,hp.x-c.x);
 const z0=hp.z+b.min[1]-1, z1=hp.z+b.max[1]+1, half=(Math.max(-b.min[0],b.max[0])+1)/r; // footprint + 1 mm
 let mx=r;
 for(let i=0;i<pos.count;i++){
  const z=pos.getZ(i);if(z<z0||z>z1)continue;
  const x=pos.getX(i)-c.x,y=pos.getY(i)-c.y,da=Math.atan2(y,x)-a0;
  if(Math.abs(Math.atan2(Math.sin(da),Math.cos(da)))>half)continue;
  mx=Math.max(mx,Math.hypot(x,y));
 }
 return mx-r+1;
}
// A section extruded from depth below the base surface up to `over` above it, put on the model.
function solidFor(cs,depth,over){
 let p=Manifold.extrude(cs,depth+over);
 const hp=app.hitPoint;
 if($('mode').value==='cyl'){
  const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
  const r=Math.hypot(hp.x-c.x,hp.y-c.y), a0=Math.atan2(hp.y-c.y,hp.x-c.x);
  p=p.refineToLength(0.5).warp(v=>{
   const a=a0+v[0]/r;      // arc length at the surface maps to angle
   const rr=r-depth+v[2];  // floor of the pocket sits at r - depth
   const z=hp.z+v[1];
   v[0]=c.x+rr*Math.cos(a); v[1]=c.y+rr*Math.sin(a); v[2]=z;
  }).asOriginal();
  // asOriginal: the refined floor still counts as one flat face, so after the cut Manifold would
  // merge it back into a few long triangles that sit below the curved floor (streaks in the slicer).
  // Starting fresh groups faces by their real, curved shape instead.
 } else {
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),app.hitNormal.clone().normalize());
  const m=new THREE.Matrix4().compose(hp,q,new THREE.Vector3(1,1,1));
  p=p.translate([0,0,-depth]).transform(Array.from(m.elements));
 }
 return p;
}
// The solid that gets subtracted: outline + clearance, from the pocket floor up past the surface.
function pocketSolid(){
 const cs=decalSection();
 return solidFor(cs.offset(+$('tol').value,'Round'),pocketDepth(),reach(cs));
}

// The flat-printed insert for the selected decal when it takes the model's shape: what the model has
// inside each outline, from `t` below the base surface up (bumps included), unrolled flat. The bottom
// is flat at z=0 and the top carries the surface relief, so once bent into the pocket it sits flush.
// sections: [{name,hex,cs}] outlines at model scale before bend compensation; k: bend factor along x.
export function conformParts(sections,t,k=1){
 const base=toManifold(original??app.model.geometry), over=reach(decalSection()), hp=app.hitPoint;
 let unroll;
 if($('mode').value==='cyl'){
  const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
  const r=Math.hypot(hp.x-c.x,hp.y-c.y), a0=Math.atan2(hp.y-c.y,hp.x-c.x);
  unroll=m=>m.warp(v=>{
   const x=v[0]-c.x,y=v[1]-c.y,da=Math.atan2(y,x)-a0;
   v[0]=Math.atan2(Math.sin(da),Math.cos(da))*r*k; // angle back to arc length (k: neutral-axis bend factor)
   v[1]=v[2]-hp.z;
   v[2]=Math.hypot(x,y)-(r-t);                    // height above the insert's flat bottom
  });
 } else {
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),app.hitNormal.clone().normalize());
  const inv=new THREE.Matrix4().compose(hp,q,new THREE.Vector3(1,1,1)).invert();
  unroll=m=>m.transform(Array.from(inv.elements)).translate([0,0,t]);
 }
 let taken=null;const out=[];
 for(const s of sections){ // no overlaps between colours
  let m=base.intersect(solidFor(s.cs,t,over));
  if(taken)m=m.subtract(taken);
  taken=taken?taken.add(m):m;
  if(!m.isEmpty())out.push({name:s.name,hex:s.hex,m:unroll(m)});
 }
 return out;
}

// The decals as parts shaped by the model: what the model has inside each outline, from the pocket
// floor up, including any bumps. Placed where they sit on the model, for loading into Orca with the
// body as one multi-part object. One part per colour for colour decals.
export function decalBodies(){
 const placed=app.decals.map((d,i)=>d.hitPoint?i:-1).filter(i=>i>=0), keep=app.active, out=[];
 const base=toManifold(original??app.model.geometry);
 try{
  for(const i of placed){
   app.selectDecal(i);
   const cs=decalSection(), over=reach(cs), depth=pocketDepth(), name=app.decals[i].name;
   const cols=colourSections();
   if(!cols){out.push({name,hex:'#ff8a1f',m:base.intersect(solidFor(cs,depth,over))});continue;}
   let taken=null;
   for(const c of cols){ // no overlaps between colours
    let m=base.intersect(solidFor(c.cs,depth,over));
    if(taken)m=m.subtract(taken);
    taken=taken?taken.add(m):m;
    if(!m.isEmpty())out.push({name:`${name} ${c.name}`,hex:c.hex,m});
   }
  }
 }finally{app.selectDecal(keep);}
 return out;
}

export function toManifold(geo){
 let g=geo.clone(); g.deleteAttribute('normal'); g=mergeVertices(g,1e-4);
 const mesh=new Mesh({numProp:3,
  vertProperties:new Float32Array(g.attributes.position.array),
  triVerts:new Uint32Array(g.index.array)});
 mesh.merge();
 return new Manifold(mesh);
}
export function toGeometry(m){
 const mesh=m.getMesh(), g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(mesh.vertProperties,mesh.numProp));
 g.setIndex(new THREE.BufferAttribute(mesh.triVerts,1));
 g.computeVertexNormals(); g.computeBoundingBox();
 return g;
}

// Cut every placed decal into the model. Returns true when it worked.
export function cutAll(){
 const placed=app.decals.map((d,i)=>d.hitPoint?i:-1).filter(i=>i>=0);
 if(!placed.length){app.status('Place a decal first.');return false;}
 const keep=app.active;
 try{
  original??=app.model.geometry.clone();
  // Always cut from the original model, so moved or removed decals update cleanly.
  const pockets=placed.map(i=>{app.selectDecal(i);return pocketSolid();});
  app.selectDecal(keep);
  const g=toGeometry(toManifold(original).subtract(Manifold.union(pockets)));
  app.model.geometry.dispose(); app.model.geometry=g;
  // Warn where the pocket leaves too little wall behind it.
  original.computeBoundingBox();
  const minWall=+$('minWall').value||1, thin=[];
  placed.forEach(i=>{app.selectDecal(i);const left=wallLeft(original);if(left<minWall)thin.push(`${app.decals[i].name}: ${left<=0?'cuts right through':left.toFixed(2)+' mm left'}`);});
  app.selectDecal(keep);
  app.status(`${placed.length} pocket(s) cut: ${pocketDepth().toFixed(2)} mm deep (incl. ${(+$('glue').value||0)} mm glue), ${$('tol').value} mm clearance per side.`
   +(thin.length?`\nThin wall warning (under ${minWall} mm): ${thin.join('; ')}.`:''));
  return true;
 }catch(e){
  app.status('Cut failed: '+e.message+'\nThe STL is probably not watertight. Repair it (e.g. in your slicer) and try again.');
  return false;
 }
}
$('cut').onclick=cutAll;
$('reset').onclick=()=>{
 if(!original)return;
 app.model.geometry.dispose(); app.model.geometry=original.clone();
 app.model.geometry.computeBoundingBox(); app.status('Cut undone.');
};
$('saveStl').onclick=()=>{
 const data=new STLExporter().parse(app.model,{binary:true});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data],{type:'model/stl'}));
 a.download='model_with_pocket.stl'; a.click();
};

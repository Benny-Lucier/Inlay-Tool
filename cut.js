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

// The solid that gets subtracted: outline + clearance, extruded to depth,
// plus 1 mm above the surface so the cut opens cleanly.
function pocketSolid(){
 const tol=+$('tol').value, depth=+$('depth').value, over=1;
 let p=Manifold.extrude(decalSection().offset(tol,'Round'),depth+over);
 const hp=app.hitPoint;
 if($('mode').value==='cyl'){
  const c=app.model.geometry.boundingBox.getCenter(new THREE.Vector3());
  const r=Math.hypot(hp.x-c.x,hp.y-c.y), a0=Math.atan2(hp.y-c.y,hp.x-c.x);
  p=p.refineToLength(0.5).warp(v=>{
   const a=a0+v[0]/r;      // arc length at the surface maps to angle
   const rr=r-depth+v[2];  // floor of the pocket sits at r - depth
   const z=hp.z+v[1];
   v[0]=c.x+rr*Math.cos(a); v[1]=c.y+rr*Math.sin(a); v[2]=z;
  });
 } else {
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),app.hitNormal.clone().normalize());
  const m=new THREE.Matrix4().compose(hp,q,new THREE.Vector3(1,1,1));
  p=p.translate([0,0,-depth]).transform(Array.from(m.elements));
 }
 return p;
}

function toManifold(geo){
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
  app.status(`${placed.length} pocket(s) cut: ${$('depth').value} mm deep, ${$('tol').value} mm clearance per side.`);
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

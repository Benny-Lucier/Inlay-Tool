import * as THREE from 'three';
import {cutAll,toGeometry} from './cut.js';
import {buildInsert,thinReport} from './insert.js';
import {buildMold} from './mold.js';

// Preview tab: shows the cut model and every printable part laid out on the plate,
// built with the same code the downloads use.
const app=window.app, $=id=>document.getElementById(id);
const group=new THREE.Group();
app.scene.add(group);
let active=false;

const PARTS={
 model:{label:'Cut model',color:0xc9cdd1},
 insert:{label:'Insert',color:0xff8a1f},
 frame:{label:'Handling frame',color:0x8d9aa6},
 mold:{label:'Mold',color:0x26a69a},
 press:{label:'Top press',color:0x5c6bc0},
};
const mat=color=>new THREE.MeshStandardMaterial({color,roughness:.55,metalness:0,side:THREE.DoubleSide});
const meshOf=(manifold,kind)=>new THREE.Mesh(toGeometry(manifold),mat(PARTS[kind].color));

function clear(){
 group.children.slice().forEach(o=>{
  o.traverse(c=>{if(c.isMesh){c.geometry.dispose();c.material.dispose();}});
  group.remove(o);
 });
}
function showOverlays(on){
 app.decals.forEach(d=>{if(d.mesh)d.mesh.visible=on;});
}

function build(){
 clear();
 if(!app.model)return app.status('Load a model first.');
 const placed=app.decals.map((d,i)=>d.hitPoint?i:-1).filter(i=>i>=0);
 if(!placed.length){showOverlays(true);return app.status('Place a decal first, then open Preview.');}

 if(!cutAll())return; // cutAll reports its own error
 showOverlays(false);
 app.model.visible=$('pvModel').checked;

 const keep=app.active;
 const targets=$('pvScope').value==='sel'&&placed.includes(keep)?[keep]:placed;
 const mb=app.model.geometry.boundingBox;
 let x=mb.max.x+20; // parts run in a row beside the model, on the same bed
 const used=new Set(['model']), notes=[], extra=new Map();

 // Put an object (or group) on the bed at the next free spot in the row.
 const place=obj=>{
  obj.position.set(0,0,0);obj.updateMatrixWorld(true);
  const b=new THREE.Box3().setFromObject(obj);
  obj.position.set(x-b.min.x,mb.min.y-b.min.y,mb.min.z-b.min.z);
  x+=(b.max.x-b.min.x)+12;
  group.add(obj);
 };

 try{
  for(const i of targets){
   app.selectDecal(i);
   const name=app.decals[i].name;
   if($('pvInsert').checked){
    const {parts,colours}=buildInsert();
    const g=new THREE.Group();
    for(const p of parts){
     if(p.name==='Frame'){if(!$('pvFrame').checked)continue;g.add(meshOf(p.m,'frame'));used.add('frame');continue;}
     if(parts.length===1||(p.name==='Insert')){g.add(meshOf(p.m,'insert'));used.add('insert');continue;}
     // Colour decal parts keep their own colours.
     g.add(new THREE.Mesh(toGeometry(p.m),mat(new THREE.Color(p.hex).getHex())));
     extra.set(p.name,p.hex);
    }
    place(g);
    if(colours)thinReport(colours).forEach(t=>notes.push(`${name}: ${t}`));
   }
   if($('pvMold').checked||$('pvPress').checked){
    const r=buildMold();
    if(r.error){notes.push(`${name}: ${r.error}`);continue;}
    if($('pvMold').checked){place(meshOf(r.mold,'mold'));used.add('mold');}
    if(r.press&&$('pvPress').checked){place(meshOf(r.press,'press'));used.add('press');}
    if(r.warn)notes.push(name+': '+r.warn.trim());
   }
  }
 }catch(e){
  notes.push('Could not build a part: '+e.message);
 }finally{
  app.selectDecal(keep);
  showOverlays(false);
 }

 // Fit the camera and plate to everything shown.
 const box=new THREE.Box3();
 if(app.model.visible)box.expandByObject(app.model);
 box.expandByObject(group);
 if(!box.isEmpty())app.fit(box);

 $('pvLegend').innerHTML=[...used].filter(k=>k!=='model'||app.model.visible)
  .map(k=>`<div><i style="background:#${PARTS[k].color.toString(16).padStart(6,'0')}"></i>${PARTS[k].label}</div>`).join('')
  +[...extra].map(([n,h])=>`<div><i style="background:${h}"></i>${n} (insert colour)</div>`).join('');
 app.status(`Preview: ${targets.length} decal(s), ${group.children.length} part(s) on the plate.`+(notes.length?'\n'+notes.join('\n'):''));
}

function exit(){
 clear();
 $('pvLegend').innerHTML='';
 if(app.model){app.model.visible=true;app.frame();}
 showOverlays(true);
}

// Enter when the Preview tab opens, leave when any other tab opens.
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{
 const now=t.dataset.tab==='preview';
 if(now)build();else if(active)exit();
 active=now;
}));
$('pvBuild').onclick=build;
['pvScope','pvModel','pvInsert','pvFrame','pvMold','pvPress'].forEach(id=>$(id).onchange=()=>active&&build());
window.previewReady=true;

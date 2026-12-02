import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {cutAll,Manifold,decalBodies,toManifold} from './cut.js';
import {buildInsert,insert3mf,insertSvg,thinReport,zip} from './insert.js';
import {buildMold} from './mold.js';
import {stlBytes} from './coupon.js';

// Export all: cut model plus every placed decal's insert (3MF, STL, SVG), mold and press, in one zip.
const app=window.app, $=id=>document.getElementById(id);
const safe=s=>s.replace(/[^\w.-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)||'decal';

$('exportAll').onclick=async()=>{
 const placed=app.decals.map((d,i)=>d.hitPoint?i:-1).filter(i=>i>=0);
 if(!placed.length)return app.status('Place a decal first.');
 if(!cutAll())return;
 app.status('Building every part…');
 await new Promise(r=>setTimeout(r,30)); // let the status paint before the heavy work

 const keep=app.active, files=[], notes=[];
 files.push(['cut_model.stl',new Uint8Array(new STLExporter().parse(app.model,{binary:true}).buffer)]);
 try{
  for(const [k,i] of placed.entries()){
   app.selectDecal(i);
   const dir=`${k+1}-${safe(app.decals[i].name)}/`;
   const {insert,frame,parts,colours}=buildInsert();
   files.push([dir+'insert.3mf',new Uint8Array(await insert3mf(parts).arrayBuffer())]);
   files.push([dir+'insert.stl',stlBytes(frame?Manifold.union([insert,frame]):insert)]);
   files.push([dir+'insert.svg',insertSvg().svg]);
   if(colours)thinReport(colours).forEach(t=>notes.push(`${app.decals[i].name}: ${t}`));
   const m=buildMold();
   if(!m.error){
    files.push([dir+'mold.stl',stlBytes(m.mold)]);
    if(m.press)files.push([dir+'press.stl',stlBytes(m.press)]);
   }
  }
 }catch(e){
  notes.push('Stopped early: '+e.message);
 }finally{app.selectDecal(keep);}

 const a=document.createElement('a');
 a.href=URL.createObjectURL(zip(files));a.download='inlay_export.zip';a.click();
 app.status(`Exported ${files.length} files for ${placed.length} decal(s) in inlay_export.zip. Print everything at 100%.`+(notes.length?'\n'+notes.join('\n'):''));
};

// Body + decals: the cut model and every decal as a part shaped by the model (bumps included),
// all in place in one 3MF. Orca loads it as one object with parts; give each part a filament.
$('mergedMf').onclick=async()=>{
 if(!app.decals.some(d=>d.hitPoint))return app.status('Place a decal first.');
 $('conform').checked=true; // the decal parts only fit a pocket cut this way
 if(!cutAll())return;
 app.status('Building body and decal parts…');
 await new Promise(r=>setTimeout(r,30));
 try{
  const parts=[{name:'Body',hex:'#c9cdd1',m:toManifold(app.model.geometry)},...decalBodies()];
  const a=document.createElement('a');
  a.href=URL.createObjectURL(insert3mf(parts,'Body with decals'));a.download='body_and_decals.3mf';a.click();
  app.status(`body_and_decals.3mf: ${parts.map(p=>p.name).join(', ')}.\nIn Orca, load it as one object with multiple parts and give each decal part its filament.`
   +((+$('tol').value||+$('glue').value)?'\nTo print it all in one go, set Clearance and Glue allowance to 0 so the parts touch.':''));
 }catch(e){app.status('Could not build the decal parts: '+e.message);}
};

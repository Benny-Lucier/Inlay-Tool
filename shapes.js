import * as THREE from 'three';
import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';
import opentype from 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.module.js';

const app=window.app, $=id=>document.getElementById(id);

// ---- Basic shapes (drawn about 100 units across; sizing comes from the decal fields) ----
function poly(points){
 const s=new THREE.Shape();
 points.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));
 s.closePath();return s;
}
function ring(n,rOuter,rInner){
 // Starts at the top (negative y is up, as in SVG).
 const pts=[],steps=rInner?n*2:n;
 for(let i=0;i<steps;i++){
  const r=rInner&&i%2?rInner:rOuter, a=-Math.PI/2+i*2*Math.PI/steps;
  pts.push([r*Math.cos(a),r*Math.sin(a)]);
 }
 return poly(pts);
}
function makeShape(type){
 const n=Math.max(3,Math.round(+$('shapePts').value)), k=+$('shapeAspect').value||1;
 switch(type){
  case 'circle':{const s=new THREE.Shape();s.absarc(0,0,50,0,Math.PI*2,false);return s;}
  case 'square':return poly([[-50,-50],[50,-50],[50,50],[-50,50]]);
  case 'rect':return poly([[-50*k,-50],[50*k,-50],[50*k,50],[-50*k,50]]);
  case 'rrect':{
   const w=50*k,h=50,r=15,s=new THREE.Shape();
   s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.quadraticCurveTo(w,-h,w,-h+r);
   s.lineTo(w,h-r);s.quadraticCurveTo(w,h,w-r,h);s.lineTo(-w+r,h);
   s.quadraticCurveTo(-w,h,-w,h-r);s.lineTo(-w,-h+r);s.quadraticCurveTo(-w,-h,-w+r,-h);
   return s;
  }
  case 'triangle':return ring(3,50);
  case 'polygon':return ring(n,50);
  case 'star':return ring(n,50,50*(+$('starInner').value/100));
 }
}
$('addShape').onclick=()=>{
 const type=$('shapeType').value;
 app.addDecal($('shapeType').selectedOptions[0].text,[makeShape(type)]);
};

// ---- Text from installed fonts or a font file ----
let localFonts=[], fileFont=null;
$('loadFonts').onclick=async()=>{
 if(!window.queryLocalFonts)return app.status('This browser cannot list installed fonts. Use Chrome or Edge, or load a font file.');
 try{
  localFonts=await window.queryLocalFonts(); // asks for permission the first time
  $('fontList').innerHTML='';
  localFonts.forEach((f,i)=>$('fontList').add(new Option(f.fullName,i)));
  app.status(`${localFonts.length} fonts loaded.`);
 }catch(e){app.status('Font access was refused: '+e.message);}
};
$('fontFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 fileFont=opentype.parse(await f.arrayBuffer());
 $('fontList').innerHTML='';$('fontList').add(new Option(f.name+' (file)','file'));
 app.status(`Font ${f.name} loaded.`);
};

async function currentFont(){
 const v=$('fontList').value;
 if(v==='file')return fileFont;
 if(v==='')return null;
 const blob=await localFonts[+v].blob();
 return opentype.parse(await blob.arrayBuffer());
}

$('addText').onclick=async()=>{
 const text=$('txt').value.trim();
 if(!text)return app.status('Type some text first.');
 let font;
 try{font=await currentFont();}catch(e){return app.status('Could not read that font: '+e.message);}
 if(!font)return app.status('Load your fonts or a font file first.');
 // Font outlines come out in SVG orientation (y down), matching the SVG pipeline.
 const path=font.getPath(text,0,0,100,{letterSpacing:(+$('spacing').value||0)/100});
 const svg=`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path.toPathData(3)}"/></svg>`;
 const shapes=new SVGLoader().parse(svg).paths.flatMap(p=>SVGLoader.createShapes(p));
 if(!shapes.length)return app.status('That font has no outlines for this text.');
 app.addDecal(`"${text}"`,shapes);
};

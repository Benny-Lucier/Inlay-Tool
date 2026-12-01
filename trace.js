import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';

const app=window.app, $=id=>document.getElementById(id);
const cv=$('pngPreview'), ctx=cv.getContext('2d',{willReadFrequently:true});
let img=null, name='';
let palette=[], labels=null; // colour mode: cluster colours and the cluster of every pixel

$('png').onchange=e=>{
 const f=e.target.files[0];if(!f)return;
 name=f.name;
 createImageBitmap(f).then(b=>{img=b;cv.width=b.width;cv.height=b.height;refresh();});
 e.target.value='';
};
['thresh','invert'].forEach(id=>$(id).oninput=refresh);
['colourOn','colCount'].forEach(id=>$(id).onchange=refresh);
function refresh(){if($('colourOn').checked)quantize();else threshold();}

// One colour: pure black (ink) and white; the preview shows the result.
function threshold(){
 $('colSwatches').innerHTML='';
 if(!img)return;
 ctx.clearRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0);
 const d=ctx.getImageData(0,0,cv.width,cv.height),p=d.data;
 const t=+$('thresh').value, inv=$('invert').checked;
 for(let i=0;i<p.length;i+=4){
  const solid=p[i+3]>128; // transparent pixels are never ink
  const dark=0.299*p[i]+0.587*p[i+1]+0.114*p[i+2]<t;
  const ink=solid&&(inv?!dark:dark);
  p[i]=p[i+1]=p[i+2]=ink?0:255;p[i+3]=255;
 }
 ctx.putImageData(d,0,0);
}

// ---- Colour mode: k-means down to N colours, one traced body per colour ----
const NAMES={Red:[200,30,45],White:[245,245,245],Blue:[30,50,130],Black:[20,20,20],Yellow:[245,200,30],
 Green:[30,140,60],Orange:[240,120,30],Grey:[128,128,128],Silver:[190,190,195],Navy:[20,30,80],Gold:[200,160,60]};
function nameOf([r,g,b],used){
 let best='Colour',bd=1e9;
 for(const [n,[R,G,B]] of Object.entries(NAMES)){const d=(r-R)**2+(g-G)**2+(b-B)**2;if(d<bd){bd=d;best=n;}}
 let n=best,k=2;while(used.has(n))n=`${best} ${k++}`;used.add(n);return n;
}
const hex=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');

function quantize(){
 if(!img)return;
 ctx.clearRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0);
 const d=ctx.getImageData(0,0,cv.width,cv.height),p=d.data,N=p.length/4;
 const k=Math.max(2,Math.min(8,Math.round(+$('colCount').value)||3));
 // Sample up to 20k opaque pixels for clustering.
 const step=Math.max(1,Math.floor(N/20000)),S=[];
 for(let i=0;i<N;i+=step)if(p[i*4+3]>128)S.push([p[i*4],p[i*4+1],p[i*4+2]]);
 if(!S.length)return app.status('The image is fully transparent.');
 // k-means++ start, then 12 rounds.
 const C=[S[Math.floor(S.length/2)].slice()];
 while(C.length<k){
  let far=S[0],fd=-1;
  for(const s of S){const dm=Math.min(...C.map(c=>(s[0]-c[0])**2+(s[1]-c[1])**2+(s[2]-c[2])**2));if(dm>fd){fd=dm;far=s;}}
  C.push(far.slice());
 }
 const near=(r,g,b)=>{let bi=0,bd=1e9;C.forEach((c,i)=>{const dd=(r-c[0])**2+(g-c[1])**2+(b-c[2])**2;if(dd<bd){bd=dd;bi=i;}});return bi;};
 for(let it=0;it<12;it++){
  const sum=C.map(()=>[0,0,0,0]);
  for(const s of S){const i=near(...s);sum[i][0]+=s[0];sum[i][1]+=s[1];sum[i][2]+=s[2];sum[i][3]++;}
  sum.forEach((s,i)=>{if(s[3])C[i]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]];});
 }
 // Label every pixel (-1 = transparent) and paint the preview in the cluster colours.
 labels=new Int8Array(N);
 for(let i=0;i<N;i++){
  if(p[i*4+3]<=128){labels[i]=-1;p[i*4]=p[i*4+1]=p[i*4+2]=255;p[i*4+3]=0;continue;}
  const c=near(p[i*4],p[i*4+1],p[i*4+2]);labels[i]=c;
  p[i*4]=C[c][0];p[i*4+1]=C[c][1];p[i*4+2]=C[c][2];p[i*4+3]=255;
 }
 ctx.putImageData(d,0,0);
 const used=new Set();
 palette=C.map(c=>({rgb:c,hex:hex(c),name:nameOf(c,used),on:true}));
 drawSwatches();
}
function drawSwatches(){
 const box=$('colSwatches');box.innerHTML='';
 palette.forEach(c=>{
  const b=document.createElement('button');
  b.className='sw';b.type='button';b.setAttribute('aria-pressed',c.on);
  b.title='Click to leave this colour out (e.g. a background)';
  b.innerHTML=`<i style="background:${c.hex}"></i>${c.name}`;
  b.onclick=()=>{c.on=!c.on;b.setAttribute('aria-pressed',c.on);};
  box.appendChild(b);
 });
}

const TRACE={numberofcolors:2,colorsampling:0,colorquantcycles:1,
 pal:[{r:0,g:0,b:0,a:255},{r:255,g:255,b:255,a:255}],
 ltres:0.5,qtres:0.5,pathomit:4,blurradius:0,scale:1,roundcoords:2};
function traceMask(isInk){
 const d=new ImageData(cv.width,cv.height),p=d.data;
 for(let i=0;i<p.length/4;i++){const v=isInk(i)?0:255;p[i*4]=p[i*4+1]=p[i*4+2]=v;p[i*4+3]=255;}
 const svg=ImageTracer.imagedataToSVG(d,TRACE);
 return new SVGLoader().parse(svg).paths.filter(q=>q.color.r<0.5).flatMap(q=>SVGLoader.createShapes(q)); // keep the ink only
}

$('trace').onclick=()=>{
 if(!img)return app.status('Load a PNG first.');
 if(!$('colourOn').checked){
  const ink=ctx.getImageData(0,0,cv.width,cv.height).data;
  const shapes=traceMask(i=>ink[i*4]<128);
  if(!shapes.length)return app.status('Nothing traced. Move the threshold or tick Invert.');
  return app.addDecal(name+' (traced)',shapes);
 }
 if(!labels)return app.status('Pick a colour count first.');
 const colors=[];
 palette.forEach((c,ci)=>{
  if(!c.on)return;
  const shapes=traceMask(i=>labels[i]===ci);
  if(shapes.length)colors.push({name:c.name,hex:c.hex,shapes});
 });
 if(!colors.length)return app.status('Nothing traced. Turn at least one colour back on.');
 app.addDecal(name+' (colour)',colors.flatMap(c=>c.shapes),colors);
 app.status(`Traced ${colors.length} colours: ${colors.map(c=>c.name).join(', ')}.\nPlace it, then use Insert 3MF on the Cut & export tab for one part per colour.`);
};

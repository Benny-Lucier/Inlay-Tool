import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';

const app=window.app, $=id=>document.getElementById(id);
const cv=$('pngPreview'), ctx=cv.getContext('2d',{willReadFrequently:true});
let img=null, name='';

$('png').onchange=e=>{
 const f=e.target.files[0];if(!f)return;
 name=f.name;
 createImageBitmap(f).then(b=>{img=b;cv.width=b.width;cv.height=b.height;threshold();});
 e.target.value='';
};
['thresh','invert'].forEach(id=>$(id).oninput=threshold);

// Turn the image into pure black (ink) and white; the preview shows the result.
function threshold(){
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

$('trace').onclick=()=>{
 if(!img)return app.status('Load a PNG first.');
 const svg=ImageTracer.imagedataToSVG(ctx.getImageData(0,0,cv.width,cv.height),{
  numberofcolors:2,colorsampling:0,colorquantcycles:1,
  pal:[{r:0,g:0,b:0,a:255},{r:255,g:255,b:255,a:255}],
  ltres:0.5,qtres:0.5,pathomit:8,blurradius:0,scale:1,roundcoords:2});
 const paths=new SVGLoader().parse(svg).paths.filter(p=>p.color.r<0.5); // keep the ink only
 const shapes=paths.flatMap(p=>SVGLoader.createShapes(p));
 if(!shapes.length)return app.status('Nothing traced. Move the threshold or tick Invert.');
 app.addDecal(name+' (traced)',shapes);
};

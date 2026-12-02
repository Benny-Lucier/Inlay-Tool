// Android only: the WebView ignores <a download> on blob: URLs, so hand the
// file to the app, which shows the system "Save as" dialog.
(function(){
 if(!window.AndroidSaver)return;
 const isFile=a=>a.hasAttribute('download')&&/^(blob:|data:)/.test(a.href);
 const click=HTMLAnchorElement.prototype.click;
 HTMLAnchorElement.prototype.click=function(){
  if(isFile(this))return save(this.href,this.getAttribute('download'));
  return click.call(this);
 };
 document.addEventListener('click',e=>{
  const a=e.target.closest&&e.target.closest('a');
  if(a&&isFile(a)){e.preventDefault();save(a.href,a.getAttribute('download'));}
 },true);
 function b64(u){let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);}
 async function save(href,name){
  try{
   const blob=await (await fetch(href)).blob();
   const buf=new Uint8Array(await blob.arrayBuffer());
   AndroidSaver.begin(name||'download',blob.type||'');
   const CH=768*1024; // multiple of 3, so each chunk encodes on its own
   for(let i=0;i<buf.length;i+=CH)AndroidSaver.chunk(b64(buf.subarray(i,i+CH)));
   AndroidSaver.end();
  }catch(e){alert('Could not save '+name+': '+e.message);}
 }
})();

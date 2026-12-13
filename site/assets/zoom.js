// The reader owns normal swipes. Capture only pinch and magnified gestures.
(()=>{
let stage,img,scale=1,x=0,y=0,base,last,block=false;
const points=new Map(),limit=(v,m)=>Math.max(-m,Math.min(m,v));
const center=()=>{const r=stage.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]};
function paint(){
 if(!img)return;
 const w=stage.clientWidth,h=stage.clientHeight,ratio=Math.min(w/(img.naturalWidth||w),h/(img.naturalHeight||h));
 x=limit(x,Math.max(0,(ratio*img.naturalWidth*scale-w)/2));
 y=limit(y,Math.max(0,(ratio*img.naturalHeight*scale-h)/2));
 img.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
 stage.classList.toggle('magnified',scale>1);
 const value=document.querySelector('.zoom-value');
 if(value){value.textContent=Math.round(scale*100)+'%';value.disabled=scale===1}
 for(const b of document.querySelectorAll('[data-zoom]')){
 if(b.dataset.zoom==='in')b.disabled=scale>=5;
 if(b.dataset.zoom==='out')b.disabled=scale<=1;
 }
}
function zoom(next,anchor=center(),dest=anchor){
 let [cx,cy]=center(),s=Math.min(5,Math.max(1,next));
 x=dest[0]-cx-(anchor[0]-cx-x)*s/scale;
 y=dest[1]-cy-(anchor[1]-cy-y)*s/scale;
 scale=s;paint()
}
function sync(){
 let next=document.querySelector('.presenter-image-stage img');
 if(next===img)return;
 img=next;points.clear();last=null;block=false;x=y=0;scale=1;
 if(!img)return;
 stage=img.closest('.presenter-image-stage');img.addEventListener('load',paint,{once:true});paint();
}
new MutationObserver(sync).observe(document.getElementById('root'),{childList:true,subtree:true});
window.addEventListener('resize',paint);
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-zoom]');if(!b||!img)return;
 const dir=b.dataset.zoom;zoom(dir==='reset'?1:dir==='in'?scale*1.5:scale/1.5)
});
function gesture(){
 const [a,b]=points.values();
 return b?{mid:[(a.x+b.x)/2,(a.y+b.y)/2],dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:{mid:[a.x,a.y],dist:1}
}
function stop(e){e.preventDefault();e.stopPropagation()}
document.addEventListener('pointerdown',e=>{
 if(!img||!stage.contains(e.target)||e.button!==0)return;
 points.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,time:Date.now()});
 base=gesture();
 if(points.size>1){block=true;last=null;for(const p of points.values())p.multi=true}
 if(scale>1||block){stage.setPointerCapture(e.pointerId);stop(e)}
},true);
document.addEventListener('pointermove',e=>{
 const a=points.get(e.pointerId);if(!a)return;
 a.x=e.clientX;a.y=e.clientY;const now=gesture();
 if(block||scale>1){stop(e);zoom(scale*now.dist/base.dist,base.mid,now.mid)}
 base=now
},true);
function end(e){
 const a=points.get(e.pointerId);if(!a)return;
 const eat=block||scale>1;
 points.delete(e.pointerId);
 if(eat)stop(e);
 if(points.size)base=gesture();else block=false;
 const time=Date.now();
 if(e.type==='pointerup'&&!a.multi&&time-a.time<350&&Math.hypot(a.sx-e.clientX,a.sy-e.clientY)<10){
 if(last&&time-last.time<350&&Math.hypot(a.x-last.x,a.y-last.y)<35){zoom(scale>1?1:2.5,[a.x,a.y]);last=null}
 else last={time,x:a.x,y:a.y}
 }else last=null
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(name,end,true);
document.addEventListener('wheel',e=>{
 if(!img||!stage.contains(e.target)||e.ctrlKey)return;
 e.preventDefault();zoom(scale*(e.deltaY>0?1/1.2:1.2),[e.clientX,e.clientY])
},{passive:false});
window.addEventListener('keydown',e=>{
 if(!img||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,dialog'))return;
 if(['+','=','-','0','Escape'].includes(e.key))zoom(e.key==='-'?scale/1.5:['0','Escape'].includes(e.key)?1:scale*1.5)
});
})();
(function(root){
'use strict';
const MAX_BYTES=100*1024*1024, MAX_SECONDS=120, MAX_FRAMES=1200;
function abortError(){const e=new Error('Video analysis cancelled.');e.name='AbortError';return e;}
function waitEvent(target, event, signal, timeoutMs=10000){return new Promise((resolve,reject)=>{
 if(signal?.aborted)return reject(abortError());
 let timer;
 const cleanup=()=>{clearTimeout(timer);target.removeEventListener(event,success);target.removeEventListener('error',failure);signal?.removeEventListener('abort',aborted);};
 const success=()=>{cleanup();resolve();}, failure=()=>{cleanup();reject(Error('Could not decode this video. The format may be unsupported.'));}, aborted=()=>{cleanup();reject(abortError());};
 target.addEventListener(event,success,{once:true});target.addEventListener('error',failure,{once:true});signal?.addEventListener('abort',aborted,{once:true});timer=setTimeout(()=>{cleanup();reject(Error('Video decoding timed out.'));},timeoutMs);
});}
async function analyze(file,options={}){
 const {decode,onProgress=()=>{},signal,interval=0.5,environment=root}=options;
 if(!file || typeof file.size!=='number' || file.size<=0 || file.size>MAX_BYTES)throw Error('Choose a video between 1 byte and 100 MiB.');
 if(typeof file.type!=='string'||!file.type.startsWith('video/'))throw Error('Choose a supported video file.');
 if(typeof decode!=='function')throw Error('A frame decoder is required.');
 if(!Number.isFinite(interval)||interval<0.1||interval>10)throw Error('Frame interval must be between 0.1 and 10 seconds.');
 if(signal?.aborted)throw abortError();
 if(!environment.document?.createElement||!environment.URL?.createObjectURL||!environment.URL?.revokeObjectURL)throw Error('Video analysis is unsupported in this browser.');
 const video=environment.document.createElement('video');
 if(typeof video.canPlayType!=='function'||video.canPlayType(file.type)==='')throw Error('This video format is unsupported in this browser.');
 const url=environment.URL.createObjectURL(file);let processed=0;
 try{
  video.muted=true;video.playsInline=true;video.preload='metadata';
  const loaded=waitEvent(video,'loadedmetadata',signal);video.src=url;await loaded;
  const duration=video.duration;
  if(!Number.isFinite(duration)||duration<=0||duration>MAX_SECONDS)throw Error('Video duration must be between 0 and 120 seconds.');
  const total=Math.ceil(duration/interval);if(total>MAX_FRAMES)throw Error('Too many frames to process.');
  const canvas=environment.document.createElement('canvas');const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Video frame extraction is unsupported in this browser.');
  if(!video.videoWidth||!video.videoHeight||video.videoWidth*video.videoHeight>16000000)throw Error('Video dimensions are unavailable or too large.');
  const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
  for(let i=0;i<total;i++){
   if(signal?.aborted)throw abortError();
   const time=Math.min((i+0.5)*interval,Math.max(0,duration-0.001));
   const ready=waitEvent(video,'seeked',signal);video.currentTime=time;await ready;
   if(signal?.aborted)throw abortError();ctx.drawImage(video,0,0,canvas.width,canvas.height);
   await decode(ctx.getImageData(0,0,canvas.width,canvas.height),{time,index:i,signal});
   if(signal?.aborted)throw abortError();processed++;onProgress({processed,total,time,duration});
  }
  return {processed,total,duration};
 }finally{video.pause?.();video.removeAttribute?.('src');video.load?.();environment.URL.revokeObjectURL(url);}
}
const api={analyze,MAX_BYTES,MAX_SECONDS,MAX_FRAMES};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.OptiVideoReader=api;
})(globalThis);

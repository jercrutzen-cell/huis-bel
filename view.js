'use strict';
let active=null,ring=0;
function endView(reason){
 const s=active;if(!s)return;
 active=null;muteView(s);s.end?.();s.ac?.close().catch(()=>{});
 if(s.url)URL.revokeObjectURL(s.url);
 $('picture').removeAttribute('src');show('picture',false);show('talkRow',false);
 $('details').textContent=reason||'Gesprek beëindigd.';show('watch',false);
}
function muteView(s){
 s.want=false;s.node?.disconnect();s.src?.disconnect();s.mic?.getTracks().forEach(t=>t.stop());
 s.mic=s.node=s.src=null;
 if(s.d?.readyState==='open')s.d.send('mute');
 $('mic').textContent='Microfoon aan';$('mic').setAttribute('aria-pressed','false');
}
function sample16(data,from,to){
 const r=from/to,n=Math.floor(data.length/r),out=new Int16Array(n);
 for(let i=0;i<n;i++){let a=Math.floor(i*r),b=Math.max(a+1,Math.floor((i+1)*r)),v=0;for(let j=a;j<b;j++)v+=data[j];out[i]=Math.round(32767*Math.max(-1,Math.min(1,v/(b-a))))}
 return out
}
function startMic(s,rate){
 if(!s.want||!s.mic||!s.ac||s.node||![8000,16000,32000,48000].includes(rate))return;
 const ac=s.ac,src=s.src=ac.createMediaStreamSource(s.mic),node=s.node=ac.createScriptProcessor(2048,1,1);
 let packet=new Int16Array(rate/50),pos=0,tail=new Float32Array();
 node.onaudioprocess=e=>{
  if(active!==s||!s.want||s.node!==node||s.d.readyState!=='open')return;
  const raw=e.inputBuffer.getChannelData(0),all=new Float32Array(raw.length+tail.length);all.set(tail);all.set(raw,tail.length);
  const count=Math.floor(all.length/(ac.sampleRate/100))*(ac.sampleRate/100);
  tail=all.slice(count);
  for(const sample of sample16(all.subarray(0,count),ac.sampleRate,rate)){
   packet[pos++]=sample;
   if(pos===packet.length){if(s.d.bufferedAmount<8000)s.d.send(packet.buffer);pos=0}
  }
 };
 src.connect(node);node.connect(ac.destination);
 $('mic').textContent='Microfoon uit';$('mic').setAttribute('aria-pressed','true');$('details').textContent='Microfoon actief'
}
$('mic').onclick=async()=>{
 const s=active;if(!s||s.d?.readyState!=='open')return;
 if(s.want){muteView(s);$('details').textContent='Microfoon uit';return}
 s.want=true;$('mic').textContent='Annuleren';
 try{
  await s.ac.resume();if(active!==s||!s.want)return;
  const m=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true}});
  if(active!==s||!s.want){m.getTracks().forEach(t=>t.stop());return}
  s.mic=m;m.getAudioTracks()[0].onended=()=>{if(s===active)muteView(s)};
  s.d.send('mic');setTimeout(()=>{if(active===s&&s.mic===m&&!s.node){muteView(s);$('details').textContent='Deurbel reageert niet op de microfoon.'}},5000)
 }catch{if(s===active){muteView(s);$('details').textContent='Microfoon niet beschikbaar. Controleer de toestemming.'}}
};
function receive(s,v){
 if(active!==s)return;
 if(typeof v==='string'){
  if(v.startsWith('jpeg:')){let n=Number(v.slice(5));if(!Number.isInteger(n)||n<4||n>250000)return endView();s.image=new Uint8Array(n);s.pos=0}
  if(v.startsWith('mic:'))startMic(s,Number(v.slice(4)));
  if(v==='busy'){muteView(s);$('details').textContent='Terugpraten is niet beschikbaar.'}

  return
 }
 if(!s.image||s.pos+v.byteLength>s.image.length)return endView();
 s.image.set(new Uint8Array(v),s.pos);s.pos+=v.byteLength;
 if(s.pos===s.image.length){
  const url=URL.createObjectURL(new Blob([s.image],{type:'image/jpeg'}));s.image=null;
  if(s.url)URL.revokeObjectURL(s.url);s.url=url;
  $('picture').onload=()=>{if(active===s){show('picture');$('mic').disabled=false;if(!s.frame)$('details').textContent='Livebeeld · microfoon uit';s.frame=Date.now()}};
  $('picture').src=url
 }
}
$('watch').onclick=async()=>{
 if(active)return;
 const s=active={};show('watch',false);show('talkRow');$('mic').disabled=true;$('details').textContent='Verbinden met de wandtablet…';
 try{
  s.ac=new AudioContext();s.ac.resume().catch(()=>{});
  const stop=await bellLink({...JSON.parse(localStorage.huisMedia),at:ring},false,(d,end)=>{
   if(active!==s)return end();
   s.d=d;d.onmessage=e=>receive(s,e.data);
   const timer=setInterval(()=>{if(active!==s)return clearInterval(timer);if(Date.now()-(s.frame||s.start)>6500)endView('Geen actueel beeld van de deurbel.')},500);s.start=Date.now();
  },reason=>{if(active===s)endView(reason)});
  if(active===s)s.end=stop;else stop()
 }catch{endView('Koppel de iPhone opnieuw met de wandtablet.')}
};
$('hang').onclick=()=>endView();
addEventListener('pagehide',()=>endView());
document.addEventListener('visibilitychange',()=>{if(document.hidden)endView()});

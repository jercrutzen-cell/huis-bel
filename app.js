'use strict';
const $=id=>document.getElementById(id),show=(id,v=true)=>$(id).hidden=!v;
const base=new URL('./',location.href).href;
const unpack=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const pack=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
let media=null,lastRing=null,reg,key,nonce,answer,stream,timer,hideTimer;
const msg=s=>$('info').textContent=s;
const fail=s=>$('error').textContent=s;
function stop(){clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;show('video',false)}
function clearCode(){clearTimeout(hideTimer);answer=null;$('qr').width=1;show('qr',false);show('copy',false)}
function pick(s){
 if(!s.startsWith(base+'#'))return false;
 const m=s.slice(base.length+1).match(/^([a-zA-Z0-9_-]{87})\.([a-zA-Z0-9_-]{22})(?:[.]([A-Za-z0-9_-]{39})[.]([a-z0-9-]+))?$/);
 if(!m||unpack(m[1])[0]!==4)return false;
 media=m[3]?{api:m[3],db:m[4]+'.europe-west1.firebasedatabase.app'}:null;stop();key=m[1];nonce=m[2];clearCode();show('scan',false);show('again');show('allow');
 $('headline').textContent=media?'Beeld en terugpraten':'Tablet herkend';msg('Tik hieronder om de iPhone-code te maken. Geef toestemming voor meldingen.');
 $('allow').textContent=Notification.permission==='granted'?'Maak iPhone-code':'Sta meldingen toe';fail('');return true;
}
async function status(){
 if(!reg)return;
 endView();dock('settings');stop();clearCode();show('door',false);show('setup');show('allow',false);show('again',false);
 const sub=await reg.pushManager.getSubscription();
 show('remove',!!sub);show('scan');$('scan').textContent=sub?'Opnieuw koppelen':'Scan tabletcode';
 $('headline').textContent=sub?'Meldingen toegestaan':'iPhone koppelen';
 msg(sub?'Controleer de verbinding met Testmelding sturen op de tablet. Ontvang je niets? Koppel opnieuw.':'Open op de wandtablet Instellingen → Deurbel → iPhone-meldingen → iPhone koppelen. Scan de code met deze app.');
}
$('scan').onclick=async()=>{
 if(stream){stop();await status();return;}
 clearCode();fail('');
 try{
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
  const v=$('video');v.srcObject=stream;show('video');await v.play();
  $('scan').textContent='Stop camera';msg('Houd de hele QR-code van de wandtablet in beeld.');
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
  timer=setInterval(()=>{
   if(!v.videoWidth)return;
   const n=Math.min(v.videoHeight,v.videoWidth);c.width=c.height=Math.min(n,820);
   ctx.drawImage(v,(v.videoWidth-n)/2,(v.videoHeight-n)/2,n,n,0,0,c.width,c.height);
   const code=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'});
   if(code&&!pick(code.data))fail('Gebruik de code onder iPhone-meldingen op de wandtablet.');
  },280);
 }catch{stop();fail('Geef Huis Bel toegang tot de camera en scan opnieuw.');}
};
$('allow').onclick=async()=>{
 $('allow').disabled=true;fail('');
 try{
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission!=='granted'){fail('Zet meldingen voor Huis Bel aan in de iPhone-instellingen.');return;}
  let s=await reg.pushManager.getSubscription();
  if(s&&pack(s.options.applicationServerKey)!==key){
   if(!confirm('Dit vervangt de bestaande meldingskoppeling op deze iPhone. Doorgaan?'))return;
   await s.unsubscribe();s=null;
  }
  if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:unpack(key)});
  show('remove');
  if(!/^https:\/\/web\.push\.apple\.com\/[A-Za-z0-9_~./+=-]{16,1500}$/.test(s.endpoint))throw Error();
  let extra={};
  if(media){media.secret=pack(crypto.getRandomValues(new Uint8Array(32)));localStorage.huisMedia=JSON.stringify(media);extra.v=media.secret}
  answer=JSON.stringify({...extra,n:nonce,e:s.endpoint,p:pack(s.getKey('p256dh')),a:pack(s.getKey('auth'))});
  const q=qrcode(0,'M');q.addData(answer,'Byte');q.make();
  const c=$('qr'),n=q.getModuleCount();c.width=c.height=(n+8)*8;
  const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='black';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))g.fillRect((4+x)*8,(4+y)*8,8,8);
  show('allow',false);show('qr');show('copy',!media);show('again');$('headline').textContent='Laat de tablet scannen';
  msg('Tik op de tablet op iPhone-code scannen. Houd dit scherm voor de tablet en bevestig. Wacht op de testmelding.');
  hideTimer=setTimeout(status,300000);
 }catch{fail('Aanmelden mislukt. Gebruik Huis Bel vanaf het iPhone-beginscherm, controleer internet en probeer opnieuw.');}
 finally{$('allow').disabled=false}
};
$('copy').onclick=async()=>{try{if(answer)await navigator.clipboard.writeText(answer);msg('Privécode gekopieerd. Plak alleen op je eigen tablet.')}catch{fail('Kopiëren is niet gelukt. Gebruik de QR-code.')}};
$('remove').onclick=async()=>{
 if(!confirm('Geen meldingen meer op deze iPhone?'))return;
 try{const s=await reg.pushManager.getSubscription();if(s)await s.unsubscribe();localStorage.removeItem('huisMedia');lastRing=null;await status();msg('Verwijder de koppeling ook op de tablet.')}catch{fail('Afmelden mislukt. Probeer opnieuw.')}
};
$('again').onclick=$('back').onclick=status;
function dock(id){show('pocoDock');for(const n of ['settings','front'])$(n).setAttribute('aria-current',n===id?'page':'false')}
$('settings').onclick=status;
$('front').onclick=()=>{if(!active)eventView(lastRing||{type:'idle',at:Date.now()})};
function clock(){$('clock').textContent=new Date().toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'})}
clock();setInterval(clock,15000);
function eventView(d){
 if(active&&(d.type!=='ring'||ring===+d.at))return;
 endView();dock('front');lastRing=d;ring=+d.at;
 const live=d.type==='ring'&&Date.now()-ring<60000&&!!localStorage.huisMedia;
 show('watch',live);
 if(live)setTimeout(()=>{if(ring===+d.at&&!active){show('watch',false);$('details').textContent='Oproep afgelopen.'}},Math.max(1,ring+60000-Date.now()));

 stop();clearCode();show('setup',false);show('door');fail('');
 $('stamp').textContent=new Date(+d.at).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'});
 $('title').textContent=d.type==='test'?'Testmelding ontvangen':'Er is aangebeld';
 $('details').textContent=d.type==='test'?'De verbinding van de wandtablet naar deze iPhone werkt.':live?'Tik op Bekijken. De microfoon blijft uit tot je hem aanzet.':localStorage.huisMedia?'Beeld is beschikbaar tijdens een nieuwe oproep.':'Kies op de tablet Koppelen met beeld en terugpraten en scan beide codes.';
 if(d.type==='idle'){$('title').textContent='Voordeur';$('stamp').textContent='Huis Bel'}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream){stop();$('scan').textContent='Scan tabletcode'}});
window.addEventListener('DOMContentLoaded',async()=>{
 if(!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches){show('install');return;}
 if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window)){fail('Gebruik een iPhone met iOS 16.4 of hoger en open de pagina via het beginscherm.');return;}
 try{
  navigator.serviceWorker.addEventListener('message',e=>eventView(e.data));
  await navigator.serviceWorker.register('./sw.js');reg=await navigator.serviceWorker.ready;
  const u=new URL(location.href);history.replaceState(null,'','./');await status();
  if(u.searchParams.has('event'))eventView({type:u.searchParams.get('event'),at:u.searchParams.get('at')});
  else if(!localStorage.getItem('used')&&pick(u.href))localStorage.setItem('used','1');
 }catch{fail('Huis Bel kan niet starten. Controleer de internetverbinding en open opnieuw.');}
});

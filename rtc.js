'use strict';
// A fresh encrypted rendezvous per ring. Never reuse the POCO room or its identity.
async function bellLink(cfg,host,ready,closed){
 const {at,api,db,secret}=cfg, until=at+60000, subtle=crypto.subtle;
 const enc=s=>new TextEncoder().encode(s), bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
 const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const check=v=>{if(!v)throw Error('Ongeldige sessie')};
 check(/^[A-Za-z0-9_-]{43}$/.test(secret)&&/^[A-Za-z0-9_-]{39}$/.test(api)&&/^[a-z0-9-]+\.europe-west1\.firebasedatabase\.app$/.test(db));
 check(Number.isSafeInteger(at)&&at<=Date.now()+10000&&Date.now()<until);
 const macKey=await subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sign=s=>subtle.sign('HMAC',macKey,enc('bel286/'+at+'/'+s));
 const mac=async s=>b64(await sign(s));
 const key=await subtle.importKey('raw',await sign('data'),'AES-GCM',false,['encrypt','decrypt']);
 const room=await mac('room'), root='https://'+db+'/huis238/'+room;
 const pack=async(kind,d)=>{let iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(await subtle.encrypt({name:'AES-GCM',iv,additionalData:enc(kind)},key,enc(d.sdp)))};
 async function open(kind,data){
  const [iv,body]=data.blob.split('.');
  const sdp=new TextDecoder().decode(await subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:enc(kind)},key,bytes(body)));
  return {type:kind,sdp};
 }
 let done=false,pc,dc,token,uid,owned=false,opened=false;
 const abort=new AbortController(),timeout=setTimeout(()=>end('De oproep is afgelopen.'),Math.max(1,until-Date.now()));
 const auth=(op,data)=>fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+op+'?key='+api,{method:'POST',keepalive:op==='delete',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),referrerPolicy:'no-referrer',redirect:'error'});
 const uri=p=>root+p+'.json?auth='+encodeURIComponent(token);
 async function cleanup(){
   if(!token)return;
   try{if(owned)await fetch(uri(''),{method:'DELETE',redirect:'error',referrerPolicy:'no-referrer'})}catch{}
   try{await auth('delete',{idToken:token})}catch{}
 }
 function end(reason='Gesprek beëindigd.'){
  if(done)return;done=true;clearTimeout(timeout);abort.abort();dc?.close();pc?.close();closed(reason);cleanup()
 }
 async function dbop(p,d){
  check(!done);
  const r=await fetch(uri(p),{method:d?'PUT':'GET',body:d?JSON.stringify(d):undefined,cache:'no-store',signal:abort.signal,redirect:'error',referrerPolicy:'no-referrer'});
  if(!host&&p==='/claim'&&[401,403].includes(r.status))return null;
  check(r.ok);return r.json()
 }
 async function wait(fn){while(!done){let v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,450))}throw Error()}
 async function local(kind){
  await pc.setLocalDescription(await (kind==='offer'?pc.createOffer():pc.createAnswer()));
  if(pc.iceGatheringState!=='complete')await new Promise(r=>{let t=setTimeout(r,3000);pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);r()}}});
  check(pc.localDescription.sdp.includes('a=candidate:'));
  return pack(kind,pc.localDescription)
 }
 function wire(ch){
  if(done||dc||ch.label!=='huis-bel'){ch.close();return}
  dc=ch;ch.binaryType='arraybuffer';ch.onclose=()=>end();ch.onerror=()=>end('Verbinding verbroken.');
  ch.onopen=()=>{if(!done&&!opened){opened=true;ready(ch,end)}};if(ch.readyState==='open')ch.onopen();
 }
 async function connect(){
  const r=await auth('signUp',{returnSecureToken:true});check(r.ok);
  const user=await r.json();token=user.idToken;uid=user.localId;check(token&&uid);if(done){cleanup();return}
  pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  pc.onconnectionstatechange=()=>{if(['closed','failed','disconnected'].includes(pc.connectionState))end('Verbinding verbroken.')};
  if(host){
   pc.ondatachannel=e=>wire(e.channel);
   await dbop('',{owner:uid,until});owned=true;
   const claim=await wait(()=>dbop('/claim'));
   check(claim.mac===await mac('claim/'+claim.uid));
   await dbop('/link',{uid:claim.uid,key:'286',mac:await mac('link/'+claim.uid)});
   await pc.setRemoteDescription(await open('offer',await wait(()=>dbop('/offer'))));
   const blob=await local('answer');await dbop('/answer',{time:Date.now(),blob});
  }else{
   wire(pc.createDataChannel('huis-bel'));
   const offer=local('offer').catch(()=>null);
   const claim={uid,key:'286',mac:await mac('claim/'+uid)};
   await wait(()=>dbop('/claim',claim));
   await wait(async()=>{try{return await dbop('/link')}catch{check(!done);return null}}).then(async l=>check(l.uid===uid&&l.mac===await mac('link/'+uid)));
   const blob=await offer;check(blob);await dbop('/offer',{time:Date.now(),blob});await pc.setRemoteDescription(await open('answer',await wait(()=>dbop('/answer'))))
  }
 }
 connect().catch(()=>end('Geen verbinding met de wandtablet.'));
 const deadline=setTimeout(()=>{if(!opened)end('Geen directe verbinding. Probeer wifi of mobiel internet.')},host?60000:39000);
 return reason=>{clearTimeout(deadline);end(reason)}
}

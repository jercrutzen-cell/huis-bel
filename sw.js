'use strict';
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let d={};try{d=e.data.json()}catch{}
 const type=d.type==='test'?'test':d.type==='ring'?'ring':'unknown';
 const at=Number.isFinite(d.at)?d.at:Date.now();
 const old=Date.now()-at>60000;
 const title=type==='test'?'Testmelding ontvangen':type==='ring'?(old?'Er is aangebeld':'Er wordt aangebeld'):'Huis Bel';
 e.waitUntil(self.registration.showNotification(title,{
  body:type==='test'?'De verbinding met de wandtablet werkt.':'Tik om de oproep in Huis Bel te openen.',
  tag:'huis-'+type,icon:'./icon.png',data:{type,at}
 }));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const d=e.notification.data||{};
 const url=new URL('./',self.registration.scope);url.searchParams.set('event',d.type);url.searchParams.set('at',d.at);
 e.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const c of clients)if(c.url.startsWith(self.registration.scope)){c.postMessage(d);await c.focus();return;}
  return self.clients.openWindow(url.href);
 })());
});

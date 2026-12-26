const VERSION='mcl-v5';
try{importScripts('https://www.gstatic.com/firebasejs/12.6.0/firebase-app-compat.js','https://www.gstatic.com/firebasejs/12.6.0/firebase-messaging-compat.js');
 firebase.initializeApp({apiKey:"AIzaSyCbmHnojgqC_D0XiHQ5ljY3ZSR5xzbKIi0",authDomain:"marcher-comme-lui.firebaseapp.com",projectId:"marcher-comme-lui",storageBucket:"marcher-comme-lui.firebasestorage.app",messagingSenderId:"580473077805",appId:"1:580473077805:web:c731bd471638f1df3f78a4"});
 firebase.messaging();}catch(e){}
const SHELL=['./','index.html','logo.jpg','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','bible/index.json','bible/themes.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)))});
self.addEventListener('message',e=>{if(e.data==='skipWaiting')self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==VERSION&&k!=='mcl-bible'&&k!=='mcl-libs')await caches.delete(k);await self.clients.claim()})())});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 // Bible : cache d'abord (texte figé)
 if(u.origin===location.origin&&/\/bible\/\d{2}\.json$/.test(u.pathname)){e.respondWith(caches.open('mcl-bible').then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok)c.put(r,res.clone());return res}));return}
 // Bibliothèques Firebase et polices : cache d'abord pour démarrer hors connexion
 if(/^(www\.gstatic\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)$/.test(u.hostname)&&!u.pathname.includes('firebase-ai')){e.respondWith(caches.open('mcl-libs').then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res}));return}
 // Fichiers du site : réseau d'abord, cache en secours
 if(u.origin===location.origin){e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(VERSION).then(c=>c.put(r,cp))}return res}).catch(async()=>(await caches.match(r,{ignoreSearch:true}))||(r.mode==='navigate'?caches.match('index.html'):Response.error())))}
});

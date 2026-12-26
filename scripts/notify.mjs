// Envoi des notifications de « Marcher comme Lui » (exécuté par GitHub Actions toutes les 10 minutes)
import admin from 'firebase-admin';
const raw=process.env.FIREBASE_SERVICE_ACCOUNT;
admin.initializeApp(raw
  ? {credential:admin.credential.cert(JSON.parse(raw))}
  : {credential:admin.credential.applicationDefault(),projectId:process.env.GOOGLE_CLOUD_PROJECT||'marcher-comme-lui'});
const db=admin.firestore(),fcm=admin.messaging();
const SITE='https://dine97.github.io/marcher-comme-lui/';
const users=new Map();(await db.collection('users').get()).forEach(d=>users.set(d.id,d.data()));
const tokensOf=(uid,type)=>{const u=users.get(uid);if(!u||!u.notif||!u.notif.on)return[];if(u.notif.types&&u.notif.types[type]===false)return[];return(u.notif.tokens||[]).map(t=>({t,uid}))};
async function send(list,title,body,link){const seen=new Set(),items=list.filter(x=>!seen.has(x.t)&&seen.add(x.t));if(!items.length)return 0;let ok=0;
 for(let i=0;i<items.length;i+=500){const part=items.slice(i,i+500);
  const r=await fcm.sendEachForMulticast({tokens:part.map(x=>x.t),webpush:{notification:{title,body:(body||'').slice(0,180),icon:SITE+'icon-192.png',badge:SITE+'icon-192.png',lang:'fr'},fcmOptions:{link:SITE+(link||'')}}});
  ok+=r.successCount;
  for(let k=0;k<r.responses.length;k++){const e=r.responses[k].error;if(e&&/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(e.code)){const{uid,t}=part[k];const u=users.get(uid);if(u&&u.notif){u.notif.tokens=(u.notif.tokens||[]).filter(x=>x!==t);await db.doc('users/'+uid).update({'notif.tokens':u.notif.tokens}).catch(()=>{})}}}}
 return ok}
// 1. File d'attente
const q=await db.collection('notifs').orderBy('ts').limit(300).get();
for(const d of q.docs){const n=d.data();let uids=[];
 if(n.to)uids=[n.to];else if(n.toRole)uids=[...users].filter(([,u])=>u.role===n.toRole).map(([id])=>id);else if(n.toAll)uids=[...users].filter(([,u])=>['disc','acc','admin'].includes(u.role)).map(([id])=>id);
 uids=uids.filter(u=>u!==n.from);
 const sent=await send(uids.flatMap(u=>tokensOf(u,n.type)),n.title||'Marcher comme Lui',n.body||'',n.link&&n.link!=='#'?n.link:'');
 console.log('notif',n.type,'->',uids.length,'membre(s),',sent,'envoi(s)');await d.ref.delete()}
// 2. Rappels de lecture (heure du Bénin, UTC+1)
const now=new Date(Date.now()+3600000),hour=now.getUTCHours(),today=now.toISOString().slice(0,10);
const SLOT={'Matin (7 h)':7,'Midi (12 h)':12,'Soir (19 h)':19};
const PLANS={bible1an:'La Bible en 1 an',nt90:'Le Nouveau Testament en 90 jours',evang30:'Les Évangiles en 30 jours',pspr31:'Psaumes et Proverbes en 31 jours'};
for(const[uid,u]of users){const p=u.plan;if(!p||!p.id||p.rappel===false)continue;const h=SLOT[p.heure]??7;
 if(hour<h||hour>=h+3||p.lastRemind===today||p.lastDone===today)continue;
 await send(tokensOf(uid,'reading'),'Votre lecture du jour vous attend','Plan : '+(PLANS[p.id]||'lecture biblique')+'. Prenez un moment avec la Parole.','#lecture');
 await db.doc('users/'+uid).update({'plan.lastRemind':today}).catch(()=>{})}
// 3. Rappel du point d'étape (1er juin 2027)
const cfgRef=db.doc('config/eglise'),cfg=(await cfgRef.get()).data()||{};
if(today>='2027-06-01'&&cfg.etapeSent!=='2027-06'&&hour>=9){const bil=await db.collection('bilans').get();
 await send(bil.docs.flatMap(b=>tokensOf(b.id,'etape')),'C\u2019est le moment du point d\u2019étape','Refaites votre bilan pour voir le chemin parcouru depuis janvier.','');
 await cfgRef.set({etapeSent:'2027-06'},{merge:true})}
console.log('Terminé.');process.exit(0);

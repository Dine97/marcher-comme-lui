// Envoi des notifications de « Marcher comme Lui » (exécuté par GitHub Actions toutes les 10 minutes)
import admin from 'firebase-admin';
const raw=process.env.FIREBASE_SERVICE_ACCOUNT;
admin.initializeApp(raw
  ? {credential:admin.credential.cert(JSON.parse(raw))}
  : {credential:admin.credential.applicationDefault(),projectId:process.env.GOOGLE_CLOUD_PROJECT||'marcher-comme-lui'});
const db=admin.firestore(),fcm=admin.messaging();
const SITE='https://dine97.github.io/marcher-comme-lui/';
const ACTIVE=['disc','acc','admin'];
// Les comptes ne sont lus que s'il y a quelque chose à envoyer (économise le quota gratuit).
let users=null;
async function getUsers(){if(!users){users=new Map();(await db.collection('users').get()).forEach(d=>users.set(d.id,d.data()))}return users}
const tokensOf=(uid,type)=>{const u=users.get(uid);if(!u||!u.notif||!u.notif.on||!ACTIVE.includes(u.role))return[];if(u.notif.types&&u.notif.types[type]===false)return[];return(u.notif.tokens||[]).map(t=>({t,uid}))};
const everyone=()=>[...users].filter(([,u])=>ACTIVE.includes(u.role)).map(([id])=>id);
async function send(list,title,body,link){const seen=new Set(),items=list.filter(x=>!seen.has(x.t)&&seen.add(x.t));if(!items.length)return 0;let ok=0;
 for(let i=0;i<items.length;i+=500){const part=items.slice(i,i+500);
  const r=await fcm.sendEachForMulticast({tokens:part.map(x=>x.t),webpush:{notification:{title,body:(body||'').slice(0,180),icon:SITE+'icon-192.png',badge:SITE+'icon-192.png',lang:'fr'},fcmOptions:{link:SITE+(link||'')}}});
  ok+=r.successCount;
  for(let k=0;k<r.responses.length;k++){const e=r.responses[k].error;if(e&&/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(e.code)){const{uid,t}=part[k];const u=users.get(uid);if(u&&u.notif){u.notif.tokens=(u.notif.tokens||[]).filter(x=>x!==t);await db.doc('users/'+uid).update({'notif.tokens':u.notif.tokens}).catch(()=>{})}}}}
 return ok}
const now=new Date(Date.now()+3600000),hour=now.getUTCHours(),today=now.toISOString().slice(0,10),month=today.slice(0,7);
const cfgRef=db.doc('config/eglise'),cfg=(await cfgRef.get()).data()||{},flags={};

// 1. File d'attente
const q=await db.collection('notifs').orderBy('ts').limit(300).get();
if(q.size)await getUsers();
for(const d of q.docs){const n=d.data();let uids=[];
 if(n.to)uids=[n.to];else if(n.toList&&n.toList.length)uids=n.toList;else if(n.toRole)uids=[...users].filter(([,u])=>u.role===n.toRole).map(([id])=>id);else if(n.toAll)uids=everyone();
 uids=uids.filter(u=>u!==n.from);
 const sent=await send(uids.flatMap(u=>tokensOf(u,n.type)),n.title||'Marcher comme Lui',n.body||'',n.link&&n.link!=='#'?n.link:'');
 console.log('notif',n.type,'->',uids.length,'membre(s),',sent,'envoi(s)');await d.ref.delete()}

// 2. Publications programmées arrivées à leur heure
const sp=await db.collection('posts').where('scheduled','==',true).where('notified','==',false).get();
for(const d of sp.docs){const p=d.data();if(p.ts>Date.now())continue;await getUsers();
 const sent=await send(everyone().filter(u=>u!==p.uid).flatMap(u=>tokensOf(u,'post')),p.type==='med'?(p.serie||'Nouvelle méditation'):'Nouveau message',p.theme||p.texteLibre||'','#partages');
 console.log('publication programmée ->',sent,'envoi(s)');await d.ref.update({notified:true})}

// 3. Rappels de lecture (heure du Bénin, UTC+1), une fois par créneau
const PLANS={bible1an:'La Bible en 1 an',nt90:'Le Nouveau Testament en 90 jours',evang30:'Les Évangiles en 30 jours',pspr31:'Psaumes et Proverbes en 31 jours'};
for(const[slot,h]of [['Matin (7 h)',7],['Midi (12 h)',12],['Soir (19 h)',19]]){if(hour<h||hour>=h+3||cfg['r'+h]===today)continue;await getUsers();let n=0;
 for(const[uid,u]of users){const p=u.plan;if(!p||!p.id||p.rappel===false||(p.heure||'Matin (7 h)')!==slot||p.lastDone===today)continue;
  n+=await send(tokensOf(uid,'reading'),'Votre lecture du jour vous attend','Plan : '+(PLANS[p.id]||'lecture biblique')+'. Prenez un moment avec la Parole.','#lecture')}
 flags['r'+h]=today;console.log('rappels de lecture',slot,'->',n)}

// 4. Rencontres du jour et événements du jour (à partir de 7 h, une fois par jour)
if(hour>=7&&cfg.jour!==today){await getUsers();
 const bil=await db.collection('bilans').get();let n=0;
 for(const b of bil.docs){const d=b.data(),r=d.rdv;if(!r||r.d!==today)continue;
  n+=await send(tokensOf(b.id,'rdv'),'Rencontre aujourd\u2019hui','Avec votre accompagnateur à '+(r.h||'')+' · '+(r.f||''),'');
  if(d.accId)n+=await send(tokensOf(d.accId,'rdv'),'Rencontre aujourd\u2019hui','Avec '+(d.nom||'')+' à '+(r.h||'')+' · '+(r.f||''),'')}
 const ev=await db.collection('events').where('date','==',today).get();
 for(const e of ev.docs){const v=e.data();n+=await send(everyone().flatMap(u=>tokensOf(u,'event')),'Aujourd\u2019hui : '+v.titre,[v.heure,v.lieu].filter(Boolean).join(' · '),'#partages')}
 // 5. Point du mois : rappel le 1er du mois
 if(today.endsWith('-01')&&cfg.moisSent!==month){n+=await send(bil.docs.flatMap(b=>tokensOf(b.id,'mois')),'Votre point du mois','Trois questions, deux minutes : où en êtes-vous ce mois-ci ?','');flags.moisSent=month}
 // 6. Point d'étape (à partir du 1er juin 2027)
 if(today>=(cfg.etapeDate||'2027-06-01')&&cfg.etapeSent!=='2027-06'){n+=await send(bil.docs.flatMap(b=>tokensOf(b.id,'etape')),'C\u2019est le moment du point d\u2019étape','Mesurez le chemin parcouru depuis votre premier bilan.','');flags.etapeSent='2027-06'}
 flags.jour=today;console.log('rappels du jour ->',n)}

if(Object.keys(flags).length)await cfgRef.set(flags,{merge:true});
console.log('Terminé.');process.exit(0);

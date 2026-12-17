/* =====================================================================
   app.js — Cross training · appli élève (carnet d'entraînement + chrono)
   Lycée Georges Pompidou · une tablette par binôme
   Données gardées sur la tablette uniquement, carnet chiffré par le code du binôme.
   ===================================================================== */
const AVT=(n,b,c)=>window.EPSAvatar?EPSAvatar(n,b,c):'',AVM=n=>window.EPSAvatar?EPSAvatar.mini(n):'';

'use strict';
/* Envoi en ligne : lien de dépôt du Nuage (« Demande de fichier – Téléversement seulement »).
   Le lien arrive avec le QR de la classe (outil prof). Celui-ci sert de secours ; vide = pas d'envoi en ligne, le QR suffit. */
const DEPOT_DEFAUT='';
const lienEnvoi=()=>(S.cfg&&S.cfg.lien)||DEPOT_DEFAUT;
const CLE='cte-v1',NB_SEANCES=9,VERSION=1;
const SCE={g:[2,5,8],h:[2,5,8]};

const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const prenom=n=>String(n||'').split(/\s+/)[0]||n;

/* ---------- État ---------- */
/* ROOT = {v:1, groupes:{id:{classe,noms,sel,iv,data,vu,nonEnv}}, classes:{classe:{classe,eleves,lien,niv,dem}}}
   S = carnet du binôme ouvert (en mémoire seulement), CLEF = sa clé de chiffrement. */
function vide(){return {v:VERSION,classe:'',eleves:[],cfg:null,cur:0,seance:1,tab:'seance',d:{},t:{},jj:{},envoi:{},mod:{},jours:{}}}
function charger(){let o=null;try{o=JSON.parse(localStorage.getItem(CLE))}catch(e){}
  const R={v:1,groupes:{},classes:{}};return o&&o.v===1&&o.groupes?Object.assign(R,o):R}
let ROOT=charger(),S=null,ACTIF=null,CLEF=null;
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
function ecrireRoot(){try{localStorage.setItem(CLE,JSON.stringify(ROOT))}catch(e){toast('Mémoire pleine : envoie tes séances puis supprime les anciens binômes.')}}
const b64=u=>{let x='';new Uint8Array(u).forEach(c=>x+=String.fromCharCode(c));return btoa(x)};
const deb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
async function deriver(code,sel){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode('cte|'+code),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:sel,iterations:150000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
let tSauve=null;
function sauver(){clearTimeout(tSauve);tSauve=setTimeout(enregistrer,200)}
async function enregistrer(){
  clearTimeout(tSauve);
  if(!S||!ACTIF||!CLEF){ecrireRoot();return}
  const g=ROOT.groupes[ACTIF]||(ROOT.groupes[ACTIF]={});
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},CLEF,new TextEncoder().encode(JSON.stringify(S)));
  Object.assign(g,{classe:S.classe,noms:S.eleves.map(e=>prenom(e.nom)),iv:b64(iv),data:b64(ct),vu:Date.now(),nonEnv:nonEnvoyees()});delete g.clair;
  ecrireRoot();try{window.EPSCours&&EPSCours.enregistre()}catch(e){}
}
async function ouvrir(id,code){
  const g=ROOT.groupes[id];
  if(g.clair){const sel=crypto.getRandomValues(new Uint8Array(16));g.sel=b64(sel);CLEF=await deriver(code,sel);S=Object.assign(vide(),g.clair)}
  else{
    // Anti-essais : après 5 codes faux, attente qui double (30 s, 1 min… plafond 5 min).
    const E=g.essais||{n:0,t:0};
    if(E.t>Date.now())throw new Error('Trop d’essais. Réessayez dans '+Math.ceil((E.t-Date.now())/1000)+' s.');
    const k=await deriver(code,deb64(g.sel));
    let txt;try{txt=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:deb64(g.iv)},k,deb64(g.data)))}
    catch(e){E.n++;const att=Math.min(300,30*2**(E.n-5));if(E.n>=5)E.t=Date.now()+att*1000;g.essais=E;ecrireRoot();
      throw new Error(E.n>=5?'Code faux. Trop d’essais : attendez '+(att<60?att+' s':att/60+' min')+'.':'Code faux ('+(5-E.n)+' essai'+(5-E.n>1?'s':'')+' avant attente).')}
    delete g.essais;CLEF=k;S=Object.assign(vide(),JSON.parse(txt))}
  ACTIF=id;
  if(S.classe&&ROOT.classes[S.classe])S.cfg=JSON.parse(JSON.stringify(ROOT.classes[S.classe]));
  S.tab=S.eleves.length?'seance':'groupe';S.cur=0;seanceDuJour();
  await enregistrer();
}
function seanceDuJour(){
  const t=today();S.jours=S.jours||{};
  if(S.jours[t]){S.seance=S.jours[t];return}
  let der=0,dd='';
  S.eleves.forEach(e=>Object.entries(S.d[e.id]||{}).forEach(([n,r])=>{if(r.date&&+n>der){der=+n;dd=r.date}}));
  if(der&&dd!==t){S.seance=Math.min(NB_SEANCES,der+1);setTimeout(()=>toast('Séance '+S.seance+' aujourd’hui (touche un autre numéro si besoin).'),400)}
  S.jours[t]=S.seance;
}
async function verrouiller(){await enregistrer();S=null;ACTIF=null;CLEF=null}
async function nouveauGroupe(classe,code){
  const id=uid(),sel=crypto.getRandomValues(new Uint8Array(16));
  ROOT.groupes[id]={classe:classe||'',noms:[],sel:b64(sel)};
  CLEF=await deriver(code,sel);ACTIF=id;S=vide();
  const C=classe&&ROOT.classes[classe];if(C){S.cfg=JSON.parse(JSON.stringify(C));S.classe=classe}
  S.tab='groupe';await enregistrer();
}
let tInactif=null;
// Verrou adapté : un seul carnet sur l'appareil (téléphone d'élève) → 2 h (durée du cours) ; plusieurs carnets (tablette partagée) → 20 min.
const seulCarnet=()=>Object.keys(ROOT.groupes).length<=1,minVerrou=()=>seulCarnet()?120:20,txtVerrou=()=>'Carnet verrouillé ('+(seulCarnet()?'2 h':'20 min')+' sans activité).';
function reveil(){clearTimeout(tInactif);if(S)tInactif=setTimeout(async()=>{if(S&&!document.documentElement.classList.contains('chrono-ouvert')){await verrouiller();fermer();rendre();toast(txtVerrou())}},minVerrou()*60*1000)}
['click','input','touchstart'].forEach(e=>document.addEventListener(e,reveil,{passive:true}));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S)enregistrer()});
let CODE_CB=null;
function demanderCode(titre,texte,cb,creer){
  CODE_CB={cb,creer,premier:null};
  fen(`<h3>${esc(titre)}</h3><p class="small muted">${esc(texte)}</p>
    <input id="code" class="code" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-label="Code à 4 chiffres">
    <p id="code-msg" class="small" style="min-height:1.4em;font-weight:700;color:var(--alerte)"></p>
    <div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Annuler</button><button class="bt noir" type="button" data-act="codeok">Valider</button></div>
    ${creer?'<p class="small" style="margin-top:10px">✎ <b>Notez ce code</b> au dos de votre carnet ou dans votre agenda : sans lui, le carnet ne s’ouvre plus.</p>':'<p class="small" style="margin-top:12px"><button class="lien" type="button" data-act="codeoubli" style="min-height:44px;font-weight:700">🔑 Code oublié ?</button></p>'}`);
  setTimeout(()=>{const i=$('#code');if(i)i.focus()},50);
}
async function validerCode(){
  const i=$('#code'),m=$('#code-msg'),c=(i.value||'').trim();
  if(!/^\d{4}$/.test(c)){m.textContent='4 chiffres.';return}
  const st=CODE_CB;
  if(st.creer&&!st.premier){st.premier=c;i.value='';m.textContent='Retape le même code pour confirmer.';i.focus();return}
  if(st.creer&&st.premier!==c){st.premier=null;i.value='';m.textContent='Les deux codes sont différents : recommence.';return}
  m.textContent='Ouverture…';
  try{await st.cb(c);CODE_CB=null;fermer();rendre();window.scrollTo(0,0)}catch(e){i.value='';m.textContent=e.message||'Erreur';i.focus()}
}

/* ---------- Accès aux données ---------- */
const elv=()=>S.eleves[S.cur]||S.eleves[0];
const cfg=()=>S.cfg||{niv:'p',dem:'p'};
const pk=()=>CTL.parcours(cfg().niv||'p',cfg().dem||'p');
const seanceCycle=n=>{const P=PARCOURS[pk()];return P&&P.L[n-1]};
const estTle=()=>cfg().niv==='t';
const estG=()=>cfg().dem==='g';
function rec(id,n,creer=true){S.d[id]=S.d[id]||{};let r=S.d[id][n];
  if(!r&&creer)r=S.d[id][n]={date:null,mobile:'',wods:[],etoile:null,axe:'',bilan:'',suite:'',etire:false,roles:{},disp:false};return r}
const tab=id=>S.t[id]||(S.t[id]={age:'',fcRepos:'',mobile:'',pourquoi:'',kb:'',dl:'',fs:'',pp:''});
const jj=id=>S.jj[id]||(S.jj[id]={rep:'',ech:['','','',''],ok:false});
function touche(r){if(!r.date)r.date=today();modif()}
function modif(n){if(!S)return;S.mod=S.mod||{};S.mod[n==null?S.seance:n]=Date.now()}
function nonEnvoyees(){if(!S||!S.mod)return [];return Object.keys(S.mod).map(Number).filter(n=>{const ev=(S.envoi||{})[n]||{};return S.mod[n]>Math.max(ev.qr||0,ev.fichier||0)&&fichiers(n).length}).sort((a,b)=>a-b)}
function mobileDe(id,n){const r=rec(id,n,false);return (r&&r.mobile)||tab(id).mobile||''}
const MVS=()=>MOUV.filter(m=>estTle()||!m.tle);

/* ---------- Affichage ---------- */
/* Plusieurs groupes sur le même appareil : une couleur différente par groupe (toujours la même pour un groupe donné) */
const COUL_G=["#c2410c", "#1d4ed8", "#6d28d9"];
function coulG(id){const i=Object.keys(ROOT.groupes).sort().indexOf(id);return COUL_G[(i<0?0:i)%COUL_G.length]}
function vChoix(){
  const G=Object.entries(ROOT.groupes).sort((a,b)=>(a[1].classe||'').localeCompare(b[1].classe||'','fr')||(b[1].vu||0)-(a[1].vu||0));
  const nom=g=>g.noms&&g.noms.length?g.noms.map(esc).join(' · '):'Binôme à compléter';
  const parC={};G.forEach(([id,g])=>(parC[g.classe||'Sans classe']=parC[g.classe||'Sans classe']||[]).push([id,g]));
  const C=Object.keys(ROOT.classes).sort();
  /* v1.17 : accueil allégé — le binôme en premier, en grand et en couleur ; « Nouveau binôme » replié ; démo en petit (le QR du jour se scanne dans la séance) */
  const nouveau=`${C.length?`<div class="rangee" style="margin-bottom:10px">${C.map(c=>`<button type="button" class="bt" data-act="nouveau" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`:''}<button type="button" class="bt orange" data-act="nouveauqr" style="display:flex;width:100%;max-width:520px;justify-content:center;min-height:54px;font-size:18px">📷 Scanner le QR de la classe</button>`;
  return installHTML()+`<h2>${G.length?'Ton binôme':'Commencer'}</h2>
  ${G.length?Object.entries(parC).map(([c,L])=>`<p class="acc-cl">${esc(c)}</p><div class="acc-grp">${L.map(([id,g])=>{const ne=g.nonEnv&&g.nonEnv.length;return `<button type="button" class="acc-g" style="background:${coulG(id)}" data-act="choisir" data-v="${id}"><span class="acc-cad" aria-hidden="true">🔒</span><span class="acc-noms">${nom(g)}</span>${ne?`<span class="acc-ne">⚠ Séance ${g.nonEnv.join(', ')} non envoyée</span>`:''}</button>`}).join('')}</div>`).join('')
    +`<details class="carte acc-nouveau"><summary>＋ Nouveau binôme</summary>${nouveau}</details>`
  :`<section class="carte"><h3>＋ Nouveau binôme</h3>${nouveau}</section>`}
  <div class="acc-outils"><button type="button" class="bt mini" data-act="demo">👀 Démo</button></div><p style="text-align:center"><label class="small acc-recup" for="reprise">📥 Reprendre un carnet (tablette changée)</label><input id="reprise" type="file" accept=".json,application/json" hidden></p>`;
}
/* 10/12/2026 (eps-cours.js) : découverte guidée, une seule fois par téléphone */
function decouverteCT(){if((typeof DEMO!=='undefined'&&DEMO)||!window.EPSCours||!S||!S.eleves.length||S.tab!=='seance')return;
  EPSCours.decouverte({cle:'cross-training-eleves:decouverte',ecrans:[
   ['✏️ Qui saisit ?','Touche <b>ton prénom</b> en haut : chacun a son mobile, ses WOD et son bilan sur le même téléphone.'],
   ['🏋️ Ta séance','La ligne <b>« ▶ À faire »</b> te dit toujours quoi faire maintenant : ton mobile, ton WOD, puis la fin de séance.'],
   ['📤 En fin de cours','Onglet <b>📤 Envoyer</b> : montre le QR au prof. Tout est enregistré au fur et à mesure (<b>✓ Enregistré</b>).']]})}
function rendre(){
  try{document.documentElement.dataset.qui=S&&S.eleves&&S.eleves.length>1?String(S.cur):''}catch(e){}
  document.querySelectorAll('.barre .bt[data-act]').forEach(x=>x.hidden=!S);
  if(!S){$('#sous').textContent='Choisis ton binôme';$('#seances').hidden=true;$('#qui').hidden=true;$('#onglets').hidden=true;$('#main').innerHTML=vChoix();return}
  const g=S.eleves.length>0;if(!g)S.tab='groupe';
  $('#sous').textContent=g?(S.classe?S.classe+' · ':'')+S.eleves.map(e=>prenom(e.nom)).join(', ')+' · '+CTL.NOM_NIV[cfg().niv||'p']+' '+CTL.NOM_DEM[cfg().dem||'p']+(complet()?' · saisie complète':''):'Crée ton binôme pour commencer';
  const faites=new Set();S.eleves.forEach(e=>Object.entries(S.d[e.id]||{}).forEach(([n,r])=>{if(r.date)faites.add(+n)}));
  /* sélecteur de séance « piste » (26/11/2026) : séance en cours à gauche, bouton compact à droite ; la liste s'ouvre au toucher */
  SE_FAITES=faites;
  $('#seances').innerHTML=g?`<b class="se-num">Séance ${S.seance}<small> / ${NB_SEANCES}</small></b>${faites.has(S.seance)?'<span class="se-fait">✓ faite</span>':''}<button type="button" id="btnSeance" class="se-bt" data-act="seancesListe" aria-label="Séance ${S.seance} sur ${NB_SEANCES} : changer de séance"></button>`:'';
  $('#seances').hidden=!g;
  if(g)EPSSeances.bouton($('#btnSeance'),{cle:'cross-training-eleves:seance',rang:S.seance-1,total:NB_SEANCES,texte:'Séance '+S.seance+' <span aria-hidden="true">▾</span>'});
  const parEleve=['seance','moi','jourj','progres'].includes(S.tab)&&S.eleves.length>1;
  $('#qui').hidden=!parEleve;
  $('#qui').innerHTML=parEleve?`<span class="small muted">Qui saisit ?</span>`+S.eleves.map((e,i)=>`<button type="button" data-act="qui" data-v="${i}" class="${S.cur===i?'ici':''}">${esc(prenom(e.nom))}</button>`).join(''):'';
  const O=[['seance','⏱','Séance'],['moi','👤','Mon tableau'],['jourj','🎯','Jour J'],['progres','📈','Progrès'],['envoi','📤','Envoyer']];
  const ne=nonEnvoyees();
  $('#onglets').innerHTML=O.map(o=>`<button type="button" data-act="tab" data-v="${o[0]}" class="${S.tab===o[0]?'ici':''}${o[0]==='envoi'&&ne.length?' alerte':''}"><i aria-hidden="true">${o[1]}</i><b>${o[2]}</b></button>`).join('');
  $('#onglets').hidden=!g;
  const V={groupe:vGroupe,seance:vSeance,moi:vMoi,jourj:vJourJ,progres:vProgres,envoi:vEnvoi};
  $('#main').innerHTML=(g?bandeauReprise():'')+(ne.length&&S.tab!=='envoi'&&S.tab!=='groupe'?`<button type="button" class="nonenvoye ne1" data-act="tab" data-v="envoi"><span>⚠ Séance ${ne.join(', ')} non envoyée</span><b>Envoyer ›</b></button>`:'')+(V[S.tab]||vSeance)();
  decouverteCT();
}

/* ----- Binôme ----- */
function vGroupe(){
  const L=S.eleves.length?S.eleves.slice():[];while(L.length<3)L.push({id:'',nom:''});
  const C=S.cfg;
  const choix=(e,i)=>{const pris=new Set(S.eleves.filter((x,j)=>j!==i).map(x=>x.nom));const hors=e.nom&&!C.eleves.includes(e.nom);
    return `<select id="g-e${i}" data-id="${esc(e.id)}"><option value="">${i===2?'— (seulement si vous êtes 3) —':'— Choisir —'}</option>${hors?`<option selected>${esc(e.nom)}</option>`:''}${C.eleves.filter(n=>!pris.has(n)||n===e.nom).map(n=>`<option${n===e.nom?' selected':''}>${esc(n)}</option>`).join('')}</select>`};
  return `<h2>Mon binôme</h2><div class="rangee" style="margin:-4px 0 12px"><button class="bt mini noir" data-act="changer" type="button">🔒 Fermer le carnet · changer de binôme</button></div>
  ${C?`<div class="carte"><p style="margin:0"><b>Classe ${esc(C.classe)}</b> <span class="small muted">· ${C.eleves.length} élèves · ${esc(CTL.NOM_NIV[C.niv||'p'])}, démarche ${esc(CTL.NOM_DEM[C.dem||'p'])}</span></p>
      ${L.map((e,i)=>`<label class="ch" for="g-e${i}">Élève ${'ABC'[i]}</label>${choix(e,i)}`).join('')}
      <div class="rangee" style="margin-top:14px"><button class="bt orange" type="button" data-act="gvalider">Enregistrer le binôme</button><button class="bt mini" type="button" data-act="qrclasse">Nouvelle liste de classe (QR)</button></div></div>`
   :`<div class="carte"><h3>Scanner le QR de la classe</h3><p class="small muted">Le professeur l’affiche au premier cours : il donne la classe, la liste des élèves, le niveau et la démarche du cycle.</p>
      <button class="bt orange" type="button" data-act="qrclasse">Scanner le QR de la classe</button></div>`}
  <div class="carte"><h3>Changer de tablette</h3>
    <p class="small muted">Le carnet est gardé sur cette tablette. Pour continuer sur une autre, ou si la tablette est vidée, enregistre-le ici, puis reprends-le là-bas : il faudra le même code secret. Le fichier est chiffré.</p>
    <label class="coche"><input type="checkbox" data-ch="sauvauto" ${sauvAuto()?'checked':''}> Sauvegarde automatique en fin de séance (après le QR ou l’envoi)</label>
    ${S.sauve?`<p class="small muted">Dernière sauvegarde : ${new Date(S.sauve).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</p>`:''}
    <div class="rangee"><button class="bt mini" type="button" data-act="sauvegarde">Enregistrer le carnet</button>
    <label class="bt mini" for="reprise">Reprendre un carnet</label><input id="reprise" type="file" accept=".json,application/json" hidden></div></div>
  <div class="carte"><button class="bt mini danger" type="button" data-act="toutEffacer">Supprimer ce binôme de la tablette</button></div>
  <p class="rgpd">Les données restent sur cette tablette. Elles partent seulement quand tu les envoies à ton professeur (QR code ou envoi en ligne).</p>`;
}

/* ----- Séance ----- */
function programme(n){
  const s=seanceCycle(n);if(!s)return '';
  const items=s.fiches.filter((f,i)=>!/^(Échauffement|Retour au calme|GAREEPS · bilan)/.test(f.cat)).map(f=>`<li><b>${esc(f.titre)}</b> <span class="muted">· ${f.duree} min</span></li>`).join('');
  return `<section class="carte prog-seance"><p class="small muted" style="margin:0">Séance ${n} · ${esc(PARCOURS[pk()].nom)}</p><h3 style="margin-top:4px">${esc(s.titre)}</h3><ul class="small">${items}</ul>
    <details class="rq"><summary>ℹ️ Objectif${s.mat?' et matériel':''}</summary><p class="small">${esc(s.obj)}</p>${s.mat?`<p class="small muted">Matériel : ${esc(s.mat)}</p>`:''}</details></section>`;   /* v1.19 : objectif replié */
}
const ressW=W=>W.rpe?CTL.ressentiTxt(W.rpe,10):W.ress5?CTL.ressentiTxt(W.ress5,5):W.ress?CTL.ressentiTxt(W.ress,4):'—';
const complet=()=>{const r=S&&S.classe&&ROOT.classes&&ROOT.classes[S.classe];return ((r&&r.s)||cfg().s||'l')==='c'}; // saisie complète (réglée par le professeur ; le dernier QR de la classe scanné sur la tablette fait foi)
const critTxt=e=>e.crit&&e.crit.some(x=>x===0||x===1)?CT_CRIT.map((c,k)=>(e.crit[k]===1?'✓':e.crit[k]===0?'✗':'?')+c.slice(0,4)+'.').join(' '):'';
const pastFC=(fc,mob)=>{const d=CTL.fcDans(fc,mob);return fc?`<span class="fc ${d==null?'':d===0?'dans':d<0?'sous':'dessus'}">${fc}${d==null?'':d===0?' ✓':d<0?' ↓':' ↑'}</span>`:'<span class="muted">—</span>'};
// Conseil d'installation (plein écran, meilleur hors ligne) : affiché tant que l'appli tourne dans le navigateur
function installHTML(){let vu=false;try{vu=localStorage.getItem('ct_install_vu')==='1'}catch(e){}
  const app=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone;if(app||vu)return '';
  const ios=/iPad|iPhone|Macintosh/.test(navigator.userAgent)&&'ontouchend' in document;
  return `<div class="install"><p>📲 <b>Installe l’appli</b> : plein écran et hors ligne. ${ios?'Touche Partager ⬆️ puis « Sur l’écran d’accueil ».':'Menu ⋮ du navigateur puis « Ajouter à l’écran d’accueil » (ou « Installer »).'}</p><button type="button" class="bt mini" data-act="installok">OK</button></div>`}
// « Refaire avec ma décision » : copie du WOD fait, ajustée selon la décision notée
function wodAjuste(P){const W=JSON.parse(JSON.stringify(P));W.id=uid();W.fait=false;['res','fc','rpe','dims','com','regle','coach','conseil','regul','norep','fcRec','vise','realise','pourquoi','alerte','ress','ress5'].forEach(k=>delete W[k]);
  W.ex.forEach(e=>{delete e.note;delete e.crit});const N=CTL.NIV_REPS,ps=CTL.PRESETS.find(p=>p.id===W.preset)||{};
  const niv=d=>W.ex.forEach(e=>{if(!e.reps)return;let k=N.indexOf(e.reps);if(k<0)k=N.findIndex(x=>x>=e.reps);if(k<0)k=N.length-1;e.reps=N[Math.max(0,Math.min(N.length-1,k+d))]});
  if(P.regle==='monte'){if(W.ex.every(e=>(e.v||0)>=1))niv(1);else W.ex.forEach(e=>e.v=Math.min(1,(e.v||0)+1))}
  else if(P.regle==='baisse'){if(W.ex.every(e=>(e.v||0)<=-1))niv(-1);else W.ex.forEach(e=>e.v=Math.max(-1,(e.v||0)-1))}
  else if(P.regle==='recup'){if(W.f==='tabata'&&ps.libre)W.p.r=Math.min(60,(W.p.r||10)+10);else if(W.f!=='tabata')niv(-1)}
  return W}
// Inaptitude partielle : exercices à écarter
const RESTR=[['saut','Sauter',m=>/jump|saut|burpee|box|skip|jack|corde|bond|sauté|groupé/i.test(m.id+' '+m.nom)],
  ['mains','Appui sur les mains',m=>/pompe|planche|burpee|dips|mountain|spider|ours|crabe|gainage|push|bear|plank|grimpeur/i.test(m.id+' '+m.nom)],
  ['genou','Plier le genou',m=>/squat|fente|chaise|lunge|pistol|thruster|step|montée|genou|wall/i.test(m.id+' '+m.nom)],
  ['charge','Porter une charge',m=>m.m&&m.m!=='pdc']];
// Charge de séance : effort perçu × durée en minutes (méthode de Foster), en unités arbitraires
function chargeSeance(r){return (r.wods||[]).filter(w=>w.fait&&w.rpe).reduce((a,w)=>{const d=w.f==='fortime'&&w.res&&w.res.temps?w.res.temps:CTL.dureeS(w)||0;return a+w.rpe*d/60},0)}
function carteWod(W,i,mob){
  const sd=W.fait?suiviDecision(elv().id,S.seance,i):null;
  const ex=(W.ex||[]).map(e=>{const m=mvById(e.m)||{nom:e.m};return `<span class="wx">${esc(m.nom)}${boutonVideo(e.m,'mini')}${e.reps&&W.f!=='tabata'?' × '+e.reps+(W.f==='emom1'?' (+1/min)':''):''}${e.v?`<em>${e.v<0?'−':'+'}</em>`:''}${e.kg?` <small>${e.kg} kg</small>`:''}${W.fait&&e.note?` <small>exéc. ${e.note}/${W.ress5||W.rpe||!W.ress?4:5} ${W.ress5||W.rpe||!W.ress?CTL.NOTE4[e.note]||'':''}</small>`:''}${W.fait&&critTxt(e)?` <small class="muted">${critTxt(e)}</small>`:''}</span>`}).join('');
  const sc=W.fait?CTL.score(W):'';
  return `<article class="wod${W.fait?' fait':''}"><header><b>${esc(CTL.titreWod(W))}</b>${W.special?'<span class="pill">spécial</span>':''}<span class="pill">${W.fait?'fait':'prévu'}</span></header>
    <div class="wxs">${ex||'<span class="muted small">aucun exercice</span>'}</div>
    ${W.fait?`<p class="small">${esc(sc)} · FC ${pastFC(W.fc,mob)} · ressenti ${esc(ressW(W))}${W.regul?' · '+W.regul+' régulation'+(W.regul>1?'s':''):''}${W.norep?' · '+W.norep+' no rep':''}${W.fcRec&&W.fc?' · récup −'+Math.max(0,W.fc-W.fcRec):''}${W.vise!=null&&W.realise!=null?' · visé '+W.vise+' / réalisé '+W.realise:''}</p>${W.alerte?'<p class="small ko">⚠ Alerte : le professeur doit être prévenu.</p>':''}${W.regle?`<p class="small">Décision : <b>${esc(CTL.REGLE[W.regle]||W.regle)}</b>${W.coach?' · coach '+esc(prenom(W.coach)):''}${W.conseil?' : « '+esc(W.conseil)+' »':''}</p>`:''}${W.com?`<p class="small muted">« ${esc(W.com)} »</p>`:''}${sd?`<p class="small ${sd.resultat==='oui'?'ok':sd.resultat==='non'?'avert':'muted'}">Décision d’avant (« ${esc(CTL.REGLE[sd.decision]||sd.decision)} ») : ${sd.resultat==='oui'?'✓ appliquée':sd.resultat==='non'?'✗ pas appliquée':'formats différents, à vérifier toi-même'}</p>`:''}`:''}
    ${(W.ex||[]).length&&!W.fait?`<button class="bt orange lancer" type="button" data-act="go" data-i="${i}">▶ Lancer le chrono</button>`:''}<div class="rangee">${W.fait&&W.regle?`<button class="bt orange" type="button" data-act="wdec" data-i="${i}">↻ Refaire avec ma décision : ${esc(CTL.REGLE[W.regle]||W.regle)}</button>`:''}${(W.ex||[]).length&&W.fait?`<button class="bt mini" type="button" data-act="go" data-i="${i}">Refaire à l’identique</button>`:''}<button class="bt mini" type="button" data-act="wmod" data-i="${i}">Modifier</button><button class="bt mini danger" type="button" data-act="wdel" data-i="${i}">Supprimer</button></div></article>`;
}
/* « Passer aux saisies de … » (règle commune des applis en binôme / groupe, modèle demi-fond élève) */
function iSuivEl(){const n=S&&S.eleves?S.eleves.length:0;return n>1?(S.cur+1)%n:-1}
function barreTourS(bas){const i=iSuivEl();if(i<0)return '';const pn=e=>esc(String(e.nom||'').split(/\s+/)[0]||e.nom);
  return `<div class="eltour t${'abcd'[S.cur%4]}${bas?' bas':''}"><span>✏️ Saisies de <b>${pn(elv())}</b></span><button type="button" data-act="tourS" data-v="${i}">Passer aux saisies de ${pn(S.eleves[i])} ▶</button></div>`}
/* 10/12/2026 (eps-cours.js) : ce qui manque à un élève, et la ligne « ▶ À faire » */
function manquesCT(E,n){const r=rec(E.id,n),m=[];if(r.disp)return m;if(!(r.mobile||tab(E.id).mobile))m.push('mobile');
  if(!r.wods.some(w=>w.fait))m.push('WOD fait');if(!(r.rs||{}).etoiles||!(r.rs||{}).fatigue)m.push('étoiles et fatigue');if(!String(r.bilan||'').trim())m.push('bilan');return m}
function aFaireCT(E,n,r){if(!window.EPSCours)return '';if(r.disp)return EPSCours.aFaire(prenom(E.nom),'aujourd’hui tu es assistant et juge de ton binôme');
  const m=manquesCT(E,n),T={'mobile':'choisis ton mobile','WOD fait':'fais ton WOD, puis coche « Fait »','étoiles et fatigue':'fin de séance : note ta séance et ta fatigue','bilan':'fin de séance : écris ton bilan'};
  return EPSCours.aFaire(prenom(E.nom),m.length?T[m[0]]:(nonEnvoyees().some(x=>+x===+n)?'tout est rempli : 📤 Envoyer, montre le QR au prof':'séance envoyée ✓'))}
function vSeance(){
  const E=elv(),n=S.seance,r=rec(E.id,n),mob=r.mobile||tab(E.id).mobile||'';
  const sce=estG()&&(SCE[pk()]||[]).includes(n);
  let h=`<div class="rep-acces"><button class="bt mini" type="button" data-act="repert">📖 Répertoire des exercices</button></div>`+programme(n);   /* v1.21 : le conseil d'installation est sur l'accueil, plus dans la séance */
  h+=barreTourS()+aFaireCT(E,n,r);
  h+=`<section class="carte"><label class="coche disp"><input type="checkbox" data-ch="disp" ${r.disp?'checked':''}> Aujourd’hui je suis dispensé(e) : je suis assistant et juge de mon binôme</label>${r.disp?AVT('blesse','Tu es dispensé(e) : aujourd’hui, tu aides et tu juges ton binôme.'):''}
    <label class="ch" for="mob">Mon mobile</label><select id="mob" data-ch="mobile"><option value="">— pas encore choisi —</option>${Object.entries(MOBILES).filter(([k])=>k==='mod'||k==='elev').map(([k,M])=>`<option value="${k}"${mob===k?' selected':''}>${esc(M.nom)} · FC ${M.fc}</option>`).join('')}</select>
    ${mob?`<p class="small muted">${esc(MOBILES[mob].wod)}</p>`:''}</section>`;
  h+=`<h3>Mes WOD ${n===9?'du jour J':''}</h3>${r.wods.map((W,i)=>carteWod(W,i,mob)).join('')||'<p class="muted small">Aucun WOD pour l’instant.</p>'}
    <div class="rangee"><button class="bt orange" type="button" data-act="wadd">+ Ajouter un WOD</button>${n<9?`<button class="bt mini" type="button" data-act="wsuiv">Préparer la séance ${n+1}</button>`:''}</div>`;
  if(estG())h+=carteEtoile(r,sce);
  h+=`<section class="carte"><h3>Mon rôle pour ${esc(prenom((S.eleves[1-S.cur]||{}).nom||'mon binôme'))}</h3>
    ${[['supporter','Supporter : je l’ai encouragé pendant tout l’effort'],['assistant','Assistant : j’ai compté, chronométré, pris la FC, noté'],['coach','Coach : je lui ai conseillé une régulation ou un critère']].map(x=>`<label class="coche"><input type="checkbox" data-ch="role" data-k="${x[0]}" ${r.roles&&r.roles[x[0]]?'checked':''}> ${x[1]}</label>`).join('')}</section>
  <section class="carte"><h3>Fin de séance</h3>
    ${complet()?`<p class="ch">Ma séance</p><div class="etoiles5" role="group" aria-label="Note de la séance">${[1,2,3,4,5].map(x=>`<button type="button" class="${(r.rs||{}).etoiles>=x?'on':''}" data-act="rset" data-v="${x}" aria-label="${x} étoile${x>1?'s':''}">★</button>`).join('')}<span class="small">${esc(CTL.ETOILES[(r.rs||{}).etoiles||0]||'')}</span></div>
    <p class="ch">Ma fatigue</p><div class="fatigue5">${[[1,'😩'],[2,'😓'],[3,'😐'],[4,'🙂'],[5,'😄']].map(([x,em])=>`<button type="button" class="${(r.rs||{}).fatigue===x?'on':''}" data-act="rsfa" data-v="${x}"><b>${em}</b>${esc(CTL.FATIGUE[x])}</button>`).join('')}</div>`:''}<label class="coche"><input type="checkbox" data-ch="etire" ${r.etire?'checked':''}> J’ai fait mes étirements (muscles travaillés, 20 à 30 s, sans douleur)</label>
    <label class="ch" for="bilan">Mon bilan (ce que j’ai senti, ce qui a marché, ce que j’ai régulé)</label><textarea id="bilan" data-ch="bilan" rows="3">${esc(r.bilan)}</textarea>
    <label class="ch" for="suite">Pour la prochaine fois (ce que je change et pourquoi)</label><textarea id="suite" data-ch="suite" rows="2">${esc(r.suite)}</textarea></section>`;
  h+=barreTourS(true);
  return h;
}
function carteEtoile(r,sce){
  const e=r.etoile||{},vals=GAREEPS.axes.map(a=>e[a.id]?e[a.id].length:0);
  const cols=['#dc2626','#facc15','#86efac','#15803d'];
  return `<${sce?'section':'details'} class="carte${sce?' sce':''}">${sce?'<h3>Mon étoile · SCE du jour</h3>':'<summary><b>Mon étoile</b>'+(r.axe?' · axe prioritaire : '+esc(GAREEPS.axes.find(a=>a.id===r.axe).nom):'')+'</summary>'}<p class="small muted">${sce?'Ton observateur coche ce qu’il a vu pendant tes WOD. Une case = un critère validé.':'À remplir surtout aux SCE (séances 2, 5 et 8). Garde un œil sur ton axe prioritaire.'}</p>
    <div class="etoile-g">${svgEtoile(vals.map(v=>Math.max(v,0.05)))}</div>
    ${GAREEPS.axes.map(a=>{const n=e[a.id]?e[a.id].length:0;return `<div class="axe-g"><b style="color:${a.c}">${esc(a.nom)}</b> <span class="niv-g" style="background:${n?cols[n-1]:'#e5e7eb'}">${n?'niveau '+n:'—'}</span>
      ${a.crit.map((c,i)=>`<label class="coche"><input type="checkbox" data-ch="crit" data-k="${a.id}" data-i="${i}" ${e[a.id]&&e[a.id].includes(i)?'checked':''}> ${esc(c)}</label>`).join('')}</div>`}).join('')}
    <label class="ch" for="axe">Mon axe prioritaire</label><select id="axe" data-ch="axe"><option value="">— choisir (la branche la plus courte) —</option>${GAREEPS.axes.map(a=>`<option value="${a.id}"${r.axe===a.id?' selected':''}>${esc(a.nom)}</option>`).join('')}</select>
    ${r.axe?`<p class="small">${esc(GAREEPS.axes.find(a=>a.id===r.axe).besoin)}</p>`:''}</${sce?'section':'details'}>`;
}

/* ----- Éditeur de WOD ----- */
let ED=null; // {i (index ou -1), W, zone}
function ouvrirEditeur(i){
  const E=elv(),r=rec(E.id,S.seance);
  ED={i,W:i>=0?JSON.parse(JSON.stringify(r.wods[i])):null,zone:''};
  if(ED.W)peindreEditeur();else peindrePresets();
}
function peindrePresets(){
  const E=elv(),mob=mobileDe(E.id,S.seance),k=pk(),n=S.seance;
  const jour=CTL.presetsDuJour(k,n,mob),sc=seanceCycle(n);
  const fJour=jour?[...new Set(jour.map(p=>p.f))]:CTL.FORMATS_UI.map(x=>x[0]);
  const sous=p=>p.ep?(mob?'Épreuve · '+p.nom.replace(/^(TABATA|EMOM)\s*/,''):'Format de l’épreuve · choisis ta version'):CTL.titreWod({f:p.f,p:p.p}).replace(/^(TABATA|EMOM\+1|EMOM|AMRAP|FOR TIME)\s*/,'');
  const bouton=([f,nom])=>{const p=CTL.presetDefaut(f,k,n,mob);return `<button type="button" class="preset" data-act="fmt" data-v="${f}"><b>${esc(nom)}</b><small>${esc(sous(p))}</small></button>`};
  const du=CTL.FORMATS_UI.filter(x=>fJour.includes(x[0])),autres=CTL.FORMATS_UI.filter(x=>!fJour.includes(x[0]));
  fen(`<h3>Nouveau WOD · séance ${n}</h3>${jour?`<p class="ch">Aujourd’hui${sc?' · '+esc(sc.titre):''}</p>`:''}<div class="presets">${du.map(bouton).join('')}</div>
    ${autres.length?`<details class="fiche autres-formats"><summary>Autres formats</summary><div class="presets">${autres.map(bouton).join('')}</div></details>`:''}
    <p class="small muted">Tu pourras changer la version et les réglages à l’écran suivant.</p>
    <div class="rangee" style="margin-top:12px"><button class="bt" type="button" data-act="fermer">Annuler</button></div>`,'large');
}
function peindreEditeur(){
  const f0=document.querySelector('#modal .fen'),y0=f0?f0.scrollTop:0;
  peindreEditeur0();const f1=document.querySelector('#modal .fen');if(f1&&y0)f1.scrollTop=y0}
function peindreEditeur0(){
  const W=ED.W,ps=CTL.PRESETS.find(p=>p.id===W.preset)||{};
  const RS=(rec(elv().id,S.seance,false)||{}).restr||[];
  const L=MVS().filter(m=>(!ED.zone||m.z===ED.zone)&&!RESTR.some(([k,,f])=>RS.includes(k)&&f(m)));
  const reps=W.f!=='tabata'&&!(W.f==='fortime'&&W.p.pal);
  const charge=m=>['kb','halt','barre'].includes(m.m);
  const nivActif=W.ex.length&&W.ex.every(e=>e.reps===W.ex[0].reps)?CTL.NIV_REPS.indexOf(W.ex[0].reps):-1;
  const boutonsNiv=(act,actif)=>`<span class="niv5">${CTL.NIV_REPS.map((r,n)=>`<button type="button" class="${actif===n?'on':''}" data-act="${act}" data-v="${n}">N${n}<small>${r} rép.</small></button>`).join('')}</span>`;
  const dur=CTL.dureeS(W),mx=CTL.maxExercices(W),plein=W.ex.length>=mx,trop=W.ex.length>mx,pris=new Set(W.ex.map(e=>e.m));
  const VAR=CTL.variantes(W,mobileDe(elv().id,S.seance)),vnom=p=>p.ep?p.nom.replace(/^(TABATA|EMOM)\s*/,'Épreuve '):p.f==='fortime'?(p.p.pal?'Paliers':'3 tours'):'Entraînement (réglable)';
  const ligneVar=VAR.length?`<div class="rangee"><span class="small">Version</span>${VAR.map(p=>`<button type="button" class="bt mini ${p.id===W.preset?'noir':''}" data-act="evar" data-v="${p.id}" title="${esc(p.aide)}">${esc(vnom(p))}</button>`).join('')}</div>`:'';
  fen(`<h3>${esc(CTL.titreWod(W))}${W.special?' · spécial':''}</h3><p class="small muted">${esc(ps.aide||'')}${dur&&/min/.test(ps.aide||'')&&(!ps.libre||(ps.aide||'').includes(CTL.mmss(dur)))?'':' · '+(dur?esc(CTL.mmss(dur)):'sans limite de temps')}</p>
    ${ligneVar}<p class="nbex${trop?' avert':''}"><b>${W.ex.length} / ${mx} exercice${mx>1?'s':''}</b>${ps.nb&&ps.nb<mx?' · '+ps.nb+' conseillé'+(ps.nb>1?'s':''):''}${trop?' · trop d’exercices : retire-en '+(W.ex.length-mx)+' pour enregistrer':plein?' · maximum atteint':''}</p>
    ${(()=>{const E=elv(),r=rec(E.id,S.seance,false),aut=r?r.wods.filter((w,k)=>k!==ED.i):[],C=CTL.controleWod(W,aut,mobileDe(E.id,S.seance),MOUV);
      return C.length?`<ul class="ctrl live">${C.map(c=>`<li class="${c[0]===true?'ok':c[0]===false?'ko':'info'}">${c[0]===true?'✓':c[0]===false?'⚠':'•'} ${esc(c[1])}</li>`).join('')}</ul>`:''})()}
    ${W.f==='tabata'?`<div class="rangee"><span class="small">Ordre</span><button type="button" class="bt mini ${W.ordre!=='h'?'noir':''}" data-act="ordre" data-v="v">Vertical 1-2-3-4-1…</button><button type="button" class="bt mini ${W.ordre==='h'?'noir':''}" data-act="ordre" data-v="h">Horizontal 1-1-2-2…</button></div>`:''}
    ${W.f==='tabata'&&ps.libre?`<div class="rangee"><span class="small">Effort / repos</span>${CTL.TABATA_REGLAGES.map(([e,r])=>`<button type="button" class="bt mini ${W.p.e===e&&W.p.r===r?'noir':''}" data-act="etr" data-v="${e}/${r}">${e}/${r}</button>`).join('')}</div>
    <div class="rangee"><span class="small">Cycles</span><button type="button" class="bt mini" data-act="ecyc" data-v="-1" aria-label="Un cycle de moins">−</button><b>${W.p.n}</b><button type="button" class="bt mini" data-act="ecyc" data-v="1" aria-label="Un cycle de plus">+</button>${W.ordre==='h'&&W.ex.length>1&&W.p.n%W.ex.length?`<span class="small avert">En horizontal, prends un nombre de cycles divisible par ${W.ex.length} (${W.ex.length} exercices).</span>`:''}</div>`:''}
    ${W.f==='emom'||W.f==='amrap'||W.f==='emom1'?`<div class="rangee"><label class="small" for="ed-min">Durée (min)</label><input id="ed-min" class="num" type="number" min="1" max="${W.f==='amrap'?30:60}" value="${W.p.min}" data-ed="min"><button type="button" class="bt mini ${W.p.min===6?'noir':''}" data-act="emin" data-v="6">6 min</button><button type="button" class="bt mini ${W.p.min===10?'noir':''}" data-act="emin" data-v="10">10 min</button></div>`:''}
    ${(W.f==='emom'||W.f==='amrap'||W.f==='emom1')&&W.ex.length?`<div class="rangee"><span class="small">${W.f==='emom1'?'Répétitions à la minute 1 (puis +1 chaque minute)':'Niveau (même nombre pour tous les exercices)'}</span>${boutonsNiv('eniv',nivActif)}</div>`:''}
    ${W.f==='fortime'&&W.p.pal?`<div class="rangee"><span class="small">Paliers</span>${[[6,'N1 · 6 → 1'],[8,'N2 · 8 → 1'],[10,'N3 · 10 → 1']].map(([n,l])=>`<button type="button" class="bt mini ${W.p.pal[0]===n?'noir':''}" data-act="epal" data-v="${n}">${l}</button>`).join('')}</div>
    <div class="rangee"><span class="small">Temps limite</span>${[0,6,8,10,12,15].map(c=>`<button type="button" class="bt mini ${(W.p.cap||0)===c?'noir':''}" data-act="ecap" data-v="${c}">${c?c+' min':'sans'}</button>`).join('')}</div>`:''}
    <ol class="ed-liste">${W.ex.map((e,k)=>{const m=mvById(e.m)||{nom:e.m};return `<li><span>${esc(m.nom)}${boutonVideo(e.m,'mini')} <small class="muted">${m.z||''} N${m.n||''}</small></span>${reps?(()=>{const r=e.reps||(W.f==='emom'?7:10),L=[...new Set([...Array.from({length:30},(_,x)=>x+1),40,50,60,r])].sort((x,y)=>x-y);return `<select class="num reps" data-ed="reps" data-k="${k}" aria-label="Répétitions">${L.map(x=>`<option value="${x}"${x===r?' selected':''}>${x} rép.</option>`).join('')}</select>`})():''}${charge(m)?`<label class="kg"><input class="num" type="number" min="0" max="200" step="0.5" value="${e.kg||''}" data-ed="kg" data-k="${k}" aria-label="Charge en kg" placeholder="0">kg</label>`:''}
      <span class="ver"><button type="button" class="${e.v<0?'on':''}" data-act="ever" data-k="${k}" data-v="-1">−</button><button type="button" class="${!e.v?'on':''}" data-act="ever" data-k="${k}" data-v="0">=</button><button type="button" class="${e.v>0?'on':''}" data-act="ever" data-k="${k}" data-v="1">+</button></span>
      <button type="button" class="x" data-act="edel" data-k="${k}" aria-label="Retirer">✕</button></li>`}).join('')||'<li class="muted small">Touche les exercices ci-dessous pour les ajouter.</li>'}</ol>
    ${W.ex.length?`<div class="rangee"><button type="button" class="bt mini" data-act="eundo">↩ Retirer le dernier exercice ajouté (${esc((mvById(W.ex[W.ex.length-1].m)||{nom:''}).nom)})</button></div>`:''}
    <div class="rangee restr"><span class="small">Aujourd’hui, je ne peux pas :</span>${RESTR.map(([k,l])=>`<button type="button" class="bt mini ${RS.includes(k)?'noir':''}" data-act="erestr" data-v="${k}">${esc(l)}</button>`).join('')}</div>
    <div class="zones">${[['','Toutes']].concat(Object.keys(ZONES).map(z=>[z,ZONES[z].nom])).map(z=>`<button type="button" class="${ED.zone===z[0]?'on':''}" data-act="ezone" data-v="${z[0]}">${esc(z[1])}</button>`).join('')}</div>
    <div class="mvs">${L.map(m=>`<div class="mvc"><button type="button" class="mvb${pris.has(m.id)?' pris':''}" data-act="eadd" data-v="${m.id}" ${plein||pris.has(m.id)?'disabled':''} aria-disabled="${plein||pris.has(m.id)}">${pris.has(m.id)?'<span class="mv-pris">✓ choisi</span>':''}<span class="mv-v">${mvVisuel(m)}</span><b>${esc(m.nom)}</b>${m.aussi?`<i>${esc(m.aussi)}</i>`:''}<small>${m.z} · N${m.n}${m.m!=='pdc'?' · '+MATERIEL[m.m].court:''}</small></button>${boutonVideo(m.id,'sur-img')}</div>`).join('')}</div>
    <div class="rangee" style="margin-top:12px;justify-content:space-between"><button class="bt" type="button" data-act="fermer">Annuler</button><button class="bt orange" type="button" data-act="esave">Enregistrer le WOD</button></div>`,'large');
}

// charge proposée d'après « Mes charges de travail » (modifiable)
function chargeParDefaut(e,E){const m=mvById(e.m)||{},T=tab(E.id);
  const k={deadlift:T.dl,'front-squat':T.fs,'push-press':T.pp,thruster:T.fs}[e.m]||(['kb','halt'].includes(m.m)?T.kb:'');if(+k>0)e.kg=+k}

/* ----- Mon tableau personnel ----- */
function vMoi(){
  const E=elv(),T=tab(E.id),fcmax=T.age?220-(+T.age):null;
  const am=n=>{const r=rec(E.id,n,false);const W=r&&r.wods.find(w=>w.f==='amrap'&&w.fait);return W?CTL.score(W):'—'};
  return `<h2>Mon tableau personnel · ${esc(prenom(E.nom))}</h2>
  <section class="carte"><div class="grille2"><div><label class="ch" for="t-age">Âge</label><input id="t-age" class="num" type="number" min="13" max="25" value="${esc(T.age)}" data-t="age"></div>
    <div><label class="ch" for="t-fcr">FC de repos (allongé, 30 s × 2)</label><input id="t-fcr" class="num" type="number" min="35" max="120" value="${esc(T.fcRepos)}" data-t="fcRepos"></div></div>
    <p class="small">FC maximale estimée : <b>${fcmax||'—'}</b> <span class="muted">(220 − âge, à ± 10 battements)</span></p>
    <table class="tab-mini"><tr><th>Mobile</th><th>FC visée (épreuve)</th></tr><tr><td>${esc(MOBILES.mod.nom)}</td><td>${MOBILES.mod.fc}</td></tr><tr><td>${esc(MOBILES.elev.nom)}</td><td>${MOBILES.elev.fc}</td></tr></table></section>
  <section class="carte"><h3>Mon mobile</h3><select data-t="mobile" aria-label="Mon mobile"><option value="">— pas encore choisi —</option><option value="mod"${T.mobile==='mod'?' selected':''}>${esc(MOBILES.mod.nom)} (${esc(MOBILES.mod.sous)})</option><option value="elev"${T.mobile==='elev'?' selected':''}>${esc(MOBILES.elev.nom)} (${esc(MOBILES.elev.sous)})</option></select>
    <label class="ch" for="t-pq">Pourquoi ce choix (FC, ressentis, envie)</label><textarea id="t-pq" rows="2" data-t="pourquoi">${esc(T.pourquoi)}</textarea></section>
  <section class="carte"><h3>Mes charges de travail</h3><div class="grille2"><div><label class="ch" for="t-kb">Kettlebell ou haltère (kg)</label><input id="t-kb" class="num" type="number" min="0" max="40" value="${esc(T.kb)}" data-t="kb"></div>
    ${estTle()?`<div><label class="ch" for="t-dl">Soulevé de terre barre (kg)</label><input id="t-dl" class="num" type="number" min="0" max="150" value="${esc(T.dl)}" data-t="dl"></div><div><label class="ch" for="t-fs">Front squat (kg)</label><input id="t-fs" class="num" type="number" min="0" max="120" value="${esc(T.fs)}" data-t="fs"></div><div><label class="ch" for="t-pp">Push press (kg)</label><input id="t-pp" class="num" type="number" min="0" max="100" value="${esc(T.pp)}" data-t="pp"></div>`:''}</div>
    <p class="small muted">${esc(estTle()?CHARGES.t:CHARGES.p)}</p></section>
  <section class="carte"><h3>Mes tests</h3><p class="small">AMRAP séance 1 : <b>${esc(am(1))}</b> · séance 7 : <b>${esc(am(7))}</b></p></section>`;
}

/* ----- Jour J ----- */
function vJourJ(){
  const E=elv(),J=jj(E.id),mob=mobileDe(E.id,9),r9=rec(E.id,9,false),W=r9?r9.wods:[];
  const C=CTL.controleEpreuve(W,mob,MOUV);
  return `<h2>Mon épreuve · ${esc(prenom(E.nom))}</h2>
  <section class="carte"><p class="small">Le référentiel demande que le travail du jour J soit <b>préparé à la séance précédente</b> (séance 8) : mobile, WOD, exercices, niveaux, versions − et +, échauffement.</p>
    <p>Mobile : <b>${mob?esc(MOBILES[mob].nom)+' · FC '+MOBILES[mob].fc:'pas encore choisi'}</b></p>
    <ul class="ctrl">${C.map(c=>`<li class="${c[0]?'ok':'ko'}">${c[0]?'✓':'✗'} ${esc(c[1])}</li>`).join('')}</ul>
    <button class="bt orange" type="button" data-act="versj">Préparer mes WOD du jour J (séance 9)</button>
    ${W.length?`<div class="rangee" style="margin-top:8px"><button class="bt" type="button" data-act="repet">↻ Répétition générale : copier ces WOD dans la séance 8</button><button class="bt" type="button" data-act="fiche">🖨 Imprimer ma fiche d’épreuve</button></div>`:''}</section>
  <section class="carte"><h3>Répartition des points AFL2 / AFL3</h3><p class="small muted">AFL2 : mon carnet d’entraînement. AFL3 : mes rôles pour mon binôme.</p>
    <div class="rangee">${['6/2','4/4','2/6'].map(x=>`<button type="button" class="bt ${J.rep===x?'noir':''}" data-act="rep" data-v="${x}">${x}</button>`).join('')}</div></section>
  <section class="carte"><h3>Mon échauffement (4 étapes)</h3>${['Température (3 min)','Articulations (3 min)','Activation des muscles de mes WOD (3 min)','AMRAP en relais de 3 min avec mon binôme'].map((t,i)=>`<label class="ch" for="j-e${i}">${i+1}. ${t}</label><input id="j-e${i}" type="text" data-j="${i}" value="${esc(J.ech[i]||'')}">`).join('')}</section>`;
}

// Fiche d'épreuve imprimable (pour le jury et pour l'élève)
function imprimerFiche(){const E=elv(),J=jj(E.id),mob=mobileDe(E.id,9),T=tab(E.id),r9=rec(E.id,9,false),W=r9?r9.wods:[],C=CTL.controleEpreuve(W,mob,MOUV);
  let a=$('#print-area');if(!a){a=document.createElement('div');a.id='print-area';document.body.appendChild(a)}const z=document.createElement('div');z.id='fiche-imp';
  z.innerHTML=`<h1>Cross training · fiche d’épreuve</h1><p><b>${esc(E.nom)}</b> · ${esc(S.classe||'')} · ${new Date().toLocaleDateString('fr-FR')}</p>
    <p>Mobile : <b>${mob?esc(MOBILES[mob].nom)+' · FC visée '+MOBILES[mob].fc:'non choisi'}</b>${T.pourquoi?' · pourquoi : '+esc(T.pourquoi):''}</p>
    <p>Répartition AFL2 / AFL3 : <b>${esc(J.rep||'non choisie')}</b></p>
    <h2>Échauffement</h2><ol>${['Température','Articulations','Activation','AMRAP en relais'].map((t,i)=>`<li><b>${t}</b> : ${esc(J.ech[i]||'')}</li>`).join('')}</ol>
    <h2>WOD du jour J</h2>${W.map(w=>`<h3>${esc(CTL.titreWod(w))}</h3><table><tr><th>Exercice</th><th>Zone · niveau</th><th>Répétitions</th><th>Version</th><th>Charge</th></tr>${(w.ex||[]).map(e=>{const m=mvById(e.m)||{nom:e.m};return `<tr><td>${esc(m.nom)}</td><td>${m.z||''} · N${m.n||''}</td><td>${w.f==='tabata'?'max':e.reps||''}</td><td>${e.v<0?'−':e.v>0?'+':'='}</td><td>${e.kg?e.kg+' kg':''}</td></tr>`}).join('')}</table>`).join('')||'<p>Aucun WOD préparé.</p>'}
    <h2>Vérification du référentiel</h2><ul>${C.map(c=>`<li>${c[0]?'✓':'✗'} ${esc(c[1])}</li>`).join('')}</ul>`;
  a.innerHTML='';a.appendChild(z);setTimeout(()=>window.print(),60)}
/* ----- Progrès ----- */
function vProgres(){
  const E=elv(),T=tab(E.id);
  const lignes=[...Array(NB_SEANCES)].map((_,k)=>{const n=k+1,r=rec(E.id,n,false);if(!r||!r.date&&!r.wods.length)return `<tr class="vide"><th>S${n}</th><td colspan="4" class="muted">—</td></tr>`;
    const mob=r.mobile||T.mobile;const F=r.wods.filter(w=>w.fait);
    return `<tr><th>S${n}</th><td>${F.map(w=>esc(CTL.titreWod(w))).join('<br>')||'<span class="muted">rien de fait</span>'}</td><td>${F.map(w=>esc(CTL.score(w))).join('<br>')}</td><td>${F.map(w=>pastFC(w.fc,mob)).join('<br>')}</td><td>${F.map(w=>esc(ressW(w))).join('<br>')}</td></tr>`}).join('');
  const et=[2,5,8].map(n=>{const r=rec(E.id,n,false);return r&&r.etoile?GAREEPS.axes.map(a=>(r.etoile[a.id]||[]).length):null});
  return `<h2>Mes progrès · ${esc(prenom(E.nom))}</h2><div class="defile"><table class="prog"><tr><th></th><th>WOD</th><th>Résultat</th><th>FC</th><th>Effort / ressenti</th></tr>${lignes}</table></div>
    <p class="small muted">FC : ✓ dans la fourchette de ton mobile, ↓ en dessous, ↑ au-dessus.</p>
    ${graphesProgres(E)}
    <section class="carte"><h3>Ma charge de séance</h3>${(()=>{const L=[...Array(NB_SEANCES)].map((_,k)=>{const r=rec(E.id,k+1,false),c=r?Math.round(chargeSeance(r)):0;return ['S'+(k+1),c,c+' UA']});
      return L.some(x=>x[1])?barres(L)+'<p class="small muted">Charge = effort perçu (1 à 10) × durée du WOD en minutes, additionnée sur la séance (unités arbitraires, méthode de Foster). Elle doit monter progressivement, sans à-coups.</p>':'<p class="muted small">Elle apparaît dès qu’un WOD a un effort perçu.</p>'})()}</section>
    <section class="carte"><h3>Ma récupération</h3>${(()=>{const L=[...Array(NB_SEANCES)].map((_,k)=>{const r=rec(E.id,k+1,false),D=r?r.wods.filter(w=>w.fait&&w.fc&&w.fcRec).map(w=>w.fc-w.fcRec):[];const m=D.length?Math.round(D.reduce((a,b)=>a+b,0)/D.length):0;return ['S'+(k+1),m,'−'+m]});
      return L.some(x=>x[1])?barres(L)+'<p class="small muted">Baisse de ta FC 1 minute après l’effort (moyenne de la séance). Plus elle est grande, mieux tu récupères : c’est un signe de progrès.</p>':'<p class="muted small">Prends ta FC de récupération en fin de WOD (1 min après) pour voir cette courbe.</p>'})()}</section>
    ${estG()?`<section class="carte"><h3>Mes étoiles</h3><div class="etoiles">${et.map((v,i)=>`<div><b>SCE ${i+1} · S${[2,5,8][i]}</b>${v?svgEtoile(v.map(x=>Math.max(x,0.05))):'<p class="muted small">pas encore</p>'}</div>`).join('')}</div></section>`:''}`;
}

/* ----- Courbes de progrès (SVG en ligne, couleurs du thème) ----- */
function courbeFC(E){
  const T=tab(E.id),P=[];for(let n=1;n<=NB_SEANCES;n++){const r=rec(E.id,n,false);if(!r)continue;const mob=r.mobile||T.mobile;r.wods.forEach(w=>{if(w.fait&&+w.fc)P.push({n,fc:+w.fc,mob,t:CTL.titreWod(w)})})}
  if(P.length<2)return '<p class="muted small">La courbe apparaît à partir de 2 WOD avec une FC notée.</p>';
  const L=600,H=220,g=38,d=16,y0=100,y1=210,X=i=>g+12+(L-g-d-24)*(P.length===1?0.5:i/(P.length-1)),Y=v=>d+(H-d-26)*(1-(Math.max(y0,Math.min(y1,v))-y0)/(y1-y0));
  const mob=T.mobile||P[P.length-1].mob,F=mob&&CTL.FOURCHETTE[mob];
  const bande=F?`<rect x="${g}" y="${Y(F[1])}" width="${L-g-d}" height="${Y(F[0])-Y(F[1])}" class="cb-bande"/><text x="${g+6}" y="${Y(F[1])-5}" class="cb-t">fourchette de ton mobile : ${F[0]}–${F[1]}</text>`:'';
  const grille=[120,140,160,180,200].map(v=>`<line x1="${g}" x2="${L-d}" y1="${Y(v)}" y2="${Y(v)}" class="cb-g"/><text x="${g-6}" y="${Y(v)+4}" text-anchor="end" class="cb-t">${v}</text>`).join('');
  let sep='',dern=0;P.forEach((p,i)=>{if(p.n!==dern){sep+=`<text x="${X(i)}" y="${H-6}" text-anchor="middle" class="cb-t">S${p.n}</text>`;dern=p.n}});
  const pts=P.map((p,i)=>{const dd=CTL.fcDans(p.fc,p.mob);return `<g class="cb-p ${dd==null?'':dd===0?'dans':dd<0?'sous':'dessus'}"><circle cx="${X(i)}" cy="${Y(p.fc)}" r="6"/><circle cx="${X(i)}" cy="${Y(p.fc)}" r="16" class="cb-hit"><title>S${p.n} · ${esc(p.t)} · FC ${p.fc}${dd==null?'':dd===0?' (dans la fourchette)':dd<0?' (en dessous)':' (au-dessus)'}</title></circle></g>`}).join('');
  return `<svg class="courbe" viewBox="0 0 ${L} ${H}" role="img" aria-label="FC de fin de WOD, séance après séance">${grille}${bande}<polyline class="cb-l" points="${P.map((p,i)=>X(i)+','+Y(p.fc)).join(' ')}"/>${pts}${sep}</svg>
    <p class="small muted">Chaque point est un WOD (touche-le pour le détail) : ● plein = dans la fourchette de ton mobile, ○ = en dehors.</p>`}
function barres(L,unite){// L = [[libellé, valeur, texte]]
  const mx=Math.max(...L.map(x=>x[1]||0),1);
  return `<div class="cb-barres">${L.map(([l,v,t])=>`<div class="cb-b"><span>${esc(l)}</span><span class="cb-bar"><i style="width:${v?Math.max(3,100*v/mx):0}%"></i></span><b>${v?esc(t||String(v)):'—'}</b></div>`).join('')}</div>`}
function graphesProgres(E){
  const am=n=>{const r=rec(E.id,n,false);return r&&r.wods.find(w=>w.f==='amrap'&&w.fait)},a1=am(1),a7=am(7),v1=CTL.valeurAmrap(a1),v7=CTL.valeurAmrap(a7);
  let h=`<section class="carte"><h3>Ma FC séance après séance</h3>${courbeFC(E)}</section>
  <section class="carte"><h3>Mon AMRAP test</h3>${a1||a7?barres([['Séance 1',v1,a1&&CTL.score(a1).split(' · ')[0]],['Séance 7',v7,a7&&CTL.score(a7).split(' · ')[0]]]):'<p class="muted small">Le test se fait aux séances 1 et 7.</p>'}
    ${v1&&v7?`<p class="small"><b>${v7>=v1?'+':''}${Math.round(100*(v7-v1)/v1)} %</b> entre les deux tests${a1.p&&a7.p&&a1.p.min!==a7.p.min?' (attention : durées différentes)':''}.</p>`:''}</section>`;
  if(estTle()){const L=[];for(let n=1;n<=NB_SEANCES;n++){const r=rec(E.id,n,false),t=r?r.wods.reduce((a,w)=>a+CTL.tonnage(w),0):0;L.push(['S'+n,Math.round(t),Math.round(t)+' kg'])}
    h+=`<section class="carte"><h3>Mon tonnage (charge × répétitions)</h3>${L.some(x=>x[1])?barres(L):'<p class="muted small">Note la charge en kg dans tes WOD avec barre, kettlebell ou haltère.</p>'}</section>`}
  return h}

/* ----- Envoi ----- */
function exportEleve(E,n){
  const r0=(S.d[E.id]||{})[n],pr=preuvesRoles(E,n);if((!r0||(!r0.date&&!r0.wods.length))&&!pr)return null;const r=r0||{date:null,mobile:'',wods:[],etoile:null,axe:'',bilan:'',suite:'',etire:false,roles:{},disp:false};
  const T=tab(E.id),J=jj(E.id);
  return {app:'cross-training-eleves',version:VERSION,activite:'Cross training',classe:S.classe,eleve:E.nom,seance:n,date:r.date||(S.eleves.map(A=>(S.d[A.id]||{})[n]).find(x=>x&&x.date)||{}).date||today(),exportedAt:new Date().toISOString(),
    parcours:pk(),mobile:r.mobile||T.mobile||'',dispense:!!r.disp,
    wods:r.wods.map(W=>({format:W.f,p:W.p,ordre:W.ordre||'v',special:!!W.special,preset:W.preset||'',titre:CTL.titreWod(W),
      exercices:(W.ex||[]).map(e=>{const m=mvById(e.m)||{};return {id:e.m,nom:m.nom||e.m,zone:m.z||'',niveau:m.n||null,version:e.v||0,reps:e.reps||0,charge:e.kg||null,noteExecution:e.note||null,criteres:e.crit?{placement:e.crit[0],respiration:e.crit[1],amplitude:e.crit[2]}:null}}),
      fait:!!W.fait,res:W.res||null,fc:W.fc||null,ressenti:W.rpe||W.ress5||W.ress||null,echelleRessenti:W.rpe?10:W.ress5?5:W.ress?4:0,echelleNote:W.rpe||W.ress5||!W.ress?4:5,commentaire:W.com||'',
      dimensions:W.dims||null,regulation:W.regle||'',suiviDecision:W.fait?suiviDecision(E.id,n,r.wods.indexOf(W)):null,coach:W.coach||'',conseil:W.conseil||'',regulations:W.regul||0,noRep:W.norep||0,score:W.fait?CTL.score(W):'',fcRecup:W.fcRec||null,vise:W.vise!=null?W.vise:null,realise:W.realise!=null?W.realise:null,ecartRessenti:W.pourquoi||'',alerte:!!W.alerte})),
    etoile:r.etoile?{conception:(r.etoile.conc||[]).length,production:(r.etoile.prod||[]).length,analyse:(r.etoile.ana||[]).length,criteres:r.etoile}:null,
    preuvesRoles:preuvesRoles(E,n),saisie:complet()?'complete':'legere',
    ressentiSeance:r.rs&&(r.rs.etoiles||r.rs.fatigue)?{etoiles:r.rs.etoiles||null,fatigue:r.rs.fatigue||null}:null,
    axePrioritaire:r.axe||'',bilan:r.bilan||'',suite:r.suite||'',etirements:!!r.etire,
    roles:{supporter:!!(r.roles||{}).supporter,assistant:!!(r.roles||{}).assistant,coach:!!(r.roles||{}).coach},
    tableau:{age:+T.age||null,fcRepos:+T.fcRepos||null,mobile:T.mobile||'',pourquoi:T.pourquoi||'',charges:+T.kb||null,amrap:null,barre:estTle()?{souleveDeTerre:+T.dl||null,frontSquat:+T.fs||null,pushPress:+T.pp||null}:undefined},
    jourJ:n>=8?{repartition:J.rep||'',echauffement:J.ech||[]}:null,groupe:S.eleves.map(e=>e.nom)};
}
function fichiers(n){const L=[];S.eleves.forEach(E=>{const o=exportEleve(E,n);if(o)L.push({nom:CTL.nomFichier(S.classe,E.nom,n),o})});return L}
function vEnvoi(){
  const n=S.seance,F=fichiers(n),ev=S.envoi[n]||{},LET='ABC';
  const ctrl=window.EPSCours?EPSCours.finCours({titre:'Avant le QR · séance '+n,lignes:S.eleves.map(E=>({nom:prenom(E.nom),manques:manquesCT(E,n)}))}):'';
  const lignes=S.eleves.map((E,k)=>{const o=exportEleve(E,n);const nb=o?o.wods.filter(w=>w.fait).length:0;
    return `<li class="${o?'':'manque'}"><span class="lettre">${LET[k]}</span><span><b>${esc(E.nom)}</b><small>${o?(o.dispense?'dispensé(e) · ':'')+nb+' WOD fait'+(nb>1?'s':'')+(o.bilan?' · bilan écrit':''):'rien de saisi'}</small></span>${o?'<em>✓</em>':''}</li>`}).join('');
  const heure=t=>new Date(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  return `<h2>Fin de séance ${n}</h2>${(ev.qr||ev.fichier)&&F.length&&!nonEnvoyees().includes(n)?AVT('bravo','Séance envoyée. Bravo, à la prochaine !'):ctrl}<section class="carte"><h3>Ma séance du jour</h3><ul class="envoi">${lignes}</ul></section>
  <div class="gros">
    <button class="bt orange" type="button" data-act="qr" ${F.length?'':'disabled'}>▦ Montrer le QR au prof</button>${ev.qr?`<p class="ok small">✓ QR montré à ${heure(ev.qr)}</p>`:''}
    <button class="bt" type="button" data-act="enligne" ${F.length?'':'disabled'}>☁️ Envoyer en ligne</button>${ev.fichier?`<p class="ok small">✓ envoyée à ${heure(ev.fichier)}</p>`:''}
  </div>
  <div class="rangee" style="margin-top:12px"><button class="bt mini" type="button" data-act="imprimer" ${F.length?'':'disabled'}>🖨 Imprimer / PDF le bilan</button><button class="bt mini" type="button" data-act="csv" ${F.length?'':'disabled'}>⬇ Bilan en CSV</button></div>`;
}
// Bilan de séance imprimable et CSV (repris de l'appli d'origine)
function lignesBilan(){const n=S.seance;return S.eleves.map(E=>{const r=rec(E.id,n,false);if(!r)return null;
  return {E,r,W:r.wods.filter(w=>w.fait)}}).filter(Boolean)}
function imprimerBilan(){const n=S.seance,L=lignesBilan();let a=$('#print-area');if(!a){a=document.createElement('div');a.id='print-area';document.body.appendChild(a)}
  const nomEx=e=>(mvById(e.m)||{nom:e.m}).nom+(e.kg?' '+e.kg+' kg':'')+(e.note?' ('+CTL.NOTE4[e.note]+')':'');
  a.innerHTML=`<h2>Cross training · bilan de séance ${n}</h2><p>${esc(S.classe)} · ${new Date().toLocaleDateString('fr-FR')}</p>`+L.map(({E,r,W})=>`<h3>${esc(E.nom)}</h3>
    <table><tr><th>WOD</th><th>Résultat</th><th>Exercices (note d’exécution)</th><th>FC</th><th>Ressenti</th></tr>${W.map(w=>`<tr><td>${esc(CTL.titreWod(w))}</td><td>${esc(CTL.score(w))}</td><td>${esc(w.ex.map(nomEx).join(' · '))}</td><td>${w.fc||''}</td><td>${esc(ressW(w))}${w.com?'<br>« '+esc(w.com)+' »':''}</td></tr>`).join('')}</table>
    <p>Séance : ${r.rs&&r.rs.etoiles?'★'.repeat(r.rs.etoiles)+' '+esc(CTL.ETOILES[r.rs.etoiles]):'—'} · fatigue : ${r.rs&&r.rs.fatigue?esc(CTL.FATIGUE[r.rs.fatigue]):'—'}</p>${r.bilan?`<p>Bilan : ${esc(r.bilan)}</p>`:''}`).join('');
  window.print()}
function csvSeance(){const n=S.seance,q=v=>{const x=String(v==null?'':v).replace(/"/g,'""');return /[;\n"]/.test(x)?'"'+x+'"':x};
  const T=[['Classe','Élève','Séance','WOD','Résultat','Exercices (critères, note /4)','FC','Effort / ressenti','Décision','Coach','Conseil','Commentaire','Étoiles séance','Fatigue séance'].join(';')];
  lignesBilan().forEach(({E,r,W})=>W.forEach(w=>T.push([S.classe,E.nom,n,CTL.titreWod(w),CTL.score(w),w.ex.map(e=>(mvById(e.m)||{nom:e.m}).nom+(e.reps?' x'+e.reps:'')+(e.kg?' '+e.kg+'kg':'')+(critTxt(e)?' '+critTxt(e):'')+(e.note?' note '+e.note+'/4':'')).join(' | '),w.fc||'',ressW(w),CTL.REGLE[w.regle]||'',w.coach||'',w.conseil||'',w.com||'',(r.rs||{}).etoiles||'',(r.rs||{}).fatigue||''].map(q).join(';'))));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+T.join('\n')],{type:'text/csv;charset=utf-8'}));a.download='CT_'+(CTL.slug(S.classe)||'classe')+'_S'+n+'_bilan.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
let QRS=null;
function qrSvg(txt){return TTQR.svgQR(txt)}
async function montrerQR(i){
  if(!QRS){const F=fichiers(S.seance);QRS=[];for(const f of F){const k=S.eleves.findIndex(E=>E.nom===f.o.eleve);const P=await CTL.partiesQR(CTL.versQR(f.o));
    P.forEach((txt,j)=>QRS.push({titre:'ABC'[k]+' · '+f.o.eleve+(P.length>1?' · partie '+(j+1)+'/'+P.length:''),txt}))}}
  const k=Math.max(0,Math.min(i,QRS.length-1)),Q=QRS[k];
  fen(`<h3>${esc(Q.titre)} · séance ${S.seance}</h3><p class="small muted">QR ${k+1} sur ${QRS.length}</p><div class="qrbox" id="tqr"></div><p class="small" id="tqn" style="text-align:center;font-weight:700"></p>
    <div class="rangee" style="margin-top:12px;justify-content:space-between"><button class="bt" type="button" data-act="qrnav" data-v="${k-1}" ${k?'':'disabled'}>← Précédent</button>
    ${k<QRS.length-1?`<button class="bt noir" type="button" data-act="qrnav" data-v="${k+1}">Suivant →</button>`:`<button class="bt orange" type="button" data-act="qrfin">Terminé</button>`}</div>`);
  TTQR.anime($('#tqr'),TTQR.morceaux(Q.txt),$('#tqn')); // v1.8 : morceaux de 750 caractères qui défilent
}
function telecharger(nom,texte){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([texte],{type:'application/json'}));a.download=nom;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
async function enregistrerFichiers(){
  const F=fichiers(S.seance);if(!F.length)return false;
  const files=F.map(f=>new File([JSON.stringify(f.o,null,1)],f.nom,{type:'application/json'}));
  let ok=false;
  try{if(navigator.canShare&&navigator.canShare({files})){await navigator.share({files,title:'Cross training · séance '+S.seance});ok=true}}catch(e){if(e&&e.name==='AbortError')return false}
  if(!ok)for(const f of F){telecharger(f.nom,JSON.stringify(f.o,null,1));await new Promise(r=>setTimeout(r,400))}
  S.envoi[S.seance]=Object.assign(S.envoi[S.seance]||{},{fichier:Date.now()});sauver();rendre();return true;
}
// Sauvegarde chiffrée du carnet (même code que sur la tablette) : un fichier illisible sans le code.
// Les noms ne sont pas dans le fichier en clair : seulement la classe et les initiales.
async function sauvegardeChiffree(auto){
  if(!S||!ACTIF)return;await enregistrer();const g=ROOT.groupes[ACTIF];if(!g||!g.data)return;
  const ini=S.eleves.map(e=>String(e.nom||'').split(/\s+/).map(x=>x[0]||'').join('').toUpperCase()).join('-')||'binome';
  telecharger('CT_carnet_'+(CTL.slug(S.classe)||'classe')+'_'+ini+'_'+today()+'.json',JSON.stringify({carnetCTc:1,id:ACTIF,classe:g.classe,noms:g.noms,sel:g.sel,iv:g.iv,data:g.data,vu:g.vu}));
  S.sauve=Date.now();await enregistrer();if(auto)toast('Sauvegarde chiffrée du carnet enregistrée dans Téléchargements.')}
const sauvAuto=()=>S&&S.sauvAuto!==false;
function recevoirClasse(o){
  if(o.t!=='C')throw new Error('Ce n’est pas le QR de la classe.');
  /* 11/12/2026 : QR du cours léger (leg, sans liste ni lien) → on garde ce que le téléphone connaît déjà */
  const lg=!!o.leg,av=lg?(ROOT.classes[o.c]||(S&&S.classe===o.c&&S.cfg)||{}):{};
  const c={classe:o.c,eleves:o.l||av.eleves||[],lien:o.u!=null?o.u:(av.lien||''),niv:o.n||'p',dem:o.m||'p',s:o.s||'l'};
  if(lg&&!c.eleves.length&&(!S||(S.eleves.length&&S.classe&&S.classe!==o.c)))throw new Error('Ce QR ouvre la séance du jour. Pour créer ton groupe sur ce téléphone, demande au professeur le « QR d’inscription » (avec la liste de la classe).');
  if(window.EPSCode)EPSCode.memoriserCle(o.c,o.cc);
  if(window.EPSCode&&EPSCode.appliquerJour&&o.cj)EPSCode.appliquerJour(o.c,o.cj); // QR du jour : ouvre la séance sans taper le code
  ROOT.classes[o.c]=c;ecrireRoot();
  if(!S||(S.eleves.length&&S.classe&&S.classe!==o.c)){setTimeout(()=>{if(S)verrouiller().then(rendre);demanderCode('Nouveau binôme · '+o.c,'Choisissez un code secret de 4 chiffres. Retenez-le : il sera demandé à chaque cours.',x=>nouveauGroupe(o.c,x),true)},300);return 'Classe '+o.c+' enregistrée.'}
  S.cfg=JSON.parse(JSON.stringify(c));S.classe=o.c;sauver();rendre();
  return 'Classe '+o.c+' : '+c.eleves.length+' élèves.';
}

/* ---------- Fenêtres ---------- */
/* liste des séances : grande piste (repères cliquables) + boutons S1…S9 */
let SE_FAITES=new Set();
function ouvrirSeances(){
  const L=[...Array(NB_SEANCES)].map((_,i)=>({id:i+1,n:i+1,etat:SE_FAITES.has(i+1)?'fait':''}));
  fen(`<h3>Changer de séance</h3><p class="small">Touche une séance sur la piste ou dans la liste · ✓ = faite</p>
    ${EPSSeances.piste({rang:S.seance-1,seances:L,centre:'S'+S.seance+' / '+NB_SEANCES,attr:x=>`data-act="seance" data-v="${x.n}"`})}
    <div class="se-grille">${L.map(x=>`<button type="button" data-act="seance" data-v="${x.n}" class="${x.n===S.seance?'ici':''} ${x.etat}" aria-label="Séance ${x.n}${x.etat?' (faite)':''}">S${x.n}${x.etat?' ✓':''}</button>`).join('')}</div>
    <div class="rangee"><button type="button" class="bt" data-act="fermer">Fermer</button></div>`);
}
function fen(html,cl){$('#modal').innerHTML=`<div class="voile" data-act="fermerVoile"><div class="fen ${cl||''}" role="dialog" aria-modal="true">${html}</div></div>`}
function fermer(){$('#modal').innerHTML='';QRS=null;ED=null}
let toastT;function toast(t){clearTimeout(toastT);let d=$('.toast');if(!d){d=document.createElement('div');d.className='toast';d.setAttribute('role','status');document.body.appendChild(d)}d.textContent=t;toastT=setTimeout(()=>d.remove(),2600)}

/* ---------- Chrono ---------- */
/* WOD en cours (reprise après veille ou rechargement) : gardé sur la tablette sans aucun nom,
   seulement les identifiants du binôme, de l'élève, de la séance et du WOD. */
const CLE_WOD='cte-wod-en-cours';
function enCours(o){try{if(o)localStorage.setItem(CLE_WOD,JSON.stringify(o));else localStorage.removeItem(CLE_WOD)}catch(e){}}
function lireEnCours(){let o=null;try{o=JSON.parse(localStorage.getItem(CLE_WOD)||'null')}catch(e){}
  if(!o||!S||o.g!==ACTIF)return null;if(Date.now()-o.e.ts>6*3600e3){enCours(null);return null}
  const k=S.eleves.findIndex(x=>x.id===o.el),r=k>=0&&rec(o.el,o.n,false),W=r&&r.wods.find(w=>w.id===o.w);return W?{o,k,W}:null}
function bandeauReprise(){if(document.documentElement.classList.contains('chrono-ouvert'))return '';const x=lireEnCours();if(!x)return '';
  return `<div class="reprise" role="status">🔄 <b>WOD en cours</b> : ${esc(CTL.titreWod(x.W))} · ${esc(prenom(S.eleves[x.k].nom))} · séance ${x.o.n}${x.o.e.fini?' (terminé, bilan à remplir)':x.o.e.marche?'':' (en pause)'}
    <span class="rangee"><button type="button" class="bt orange" data-act="reprendreWod">Reprendre</button><button type="button" class="bt mini" data-act="abandonWod">Abandonner</button></span></div>`}
function reprendreWod(){const x=lireEnCours();if(!x){enCours(null);rendre();return}S.cur=x.k;S.seance=x.o.n;const i=rec(x.o.el,x.o.n).wods.indexOf(x.W);rendre();lancerWod(i,x.o.e)}
function lancerWod(i,reprise){
  const E=elv(),n=S.seance,r=rec(E.id,n),W=r.wods[i];if(!W.id)W.id=uid();
  const autres=S.eleves.filter(x=>x.id!==E.id).map(x=>x.nom),mob=mobileDe(E.id,n);
  CHRONO.lancer(W,{athlete:E.nom,titreWod:CTL.titreWod(W),mv:mvById,visuel:mvVisuel,reprise:reprise||null,
    complet:complet(),coachs:autres,coach:W.coach||autres[0]||'',rappel:(w=>w?CTL.REGLE[w.regle]||'':'')(wodDecisionAvant(E.id,n,i)),rpeAvant:(r.wods.slice(0,i).filter(w=>w.fait).pop()||{}).rpe||null,fourchette:CTL.FOURCHETTE[mob]||null,
    onEtat(e){enCours(e?{g:ACTIF,el:E.id,n,w:W.id,e}:null)},
    onFin(x){W.fait=true;W.res=x.res;W.fc=x.fc;W.rpe=x.rpe;W.dims=x.dims||null;W.com=x.commentaire||'';W.regle=x.regle;W.coach=x.coach;W.conseil=x.conseil;delete W.ress;delete W.ress5;W.regul=x.regulations;W.norep=x.noRep;W.fcRec=x.fcRec||null;W.vise=x.vise;W.realise=x.realise;W.pourquoi=x.pourquoi||'';W.alerte=!!x.alerte;
      W.ex.forEach((e,k)=>{e.v=x.versions[k];if(x.notes&&x.notes[k])e.note=x.notes[k];else delete e.note;if(x.crit&&x.crit[k]&&x.crit[k].some(c=>c!=null))e.crit=x.crit[k];else delete e.crit});
      touche(r);sauver();rendre();const mob=mobileDe(E.id,n),d=CTL.fcDans(x.fc,mob);
      toast(x.fc&&d!=null?(d===0?'FC dans la fourchette de ton mobile.':d<0?'FC sous la fourchette : monte d’un niveau ou d’une version.':'FC au-dessus : version − ou récupération plus longue.'):'WOD enregistré.');
      if(S.eleves.length>1)aQuiLeTour()},
    onAnnule(){rendre()}});
}
// Dernier WOD fait du même format, avant le WOD i de la séance n, s'il porte une décision
function wodDecisionAvant(id,n,i){const f=(rec(id,n,false)||{wods:[]}).wods[i];if(!f)return null;
  for(let k=n;k>=1;k--){const r=rec(id,k,false);if(!r)continue;const L=r.wods.filter((w,j)=>w.fait&&w.f===f.f&&(k<n||j<i));if(L.length){const w=L[L.length-1];return w.regle?w:null}}return null}
function suiviDecision(id,n,i){const r=rec(id,n,false),W=r&&r.wods[i];if(!W||!W.fait)return null;const P=wodDecisionAvant(id,n,i);if(!P)return null;
  const res=CTL.decisionAppliquee(P,W,MOUV);return {decision:P.regle,resultat:res}}
// Preuves des rôles : WOD des partenaires où cet élève était le coach (il a regardé, compté, conseillé)
function preuvesRoles(E,n){const L=[],pour=new Set();S.eleves.forEach(A=>{if(A.id===E.id)return;const r=rec(A.id,n,false);if(r)r.wods.forEach(w=>{if(w.fait&&w.coach===E.nom){L.push(w);pour.add(A.nom)}})});
  return L.length?{wods:L.length,conseils:L.filter(w=>w.conseil).map(w=>w.conseil),pour:[...pour]}:null}
// Binôme : « À qui le tour ? » après chaque WOD (comme l'appli d'origine)
function aQuiLeTour(){const k=S.cur;
  fen(`<h3>À qui le tour ?</h3><div class="presets">${S.eleves.map((e,i)=>i===k?'':`<button type="button" class="preset" data-act="tour" data-v="${i}"><b>▶ Passer à ${esc(prenom(e.nom))}</b><small>${esc(prenom(S.eleves[k].nom))} devient son coach</small></button>`).join('')}
    <button type="button" class="preset" data-act="tour" data-v="${k}"><b>↩ Rester sur ${esc(prenom(S.eleves[k].nom))}</b><small>WOD suivant</small></button></div>`)}

/* ---------- Évènements ---------- */

/* v1.xx : répertoire des exercices (par niveau, filtre par zone) — consultation libre, hors ligne */
let REP={niv:0,zone:''};
function ouvrirRepertoire(){
  const L=MVS().filter(m=>(!REP.niv||m.n===REP.niv)&&(!REP.zone||m.z===REP.zone)).sort((a,b)=>a.n-b.n||a.nom.localeCompare(b.nom,'fr'));
  const puce=(act,v,lib,on)=>`<button type="button" class="${on?'on':''}" data-act="${act}" data-v="${v}">${esc(lib)}</button>`;
  const grp=[1,2,3].filter(n=>!REP.niv||REP.niv===n).map(n=>{const M=L.filter(m=>m.n===n);if(!M.length)return '';
    return `<h4 class="rep-niv n${n}">Niveau ${n} <small>· ${M.length}</small></h4><div class="rep-grille">${M.map(m=>`<button type="button" class="mvb" data-act="rmv" data-v="${esc(m.id)}"><span class="mv-v">${mvVisuel(m)}</span><b>${esc(m.nom)}</b><small>${esc(ZONES[m.z].court)}${m.m!=='pdc'?' · '+esc(MATERIEL[m.m].court):''}</small></button>`).join('')}</div>`}).join('');
  fen(`<h3>📖 Répertoire des exercices</h3>
    <div class="zones">${[[0,'Tous niveaux'],[1,'N1'],[2,'N2'],[3,'N3']].map(x=>puce('rniv',x[0],x[1],REP.niv===x[0])).join('')}</div>
    <div class="zones">${[['','Toutes zones']].concat(Object.keys(ZONES).map(z=>[z,ZONES[z].nom])).map(x=>puce('rzone',x[0],x[1],REP.zone===x[0])).join('')}</div>
    ${grp||'<p class="muted small">Aucun exercice.</p>'}
    <div class="rangee" style="margin-top:12px"><button class="bt" type="button" data-act="fermer">Fermer</button></div>`,'large');
}
function ficheRepertoire(id){
  const m=mvById(id);if(!m)return;
  fen(`<h3>${esc(m.nom)}</h3><div class="rep-fiche-img">${mvVisuel(m)}</div>
    <p class="small"><b>N${m.n}</b> · ${esc(ZONES[m.z].nom)} · ${esc(MATERIEL[m.m].nom)} ${boutonVideo(m.id,'mini')}</p>
    ${(m.c||[]).length?`<ul class="small">${m.c.map((c,k)=>`<li><b>${esc(CT_CRIT[k]||'')}</b> : ${esc(c)}</li>`).join('')}</ul>`:''}
    ${m.err?`<p class="small">⚠ <b>Erreur fréquente</b> : ${esc(m.err)}</p>`:''}
    ${m.moins?`<p class="small">➖ <b>Plus facile</b> : ${esc(m.moins)}</p>`:''}${m.plus?`<p class="small">➕ <b>Plus difficile</b> : ${esc(m.plus)}</p>`:''}
    <div class="rangee" style="margin-top:12px;justify-content:space-between"><button class="bt" type="button" data-act="repert">← Répertoire</button><button class="bt" type="button" data-act="fermer">Fermer</button></div>`,'large');
}
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act,v=b.dataset.v;
  if(a==='fermerVoile'){if(ev.target===b)fermer();return}
  if(a==='choisir'){const g=ROOT.groupes[v];
    if(g.clair)demanderCode('Protéger votre carnet','Choisissez un code secret de 4 chiffres pour votre binôme.',c=>ouvrir(v,c),true);
    else demanderCode('Code de '+(g.noms||[]).join(' · '),'Tapez votre code secret à 4 chiffres.',c=>ouvrir(v,c),false);
    CODE_CB.id=v;return}
  if(a==='nouveau'){demanderCode('Nouveau binôme · '+v,'Choisissez un code secret de 4 chiffres. Retenez-le : il sera demandé à chaque cours, et un autre binôme ne pourra pas ouvrir votre carnet.',c=>nouveauGroupe(v,c),true);return}
  if(a==='codeok'){await validerCode();return}
  if(a==='demo'){ROOT.classes.DEMO={classe:'DEMO',eleves:['Alice DÉMO','Bruno DÉMO'],lien:'',niv:'p',dem:'p'};ecrireRoot();
    const id=Object.keys(ROOT.groupes).find(k=>ROOT.groupes[k].classe==='DEMO');
    try{if(id)await ouvrir(id,'0000');else{await nouveauGroupe('DEMO','0000');S.eleves=[{id:uid(),nom:'Alice DÉMO'},{id:uid(),nom:'Bruno DÉMO'}];S.tab='seance';await enregistrer()}}
    catch(e){toast('Démo : '+e.message);return}
    rendre();toast('Démo ouverte (code 0000).');return}
  if(a==='codeoubli'){const id=CODE_CB&&CODE_CB.id;if(!id)return;
    fen(`<h3>Code oublié</h3><p>Sans le code, ce carnet ne peut pas être rouvert, même par le professeur. Voici quoi faire :</p><ol class="small"><li><b>Supprimez ce carnet</b> (bouton rouge ci-dessous).</li><li><b>Créez un nouveau binôme</b> avec un nouveau code : notez-le.</li><li><b>Prévenez le professeur</b> : vos séances déjà envoyées sont chez lui, rien n’est perdu de ce côté.</li></ol><p class="small muted">Ce qui n’avait pas été envoyé au professeur est perdu.</p>
      <div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Annuler</button><button class="bt danger" type="button" data-act="suppridoublie" data-v="${id}">Supprimer ce carnet</button></div>`);return}
  if(a==='suppridoublie'){delete ROOT.groupes[v];ecrireRoot();fermer();rendre();toast('Carnet supprimé.');return}
  if(a==='nouveauqr'||(a==='qrclasse'&&!S)){TTQR.scanner(async t=>recevoirClasse(await TTQR.decoder(t)),{titre:'QR de la classe',aide:'Scanne le QR affiché par le professeur.'});return}
  if(a==='changer'){const ne=S?nonEnvoyees():[];
    if(ne.length&&S.tab!=='envoi'){fen(`<h3>⚠ Séance ${ne.join(', ')} non envoyée</h3><p>Envoie-la au professeur avant de fermer le carnet.</p><div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="changerQuandMeme">Fermer quand même</button><button class="bt orange" type="button" data-act="tab" data-v="envoi">Envoyer</button></div>`);return}
    fermer();await verrouiller();rendre();window.scrollTo(0,0);return}
  if(a==='changerQuandMeme'){fermer();await verrouiller();rendre();return}
  if(a==='fermer'){fermer();return}
  if(!S)return;
  const E=elv(),n=S.seance;
  switch(a){
    case 'tab':fermer();S.tab=v;break;
    case 'groupe':S.tab='groupe';break;
    case 'seancesListe':ouvrirSeances();return;
    case 'repert':ouvrirRepertoire();return;
    case 'rniv':REP.niv=+v;ouvrirRepertoire();return;
    case 'rzone':REP.zone=v;ouvrirRepertoire();return;
    case 'rmv':ficheRepertoire(v);return;
      case 'seance':$('#modal').innerHTML='';S.seance=+v;QRS=null;S.jours=S.jours||{};S.jours[today()]=S.seance;break;
    case 'qui':S.cur=+v;break;
    case 'tourS':S.cur=+v;toast('✏️ Saisies de '+(String(S.eleves[S.cur].nom).split(/\s+/)[0]));setTimeout(()=>window.scrollTo(0,0),0);break;
    case 'installok':try{localStorage.setItem('ct_install_vu','1')}catch(e){}break;
    case 'qrclasse':TTQR.scanner(async t=>recevoirClasse(await TTQR.decoder(t)),{titre:'QR de la classe',aide:'Scanne le QR affiché par le professeur.'});return;
    case 'gvalider':{const L=[];
      for(let i=0;i<3;i++){const inp=$('#g-e'+i),nom=(inp.value||'').trim().replace(/\s+/g,' ');if(nom)L.push({id:inp.dataset.id||uid(),nom})}
      if(!L.length){toast('Choisis au moins un élève.');return}
      S.eleves=L;S.cur=0;S.tab='seance';toast('Binôme enregistré.');break}
    case 'sauvegarde':await sauvegardeChiffree(false);rendre();return;
    case 'toutEffacer':fen(`<h3>Supprimer ce binôme ?</h3><p>Toutes ses séances seront effacées de la tablette. Envoie d’abord tes séances au professeur.</p><div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Annuler</button><button class="bt danger" type="button" data-act="effacerOui">Supprimer</button></div>`);return;
    case 'effacerOui':delete ROOT.groupes[ACTIF];S=null;ACTIF=null;CLEF=null;ecrireRoot();fermer();rendre();return;
    /* WOD */
    case 'wadd':ouvrirEditeur(-1);return;
    case 'wdec':{const r=rec(E.id,n),P=r.wods[+b.dataset.i];if(!P)return;ED={i:-1,W:wodAjuste(P),zone:''};peindreEditeur();toast('WOD préparé avec ta décision : vérifie-le puis enregistre.');return}
    case 'wmod':ouvrirEditeur(+b.dataset.i);return;
    case 'wdel':{const r=rec(E.id,n),W=r.wods[+b.dataset.i];
      fen(`<h3>Supprimer ce WOD ?</h3><p>${esc(CTL.titreWod(W))}${W.fait?' (déjà fait : son résultat sera perdu)':''}</p><div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Annuler</button><button class="bt danger" type="button" data-act="wdelOui" data-i="${b.dataset.i}">Supprimer</button></div>`);return}
    case 'wdelOui':{const r=rec(E.id,n);r.wods.splice(+b.dataset.i,1);touche(r);fermer();break}
    case 'go':lancerWod(+b.dataset.i);return;
    case 'wsuiv':S.seance=n+1;toast('Séance '+(n+1)+' : ajoute les WOD que tu prévois.');break;
    case 'versj':S.seance=9;S.tab='seance';break;
    case 'fmt':{const p=CTL.presetDefaut(v,pk(),S.seance,mobileDe(elv().id,S.seance));ED.W={id:uid(),preset:p.id,f:p.f,p:JSON.parse(JSON.stringify(p.p)),ordre:p.ordre||'v',special:!!p.special,ex:[],fait:false};peindreEditeur();return}
    case 'evar':{const p=CTL.PRESETS.find(x=>x.id===v);if(!p||!ED||!ED.W)return;ED.W.preset=p.id;ED.W.p=JSON.parse(JSON.stringify(p.p));ED.W.ordre=p.ordre||'v';ED.W.special=!!p.special;peindreEditeur();return}
    case 'preset':{const p=CTL.PRESETS.find(x=>x.id===v);ED.W={id:uid(),preset:p.id,f:p.f,p:JSON.parse(JSON.stringify(p.p)),ordre:p.ordre||'v',special:!!p.special,ex:[],fait:false};peindreEditeur();return}
    case 'ordre':ED.W.ordre=v;peindreEditeur();return;
    case 'ezone':ED.zone=v;peindreEditeur();return;
    case 'etr':{const [e,r]=v.split('/').map(Number);ED.W.p.e=e;ED.W.p.r=r;peindreEditeur();return}
    case 'ecyc':ED.W.p.n=Math.max(1,Math.min(40,ED.W.p.n+(+v)));peindreEditeur();return;
    case 'emin':ED.W.p.min=+v;peindreEditeur();return;
    case 'eniv':ED.W.niv=+v;ED.W.ex.forEach(e=>e.reps=CTL.NIV_REPS[+v]);if(ED.W.f==='emom1')ED.W.p.dep=CTL.NIV_REPS[+v];peindreEditeur();return;
    case 'edep':ED.W.p.dep=CTL.NIV_REPS[+v];peindreEditeur();return;
    case 'epal':{const n=+v;ED.W.p.pal=Array.from({length:n},(_,i)=>n-i);ED.W.preset={6:'fp1',8:'fp2',10:'fp3'}[n];peindreEditeur();return}
    case 'ecap':ED.W.p.cap=+v;peindreEditeur();return;
    case 'eadd':{if(ED.W.ex.some(e=>e.m===v)){toast('Exercice déjà dans le WOD.');return}
      const mx=CTL.maxExercices(ED.W);if(ED.W.ex.length>=mx){toast('Maximum '+mx+' exercice'+(mx>1?'s':'')+' pour ce format.');return}const lib=ED.W.f==='tabata'||(ED.W.f==='fortime'&&ED.W.p.pal);ED.W.ex.push({m:v,v:0,reps:lib?0:ED.W.niv!=null?CTL.NIV_REPS[ED.W.niv]:ED.W.f==='emom1'?(ED.W.p.dep||6):ED.W.f==='emom'?7:10});chargeParDefaut(ED.W.ex[ED.W.ex.length-1],E);peindreEditeur();const l=document.querySelector('.ed-liste');if(l)l.scrollIntoView({block:'nearest'});return}
    case 'erestr':{const r=rec(E.id,n);r.restr=r.restr||[];r.restr=r.restr.includes(v)?r.restr.filter(x=>x!==v):r.restr.concat(v);touche(r);sauver();peindreEditeur();return}
    case 'eundo':ED.W.ex.pop();peindreEditeur();return;
    case 'edel':ED.W.ex.splice(+b.dataset.k,1);peindreEditeur();return;
    case 'ever':ED.W.ex[+b.dataset.k].v=+v;peindreEditeur();return;
    case 'esave':{if(!ED.W.ex.length){toast('Ajoute au moins un exercice.');return}
      {const mx=CTL.maxExercices(ED.W);if(ED.W.ex.length>mx){toast('Trop d’exercices : '+mx+' au maximum pour ce format.');return}}
      const r=rec(E.id,n);if(ED.i>=0){const old=r.wods[ED.i];if(old.fait&&JSON.stringify(old.ex.map(e=>e.m))!==JSON.stringify(ED.W.ex.map(e=>e.m)))ED.W.fait=false;r.wods[ED.i]=ED.W}else r.wods.push(ED.W);
      touche(r);fermer();toast('WOD enregistré.');break}
    case 'repet':{const r9=rec(E.id,9,false);if(!r9||!r9.wods.length){toast('Prépare d’abord tes WOD du jour J.');return}const r8=rec(E.id,8);
      r9.wods.forEach(w=>{const c=wodAjuste(Object.assign({},w,{regle:'garde'}));r8.wods.push(c)});touche(r8);S.seance=8;S.tab='seance';toast('WOD du jour J copiés dans la séance 8 : lance-les comme le jour de l’épreuve.');break}
    case 'fiche':imprimerFiche();return;
    case 'rep':jj(E.id).rep=v;modif(9);modif(8);break;
    case 'rset':{const r=rec(E.id,n);r.rs=Object.assign(r.rs||{},{etoiles:+v});touche(r);break}
    case 'rsfa':{const r=rec(E.id,n);r.rs=Object.assign(r.rs||{},{fatigue:+v});touche(r);break}
    case 'tour':S.cur=+v;fermer();toast('Au tour de '+prenom(S.eleves[+v].nom)+' !');break;
    case 'reprendreWod':reprendreWod();return;
    case 'abandonWod':enCours(null);rendre();return;
    case 'imprimer':imprimerBilan();return;
    case 'csv':csvSeance();return;
    case 'qr':QRS=null;await montrerQR(0);return;
    case 'qrnav':await montrerQR(+v);return;
    case 'qrfin':S.envoi[n]=Object.assign(S.envoi[n]||{},{qr:Date.now()});fermer();if(sauvAuto())await sauvegardeChiffree(true);break;
    case 'enligne':{
      if(!lienEnvoi()){fen(`<h3>Envoi en ligne</h3><p>L’envoi en ligne n’est pas encore activé par le professeur.</p><p><b>Montre ton QR code</b> au professeur à la place.</p><div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Fermer</button><button class="bt noir" type="button" data-act="qr">▦ Montrer le QR au prof</button></div>`);return}
      const ok=await enregistrerFichiers();if(!ok)return;if(sauvAuto())await sauvegardeChiffree(true);
      fen(`<h3>Dernière étape</h3><p>Les fichiers de la séance sont prêts. Touche « Déposer », puis choisis-les dans Téléchargements (ou Fichiers).</p><div class="rangee" style="justify-content:space-between"><button class="bt" type="button" data-act="fermer">Fermer</button><a class="bt orange" href="${esc(lienEnvoi())}" target="_blank" rel="noopener" data-act="fermer">Déposer</a></div>`);return}
    default:return;
  }
  sauver();rendre();
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  if(t.id==='reprise'&&t.files[0]){
    try{const o=JSON.parse(await t.files[0].text());
      if(o.carnetCTc&&o.data&&o.sel&&o.iv){const id=o.id||uid(),x=ROOT.groupes[id];t.value='';
        if(x&&x.data&&(x.vu||0)>=(o.vu||0)){toast('Cette tablette a déjà ce carnet, aussi récent ou plus récent : rien n’a été remplacé.');return}
        await verrouiller();ROOT.groupes[id]={classe:o.classe||'',noms:o.noms||[],sel:o.sel,iv:o.iv,data:o.data,vu:o.vu||Date.now()};ecrireRoot();rendre();
        toast('Carnet repris : touchez-le et tapez votre code secret.');return}
      if(!o.carnetCT||!o.v)throw 0;delete o.carnetCT;if(o.cfg)ROOT.classes[o.cfg.classe]=o.cfg;
      await verrouiller();const id=uid();ROOT.groupes[id]={classe:o.classe||'',noms:(o.eleves||[]).map(e=>prenom(e.nom)),clair:o};ecrireRoot();rendre();toast('Carnet repris : choisissez-le et donnez-lui un code.')}
    catch(e){toast('Ce fichier n’est pas un carnet de cross training.')}
    finally{t.value=''}
    return}
  if(!S||!S.eleves.length)return;
  const E=elv(),n=S.seance;
  if(t.dataset.t){const T=tab(E.id);T[t.dataset.t]=t.value;modif();sauver();if(t.tagName==='SELECT')rendre();return}
  if(t.dataset.ed&&ED){const val=+t.value||0;if(t.dataset.ed==='reps')ED.W.ex[+t.dataset.k].reps=val;else if(t.dataset.ed==='kg'){const e=ED.W.ex[+t.dataset.k];if(val>0)e.kg=val;else delete e.kg}else if(t.dataset.ed==='min'){ED.W.p.min=Math.max(1,Math.min(ED.W.f==='amrap'?30:60,val));peindreEditeur()}else if(t.dataset.ed==='dep')ED.W.p.dep=Math.max(1,val);return}
  const c=t.dataset.ch;if(!c)return;
  if(c==='sauvauto'){S.sauvAuto=t.checked;sauver();toast(t.checked?'Sauvegarde automatique activée.':'Sauvegarde automatique désactivée.');return}
  const r=rec(E.id,n);
  switch(c){
    case 'disp':r.disp=t.checked;break;
    case 'mobile':r.mobile=t.value;if(!tab(E.id).mobile&&t.value)tab(E.id).mobile=t.value;break;
    case 'role':r.roles=r.roles||{};r.roles[t.dataset.k]=t.checked;break;
    case 'etire':r.etire=t.checked;break;
    case 'crit':{r.etoile=r.etoile||{};const L=r.etoile[t.dataset.k]||(r.etoile[t.dataset.k]=[]),i=+t.dataset.i;if(t.checked&&!L.includes(i))L.push(i);if(!t.checked)r.etoile[t.dataset.k]=L.filter(x=>x!==i);break}
    case 'axe':r.axe=t.value;break;
    default:return;
  }
  touche(r);sauver();rendre();
});
document.addEventListener('keydown',ev=>{if(ev.target&&ev.target.id==='code'&&ev.key==='Enter'){ev.preventDefault();validerCode()}});
document.addEventListener('input',ev=>{
  const t=ev.target;if(!S||!S.eleves.length)return;
  const E=elv(),n=S.seance;
  if(t.dataset.j!=null){const J=jj(E.id);J.ech[+t.dataset.j]=t.value;modif(9);sauver();return}
  if(t.dataset.t&&t.tagName!=='SELECT'){tab(E.id)[t.dataset.t]=t.value;modif();sauver();return}
  const c=t.dataset.ch;if(c!=='bilan'&&c!=='suite')return;
  const r=rec(E.id,n);r[c]=t.value;touche(r);sauver();
});
// Thème sombre en option (clé de l'appli d'origine), clair par défaut
function majTheme(){const b=$('#theme');if(b)b.textContent=document.documentElement.dataset.theme==='dark'?'☀️':'🌙'}
document.addEventListener('click',e=>{if(!e.target.closest('#theme'))return;const d=document.documentElement.dataset.theme!=='dark';
  if(d)document.documentElement.dataset.theme='dark';else delete document.documentElement.dataset.theme;try{localStorage.setItem('eps_theme',d?'dark':'light')}catch(x){}majTheme()});
majTheme();
rendre();

/* Séance du jour (eps-code.js v2, commun) : la saisie ne s’ouvre qu’en cours, en scannant le QR du jour du professeur (2 h). Aucun code à taper. */
/* v1.17 : QR du jour obligatoire pour tous les carnets (cleObligatoire) ; un carnet sans classe, ou dont la classe est écrite autrement, prend celle du QR */
function classeQR(o){if(!S||(typeof DEMO!=='undefined'&&DEMO)||!o||o.t!=='C'||!o.c||S.classe===o.c)return;const n=c=>String(c||'').toUpperCase().replace(/\s+/g,'');if(!S.classe||n(S.classe)===n(o.c)){S.classe=o.c;sauver()}else if(window.EPSCours&&EPSCours.changerClasse(S.classe,o,S.eleves.map(e=>e.nom))){S.classe=o.c;sauver()}}
if(window.EPSCode)EPSCode.eleve({qrRelai:async o=>TTQR.svgQR(await TTQR.encoder(o)),app:'cte',qrApp:'CTE',scanner:v=>TTQR.scanner(async t=>{let o;try{o=await TTQR.decoder(t)}catch(e){throw new Error('Ce QR n’est pas un QR de cette appli. Demande le QR du jour à ton professeur.')}classeQR(o);await v(o);return recevoirClasse(o)},{titre:'QR du jour',aide:'Scanne le QR affiché par le professeur : la séance s’ouvre.'}),
  classe:()=>S?(S.classe||'—'):'',cleObligatoire:true,seance:()=>S?String(S.seance):'',seances:()=>Array.from({length:NB_SEANCES},(_,i)=>String(i+1)),nom:s=>'Séance '+s,
  ouvrir:s=>{if(!S)return;S.seance=+s;S.jours=S.jours||{};S.jours[today()]=+s;sauver();rendre()},
  actif:()=>!!S&&['seance','moi','jourj'].includes(S.tab),libre:['qui','tourS','tab','seance','fiche','video','fermer','fermerVoile','imprimer','qrnav','installok'],demo:()=>!!S&&S.classe==='DEMO'});

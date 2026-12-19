/* main-eleve.js — 19/12/2026 : saisie à la main par le prof, pour un élève sans téléphone.
   L'appli s'ouvre DANS l'outil prof (cadre plein écran, même adresse ; ?main=1), réglée pour cet élève et cette séance.
   Comme la démo : le stockage réel de l'appareil est mis de côté, rien n'est écrit. « Terminer et envoyer » passe
   les QR de la séance directement à l'outil prof (aucun scan). Hors de l'outil prof, ce fichier ne fait rien. */
(function(){
const M=(()=>{try{return window.top!==window.self&&/[?&]main=1/.test(location.search)&&window.parent.EPS_MAIN&&window.parent.EPS_MAIN.app==='cross-training'?window.parent.EPS_MAIN:null}catch(e){return null}})();
if(!M)return;
window.MAINP=M;
const o=M.qc||{},cfg={classe:M.classe,eleves:o.l&&o.l.length?o.l:(M.eleves&&M.eleves.length?M.eleves:[M.nom]),lien:'',niv:o.n||'p',dem:o.m||'p',s:o.s||'l'};
ROOT_REEL=ROOT;ROOT={v:1,groupes:{},classes:{[M.classe]:cfg}};DEMO=true;
const st=document.createElement('style');st.textContent='.eps-demo,.demo-bandeau{display:none!important}.main-bandeau{position:sticky;top:0;z-index:50;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;background:#c2410c;color:#fff;padding:10px 12px;border-radius:12px;margin:0 0 10px;font-size:17px}.main-bandeau .bt{min-height:44px}';
document.head.appendChild(st);
async function envoyer(){
  QRS=null;try{await montrerQR(0)}catch(e){}
  const L=(QRS||[]).map(q=>q.txt);fermer();
  if(!L.length)return toast('Rien à envoyer : la séance est vide.');
  M.recevoirTextes(L);
}
const r0=rendre;
rendre=function(){r0();const m=document.getElementById('main');if(!m||!S)return;
  m.insertAdjacentHTML('afterbegin',`<div class="main-bandeau"><span>✏️ <b>Saisie à la main par le prof</b> · ${esc(M.nom)} · séance ${S.seance}</span><span class="rangee" style="gap:6px;margin:0"><button type="button" class="bt mini" data-act="mainannul">Annuler</button><button type="button" class="bt mini noir" data-act="mainfin">✓ Terminer et envoyer</button></span></div>`)};
document.addEventListener('click',ev=>{const b=ev.target.closest&&ev.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
  if(['mainfin','enligne','qr'].includes(a)){ev.preventDefault();ev.stopImmediatePropagation();envoyer()}
  else if(['mainannul','changer'].includes(a)){ev.preventDefault();ev.stopImmediatePropagation();if(confirm('Abandonner cette saisie à la main ?'))M.annuler()}},true);
(async()=>{try{await nouveauGroupe(M.classe,'0000');S.eleves=[{id:uid(),nom:M.nom}];S.seance=Math.max(1,Math.min(NB_SEANCES,+M.seance||1));S.tab='seance';S.cur=0;await enregistrer()}catch(e){toast('Saisie à la main : '+(e.message||e))}
  fermer();rendre();window.scrollTo(0,0)})();
})();

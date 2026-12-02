/* ---------- conexión con la cuenta (Firestore) ---------- */
const lkey=()=>S.level+'_'+S.lesson.join('_');
const person=(n)=>({who:n});
const fail=e=>{console.error(e);toast(e&&e.code==='permission-denied'?'No tienes permiso para hacer eso.':'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')};
// /aula?embed=1: el aula dentro del portal de la Maestra (sin menú ni barra superior, ver base.css)
if(new URLSearchParams(location.search).has('embed'))document.documentElement.classList.add('embed');
const fmtDay=d=>d.toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'});

// primera clase pendiente del nivel más avanzado que ya tiene abierto
function resumePoint(){
  const open=LEVELS.filter(l=>l.status!=='locked');
  let started=false;
  for(const lv of open){
    for(let i=0;i<lv.modules.length;i++)if(modOpen(lv,i))for(let j=0;j<lv.modules[i].lessons.length;j++){
      if(lv.modules[i].lessons[j].done)started=true;
      else return {lv,i,j,les:lv.modules[i].lessons[j],started};
    }
  }
  const lv=open[open.length-1]||LEVELS[0];const i=0,j=0;
  return {lv,i,j,les:lv.modules[i].lessons[j],started:true};
}

// estados de nivel e insignias salen del avance real de la alumna
function refreshDerived(){
  S.paying=CM.isAdmin||CM.profile.plan==='completo'||(CM.profile.plan==='mensual'&&CM.profile.paymentStatus==='ok');
  LEVELS.forEach(lv=>{lv.status=!hasLv(lvAcc(lv))?'locked':(pct(lv)===100?'done':'progress')});
  const marked=CM.profile.accessUpdatedAt&&CM.profile.accessUpdatedAt.toDate?fmtDay(CM.profile.accessUpdatedAt.toDate()):'hoy';
  const lastDone=lv=>{let t=0;lv.modules.forEach((m,i)=>m.lessons.forEach((l,j)=>{const d=CM.doneAt[lv.id+'_'+i+'_'+j];if(d&&d.toMillis)t=Math.max(t,d.toMillis())}));return t?fmtDay(new Date(t)):marked};
  BADGES.forEach(b=>{
    const lv=b.lv?LEVELS.find(l=>l.id===b.lv):LEVELS.find(l=>l.n===b.lvl);if(!lv)return;
    let ok;
    if(b.lvl===4){const idx={b4c:0,b4a:1,b4b:2,b4d:3}[b.id];ok=lv.modules[idx].lessons.every(l=>l.done)}
    else ok=pct(lv)===100;
    b.earned=ok?lastDone(lv):undefined;
  });
  S.overdue=CM.profile.paymentStatus==='overdue';
  S.plan=CM.profile.plan==='completo'?'completo':(CM.profile.plan==='mensual'?'mensual':'none');
  PAYMENTS=CM.payments.map(p=>({d:p.paidAt&&p.paidAt.toDate?fmtDay(p.paidAt.toDate()):(p.createdAt&&p.createdAt.toDate?fmtDay(p.createdAt.toDate()):''),c:p.concept||'Pago',a:p.amount||0,s:p.status==='paid'||p.status==='ok'?'ok':'failed',kind:p.kind}));
}

function renderNotifs(){
  const ul=$('#notif-list');if(!ul)return;
  ul.innerHTML=CM.notifications.length?CM.notifications.map(n=>`<li><span class="av sm karen">MH</span><div>${esc(n.text||'')}<small>${esc(n.when||'')}</small></div></li>`).join(''):'<li><div class="muted">Aún no tienes notificaciones.</div></li>';
  $('#bell-dot').hidden=!CM.notifications.some(n=>n.read===false);
}

// carga el contenido nivel por nivel (curso/n1.js, n2.js…); devuelve hasta qué nivel quedó disponible
const COURSE_FILES=[1,2,3,4,5];
const loadScript=src=>new Promise(res=>{const s=document.createElement('script');s.src=src;s.onload=()=>res(true);s.onerror=()=>res(false);document.head.appendChild(s)});
async function loadCourse(lvl){let ok=0;for(const n of COURSE_FILES.filter(n=>n<=lvl)){if(!await loadScript('curso/n'+n+'.js'))return ok;ok=n}return lvl}

// nombre y foto de la cuenta en el menú y en el resto del aula
function syncMe(){
  const p=CM.profile;ME={name:p.name,ini:p.ini,c:p.c,photo:p.photoURL||''};
  const a=$('#me-av'),ph=photoCss(ME.photo);
  a.className='av'+(ph?' ph':'');a.style.cssText='--c:'+ME.c+';'+ph;a.textContent=ph?'':ME.ini;
  $('#me-name').textContent=ME.name;
}
async function openProfile(){
  openModal('<span class="eyebrow">Mi cuenta</span><h3>Mi perfil</h3><p class="muted" style="margin:0">Cambia tu nombre, tus datos y tu foto. Se ven en la comunidad. El correo no se puede cambiar.</p><div id="pf-box" style="margin-top:12px"></div>');
  const {mountProfileEditor}=await import('./assets/js/profile.js');
  const p=CM.profile;
  mountProfileEditor($('#pf-box'),{profile:{displayName:p.displayName||p.name,photoURL:p.photoURL||'',phone:p.phone||'',country:p.country||'',bio:p.bio||'',color:p.c},
    api:CM.editor.api,hasGoogle:CM.editor.hasGoogle,toast,
    onChange:P=>{CM.applyProfile(P);syncMe();render(false)}});
}
$('#me-card').onclick=openProfile;
$('#me-card').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openProfile()}};
document.addEventListener('click',e=>{if(e.target.closest('#edit-profile'))openProfile()});

/* ---------- respuestas escritas en las clases: se guardan solas y la Maestra las ve en su portal ---------- */
// ANS[clase][campo] = {q: la consigna, v: lo que escribió, paso: el paso de la clase}
const ANS={},ansTimers={};
// vuelve a poner lo que ya había escrito (RS y la ficha del Nivel 2 viven en curso/n1.js y n2.js)
function restoreAnswers(all){
  Object.entries(all||{}).forEach(([key,fields])=>{ANS[key]={...fields};
    if(typeof RS==='undefined')return;
    Object.entries(fields).forEach(([k,f])=>{if(k.startsWith('n2:')){if(typeof FI==='function')FI()[k.slice(3)]=f.v}else if(RS[k]===undefined)RS[k]=f.v})});
}
// la consigna: el texto de su etiqueta (sin lo escrito), o su aria-label, o el placeholder
function ansLabel(el){
  const l=el.closest('label');
  const t=l?[...l.childNodes].filter(n=>n.nodeType===3||(n.nodeType===1&&!/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName))).map(n=>n.textContent).join(' ').replace(/\s+/g,' ').trim():'';
  return (t||el.getAttribute('aria-label')||el.placeholder||'').slice(0,300);
}
function ansSave(key){clearTimeout(ansTimers[key]);delete ansTimers[key];CM.saveAnswers(key,ANS[key]).catch(e=>console.warn('respuestas',e.message))}
document.addEventListener('input',e=>{
  const t=e.target,d=t.dataset||{};
  if(!window.CM||CM.isAdmin||S.view!=='curso')return;
  const k=d.rsin!==undefined?d.rsin:d.n2i!==undefined?'n2:'+d.n2i:null;
  if(k===null||!(t.tagName==='TEXTAREA'||['text','number'].includes(t.type)))return;
  const key=lkey(),lv=LEVELS.find(l=>l.id===S.level),les=lv&&lv.modules[S.lesson[0]].lessons[S.lesson[1]];
  const paso=les&&les.topics&&les.topics[S.sl[key]||0]?les.topics[S.sl[key]||0].t:'';
  (ANS[key]||(ANS[key]={}))[k]={q:ansLabel(t),v:String(t.value).slice(0,5000),paso};
  clearTimeout(ansTimers[key]);ansTimers[key]=setTimeout(()=>ansSave(key),1500);
});
// al salir o cambiar de pestaña guarda lo pendiente
addEventListener('pagehide',()=>Object.keys(ansTimers).forEach(ansSave));
document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.keys(ansTimers).forEach(ansSave)});

window.cmStart=async function(cm){
  syncMe();
  // los datos de ejemplo del diseño original no se muestran: todo parte en blanco y se llena con su avance real
  // los niveles que la Maestra marcó como completados (alumnas que los hicieron antes de la plataforma) salen terminados
  const completed=new Set(Array.isArray(cm.profile.completedLevels)?cm.profile.completedLevels.map(Number):[]);
  LEVELS.forEach(lv=>lv.modules.forEach((m,i)=>{const full=completed.has(lv.n===4?41+i:lvAcc(lv));m.lessons.forEach((l,j)=>{l.done=full||!!cm.progress[lv.id+'_'+i+'_'+j]})}));
  // el contenido de las clases solo se descarga con acceso (middleware.js lo exige en el servidor)
  // el código de cada nivel usa piezas de los anteriores: se carga hasta el más alto, pero solo se abren los suyos
  if(cm.lvl>0)S.lvl=await loadCourse(cm.lvl);
  S.lvls=new Set(cm.lvls.filter(n=>(n>10?Math.floor(n/10):n)<=S.lvl));
  // Desde dic 2026 el Tarot ya no se ofrece: lo sigue viendo igual quien ya tiene el Nivel 5 abierto; a las demás (y a la Maestra) se les oculta
  if(CM.isAdmin||!S.lvls.has(5)){const fuera=(arr,f)=>{for(let i=arr.length-1;i>=0;i--)if(f(arr[i]))arr.splice(i,1)};
    fuera(LEVELS,l=>l.id==='tarot');fuera(BADGES,b=>b.lv==='tarot');fuera(SHOP,p=>p.id==='tarot');fuera(CHANNELS,c=>c.id==='n5');fuera(RES,r=>r.lvl===5)}
  restoreAnswers(cm.answers);
  refreshDerived();
  if(S.lvl<cm.lvl)toast('No se pudo cargar el contenido de las clases. Recarga la página.');
  if(cm.paid==='ok')toast('¡Gracias! Estamos confirmando tu pago; tu aula se actualiza en unos segundos.');
  $('#me-sub').textContent=cm.isAdmin?'Maestra de Radiestesia y Sanación del Alma':'Estudiante · Nivel '+Math.max(1,...LEVELS.filter(l=>l.status!=='locked'&&!l.extra).map(l=>l.n));
  renderNotifs();
  cm.onPosts=()=>{POSTS=cm.posts;const a=document.activeElement;const typing=a&&/INPUT|TEXTAREA/.test(a.tagName)&&a.value;if(!typing&&['comunidad','inicio'].includes(S.view))render(false)};
  POSTS=cm.posts;
  // /aula?nivel=radiestesia&clase=2-3 abre esa clase (lo usa el portal de la Maestra)
  const q=new URLSearchParams(location.search),dl=LEVELS.find(l=>l.id===q.get('nivel'));
  if(dl){const [i,j]=(q.get('clase')||'').split('-').map(Number);const ok=dl.modules[i]&&dl.modules[i].lessons[j];
    S.level=dl.id;S.lesson=ok?[i,j]:[0,0];S.openMods[dl.id+S.lesson[0]]=true;S.tab='temas';S.view='curso'}
  // /aula?ver=gratis abre la sección de clases gratis (a ella apuntan el registro y la página del replay)
  // oculto desde dic 2026 (ya no hay clases gratis): ?ver=gratis abre el inicio
  // if(!dl&&q.get('ver')==='gratis')S.view='gratis';
  $('#login').hidden=true;
  render();
};

'use strict';
const $ = id => document.getElementById(id);
const API = String(window.UMBRAL_CONFIG?.API_URL || '').trim();
let data = null, view = 'inicio', requestNumber = 0;

// V5.1: canal de tema separado de UMBRAL_SAVED y de las operaciones financieras.
let uploadThemeSession=null;
function syncThemeButton(){
 const day=window.UmbralTheme.get()==='day',label=day?'Cambiar a modo noche':'Cambiar a modo día';
 $('themeToggle').setAttribute('aria-label',label);$('themeToggle').title=label;
 $('themeToggle').setAttribute('aria-pressed',String(day));
 if(uploadThemeSession?.peer)uploadThemeSession.peer.postMessage({event:'UMBRAL_THEME',theme:window.UmbralTheme.get(),token:uploadThemeSession.token},uploadThemeSession.origin);
}
function resetUploadTheme(){
 if(uploadThemeSession)clearTimeout(uploadThemeSession.timer);
 uploadThemeSession=null;$('uploadFrame').style.visibility='';$('uploadThemeLoading').hidden=true;
}
function prepareUploadTheme(mode,documentarAdelanto=''){
 resetUploadTheme();
 const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const session={token,peer:null,origin:null,timer:null};uploadThemeSession=session;
 $('uploadFrame').style.visibility='hidden';$('uploadThemeLoading').hidden=false;
 const url=new URL(API);url.searchParams.set('action','carga');url.searchParams.set('tipo',mode);
 if(documentarAdelanto)url.searchParams.set('documentarAdelanto',documentarAdelanto);
 url.searchParams.set('theme',window.UmbralTheme.get());url.searchParams.set('themeToken',token);url.searchParams.set('parentOrigin',location.origin);
 $('uploadFrame').src=url.href;
 // Compatibilidad con el formulario anterior o si el navegador bloquea mensajes.
 session.timer=setTimeout(()=>{if(uploadThemeSession===session){$('uploadFrame').style.visibility='';$('uploadThemeLoading').hidden=true;}},8000);
}
function receiveUploadTheme(e){
 const session=uploadThemeSession,msg=e.data;
 if(!session||!msg||msg.token!==session.token||!e.source)return;
 if(!['UMBRAL_THEME_READY','UMBRAL_THEME_APPLIED'].includes(msg.event))return;
 let origin;try{origin=new URL(e.origin);}catch(_){return;}
 if(origin.protocol!=='https:'||!(origin.hostname==='script.google.com'||origin.hostname==='script.googleusercontent.com'||origin.hostname.endsWith('-script.googleusercontent.com')))return;
 if(session.peer&&(e.source!==session.peer||e.origin!==session.origin))return;
 if(msg.event==='UMBRAL_THEME_READY'){
  session.peer=e.source;session.origin=e.origin;syncThemeButton();
 }else if(session.peer&&msg.theme===window.UmbralTheme.get()){
  clearTimeout(session.timer);$('uploadFrame').style.visibility='';$('uploadThemeLoading').hidden=true;
 }
}
window.addEventListener('message',receiveUploadTheme);
window.addEventListener('umbral-theme-change',syncThemeButton);
$('themeToggle').addEventListener('click',()=>window.UmbralTheme.set(window.UmbralTheme.get()==='day'?'night':'day'));
syncThemeButton();

const currency = amount => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(Number(amount)||0);
const clean = x => String(x??'');
const escapeHTML = s => clean(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatDate = v => {if(!v)return '—';const str=clean(v);const m=str.match(/^(\d{4})-(\d\d)-(\d\d)/);return m?`${m[3]}/${m[2]}/${m[1]}`:str.slice(0,16)};
const fullName = p => [p.Nombre,p.Segundo_Nombre,p.Apellido,p.Segundo_Apellido].filter(Boolean).join(' ');
function notify(message){$('alert').textContent=message;$('alert').hidden=!message;}
function loadDashboard(){
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(API)){notify('Falta configurar la URL de Apps Script en config.js');return;}
 const n=++requestNumber, callback='umbralDashboard_'+n+'_'+Date.now(),script=document.createElement('script');
 $('statusDot').style.color='var(--gold)';
 const timer=setTimeout(()=>{delete window[callback];script.remove();notify('No se pudo leer Google Sheets. Revisá que Apps Script esté implementado con acceso público y tenga la versión actualizada.');},18000);
 window[callback]=payload=>{
  clearTimeout(timer);script.remove();delete window[callback];
  if(n!==requestNumber)return;
  if(payload?.error){notify('Error de Google Sheets: '+payload.error);return;}
  data=payload;notify('');$('statusDot').style.color='var(--green)';$('updated').textContent='Actualizado: '+(payload.actualizado||'').replace('T',' ');render();
 };
 script.onerror=()=>{clearTimeout(timer);delete window[callback];script.remove();notify('No se pudo conectar con Apps Script. Revisá la implementación pública.');};
 script.src=API+'?action=dashboard&callback='+encodeURIComponent(callback)+'&_='+Date.now();document.head.appendChild(script);
}
function render(){if(!data)return;const k=data.indicadores||{};
 [['kpiIngresos',k.ingresos],['kpiAportes',k.aportes],['kpiBeneficios',k.beneficios],['kpiGastos',k.gastos],['kpiSaldo',k.saldo],['kpiDeudas',k.deudas],['legendIngresos',k.ingresos],['legendGastos',k.gastos]].forEach(([id,value])=>$(id).textContent=currency(value));
 $('kpiPersonas').textContent=`${k.conAportes||0} de ${k.integrantes||0} integrantes aportaron`;
 const total=(Number(k.ingresos)||0)+(Number(k.gastos)||0);const pct=total?100*(Number(k.ingresos)||0)/total:0;
 $('donut').style.background=`conic-gradient(var(--gold) 0% ${pct}%, var(--chart-expense) ${pct}% 100%)`;$('donutLabel').textContent=Math.round(pct)+'%';
 renderTable();renderRecent();
}
function confirmed(){return (data.movimientos||[]).filter(m=>clean(m.Estado).toLowerCase()==='confirmado');}
function nameById(id){const p=(data.integrantes||[]).find(p=>clean(p.ID_Integrante)===clean(id));return p?fullName(p):'—';}
function renderTable(){if(!data)return;
 const labels={adelantos:'Historial de adelantos y reintegros',inicio:'Aportes de integrantes',aportes:'Aportes de integrantes',integrantes:'Integrantes de la compañía',movimientos:'Libro de movimientos',comprobantes:'Comprobantes registrados',reportes:'Totales por categoría'};
 $('tableTitle').textContent=labels[view];$('pageTitle').textContent=({inicio:'Panel financiero',aportes:'Aportes',integrantes:'Integrantes',movimientos:'Movimientos',comprobantes:'Comprobantes',adelantos:'Adelantos y Reintegros',reportes:'Reportes'})[view];
 renderFinance();
 $('tableSubtitle').textContent=view==='adelantos'?'Gasto, financiación y devoluciones por operación':view==='inicio'||view==='aportes'?'Aportes individuales registrados por comprobante':'';
 let headers=[],rows=[];
 if(['inicio','aportes','integrantes'].includes(view)){
  headers=['Nº','Nombre y apellido','DNI','Fecha último aporte','Total aportado','Aporte'];
  rows=(data.integrantes||[]).map((p,i)=>[i+1,fullName(p),p.DNI,formatDate(p.Ultimo_Aporte),currency(p.Total_Aportado),Number(p.Cantidad_Aportes)?'✓ '+p.Cantidad_Aportes:'—']);
 }else if(view==='adelantos'){
  headers=['Fecha','Operación','Concepto','Integrante','Gasto total','Fondos comunes','Adelanto personal','Reintegrado','Pendiente','Estado'];
  rows=[...(data.adelantos||[]).map(a=>[formatDate(a.Fecha),'Adelanto',a.Concepto,nameById(a.ID_Integrante),currency(a.Gasto_Total),currency(a.Fondos_Comunes_Utilizados),currency(a.Adelanto_Personal),currency(a.Total_Reintegrado),currency(a.Saldo_Pendiente),a.Estado]),...(data.reintegros||[]).map(r=>{const a=(data.adelantos||[]).find(a=>a.ID_Adelanto===r.ID_Adelanto);return [formatDate(r.Fecha),'Reintegro',a?.Concepto||r.ID_Adelanto,nameById(a?.ID_Integrante),'—','—','—',currency(r.Monto),'—','Registrado'];})];
 }else if(view==='movimientos'){
  headers=['Fecha','Tipo','Concepto','Integrante','Monto','Estado','Financiación'];
  rows=(data.movimientos||[]).slice().sort((a,b)=>clean(b.Fecha_Hora).localeCompare(clean(a.Fecha_Hora))).map(m=>[formatDate(m.Fecha_Hora),m.Tipo,m.Concepto,nameById(m.ID_Integrante),currency(m.Monto),m.Estado,m.Financiacion||'—']);
 }else if(view==='comprobantes'){
  headers=['Fecha','Archivo','Extracción','Movimiento'];
  rows=(data.comprobantes||[]).slice().reverse().map(f=>[formatDate(f.Fecha_Carga),f.Nombre_Archivo,f.Estado_Extraccion,f.ID_Movimiento||'Pendiente']);
 }else{
  headers=['Categoría','Tipo','Total'];
  rows=(data.categorias||[]).map(c=>[c.Categoria,c.Tipo,currency(confirmed().filter(m=>m.ID_Categoria===c.ID_Categoria).reduce((s,m)=>s+Number(m.Monto||0),0))]);
 }
 if(view==='reportes'&&(data.adelantos||[]).length)rows.push(['Gastos financiados por integrantes','Egreso',currency((data.adelantos||[]).reduce((sum,a)=>sum+Number(a.Gasto_Total),0))]);
 const q=$('search').value.trim().toLocaleLowerCase('es');if(q)rows=rows.filter(r=>r.some(v=>clean(v).toLocaleLowerCase('es').includes(q)));
 $('countLabel').textContent=rows.length+' registros';$('tableHead').innerHTML='<tr>'+headers.map(s=>'<th>'+escapeHTML(s)+'</th>').join('')+'</tr>';
 $('tableBody').innerHTML=rows.map(r=>'<tr>'+r.map((v,i)=>'<td'+(headers[i]==='Monto'?' class="amount"':'')+'>'+((headers[i]==='Aporte'&&clean(v).startsWith('✓'))?'<span class="check">'+escapeHTML(v)+'</span>':escapeHTML(v))+'</td>').join('')+'</tr>').join('');
 const titleIndex=['inicio','aportes','integrantes'].includes(view)?1:(view==='movimientos'?2:1);
 $('mobileCards').innerHTML=rows.map(r=>'<article class="record-card"><h4 class="record-title">'+escapeHTML(r[titleIndex]||r[0]||'Registro')+'</h4><dl class="record-grid">'+headers.map((header,i)=>'<dt>'+escapeHTML(header)+'</dt><dd'+(header==='Monto'||header==='Total aportado'||header==='Total'?' class="amount"':'')+'>'+escapeHTML(r[i])+'</dd>').join('')+'</dl></article>').join('');
 $('emptyMessage').hidden=rows.length>0;
}
function renderRecent(){const moves=confirmed().slice().sort((a,b)=>clean(b.Fecha_Hora).localeCompare(clean(a.Fecha_Hora))).slice(0,5);
 $('recent').innerHTML=moves.length?moves.map(m=>`<div class="recent-row"><div><strong>${escapeHTML(m.Concepto||m.Tipo)}</strong><small>${escapeHTML(nameById(m.ID_Integrante))} · ${escapeHTML(formatDate(m.Fecha_Hora))}</small></div><div class="amount ${['Egreso','Reintegro'].includes(m.Tipo)?'negative':m.Tipo==='Ingreso'?'positive':''}">${['Egreso','Reintegro'].includes(m.Tipo)?'−':m.Tipo==='Ingreso'?'+':'↔'} ${escapeHTML(currency(m.Monto))}</div></div>`).join(''):'<p class="muted">Todavía no hay movimientos confirmados.</p>';
}
function openUpload(mode='',documentarAdelanto=''){ 
 if(typeof mode!=='string')mode='';
 $('uploadTitle').textContent=mode?'Registrar '+mode.toLowerCase():'Subir comprobante';if(!API){notify('Configurá la URL del backend.');return;}$('uploadOverlay').hidden=false;prepareUploadTheme(mode,documentarAdelanto);document.body.style.overflow='hidden';}
function closeUpload(){resetUploadTheme();$('uploadOverlay').hidden=true;$('uploadFrame').src='about:blank';document.body.style.overflow='';}
function setMenu(open){$('sidebar').classList.toggle('open',open);$('menuScrim').hidden=!open;$('menuToggle').setAttribute('aria-expanded',String(open));$('menuToggle').setAttribute('aria-label',open?'Cerrar menú':'Abrir menú');}
window.addEventListener('message',e=>{
 if(!e.origin.startsWith('https://') || !(/(^|\.)googleusercontent\.com$|(^|\.)google\.com$/.test(new URL(e.origin).hostname)))return;
 if(e.data?.event==='UMBRAL_SAVED'){closeUpload();loadDashboard();}
});
$('refreshBtn').addEventListener('click',loadDashboard);$('search').addEventListener('input',renderTable);
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.view;document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x===b));$('search').value='';renderTable();setMenu(false);}));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>{document.querySelector(`.nav-item[data-view="${b.dataset.goto}"]`)?.click();}));
document.querySelectorAll('.open-upload').forEach(b=>b.addEventListener('click',openUpload));
$('closeUpload').addEventListener('click',closeUpload);$('uploadOverlay').addEventListener('click',e=>{if(e.target===$('uploadOverlay'))closeUpload()});
$('menuToggle').addEventListener('click',()=>setMenu(!$('sidebar').classList.contains('open')));$('menuScrim').addEventListener('click',()=>setMenu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('uploadOverlay').hidden)closeUpload();setMenu(false);}});
loadDashboard();

function renderFinance(){
 renderAdvanceDocuments();
 $('financePanel').hidden=view!=='adelantos';
 const k=data.indicadores||{};
 $('financePersonal').textContent=currency(k.adelantos);$('financePaid').textContent=currency(k.reintegros);$('financePending').textContent=currency(k.deudas);
 $('financeNotice').textContent=data.moduloAdelantos?'Cada adelanto reconoce el gasto completo y solo consume los fondos comunes indicados. Los reintegros cancelan deuda.':'El backend necesita la actualización y la migración V5 antes de registrar adelantos.';
 $('newAdvance').disabled=!data.moduloAdelantos||!data.comprobantesDobles;
 if(data.moduloAdelantos&&!data.comprobantesDobles)$('financeNotice').textContent='Los registros existentes siguen disponibles. Para cargar dos comprobantes, actualizá Apps Script y ejecutá la migración V5.2.';$('newRefund').disabled=!data.moduloAdelantos;
 const debts=new Map();(data.adelantos||[]).forEach(a=>debts.set(a.ID_Integrante,(debts.get(a.ID_Integrante)||0)+Number(a.Saldo_Pendiente)));
 $('memberDebts').innerHTML=debts.size?[...debts].map(([id,total])=>'<div class="record-card"><strong>'+escapeHTML(nameById(id))+'</strong><p>'+escapeHTML(currency(total))+'</p></div>').join(''):'<p class="muted">No hay adelantos registrados.</p>';
}
$('newAdvance').addEventListener('click',()=>openUpload('Adelanto'));
$('newRefund').addEventListener('click',()=>openUpload('Reintegro'));

// V5.2: documentos del adelanto; los enlaces mantienen los permisos originales de Drive.
function advanceDocumentLink(doc,label){
 const url=clean(doc?.url);
 if(!new RegExp('^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]{10,200}/view$').test(url))return '<span class="muted">'+escapeHTML(label)+': '+(doc?'archivo sin enlace disponible':'sin asociar')+'</span>';
 return '<a class="button secondary" href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHTML(label)+' ↗</a>';
}
function renderAdvanceDocuments(){
 const q=$('search').value.trim().toLocaleLowerCase('es');
 const items=(data.adelantos||[]).filter(a=>!q||[a.Concepto,nameById(a.ID_Integrante),a.ID_Adelanto].some(v=>clean(v).toLocaleLowerCase('es').includes(q)));
 $('advanceDocuments').innerHTML=items.length?items.map(a=>'<details class="advance-document"><summary>'+escapeHTML(a.Concepto||a.ID_Adelanto)+' · '+escapeHTML(nameById(a.ID_Integrante))+' · '+escapeHTML(currency(a.Saldo_Pendiente))+' pendiente</summary><dl class="advance-values"><dt>Gasto total</dt><dd>'+escapeHTML(currency(a.Gasto_Total))+'</dd><dt>Fondos comunes</dt><dd>'+escapeHTML(currency(a.Fondos_Comunes_Utilizados))+'</dd><dt>Adelanto personal</dt><dd>'+escapeHTML(currency(a.Adelanto_Personal))+'</dd><dt>Total reintegrado</dt><dd>'+escapeHTML(currency(a.Total_Reintegrado))+'</dd><dt>Saldo pendiente</dt><dd>'+escapeHTML(currency(a.Saldo_Pendiente))+'</dd></dl><div class="advance-document-links">'+advanceDocumentLink(a.Comprobante_Fondos,'Ver comprobante de fondos comunes')+advanceDocumentLink(a.Comprobante_Gasto,'Ver comprobante de pago del gasto')+(Number(a.Fondos_Comunes_Utilizados)>0&&!a.ID_Comprobante_Fondos&&data.comprobantesDobles?'<button class="button secondary" type="button" data-document-advance="'+escapeHTML(a.ID_Adelanto)+'">Asociar comprobante de fondos</button>':'')+'</div></details>').join(''):'<p class="muted">No hay adelantos para mostrar.</p>';
}
$('advanceDocuments').addEventListener('click',e=>{
 const button=e.target.closest('[data-document-advance]');
 if(button&&$('advanceDocuments').contains(button))openUpload('Adelanto',button.dataset.documentAdvance);
});

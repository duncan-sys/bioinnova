// ══════════════════════════════════════════════════════════
//  SEGUIMIENTO COMERCIAL
//  Visita rápida · pendientes primero · mínimo semanal · tableros.
//  Se carga DESPUÉS del script principal: envuelve showScreen, applyRoleUI,
//  refreshVista y reopenScreen para engancharse sin tocar su lógica.
//  La parte de arriba son funciones puras (probadas en tests.html).
// ══════════════════════════════════════════════════════════

const CM_RESULTADOS = [
  ['presentacion','Presentación'], ['seguimiento','Seguimiento'], ['pide_cotiz','Pide cotización'],
  ['pedido','Pedido confirmado'], ['reclamo','Reclamo / problema'], ['cobranza','Cobranza'], ['sin_interes','Sin interés']
];
const CM_MEDIOS = ['Visita','Llamada','WhatsApp'];
const CM_PROX = [['visitar','Volver a visitar'],['llamar','Llamar'],['enviar','Enviar info / muestra'],['ninguno','Sin próximo paso']];
// Sólo estos resultados pueden quedar sin próximo paso: los demás exigen fecha.
const CM_SIN_PROX_OK = ['sin_interes','pedido','cobranza'];
const CM_MIN_DEFAULT = 8;          // visitas presenciales por semana si el gerente no fijó otra
const CM_DIAS_VENTA = 30;          // ventana para "venta sin visita"
const CM_DIAS_SIN_CONTACTO = 30;   // cliente asignado sin contacto → "a visitar"
const CM_EXIGIR_DESDE = '2026-10-19';   // el bloqueo arranca este lunes (editable por gerencia en Mínimos)

function cmResLbl(k){ const r=CM_RESULTADOS.find(x=>x[0]===k); return r?r[1]:(k||''); }
function cmProxLbl(k){ const r=CM_PROX.find(x=>x[0]===k); return r?r[1]:(k||''); }

// Nombres: el comercial aparece escrito a mano en varios lados (CRM, visitas, ventas, metas).
function cmNorm(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toLowerCase().replace(/\s+/g,' '); }
function cmMismo(a,b){ const x=cmNorm(a); return !!x && x===cmNorm(b); }

function cmAddDias(iso, n){ const d=new Date(String(iso)+'T00:00:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }
function cmDiffDias(desde, hasta){ return Math.round((new Date(hasta+'T00:00:00')-new Date(desde+'T00:00:00'))/86400000); }
// Semana de lunes a domingo que contiene la fecha.
function cmSemana(iso){ const d=new Date(String(iso)+'T00:00:00'); const dw=(d.getDay()+6)%7; const lun=cmAddDias(iso,-dw); return { desde:lun, hasta:cmAddDias(lun,6) }; }

// ¿La visita fue presencial? Las técnicas y comerciales completas siempre; la rápida según el medio.
function cmEsPresencial(v){ if(!v) return false; if(v.tipo==='rapida') return ((v.comercial||{}).medio||'Visita')==='Visita'; return true; }
function cmDeComercial(v, nombre){ return cmMismo(v && v.tecnico, nombre); }

// Las salidas de campo (visitas técnicas) NO cuentan en las métricas comerciales
// (mínimo de visitas, agenda, puntos): tienen su propio seguimiento (Martín, 01/12/2026).
function cmEsTecnica(v){ return !!v && v.tipo==='tecnica'; }
function cmVisitasEnRango(visitas, nombre, desde, hasta, soloPresencial){
  return (visitas||[]).filter(v=>!cmEsTecnica(v) && cmDeComercial(v,nombre) && v.fecha>=desde && v.fecha<=hasta && (!soloPresencial || cmEsPresencial(v)));
}
function cmVisitasSemana(visitas, nombre, hoyIso){ const s=cmSemana(hoyIso); return cmVisitasEnRango(visitas,nombre,s.desde,s.hasta,true).length; }

function cmMinimo(cfg, nombre){
  const c=cfg||{}; const por=c.por||{};
  for(const k of Object.keys(por)){ if(cmMismo(k,nombre) && Number(por[k])>0) return Number(por[k]); }
  return Number(c.min_semana)>0 ? Number(c.min_semana) : CM_MIN_DEFAULT;
}

// Clientes asignados al comercial con el próximo contacto vencido (hoy incluido).
function cmPendientes(clientes, nombre, hoyIso){
  return (clientes||[]).filter(c=>cmMismo(c.comercial,nombre) && c.prox_fecha && c.prox_fecha<=hoyIso)
    .sort((a,b)=>String(a.prox_fecha).localeCompare(String(b.prox_fecha)));
}

// Último contacto con un cliente: visita de cualquier tipo o seguimiento del CRM.
function cmUltimoContacto(cliente, visitas){
  let ult='';
  (visitas||[]).forEach(v=>{ if(v.cliente_id===cliente.id && v.fecha>ult) ult=v.fecha; });
  (cliente.seguimientos||[]).forEach(s=>{ if(s.fecha>ult) ult=s.fecha; });
  return ult;
}
function cmSinContacto(clientes, visitas, nombre, hoyIso, dias){
  const lim=cmAddDias(hoyIso,-(dias||CM_DIAS_SIN_CONTACTO));
  return (clientes||[]).filter(c=>cmMismo(c.comercial,nombre) && c.estado!=='Perdido' && c.estado!=='Inactivo')
    .map(c=>({ c, ult:cmUltimoContacto(c,visitas) })).filter(x=>!x.ult || x.ult<lim)
    .sort((a,b)=>String(a.ult||'').localeCompare(String(b.ult||'')));
}

// Ventas facturadas a un cliente que su comercial no visitó ni contactó en los N días previos.
function cmVentasSinVisita(ventas, visitas, clientes, desdeIso, dias){
  const n=dias||CM_DIAS_VENTA; const cli={}; (clientes||[]).forEach(c=>cli[c.id]=c);
  return (ventas||[]).filter(v=>v.fecha>=desdeIso && v.cliente_id && String(v.comercial||'').trim())
    .filter(v=>{
      const ini=cmAddDias(v.fecha,-n);
      const visto=(visitas||[]).some(x=>x.cliente_id===v.cliente_id && x.fecha>=ini && x.fecha<=v.fecha && cmMismo(x.tecnico,v.comercial));
      if(visto) return false;
      const c=cli[v.cliente_id]; const seg=c && (c.seguimientos||[]).some(s=>s.fecha>=ini && s.fecha<=v.fecha && cmMismo(s.por,v.comercial));
      return !seg;
    }).sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha)));
}

function cmSolicitudes(visitas){
  return (visitas||[]).filter(v=>v.tipo==='rapida' && v.comercial && v.comercial.cotiz && v.comercial.cotiz.estado)
    .sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha)));
}
function cmResultados(visitas, nombre, desde, hasta){
  const o={}; cmVisitasEnRango(visitas,nombre,desde,hasta,false).forEach(v=>{ const k=v.tipo==='rapida'?((v.comercial||{}).resultado||'seguimiento'):(v.tipo==='comercial'?'presentacion':'seguimiento'); o[k]=(o[k]||0)+1; });
  return o;
}
// Reprogramaciones: seguimientos que el propio comercial marcó como reprogramados.
function cmReprogramaciones(clientes, nombre, desde){
  let n=0; (clientes||[]).forEach(c=>(c.seguimientos||[]).forEach(s=>{ if(s.reprog && cmMismo(s.por,nombre) && s.fecha>=desde) n++; })); return n;
}

// Agenda de la semana del comercial (módulo Agenda, tabla bio_agenda).
function cmPlanSemana(agenda, nombre, hoyIso){ const s=cmSemana(hoyIso);
  return (agenda||[]).filter(a=>cmMismo(a.comercial,nombre) && a.fecha>=s.desde && a.fecha<=s.hasta)
    .sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha))); }
// Cuántos contactos faltan planificar para llegar al mínimo de la semana.
function cmPlanFalta(agenda, nombre, hoyIso, minimo){ return Math.max(0, (minimo||CM_MIN_DEFAULT) - cmPlanSemana(agenda,nombre,hoyIso).length); }

// ── DESEMPEÑO: agenda → contacto → cotización → venta ──
const CM_SIN_DIA = ' · sin día';          // marca en la nota de la agenda: "esta semana", sin día fijo
const CM_COT_PRES = ['cotizada','enviada'];
function cmEsSinDia(a){ return String((a&&a.nota)||'').indexOf(CM_SIN_DIA)>=0; }
// Todos los contactos del comercial en el rango, sin contar dos veces el mismo:
// las visitas (rápidas, técnicas, comerciales) + los seguimientos del CRM cargados a mano.
// La visita rápida también escribe un seguimiento, pero ese lleva visita_id y se saltea.
function cmContactos(visitas, clientes, nombre, desde, hasta){
  const out=[];
  (visitas||[]).forEach(v=>{ if(cmEsTecnica(v) || !cmDeComercial(v,nombre) || !(v.fecha>=desde && v.fecha<=hasta)) return;
    const com=v.comercial||{}; const medio=v.tipo==='rapida'?(com.medio||'Visita'):'Visita';
    out.push({ cliente_id:v.cliente_id||'', fecha:v.fecha, presencial:medio==='Visita', medio,
      resultado: v.tipo==='rapida'?(com.resultado||''):(v.tipo==='comercial'?'presentacion':'seguimiento'),
      cotiz:(v.tipo==='rapida'&&com.cotiz)?com.cotiz:null }); });
  (clientes||[]).forEach(c=>(c.seguimientos||[]).forEach(s=>{
    if(s.visita_id || s.reprog || !cmMismo(s.por,nombre) || !(s.fecha>=desde && s.fecha<=hasta)) return;
    const t=s.tipo||'Nota'; if(t==='Nota') return;
    out.push({ cliente_id:c.id, fecha:s.fecha, presencial:(t==='Visita'||t==='Reunión'), medio:t, resultado:'', cotiz:null }); }));
  return out;
}
// d = { agenda, visitas, clientes, ventas }. Rango por defecto: la semana que arranca en `desde`.
function cmDesempeno(d, nombre, desde, hasta){
  hasta = hasta || cmAddDias(desde,6);
  const cl=d.clientes||[]; const cli={}; cl.forEach(c=>cli[c.id]=c);
  const monto=v=>(typeof finGs==='function'?finGs(v,v.monto):Math.round(Number(v.monto)||0));
  const plan=(d.agenda||[]).filter(a=>cmMismo(a.comercial,nombre) && a.fecha>=desde && a.fecha<=hasta);
  const cont=cmContactos(d.visitas,cl,nombre,desde,hasta);
  const ventas=(d.ventas||[]).filter(v=>cmMismo(v.comercial,nombre) && v.fecha>=desde && v.fecha<=hasta);
  // Un renglón por cliente agendado: por id, o por nombre si se agendó como prospecto y después se creó.
  const resolver=a=>{ if(a.cliente_id) return a.cliente_id; const c=cl.find(x=>cmMismo(x.nombre,a.titulo)); return c?c.id:''; };
  const filas=[], vistos=new Set();
  plan.forEach(a=>{ const cid=resolver(a); const key=cid||('n:'+cmNorm(a.titulo)); if(vistos.has(key)) return; vistos.add(key);
    const cs=cid?cont.filter(x=>x.cliente_id===cid):[]; const cot=cs.filter(x=>x.cotiz).pop();
    const vts=cid?ventas.filter(v=>v.cliente_id===cid):[];
    filas.push({ agenda:a, cliente_id:cid, nombre:(cid&&cli[cid])?cli[cid].nombre:a.titulo,
      visitas:cs.filter(x=>x.presencial).length, remotos:cs.filter(x=>!x.presencial).length,
      cotiz:cot?cot.cotiz.estado:'', pedido:cs.some(x=>x.resultado==='pedido'), venta:vts.reduce((s,v)=>s+monto(v),0),
      contactado:cs.length>0 }); });
  const enPlan=new Set(filas.map(f=>f.cliente_id).filter(Boolean));
  const cliCont=new Set(cont.map(x=>x.cliente_id).filter(Boolean));
  const sol=cont.filter(x=>x.cotiz);
  const cliSol=new Set(sol.map(x=>x.cliente_id)), cliPres=new Set(sol.filter(x=>CM_COT_PRES.includes(x.cotiz.estado)).map(x=>x.cliente_id));
  const cliVen=new Set(ventas.map(v=>v.cliente_id).filter(Boolean));
  const fuera=[...cliCont].filter(id=>!enPlan.has(id));
  const pct=(a,b)=>b>0?a/b:null;
  const t={ agendados:filas.length, agendaContactados:filas.filter(f=>f.contactado).length,
    fuera:fuera.length, contactados:cliCont.size, visitas:cont.filter(x=>x.presencial).length, remotos:cont.filter(x=>!x.presencial).length,
    cotSol:cliSol.size, cotPres:cliPres.size, pedidos:new Set(cont.filter(x=>x.resultado==='pedido').map(x=>x.cliente_id)).size,
    ventasClientes:cliVen.size, ventasMonto:ventas.reduce((s,v)=>s+monto(v),0),
    ventasContactados:[...cliVen].filter(id=>cliCont.has(id)).length };
  t.pctAgenda=pct(t.agendaContactados,t.agendados); t.pctCotSol=pct(t.cotSol,t.contactados);
  t.pctCotPres=pct(t.cotPres,t.cotSol); t.pctVenta=pct(t.ventasContactados,t.contactados);
  const fueraFilas=fuera.map(id=>{ const cs=cont.filter(x=>x.cliente_id===id); const cot=cs.filter(x=>x.cotiz).pop(); const vts=ventas.filter(v=>v.cliente_id===id);
    return { cliente_id:id, nombre:cli[id]?cli[id].nombre:'—', visitas:cs.filter(x=>x.presencial).length, remotos:cs.filter(x=>!x.presencial).length, cotiz:cot?cot.cotiz.estado:'', pedido:cs.some(x=>x.resultado==='pedido'), venta:vts.reduce((s,v)=>s+monto(v),0) }; });
  return { desde, hasta, filas, fuera, fueraFilas, t };
}
// Agendados de la semana anterior sin contacto y sin cerrar (ni pasados ni con motivo).
function cmCierreFalta(d, nombre, hoyIso, exigirDesde){
  const prev=cmAddDias(cmSemana(hoyIso).desde,-7);
  if(exigirDesde && prev<cmSemana(exigirDesde).desde) return [];
  return cmDesempeno(d,nombre,prev).filas.filter(f=>!f.contactado && f.agenda.estado!=='pasada' && f.agenda.estado!=='no_contactado' && f.agenda.estado!=='hecha');
}

// ── estado / configuración compartida (bio_config id='comercial') ──
function getComCfg(){ try{ return JSON.parse(localStorage.getItem('bio:comcfg'))||{}; }catch{ return {}; } }
function setComCfg(d){ localStorage.setItem('bio:comcfg', JSON.stringify(d||{})); }
async function pullComCfg(){ if(typeof AUTH_ON==='undefined'||!AUTH_ON) return; try{ const rows=await sb.query('bio_config',{id:'comercial'}); if(rows&&rows[0]&&rows[0].data){ const d=(typeof rows[0].data==='string')?JSON.parse(rows[0].data):rows[0].data; if(d) setComCfg(d); } }catch(e){} }
async function pushComCfg(){ if(typeof AUTH_ON==='undefined'||!AUTH_ON) return; try{ await sb.upsert('bio_config',{id:'comercial',data:getComCfg()||{},ts:new Date().toISOString()},'id'); }catch(e){} }

function cmYo(){ return (typeof miNombre==='function') ? miNombre() : ''; }
// El bloqueo de pendientes es sólo para el rol comercial (técnico) con sesión.
function cmEsComercial(){ return typeof currentRol!=='undefined' && currentRol==='tecnico'; }
function cmMisPendientes(){ return cmPendientes(getClientes(), cmYo(), hoy()); }
function cmMiPlanFalta(){ const yo=cmYo(); return cmPlanFalta(getAgenda(), yo, hoy(), cmMinimo(getComCfg(),yo)); }
// Qué tiene que resolver antes de usar la app: primero los vencidos, después planificar la semana.
function cmExigirDesde(){ return getComCfg().exigir_desde || CM_EXIGIR_DESDE; }
function cmDatos(){ return { agenda:getAgenda(), visitas:getVisitas(), clientes:getClientes(), ventas:getVentas() }; }
function cmMiCierreFalta(){ return cmCierreFalta(cmDatos(), cmYo(), hoy(), cmExigirDesde()); }
// Orden: seguimientos vencidos → cerrar la semana anterior → planificar la semana.
function cmBloqueo(){ if(!cmEsComercial() || !cmYo()) return ''; if(hoy() < cmExigirDesde()) return '';
  if(cmMisPendientes().length) return 'pendientes'; if(cmMiCierreFalta().length) return 'cierre'; if(cmMiPlanFalta()>0) return 'plan'; return ''; }
function cmBloqueado(){ return !!cmBloqueo(); }
function cmIrBloqueo(){ const b=cmBloqueo(); if(b==='plan') openPlanSemana(); else if(b==='cierre') openCierre(); else openPendientes(); }

// ══════════════════════════════════════════════════════════
//  PANTALLAS (se inyectan al cargar)
// ══════════════════════════════════════════════════════════
function cmInyectar(){
  const home=gs('sHome'); if(!home || gs('sVisitaRapida')) return;
  const cont=home.parentNode;
  const mk=(id,html)=>{ const d=document.createElement('div'); d.className='screen'; d.id=id; d.innerHTML=html; cont.appendChild(d); };
  mk('sVisitaRapida','<div id="vrBody"></div>');
  mk('sPendientes','<div id="pdBody"></div>');
  mk('sPlanSemana','<div id="psBody"></div>');
  mk('sCierre','<div id="ciBody"></div>');
  mk('sComDet','<div id="cdBody"></div>');
  mk('sMiTablero','<div id="mtbBody"></div>');
  mk('sTabCom','<div id="tcBody"></div>');
  // Botón grande arriba del inicio + tiles nuevos en el grupo Comercial
  const strip=home.querySelector('.stat-strip');
  const top=document.createElement('div'); top.id='cmHomeTop';
  strip.parentNode.insertBefore(top, strip);
  const grp=gs('grpComercial');
  if(grp){
    grp.insertAdjacentHTML('afterbegin',
      '<div class="tile" id="tileMiTab" onclick="openMiTablero()" style="display:none"><div class="ico">📈</div><div class="tlab">Mi tablero</div><div class="tsub">mis visitas, ventas y meta</div></div>'
     +'<div class="tile" id="tileTabCom" onclick="openTabCom()" style="display:none"><div class="ico">📊</div><div class="tlab">Tablero comercial</div><div class="tsub" id="tileTabComSub">equipo, pendientes y pedidos</div></div>');
  }
  const ha=gs('histAcciones');
  if(ha){ const row=ha.querySelector('div[style*="display:flex"]'); if(row) row.insertAdjacentHTML('afterbegin','<button class="btn btn-primary" style="flex:1.3" onclick="openVisitaRapida()">⚡ Rápida</button>'); }
  const ft=gs('hFiltroTipo'); if(ft && !ft.querySelector('option[value="rapida"]')) ft.insertAdjacentHTML('beforeend','<option value="rapida">Rápidas</option>');
}

function cmHomeTop(){
  const el=gs('cmHomeTop'); if(!el) return;
  const puede = typeof puedeVer==='function' && puedeVer('visita') && canEdit();
  if(!puede){ el.innerHTML=''; return; }
  const yo=cmYo(); const pend=yo?cmMisPendientes().length:0;
  const sem=yo?cmVisitasSemana(getVisitas(),yo,hoy()):0, min=cmMinimo(getComCfg(),yo);
  const col=sem>=min?'var(--green)':(sem>=Math.ceil(min*0.6)?'#b54708':'var(--red)');
  const aviso=(cmEsComercial() && hoy()<cmExigirDesde())?`<div class="card" style="border-left:4px solid #b54708;margin-bottom:8px"><div class="card-b" style="font-size:12px">📢 Desde el <b>${fmtFecha(cmExigirDesde())}</b> la app va a pedir, antes de usar el resto: tener al día los seguimientos vencidos y cargada la agenda de la semana (mínimo ${min} clientes). <span style="color:var(--green);cursor:pointer;font-weight:600" onclick="openPlanSemana()">Planificar ahora ›</span></div></div>`:'';
  el.innerHTML=`<button class="btn btn-primary btn-block" style="font-size:16px;padding:14px;margin-bottom:8px" onclick="openVisitaRapida()">⚡ Registrar visita o contacto</button>
    ${aviso}
    ${(cmEsComercial()&&yo)?`<div style="display:flex;gap:8px;margin-bottom:12px">
      <div class="findet" style="flex:1;padding:8px 10px;cursor:pointer" onclick="openMiTablero()"><div style="font-size:10px;color:var(--gray-500);font-weight:700">VISITAS HECHAS</div><div style="font-size:18px;font-weight:800;color:${col}">${sem} <span style="font-size:12px;color:var(--gray-400);font-weight:600">de ${min}</span></div></div>
      <div class="findet" style="flex:1;padding:8px 10px;cursor:pointer" onclick="openPlanSemana()"><div style="font-size:10px;color:var(--gray-500);font-weight:700">AGENDA SEMANA</div><div style="font-size:18px;font-weight:800;color:${cmPlanSemana(getAgenda(),yo,hoy()).length>=min?'var(--green)':'var(--red)'}">${cmPlanSemana(getAgenda(),yo,hoy()).length} <span style="font-size:12px;color:var(--gray-400);font-weight:600">de ${min}</span></div></div>
      <div class="findet" style="flex:1;padding:8px 10px;cursor:pointer" onclick="openPendientes()"><div style="font-size:10px;color:var(--gray-500);font-weight:700">VENCIDOS</div><div style="font-size:18px;font-weight:800;color:${pend?'var(--red)':'var(--green)'}">${pend}</div></div>
    </div>`:''}`;
}

// ══════════════════════════════════════════════════════════
//  VISITA RÁPIDA
// ══════════════════════════════════════════════════════════
let _vr={};   // estado del formulario
function openVisitaRapida(clienteId){
  if(!(puedeVer('visita')&&canEdit())){ showToast('Sin permiso'); return; }
  _vr={ cliente_id:clienteId||'', fecha:'', medio:'Visita', resultado:'', prox:'', fechaProx:'', items:[{producto:'',kg:''}], gps:null };
  showScreen('sVisitaRapida','Registrar visita','En 20 segundos',true);
  cmVrRender();
  cmVrGps();
}
function cmVrClientesOpts(q){
  const yo=cmYo(); const vis=getVisitas(); const ql=cmNorm(q);
  const ult={}; vis.forEach(v=>{ if(v.cliente_id && cmMismo(v.tecnico,yo) && (!ult[v.cliente_id]||v.fecha>ult[v.cliente_id])) ult[v.cliente_id]=v.fecha; });
  let cl=getClientes().slice();
  if(ql) cl=cl.filter(c=>cmNorm(c.nombre).includes(ql));
  // primero los míos visitados hace poco, después los asignados a mí, después el resto
  cl.sort((a,b)=>{ const ra=(ult[a.id]?2:0)+(cmMismo(a.comercial,yo)?1:0), rb=(ult[b.id]?2:0)+(cmMismo(b.comercial,yo)?1:0);
    if(ra!==rb) return rb-ra; if(ult[a.id]&&ult[b.id]) return ult[b.id].localeCompare(ult[a.id]); return String(a.nombre||'').localeCompare(String(b.nombre||'')); });
  return cl.slice(0,60);
}
function cmChips(grupo, opciones, sel, fn){
  return `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px">${opciones.map(o=>{ const k=Array.isArray(o)?o[0]:o, l=Array.isArray(o)?o[1]:o; const on=sel===k;
    return `<button type="button" onclick="${fn}('${k}')" style="border:1.5px solid ${on?'var(--green)':'var(--gray-200)'};background:${on?'var(--green)':'#fff'};color:${on?'#fff':'var(--gray-700)'};border-radius:16px;padding:7px 12px;font-size:13px;font-weight:600;font-family:inherit;cursor:pointer">${esc(l)}</button>`; }).join('')}</div>`;
}
function cmVrRender(){
  const c=_vr.cliente_id?clienteById(_vr.cliente_id):null;
  const pc=_vr.resultado==='pide_cotiz', pe=_vr.resultado==='pedido';
  const sinProxOk=CM_SIN_PROX_OK.includes(_vr.resultado);
  const proxOpts=CM_PROX.filter(p=>p[0]!=='ninguno'||sinProxOk);
  if(_vr.prox==='ninguno' && !sinProxOk) _vr.prox='';
  gs('vrBody').innerHTML=`
  <div class="card"><div class="card-b">
    <label class="fl">Cliente</label>
    ${c?`<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1.5px solid var(--green);border-radius:10px;margin-bottom:6px"><b>${esc(c.nombre)}</b><span style="color:var(--green);cursor:pointer;font-weight:600;font-size:13px" onclick="_vr.cliente_id='';cmVrRender()">cambiar</span></div>`
      :`<input type="search" id="vrBuscar" placeholder="🔎 Buscar cliente… (o escribí un prospecto nuevo)" autocomplete="off" oninput="cmVrFiltrar()" value="${esc(_vr.q||'')}">
        <div id="vrLista" style="max-height:210px;overflow:auto;margin-top:4px"></div>`}
    <label class="fl">¿Cuándo fue?</label>
    ${cmChips('cuando',[[hoy(),'Hoy'],[cmAddDias(hoy(),-1),'Ayer'],['otra','Otro día']],(_vr.fechaOtra?'otra':(!_vr.fecha?hoy():([hoy(),cmAddDias(hoy(),-1)].includes(_vr.fecha)?_vr.fecha:'otra'))),'cmVrFecha')}
    ${(_vr.fecha && ![hoy(),cmAddDias(hoy(),-1)].includes(_vr.fecha)) || _vr.fechaOtra?`<input type="date" id="vrFecha" value="${_vr.fecha&&_vr.fecha!==hoy()?_vr.fecha:''}" min="${cmAddDias(hoy(),-14)}" max="${hoy()}" onchange="_vr.fecha=this.value" style="margin:-4px 0 10px">`:''}
    ${c?cmVrAvisoAgenda(c):''}
    <label class="fl">¿Cómo fue el contacto?</label>
    ${cmChips('medio',CM_MEDIOS,_vr.medio,'cmVrMedio')}
    <label class="fl">¿Qué pasó?</label>
    ${cmChips('res',CM_RESULTADOS,_vr.resultado,'cmVrRes')}
    ${pc?`<div style="background:#f0f7ff;border-radius:10px;padding:9px 10px;margin-bottom:10px">
        <div style="font-size:12px;font-weight:700;color:#1e3f63;margin-bottom:4px">📨 Pedido de cotización a gerencia</div>
        <div style="font-size:11px;color:var(--gray-500);margin-bottom:6px">Gerencia arma el precio (flete, margen, forma de pago). Acá sólo qué y cuánto.</div>
        <datalist id="vrProdList">${(typeof precioList==='function'?precioList():[]).map(p=>`<option value="${esc(p.n)}">`).join('')}</datalist>
        ${_vr.items.map((it,i)=>`<div style="display:flex;gap:6px;margin-bottom:5px"><input list="vrProdList" placeholder="Producto" value="${esc(it.producto)}" oninput="_vr.items[${i}].producto=this.value" style="flex:1;min-width:0"><input type="number" inputmode="numeric" placeholder="kg aprox" value="${esc(it.kg)}" oninput="_vr.items[${i}].kg=this.value" style="width:92px"></div>`).join('')}
        <span style="color:var(--green);cursor:pointer;font-size:12px;font-weight:600" onclick="_vr.items.push({producto:'',kg:''});cmVrRender()">＋ otro producto</span>
        <label class="fl" style="margin-top:6px">Condición que pide el cliente <span style="color:var(--gray-400);font-weight:400">(opcional)</span></label>
        <input id="vrCond" placeholder="ej: a 60 días, entrega en estancia…" value="${esc(_vr.cond||'')}" oninput="_vr.cond=this.value" autocomplete="off">
      </div>`:''}
    ${pe?`<div style="background:#f0fdf4;border-radius:10px;padding:9px 10px;margin-bottom:10px">
        <div style="font-size:12px;font-weight:700;color:var(--green);margin-bottom:4px">✅ Pedido confirmado</div>
        <label class="fl">Monto aproximado con IVA <span style="color:var(--gray-400);font-weight:400">(opcional)</span></label>
        <input type="number" inputmode="numeric" id="vrMonto" placeholder="₲" value="${esc(_vr.monto||'')}" oninput="_vr.monto=this.value">
        <div style="font-size:11px;color:var(--gray-500)">Administración lo factura; esto queda como aviso en el tablero de gerencia.</div>
      </div>`:''}
    <label class="fl">Nota <span style="color:var(--gray-400);font-weight:400">(podés dictarla con el micrófono del teclado)</span></label>
    <textarea id="vrNota" placeholder="Qué se habló, qué necesita…" oninput="_vr.nota=this.value">${esc(_vr.nota||'')}</textarea>
    <label class="fl">Próximo paso</label>
    ${cmChips('prox',proxOpts,_vr.prox,'cmVrProx')}
    ${(_vr.prox && _vr.prox!=='ninguno')?`<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:-4px 0 10px">
        ${[7,15,30].map(d=>`<button type="button" onclick="cmVrDias(${d})" style="border:1.5px solid var(--gray-200);background:#fff;border-radius:14px;padding:6px 10px;font-size:12px;font-weight:600;font-family:inherit;cursor:pointer">+${d} días</button>`).join('')}
        <input type="date" id="vrFechaProx" value="${_vr.fechaProx||''}" onchange="_vr.fechaProx=this.value" style="flex:1;min-width:130px">
      </div>`:''}
    <div style="border:1.5px dashed var(--gray-200);border-radius:10px;padding:9px 10px;margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer" onclick="cmVrKeep();_vr.infOpen=!_vr.infOpen;cmVrRender()"><span style="font-size:13px;font-weight:700;color:#1e3f63">📄 Informe para el cliente <span style="font-weight:400;color:var(--gray-400);font-size:11px">(opcional, 1 página)</span></span><span style="color:var(--gray-400)">${_vr.infOpen?'▲':'▼'}</span></div>
      ${_vr.infOpen?`<div style="font-size:11px;color:var(--gray-500);margin:4px 0 6px">Esto SÍ lo lee el cliente. La nota de arriba es interna y no va en el informe.</div>
        <label class="fl">Qué vimos en la visita</label><textarea id="vrInfVimos" placeholder="ej: el lote de recría está en buen estado; el consumo de sal está por debajo de lo recomendado…" oninput="_vr.infVimos=this.value">${esc(_vr.infVimos||'')}</textarea>
        <label class="fl">Nuestra recomendación</label><textarea id="vrInfReco" placeholder="ej: aumentar el consumo a 80 g/animal/día; revisar comederos…" oninput="_vr.infReco=this.value">${esc(_vr.infReco||'')}</textarea>`:''}
    </div>
    <div id="vrGps" style="font-size:11px;color:var(--gray-400);margin-bottom:8px">${cmVrGpsTxt()}</div>
    <button class="btn btn-primary btn-block" style="font-size:16px;padding:13px" onclick="cmVrGuardar(false)">✓ Guardar</button>
    <button class="btn btn-block" style="margin-top:8px;background:#1e3f63;color:#fff;border-color:#1e3f63" onclick="cmVrGuardar(true)">📄 Guardar y generar informe para el cliente</button>
  </div></div>
  <div style="font-size:11px;color:var(--gray-400);text-align:center;margin:-2px 0 12px">Las visitas técnicas con lotes y KPIs se cargan en 🔬 Salidas de campo (inicio).</div>`;
  if(!c) cmVrFiltrar();
}
function cmVrFiltrar(){
  const inp=gs('vrBuscar'); const q=inp?inp.value:''; _vr.q=q; const box=gs('vrLista'); if(!box) return;
  const ops=cmVrClientesOpts(q);
  box.innerHTML = (q.trim()?cmNuevoOpcionHtml(q,'vr'):'')
    + ops.map(c=>`<div class="li" style="padding:8px 10px" onclick="_vr.cliente_id='${c.id}';_vr.prospecto='';cmVrRender()"><div class="li-t" style="font-size:13px">${esc(c.nombre)}</div>${c.comercial?`<div class="li-s">${esc(c.comercial)}</div>`:''}</div>`).join('')
    + (_vr.prospecto?`<div style="font-size:12px;color:var(--green);padding:6px 2px">Se va a crear el prospecto <b>${esc(_vr.prospecto)}</b> asignado a vos.</div>`:'');
}
function cmVrProspectoMsg(){ cmVrFiltrar(); }
function cmVrFecha(k){ cmVrKeep(); if(k==='otra'){ _vr.fechaOtra=true; if([hoy(),cmAddDias(hoy(),-1)].includes(_vr.fecha)) _vr.fecha=''; } else { _vr.fechaOtra=false; _vr.fecha=k; } cmVrRender(); }
// Aviso: un contacto no agendado se registra igual y cuenta, como "fuera de agenda".
function cmVrAvisoAgenda(c){
  const yo=cmYo(); const f=_vr.fecha||hoy(); const s=cmSemana(f);
  const ag=getAgenda().some(a=>cmMismo(a.comercial,yo) && a.fecha>=s.desde && a.fecha<=s.hasta && (a.cliente_id===c.id || (!a.cliente_id && cmMismo(a.titulo,c.nombre))));
  return ag?`<div style="font-size:11.5px;color:var(--green);margin:-4px 0 8px">📅 Estaba en tu agenda de esa semana: queda marcado como hecho.</div>`
           :`<div style="font-size:11.5px;color:var(--gray-500);margin:-4px 0 8px">No estaba en tu agenda: se registra igual y cuenta como <b>contacto fuera de agenda</b>.</div>`;
}
function cmVrMedio(k){ _vr.medio=k; cmVrKeep(); cmVrRender(); }
function cmVrRes(k){ _vr.resultado=k; if(!_vr.prox){ _vr.prox = k==='pide_cotiz'?'llamar':(k==='sin_interes'?'ninguno':'visitar'); if(_vr.prox!=='ninguno') _vr.fechaProx=cmAddDias(hoy(), k==='pide_cotiz'?7:15); } cmVrKeep(); cmVrRender(); }
function cmVrProx(k){ _vr.prox=k; if(k==='ninguno') _vr.fechaProx=''; else if(!_vr.fechaProx) _vr.fechaProx=cmAddDias(hoy(),15); cmVrKeep(); cmVrRender(); }
function cmVrDias(d){ _vr.fechaProx=cmAddDias(hoy(),d); const f=gs('vrFechaProx'); if(f) f.value=_vr.fechaProx; }
function cmVrKeep(){ const n=gs('vrNota'); if(n) _vr.nota=n.value; const vf=gs('vrFecha'); if(vf&&vf.value) _vr.fecha=vf.value; const iv=gs('vrInfVimos'); if(iv) _vr.infVimos=iv.value; const ir=gs('vrInfReco'); if(ir) _vr.infReco=ir.value; const b=gs('vrBuscar'); if(b) _vr.q=b.value; }
function cmVrGpsTxt(){ const g=_vr.gps; if(g==null) return '📍 Buscando ubicación…'; if(g===false) return '📍 Sin ubicación (no es obligatoria)'; return '📍 Ubicación registrada (±'+Math.round(g.acc||0)+' m)'; }
function cmVrGps(){
  if(!navigator.geolocation){ _vr.gps=false; return; }
  try{ navigator.geolocation.getCurrentPosition(p=>{ _vr.gps={ lat:+p.coords.latitude.toFixed(6), lng:+p.coords.longitude.toFixed(6), acc:p.coords.accuracy }; const el=gs('vrGps'); if(el) el.textContent=cmVrGpsTxt(); },
    ()=>{ _vr.gps=false; const el=gs('vrGps'); if(el) el.textContent=cmVrGpsTxt(); }, { timeout:9000, maximumAge:300000, enableHighAccuracy:false }); }catch(e){ _vr.gps=false; }
}
function cmVrGuardar(imprimir){
  cmVrKeep(); const iv=gs('vrInfVimos'), ir=gs('vrInfReco'); if(iv) _vr.infVimos=iv.value; if(ir) _vr.infReco=ir.value;
  if(imprimir && !String(_vr.infVimos||'').trim() && !String(_vr.infReco||'').trim()){ _vr.infOpen=true; cmVrRender(); showToast('Completá qué vieron y/o la recomendación para el cliente'); return; }
  const yo=cmYo(); if(!yo){ showToast('No se reconoce tu nombre de usuario'); return; }
  if(!_vr.cliente_id && !_vr.prospecto){ showToast('Elegí el cliente (o tocá "Prospecto nuevo")'); return; }
  if(!_vr.resultado){ showToast('Marcá qué pasó'); return; }
  if(!_vr.prox){ showToast('Elegí el próximo paso'); return; }
  if(_vr.prox!=='ninguno' && !_vr.fechaProx){ showToast('Poné la fecha del próximo paso'); return; }
  if(_vr.prox!=='ninguno' && _vr.fechaProx<hoy()){ showToast('La fecha del próximo paso no puede ser pasada'); return; }
  let items=[];
  if(_vr.resultado==='pide_cotiz'){ items=_vr.items.filter(x=>String(x.producto||'').trim()).map(x=>({producto:String(x.producto).trim(), kg:Number(x.kg)||null}));
    if(!items.length){ showToast('Indicá al menos un producto para cotizar'); return; } }
  if(_vr.fechaOtra && !_vr.fecha){ showToast('Elegí la fecha del contacto'); return; }
  const ahora=new Date().toISOString(); const f=_vr.fecha||hoy();
  if(f>hoy()){ showToast('La fecha del contacto no puede ser futura'); return; }
  if(f<cmAddDias(hoy(),-14)){ showToast('Sólo se pueden cargar contactos de las últimas 2 semanas'); return; }
  // prospecto nuevo → se crea el cliente, asignado al comercial
  let cl=getClientes(); let c=_vr.cliente_id?cl.find(x=>x.id===_vr.cliente_id):null;
  if(!c){ c={ id:'CL-'+Date.now(), nombre:_vr.prospecto, codigo:'', ruc:'', direccion:'', contacto:'', tel:'', email:'', ubicacion:'', obs:'', estado:'Prospecto', prioridad:'', comercial:yo, prox_fecha:'', prox_nota:'', seguimientos:[], ts:ahora, pending:true }; cl.push(c); }
  const com={ medio:_vr.medio, resultado:_vr.resultado, nota:(_vr.nota||'').trim(), prox_tipo:_vr.prox };
  if(items.length) com.cotiz={ items, cond:(_vr.cond||'').trim(), estado:'pendiente', pedida:ahora };
  if(_vr.resultado==='pedido') com.pedido={ monto:Number(_vr.monto)||null };
  if(_vr.gps) com.gps=_vr.gps;
  if(String(_vr.infVimos||'').trim()||String(_vr.infReco||'').trim()) com.informe={ vimos:String(_vr.infVimos||'').trim(), reco:String(_vr.infReco||'').trim() };
  const v={ id:'VR-'+Date.now(), tipo:'rapida', cliente_id:c.id, estancia_id:'', fecha:f, tecnico:yo, evaluaciones:[], comercial:com, diagnostico:'', recomendacion:'', proxima:(_vr.prox!=='ninguno'?_vr.fechaProx:''), ts:ahora, pending:true };
  // CRM: el seguimiento queda en la ficha y el próximo contacto se reemplaza
  c.seguimientos=c.seguimientos||[];
  c.seguimientos.unshift({ id:'SG-'+Date.now(), fecha:f, tipo:_vr.medio, nota:cmResLbl(_vr.resultado)+(com.nota?': '+com.nota:''), por:yo, visita_id:v.id });
  c.prox_fecha = _vr.prox!=='ninguno' ? _vr.fechaProx : '';
  c.prox_nota  = _vr.prox!=='ninguno' ? cmProxLbl(_vr.prox) : '';
  if(!String(c.comercial||'').trim()) c.comercial=yo;
  if(_vr.resultado==='pedido' && (c.estado==='Prospecto'||c.estado==='Contactado'||c.estado==='Negociación'||!c.estado)) c.estado='Activo';
  c.ts=ahora; c.pending=true;
  saveClientes(cl); cloudPush('clientes',c);
  const vs=getVisitas(); vs.unshift(v); saveVisitas(vs); cloudPush('visitas',v);
  // Si estaba en la agenda de la semana, queda hecha.
  const ag=getAgenda(); const sm=cmSemana(f);
  const pl=ag.find(a=>(a.cliente_id===c.id || (!a.cliente_id && cmMismo(a.titulo,c.nombre))) && a.estado!=='hecha' && cmMismo(a.comercial,yo) && a.fecha>=sm.desde && a.fecha<=sm.hasta);
  if(pl){ pl.estado='hecha'; pl.ts=ahora; pl.pending=true; saveAgenda(ag); cloudPush('agenda',pl); }
  showToast(items.length?'✓ Guardada · pedido de cotización enviado a gerencia':'✓ Visita guardada');
  _vr={};
  if(imprimir) cmInformePDF(v.id);
  if(cmBloqueado()) cmIrBloqueo(); else goHome();
}

// ── detalle e ítem de lista para el historial ──
function cmVisitaLi(v){
  const c=clienteById(v.cliente_id); const com=v.comercial||{};
  const est=com.cotiz?` · cotización <b>${esc(com.cotiz.estado)}</b>`:'';
  return `<div class="li" onclick="verVisita('${v.id}')">
    <div style="min-width:0"><div class="li-t">${esc(c?c.nombre:'—')} <span class="chip" style="background:#fef3c7;color:#92400e">${esc(com.medio||'Visita')}</span> <span class="chip" style="background:#f1f5f9;color:#334155">${esc(cmResLbl(com.resultado))}</span></div>
    <div class="li-s">${fmtFecha(v.fecha)}${v.tecnico?' · '+esc(v.tecnico):''}${est}${com.nota?' · '+esc(String(com.nota).slice(0,60)):''}</div></div>
    <div class="li-chev">›</div></div>`;
}
function cmVerVisita(v){
  const c=clienteById(v.cliente_id); const com=v.comercial||{};
  const cot=com.cotiz?`<div class="sect-t">Pedido de cotización · ${esc(com.cotiz.estado)}</div><ul style="font-size:12px;margin:2px 0 0;padding-left:18px">${(com.cotiz.items||[]).map(i=>`<li>${esc(i.producto)}${i.kg?' — '+Number(i.kg).toLocaleString('es-PY')+' kg':''}</li>`).join('')}</ul>${com.cotiz.cond?`<div style="font-size:12px;color:var(--gray-600)">Condición: ${esc(com.cotiz.cond)}</div>`:''}${com.cotiz.ref?`<div style="font-size:12px;color:var(--gray-600)">Ref.: ${esc(com.cotiz.ref)}</div>`:''}`:'';
  gs('modalBox').innerHTML=`<h3>${esc(c?c.nombre:'—')}</h3>
    <div style="font-size:12px;color:var(--gray-600)">${fmtFecha(v.fecha)} · ${esc(com.medio||'Visita')}${v.tecnico?' · '+esc(v.tecnico):''}</div>
    <div style="margin-top:8px"><span class="chip" style="background:#f1f5f9;color:#334155">${esc(cmResLbl(com.resultado))}</span></div>
    ${com.nota?`<div style="font-size:13px;margin-top:8px;white-space:pre-wrap">${esc(com.nota)}</div>`:''}
    ${com.pedido&&com.pedido.monto?`<div style="font-size:12px;margin-top:6px">Monto aprox.: <b>${finGsFmt(com.pedido.monto)}</b></div>`:''}
    ${cot}
    <div style="font-size:12px;margin-top:8px">Próximo paso: <b>${esc(cmProxLbl(com.prox_tipo))}</b>${v.proxima?' · '+fmtFecha(v.proxima):''}</div>
    ${com.informe?`<div class="sect-t">Informe para el cliente</div>${com.informe.vimos?'<div style="font-size:12px;white-space:pre-wrap"><b>Qué vimos:</b> '+esc(com.informe.vimos)+'</div>':''}${com.informe.reco?'<div style="font-size:12px;white-space:pre-wrap;margin-top:3px"><b>Recomendación:</b> '+esc(com.informe.reco)+'</div>':''}`:''}
    <button class="btn btn-block" style="margin-top:12px;background:#1e3f63;color:#fff;border-color:#1e3f63" onclick="cmInformePDF('${v.id}')">📄 Informe para el cliente (PDF)</button>
    ${com.gps?`<div style="font-size:11px;margin-top:4px"><a href="https://maps.google.com/?q=${com.gps.lat},${com.gps.lng}" target="_blank" rel="noopener">📍 Ver ubicación</a></div>`:''}
    ${canEdit()&&(esGerente()||cmMismo(v.tecnico,cmYo()))?`<button class="btn btn-sec btn-block" style="margin-top:12px;color:var(--red)" onclick="borrarVisita('${v.id}')">Borrar</button>`:''}
    <button class="btn btn-ghost btn-block" style="margin-top:8px" onclick="cerrarModal()">Cerrar</button>`;
  gs('modal').classList.add('show');
}

// ══════════════════════════════════════════════════════════
//  PENDIENTES PRIMERO
// ══════════════════════════════════════════════════════════
function openPendientes(){ showScreen('sPendientes','Seguimientos vencidos','Resolvelos para seguir',!cmBloqueado()); cmRenderPendientes(); }
function cmRenderPendientes(){
  const yo=cmYo(); const lst=cmPendientes(getClientes(), yo, hoy()); const bl=cmBloqueo()==='pendientes';
  gs('pdBody').innerHTML = `
    ${bl?`<div class="card" style="border-left:4px solid var(--red)"><div class="card-b" style="font-size:13px">Tenés <b>${lst.length}</b> seguimiento${lst.length!==1?'s':''} vencido${lst.length!==1?'s':''}. Para usar el resto de la app, registrá qué pasó o reprogramalo con un motivo.</div></div>`
       :`<div class="card"><div class="card-b" style="font-size:13px;color:var(--green)">✔ No tenés seguimientos vencidos.</div></div>`}
    <div class="card"><div>${lst.map(c=>{ const dias=cmDiffDias(c.prox_fecha,hoy());
      return `<div style="padding:10px 12px;border-top:1px solid var(--gray-100)">
        <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:14px">${esc(c.nombre)}</b><span style="font-size:11px;color:var(--red);white-space:nowrap">${dias===0?'hoy':'hace '+dias+' día'+(dias!==1?'s':'')}</span></div>
        <div style="font-size:12px;color:var(--gray-600);margin:2px 0 8px">${esc(c.prox_nota||'Contactar')}${c.estado?' · '+esc(c.estado):''}</div>
        <div style="display:flex;gap:8px"><button class="btn btn-primary" style="flex:1;padding:9px" onclick="openVisitaRapida('${c.id}')">✓ Registrar contacto</button><button class="btn btn-sec" style="flex:1;padding:9px" onclick="cmReprogModal('${c.id}')">⏰ Reprogramar</button></div>
      </div>`; }).join('')}</div></div>
    ${bl?'':'<button class="btn btn-ghost btn-block" onclick="goHome()">Volver al inicio</button>'}`;
}
function cmReprogModal(id){
  const c=clienteById(id); if(!c) return;
  gs('modalBox').innerHTML=`<h3>Reprogramar · ${esc(c.nombre)}</h3>
    <label class="fl">Nueva fecha</label><input type="date" id="rpFecha" value="${cmAddDias(hoy(),7)}">
    <label class="fl">Motivo (obligatorio)</label><input id="rpMotivo" placeholder="ej: el cliente pidió llamar la semana que viene" autocomplete="off">
    <div style="font-size:11px;color:var(--gray-500);margin-top:4px">Las reprogramaciones quedan registradas y las ve gerencia.</div>
    <div class="row2" style="margin-top:12px"><button class="btn btn-sec" onclick="cerrarModal()">Cancelar</button><button class="btn btn-primary" onclick="cmReprogGuardar('${id}')">Guardar</button></div>`;
  gs('modal').classList.add('show');
}
function cmReprogGuardar(id){
  const f=gs('rpFecha').value, m=(gs('rpMotivo').value||'').trim();
  if(!f || f<=hoy()){ showToast('La nueva fecha tiene que ser posterior a hoy'); return; }
  if(m.length<5){ showToast('Escribí el motivo'); return; }
  const cl=getClientes(); const c=cl.find(x=>x.id===id); if(!c) return;
  c.seguimientos=c.seguimientos||[];
  c.seguimientos.unshift({ id:'SG-'+Date.now(), fecha:hoy(), tipo:'Nota', nota:'Reprogramado al '+fmtFecha(f)+': '+m, por:cmYo(), reprog:true });
  c.prox_fecha=f; c.ts=new Date().toISOString(); c.pending=true;
  saveClientes(cl); cloudPush('clientes',c); cerrarModal(); showToast('✓ Reprogramado');
  if(cmBloqueo()==='pendientes') cmRenderPendientes(); else if(cmBloqueado()) cmIrBloqueo(); else goHome();
}

// ══════════════════════════════════════════════════════════
//  AGENDA SEMANAL OBLIGATORIA
//  Alcanza con el nombre del cliente (o prospecto) y el día. Se guarda en la
//  misma tabla que el módulo Agenda, así gerencia lo ve también ahí.
// ══════════════════════════════════════════════════════════
let _ps={ dia:'', medio:'Visita', q:'' };
function openPlanSemana(){ _ps={ dia:'', medio:'Visita', q:'' }; showScreen('sPlanSemana','Mi semana','Planificá a quién vas a ver',!cmBloqueado()); cmRenderPlan(); }
function cmDiasSemana(){ const s=cmSemana(hoy()); const n=['Lun','Mar','Mié','Jue','Vie','Sáb']; return [['sem','Sin día']].concat(n.map((x,i)=>[cmAddDias(s.desde,i),x])); }
function cmDiaLbl(a){ if(cmEsSinDia(a)) return 'Sin día'; const n=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb']; const d=new Date(a.fecha+'T00:00:00'); return n[d.getDay()]+' '+fmtFecha(a.fecha).slice(0,5); }
// ── Agenda: lo que viene arrastrado de semanas anteriores se ve aparte ──
// Al pasar un pendiente a esta semana la entrada nueva guarda en la nota la
// semana en que se agendó por primera vez (" · ↩AAAA-MM-DD"). Para los que se
// pasaron antes de esta marca, se deduce de la entrada "pasada" de la semana previa.
const CM_ARR=' · ↩';
const CM_ARR_DESDE='2026-11-24T16:29';   // desde acá cada pase guarda la marca: la deducción es sólo para lo anterior
function cmNotaLimpia(a){ return String((a&&a.nota)||'Visita').replace(CM_SIN_DIA,'').replace(/ · ↩\d{4}-\d{2}-\d{2}/,'').trim()||'Visita'; }
function cmOrigen(a, ag, prof){ if(!a) return null; const m=/↩(\d{4}-\d{2}-\d{2})/.exec(String(a.nota||'')); if(m) return m[1]; if((prof||0)>8 || !a.fecha || String(a.ts||'')>=CM_ARR_DESDE) return null;
  const lun=cmSemana(a.fecha).desde, ini=cmAddDias(lun,-7);
  const p=(ag||getAgenda()).find(x=>x!==a && x.estado==='pasada' && cmMismo(x.comercial,a.comercial) && x.fecha>=ini && x.fecha<lun && (a.cliente_id? x.cliente_id===a.cliente_id : cmMismo(x.titulo,a.titulo)));
  return p ? (cmOrigen(p,ag,(prof||0)+1)||cmSemana(p.fecha).desde) : null; }
function cmSemanasDesde(desde, hoyIso){ return Math.max(1, Math.round(cmDiffDias(desde, cmSemana(hoyIso).desde)/7)); }
// "Mar 25/11 · 09:30 · Estancia La Paz · Visita"
function cmCuandoDonde(a){ return [cmDiaLbl(a), a.hora||'', a.lugar||'', cmNotaLimpia(a)].filter(Boolean).join(' · '); }
// Lista de la agenda en dos bloques. ok(a) dice si ya se hizo; onTap abre la edición.
function cmAgendaBloquesHtml(plan, ok, editable){
  const ag=getAgenda(), h=hoy();
  const arr=[], sem=[]; plan.forEach(a=>{ const o=cmOrigen(a,ag); (o && o<cmSemana(a.fecha).desde ? arr : sem).push({a,o}); });
  sem.sort((x,y)=>(cmEsSinDia(x.a)?1:0)-(cmEsSinDia(y.a)?1:0) || String(x.a.fecha).localeCompare(String(y.a.fecha)) || String(x.a.hora||'99').localeCompare(String(y.a.hora||'99')));
  arr.sort((x,y)=>String(x.o).localeCompare(String(y.o)));
  const item=({a,o})=>{ const hecho=ok(a);
    return `<div class="li" style="${editable&&!hecho?'':'cursor:default'};${o?'background:#fffaeb;':''}" ${editable&&!hecho?`onclick="cmAgEditar('${a.id}')"`:''}><div style="min-width:0">
      <div class="li-t" style="font-size:13px">${hecho?'✅ ':''}${esc(a.titulo)}</div>
      <div class="li-s">${esc(cmCuandoDonde(a))}</div>
      ${o?`<div style="font-size:11px;color:#b54708;font-weight:700">↩ pendiente desde la semana del ${fmtFecha(o)} · ${cmSemanasDesde(o,h)} semana${cmSemanasDesde(o,h)>1?'s':''} arrastrado</div>`:''}
      ${editable&&!hecho&&(!a.hora||!a.lugar||cmEsSinDia(a))?'<div style="font-size:10.5px;color:var(--gray-400)">Tocá para poner día, hora y lugar</div>':''}
    </div>${editable&&!hecho?`<span style="color:var(--red);cursor:pointer;font-size:16px;padding:0 4px" onclick="event.stopPropagation();cmPsQuitar('${a.id}')">✕</span>`:''}</div>`; };
  return (arr.length?`<div style="padding:8px 12px 4px;font-size:11px;font-weight:800;color:#b54708;text-transform:uppercase">↩ Pendientes de semanas anteriores · ${arr.length}</div>${arr.map(item).join('')}`:'')
    + `<div style="padding:8px 12px 4px;font-size:11px;font-weight:800;color:var(--green-d);text-transform:uppercase">📅 Esta semana · ${sem.length}</div>`
    + (sem.map(item).join('')||'<div style="padding:6px 12px 10px;font-size:12px;color:var(--gray-400)">Todavía no cargaste nada nuevo para esta semana.</div>');
}
function cmAgEditar(id){ const a=getAgenda().find(x=>x.id===id); if(!a) return; const dias=cmDiasSemana(); const sinDia=cmEsSinDia(a);
  const c=a.cliente_id?clienteById(a.cliente_id):null; const sug=(c&&(c.ubicacion||''))||'';
  gs('modalBox').innerHTML=`<h3>${esc(a.titulo)}</h3>
    <label class="fl">Día</label><select id="agDia">${dias.map(([v,l])=>`<option value="${v}" ${(sinDia&&v==='sem')||(!sinDia&&v===a.fecha)?'selected':''}>${l}${v!=='sem'?' '+fmtFecha(v).slice(0,5):''}</option>`).join('')}</select>
    <div class="row2"><div><label class="fl">Hora</label><input type="time" id="agHora" value="${esc(a.hora||'')}"></div><div><label class="fl">Tipo</label><select id="agMedio">${['Visita','Llamada'].map(m=>`<option ${cmNotaLimpia(a).startsWith(m)?'selected':''}>${m}</option>`).join('')}</select></div></div>
    <label class="fl">Dónde</label><input id="agLugar" value="${esc(a.lugar||sug)}" placeholder="Estancia, ciudad, oficina…">
    <div class="row2" style="margin-top:12px"><button class="btn btn-sec" onclick="cerrarModal()">Cancelar</button><button class="btn btn-primary" onclick="cmAgGuardar('${a.id}')">Guardar</button></div>`;
  gs('modal').classList.add('show'); }
function cmAgGuardar(id){ const ag=getAgenda(); const a=ag.find(x=>x.id===id); if(!a) return;
  const dia=gs('agDia').value, medio=gs('agMedio').value; const orig=cmOrigen(a,ag); const o=(orig&&orig<cmSemana(a.fecha).desde)?['↩'+orig]:null;
  a.fecha=dia==='sem'?cmSemana(hoy()).desde:dia; a.hora=gs('agHora').value||''; a.lugar=(gs('agLugar').value||'').trim();
  a.nota=medio+(dia==='sem'?CM_SIN_DIA:'')+(o?' · '+o[0]:''); a.ts=new Date().toISOString(); a.pending=true;
  saveAgenda(ag); cloudPush('agenda',a); cerrarModal(); showToast('✓ Agenda actualizada'); if(typeof refreshVista==='function') refreshVista(); }
function cmRenderPlan(){
  const yo=cmYo(), h=hoy(), min=cmMinimo(getComCfg(),yo);
  const plan=cmPlanSemana(getAgenda(),yo,h); const falta=Math.max(0,min-plan.length);
  const dias=cmDiasSemana(); if(!_ps.dia) _ps.dia='sem';
  const perf=cmDesempeno(cmDatos(),yo,cmSemana(h).desde); const contTit=new Set(perf.filas.filter(f=>f.contactado).map(f=>f.agenda.id));
  const enPlan=new Set(plan.map(a=>a.cliente_id).filter(Boolean));
  const sm=cmSemana(h);
  const sug=[]; const ya=new Set();
  getClientes().filter(c=>cmMismo(c.comercial,yo) && c.prox_fecha && c.prox_fecha<=sm.hasta && !enPlan.has(c.id)).forEach(c=>{ sug.push({c, por:'seguimiento '+fmtFecha(c.prox_fecha)}); ya.add(c.id); });
  cmSinContacto(getClientes(),getVisitas(),yo,h).filter(x=>!enPlan.has(x.c.id)&&!ya.has(x.c.id)).slice(0,8).forEach(x=>sug.push({c:x.c, por:x.ult?'sin contacto desde '+fmtFecha(x.ult):'nunca contactado'}));
  const q=_ps.q||''; const ops=q.trim()?cmVrClientesOpts(q).filter(c=>!enPlan.has(c.id)).slice(0,12):[];
  gs('psBody').innerHTML=`
    <div class="card" style="border-left:4px solid ${falta?'var(--red)':'var(--green)'}"><div class="card-b" style="font-size:13px">
      ${falta?`Cargá a quién vas a visitar o contactar esta semana: te faltan <b>${falta}</b> de ${min}. Alcanza con los nombres; si querés, ponele el día.`:`✔ Semana planificada: ${plan.length} contacto${plan.length!==1?'s':''}.`}
      <div style="font-size:11px;color:var(--gray-500);margin-top:4px">Lo que agendás se mide: al cerrar la semana se ve a cuántos contactaste, qué cotizaste y qué vendiste.</div>
    </div></div>
    <div class="card"><div class="card-b">
      <label class="fl">Día</label>${cmChips('dia',dias,_ps.dia,'cmPsDia')}
      <label class="fl">Tipo</label>${cmChips('medio',['Visita','Llamada'],_ps.medio,'cmPsMedio')}
      <div class="row2"><div><label class="fl">Hora <span style="color:var(--gray-400)">(opcional)</span></label><input type="time" id="psHora" value="${esc(_ps.hora||'')}" onchange="_ps.hora=this.value"></div><div><label class="fl">Dónde <span style="color:var(--gray-400)">(opcional)</span></label><input id="psLugar" value="${esc(_ps.lugar||'')}" placeholder="Estancia, ciudad…" onchange="_ps.lugar=this.value"></div></div>
      <label class="fl">Cliente o prospecto</label>
      <input type="search" id="psBuscar" placeholder="🔎 Buscar o escribir un nombre…" autocomplete="off" value="${esc(q)}" oninput="_ps.q=this.value;cmPsLista()" onkeydown="if(event.key==='Enter'){event.preventDefault();cmPsEnter();}">
      <div style="text-align:right;margin-top:4px"><span style="color:var(--green);font-weight:700;font-size:12px;cursor:pointer" onclick="cmNuevoCliente(gs('psBuscar').value.trim(),'ps')">➕ Cliente nuevo</span></div>
      <div id="psLista" style="max-height:200px;overflow:auto;margin-top:4px">${cmPsListaHtml(ops,q)}</div>
    </div></div>
    ${sug.length?`<div class="card"><div class="card-h"><span>Sugeridos · tocá para agregar</span></div><div>${sug.map(x=>`<div class="li" onclick="cmPsAdd('${x.c.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(x.c.nombre)}</div><div class="li-s">${esc(x.por)}</div></div><span style="color:var(--green);font-weight:700">＋</span></div>`).join('')}</div></div>`:''}
    <div class="card"><div class="card-h"><span>Mi semana · ${fmtFecha(sm.desde)} – ${fmtFecha(sm.hasta)}</span><span style="color:var(--gray-400);font-weight:500">${plan.length}</span></div><div>
      ${cmAgendaBloquesHtml(plan, a=>contTit.has(a.id)||a.estado==='hecha', true)}
    </div></div>
    ${falta?'':'<button class="btn btn-primary btn-block" onclick="goHome()">Listo</button>'}`;
}
// "Cliente nuevo" va ARRIBA de las coincidencias: abajo de una lista con scroll,
// y con el teclado del celular abierto, los comerciales no lo veían.
function cmPsListaHtml(ops,q){
  return (q.trim()?cmNuevoOpcionHtml(q,"ps"):'')
    + ops.map(c=>`<div class="li" style="padding:8px 10px" onclick="cmPsAdd('${c.id}')"><div class="li-t" style="font-size:13px">${esc(c.nombre)}</div><span style="color:var(--green);font-weight:700">＋</span></div>`).join('');
}
function cmNuevoOpcionHtml(q,origen){ const inp=origen==='ps'?'psBuscar':'vrBuscar';
  return `<div class="li" style="padding:9px 10px;color:var(--green);background:#eaf5ef;border-radius:8px;margin-bottom:4px" onclick="${origen==='vr'?'cmVrKeep();':''}cmNuevoCliente(gs('${inp}').value.trim(),'${origen}')"><div class="li-t" style="font-size:13px">➕ ¿No está? Cargar <b>${esc(q.trim())}</b> como cliente nuevo</div></div>`; }
function cmPsLista(){ const box=gs('psLista'); if(!box) return; const yo=cmYo(); const en=new Set(cmPlanSemana(getAgenda(),yo,hoy()).map(a=>a.cliente_id).filter(Boolean)); box.innerHTML=cmPsListaHtml(_ps.q.trim()?cmVrClientesOpts(_ps.q).filter(c=>!en.has(c.id)).slice(0,12):[],_ps.q); }
// Enter en el buscador: si hay un solo parecido lo agrega; si no hay ninguno,
// abre el alta del cliente con lo escrito.
function cmPsEnter(){ const q=(_ps.q||'').trim(); if(!q) return; const en=new Set(cmPlanSemana(getAgenda(),cmYo(),hoy()).map(a=>a.cliente_id).filter(Boolean));
  const ops=cmVrClientesOpts(q).filter(c=>!en.has(c.id));
  if(ops.length===1) cmPsAdd(ops[0].id); else if(!ops.length) cmNuevoCliente(q,'ps'); }
function cmPsDia(d){ _ps.dia=d; cmRenderPlan(); }
function cmPsMedio(m){ _ps.medio=m; cmRenderPlan(); }
function cmPsAdd(cid, nombre){
  const yo=cmYo(); const c=cid?clienteById(cid):null; const tit=c?c.nombre:String(nombre||'').trim(); if(!tit){ showToast('Escribí un nombre'); return; }
  const sinDia=(!_ps.dia || _ps.dia==='sem');
  const a={ id:'AG-'+Date.now()+'-'+Math.random().toString(36).slice(2,6), fecha:sinDia?cmSemana(hoy()).desde:_ps.dia, hora:_ps.hora||'', tipo:'comercial', titulo:tit, lugar:(_ps.lugar||(c&&c.ubicacion)||''), cliente_id:cid||'', estancia_id:'', comercial:yo, nota:_ps.medio+(sinDia?CM_SIN_DIA:''), estado:'pendiente', ts:new Date().toISOString(), pending:true };
  saveAgenda([a, ...getAgenda()]); cloudPush('agenda',a);
  _ps.q=''; _ps.hora=''; _ps.lugar=''; cmRenderPlan(); showToast('✓ '+tit+' agregado');
}
function cmPsQuitar(id){ const ag=getAgenda(); const a=ag.find(x=>x.id===id); if(!a) return; saveAgenda(ag.filter(x=>x.id!==id)); if(typeof cloudDelete==='function') cloudDelete('agenda',id); cmRenderPlan(); }

// ══════════════════════════════════════════════════════════
//  CIERRE DE SEMANA (obligatorio)
//  Cada agendado de la semana pasada que no se contactó: o se pasa a esta
//  semana, o se explica por qué. No se puede agendar nombres y olvidarse.
// ══════════════════════════════════════════════════════════
function openCierre(){ showScreen('sCierre','Cierre de la semana','Lo que quedó sin contactar',!cmBloqueado()); cmRenderCierre(); }
function cmRenderCierre(){
  const yo=cmYo(); const lst=cmMiCierreFalta(); const prev=cmAddDias(cmSemana(hoy()).desde,-7);
  const p=cmDesempeno(cmDatos(),yo,prev);
  gs('ciBody').innerHTML=`
    <div class="card" style="border-left:4px solid ${lst.length?'var(--red)':'var(--green)'}"><div class="card-b" style="font-size:13px">
      Semana del ${fmtFecha(prev)} al ${fmtFecha(cmAddDias(prev,6))}: contactaste <b>${p.t.agendaContactados} de ${p.t.agendados}</b> agendados${p.t.pctAgenda!=null?' ('+Math.round(p.t.pctAgenda*100)+'%)':''}.
      ${lst.length?`<div style="margin-top:4px">Para seguir, resolvé los ${lst.length} que quedaron sin contacto: pasalos a esta semana o explicá por qué.</div>`:'<div style="margin-top:4px;color:var(--green)">✔ Semana cerrada.</div>'}
    </div></div>
    ${lst.map(f=>`<div class="card"><div class="card-b">
      <div style="font-weight:700;font-size:14px">${esc(f.nombre)}</div>
      <div style="font-size:11px;color:var(--gray-500);margin-bottom:6px">${esc(cmCuandoDonde(f.agenda))}${(()=>{ const o=cmOrigen(f.agenda); return o&&o<cmSemana(f.agenda.fecha).desde?` · <b style="color:#b54708">↩ pendiente desde la semana del ${fmtFecha(o)}</b>`:''; })()}</div>
      <button class="btn btn-primary btn-block" style="padding:9px" onclick="cmCierrePasar('${f.agenda.id}')">→ Pasar a esta semana</button>
      <div style="display:flex;gap:6px;margin-top:6px"><input id="ci_${f.agenda.id}" placeholder="…o el motivo: ej. el cliente viajó, camino cortado" autocomplete="off" style="flex:1;min-width:0"><button class="btn btn-sec" style="flex:0 0 auto;padding:8px 12px" onclick="cmCierreMotivo('${f.agenda.id}')">Guardar</button></div>
    </div></div>`).join('')}
    ${lst.length?'':'<button class="btn btn-primary btn-block" onclick="cmTrasCierre()">Seguir</button>'}`;
}
function cmCierrePasar(id){
  const ag=getAgenda(); const a=ag.find(x=>x.id===id); if(!a) return; const ahora=new Date().toISOString();
  a.estado='pasada'; a.ts=ahora; a.pending=true;
  const medio=cmNotaLimpia(a).split(' · ')[0]||'Visita'; const origen=cmOrigen(a,ag)||cmSemana(a.fecha).desde;
  const n={ id:'AG-'+Date.now()+'-'+Math.random().toString(36).slice(2,6), fecha:cmSemana(hoy()).desde, hora:'', tipo:'comercial', titulo:a.titulo, lugar:a.lugar||'', cliente_id:a.cliente_id||'', estancia_id:'', comercial:a.comercial, nota:medio+CM_SIN_DIA+CM_ARR+origen, estado:'pendiente', ts:ahora, pending:true };
  saveAgenda([n, ...ag]); cloudPush('agenda',a); cloudPush('agenda',n);
  showToast('✓ '+a.titulo+' pasa a esta semana'); cmTrasCierre();
}
function cmCierreMotivo(id){
  const m=((gs('ci_'+id)||{}).value||'').trim(); if(m.length<10){ showToast('Escribí el motivo (una frase corta)'); return; }
  const ag=getAgenda(); const a=ag.find(x=>x.id===id); if(!a) return;
  a.estado='no_contactado'; a.nota=String(a.nota||'')+' · No contactado: '+m; a.ts=new Date().toISOString(); a.pending=true;
  saveAgenda(ag); cloudPush('agenda',a); showToast('✓ Guardado'); cmTrasCierre();
}
function cmTrasCierre(){ if(cmMiCierreFalta().length) cmRenderCierre(); else if(cmBloqueado()) cmIrBloqueo(); else goHome(); }

// ══════════════════════════════════════════════════════════
//  DESEMPEÑO (mismo bloque para el comercial y para gerencia)
// ══════════════════════════════════════════════════════════
let _cmPf={ nombre:'', desde:'', dest:'' };
function cmPct(x){ return x==null?'—':Math.round(x*100)+'%'; }
function cmPctCol(x,ok,mid){ if(x==null) return 'var(--gray-400)'; return x>=ok?'var(--green)':(x>=mid?'#b54708':'var(--red)'); }
function cmPerfNav(delta){ _cmPf.desde=cmAddDias(_cmPf.desde,7*delta); const lim=cmSemana(hoy()).desde; if(_cmPf.desde>lim) _cmPf.desde=lim; cmPerfPintar(); }
function cmPerfPintar(){ const el=gs(_cmPf.dest); if(el) el.innerHTML=cmPerfHtml(_cmPf.nombre,_cmPf.desde); }
function cmEmbudo(t, titulo){
  const paso=(lbl,n,sub,pct,col)=>`<div style="flex:1;min-width:92px;text-align:center;padding:8px 4px;border-radius:10px;background:var(--gray-100)"><div style="font-size:10px;color:var(--gray-500);font-weight:700">${lbl}</div><div style="font-size:20px;font-weight:800">${n}</div>${pct?`<div style="font-size:11px;font-weight:700;color:${col}">${pct}</div>`:''}${sub?`<div style="font-size:10px;color:var(--gray-400)">${sub}</div>`:''}</div>`;
  const fl='<div style="align-self:center;color:var(--gray-400);font-weight:700">›</div>';
  return `<div style="font-size:11px;font-weight:700;color:var(--gray-600);margin:2px 0 6px">${titulo}</div>
    <div style="display:flex;gap:5px;flex-wrap:wrap">
      ${paso('CONTACTADOS',t.contactados,t.visitas+' visita'+(t.visitas!==1?'s':'')+' · '+t.remotos+' llam./WA','','')}${fl}
      ${paso('COTIZACIÓN PEDIDA',t.cotSol,'clientes',cmPct(t.pctCotSol)+' de contactados',cmPctCol(t.pctCotSol,0.3,0.15))}${fl}
      ${paso('COTIZACIÓN PRESENTADA',t.cotPres,'por gerencia',cmPct(t.pctCotPres)+' de pedidas',cmPctCol(t.pctCotPres,0.9,0.6))}${fl}
      ${paso('VENTAS CERRADAS',t.ventasClientes,finGsFmt(t.ventasMonto),cmPct(t.pctVenta)+' de contactados',cmPctCol(t.pctVenta,0.2,0.1))}
    </div>`;
}
function cmPerfHtml(nombre, desde){
  const d=cmDatos(); const p=cmDesempeno(d,nombre,desde); const t=p.t; const lun=cmSemana(hoy()).desde; const actual=desde===lun;
  const hist=[]; for(let i=0;i<8;i++) hist.push(cmDesempeno(d,nombre,cmAddDias(lun,-7*i)));
  const p8=cmDesempeno(d,nombre,cmAddDias(lun,-49),cmAddDias(lun,6));
  const motivo=a=>String(a.nota||'').split('No contactado: ').slice(1).pop()||'';
  const fila=f=>{ const st=f.agenda.estado;
    const est=f.contactado?'<span style="color:var(--green);font-weight:700">✔</span>'
      :(st==='pasada'?'<span style="color:#b54708">→ pasado</span>'
      :(st==='no_contactado'?'<span style="color:var(--red)">✘ motivo</span>'
      :(actual?'<span style="color:var(--gray-400)">pend.</span>':'<span style="color:var(--red);font-weight:700">✘</span>')));
    return `<tr style="border-top:1px solid var(--gray-100)"><td style="padding:6px 8px">${esc(f.nombre)}${st==='no_contactado'?`<div style="font-size:10px;color:var(--gray-500)">${esc(motivo(f.agenda))}</div>`:''}</td><td style="text-align:center">${f.visitas||''}</td><td style="text-align:center">${f.remotos||''}</td><td style="text-align:center">${f.cotiz?esc(f.cotiz):''}</td><td style="text-align:right;padding-right:8px">${f.venta?finGsFmt(f.venta):(f.pedido?'pedido':'')}</td><td style="text-align:center">${est}</td></tr>`; };
  return `
  <div class="card"><div class="card-b">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
      <button class="btn btn-sec" style="flex:0 0 40px;padding:5px" onclick="cmPerfNav(-1)">‹</button>
      <div style="flex:1;text-align:center;font-weight:700;font-size:13px">${actual?'Esta semana':'Semana'} · ${fmtFecha(desde)} – ${fmtFecha(p.hasta)}</div>
      <button class="btn btn-sec" style="flex:0 0 40px;padding:5px;${actual?'visibility:hidden':''}" onclick="cmPerfNav(1)">›</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      ${cmKpi(actual?'AGENDA (EN CURSO)':'AGENDA CUMPLIDA',cmPct(t.pctAgenda),t.agendaContactados+' de '+t.agendados+' agendados',actual?'var(--gray-700)':cmPctCol(t.pctAgenda,0.8,0.5))}
      ${cmKpi('FUERA DE AGENDA',t.fuera,'contactados sin agendar','var(--gray-700)')}
      ${cmKpi('PEDIDOS INFORMADOS',t.pedidos,'clientes','var(--gray-700)')}
    </div>
    ${cmEmbudo(t,'Qué se logró con los clientes de la semana')}
  </div></div>
  <div class="card"><div class="card-h"><span>Cliente por cliente (agendados)</span><span style="color:var(--gray-400);font-weight:500">${p.filas.length}</span></div><div style="overflow-x:auto">
    <table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:var(--gray-100);color:var(--gray-500);font-size:10px"><th style="text-align:left;padding:6px 8px">Cliente</th><th>Visitas</th><th>Llam./WA</th><th>Cotiz.</th><th style="text-align:right;padding-right:8px">Venta</th><th>Contacto</th></tr></thead>
    <tbody>${p.filas.map(fila).join('')||'<tr><td colspan="6" style="padding:10px;color:var(--gray-400)">No hubo agenda esa semana.</td></tr>'}</tbody></table></div></div>
  ${p.fueraFilas.length?`<div class="card"><div class="card-h"><span>Contactos fuera de agenda</span><span style="color:var(--gray-400);font-weight:500">${p.fueraFilas.length}</span></div><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:var(--gray-100);color:var(--gray-500);font-size:10px"><th style="text-align:left;padding:6px 8px">Cliente</th><th>Visitas</th><th>Llam./WA</th><th>Cotiz.</th><th style="text-align:right;padding-right:8px">Venta</th></tr></thead><tbody>${p.fueraFilas.map(f=>`<tr style="border-top:1px solid var(--gray-100)"><td style="padding:6px 8px">${esc(f.nombre)}</td><td style="text-align:center">${f.visitas||''}</td><td style="text-align:center">${f.remotos||''}</td><td style="text-align:center">${f.cotiz?esc(f.cotiz):''}</td><td style="text-align:right;padding-right:8px">${f.venta?finGsFmt(f.venta):(f.pedido?'pedido':'')}</td></tr>`).join('')}</tbody></table></div></div>`:''}
  <div class="card"><div class="card-h"><span>Últimas 8 semanas</span></div><div class="card-b">
    ${cmEmbudo(p8.t,'Acumulado de las 8 semanas (clientes distintos)')}
    <div style="overflow-x:auto;margin-top:10px"><table style="width:100%;border-collapse:collapse;font-size:11.5px"><thead><tr style="background:var(--gray-100);color:var(--gray-500);font-size:10px"><th style="text-align:left;padding:5px 6px">Semana</th><th>Agenda</th><th>Contact.</th><th>Visitas</th><th>Cot. ped./pres.</th><th style="text-align:right;padding-right:6px">Ventas</th></tr></thead>
    <tbody>${hist.map(h=>`<tr style="border-top:1px solid var(--gray-100);text-align:center"><td style="text-align:left;padding:5px 6px">${fmtFecha(h.desde).slice(0,5)}</td><td style="font-weight:700;color:${h.desde===lun?'var(--gray-500)':cmPctCol(h.t.pctAgenda,0.8,0.5)}">${h.t.agendados?cmPct(h.t.pctAgenda)+(h.desde===lun?' <span style="font-weight:400;font-size:10px">en curso</span>':''):'—'}</td><td>${h.t.contactados}</td><td>${h.t.visitas}</td><td>${h.t.cotSol}/${h.t.cotPres}</td><td style="text-align:right;padding-right:6px">${h.t.ventasClientes?h.t.ventasClientes+' · '+finGsFmt(h.t.ventasMonto):'—'}</td></tr>`).join('')}</tbody></table></div>
    <div style="font-size:10.5px;color:var(--gray-400);margin-top:6px">Ventas = facturas cargadas a su nombre en la semana. Cotización presentada = la que gerencia marcó como cotizada o enviada.</div>
  </div></div>`;
}
function openComDet(nombre){ _cmPf={ nombre, desde:cmSemana(hoy()).desde, dest:'cdBody' }; showScreen('sComDet',nombre,'Desempeño comercial',true); cmPerfPintar(); }

// ══════════════════════════════════════════════════════════
//  MI TABLERO (comercial: sólo lo suyo)
// ══════════════════════════════════════════════════════════
function openMiTablero(){ showScreen('sMiTablero','Mi tablero',cmYo()||'',true); cmRenderMiTablero(); }
function cmKpi(lbl,val,sub,col){ return `<div class="findet" style="flex:1;min-width:120px;padding:9px 11px"><div style="font-size:10px;color:var(--gray-500);font-weight:700">${lbl}</div><div style="font-size:19px;font-weight:800;color:${col||'var(--gray-800)'}">${val}</div>${sub?`<div style="font-size:10px;color:var(--gray-400)">${sub}</div>`:''}</div>`; }
function cmRenderMiTablero(){
  const yo=cmYo(), h=hoy(), vis=getVisitas(), cl=getClientes();
  const sem=cmSemana(h), nSem=cmVisitasSemana(vis,yo,h), min=cmMinimo(getComCfg(),yo);
  const colSem=nSem>=min?'var(--green)':(nSem>=Math.ceil(min*0.6)?'#b54708':'var(--red)');
  const ym=h.slice(0,7), ini=ym+'-01';
  const res=cmResultados(vis,yo,ini,h);
  const pend=cmPendientes(cl,yo,h), sinC=cmSinContacto(cl,vis,yo,h);
  const sol=cmSolicitudes(vis).filter(v=>cmMismo(v.tecnico,yo)).slice(0,10);
  const mv=getVentas().filter(v=>cmMismo(v.comercial,yo) && String(v.fecha||'').startsWith(ym));
  const tot=mv.reduce((a,v)=>a+finGs(v,v.monto),0);
  let metaHtml='';
  try{ const filas=rankingMes(getVentas(),getMetas(),ym,_finComDe,finGs); const mia=filas.find(f=>cmMismo(f.comercial,yo)); if(mia){ const pv=_mtVista; _mtVista='mes'; metaHtml=_mtMiCardHtml(mia,ym,ymParse(ym),''); _mtVista=pv; } }catch(e){}
  const anioHtml = typeof mtAnioTiraHtml==='function' ? mtAnioTiraHtml(yo,true) : '';
  gs('mtbBody').innerHTML=`
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
      ${cmKpi('VISITAS ESTA SEMANA',nSem+' <span style="font-size:12px;color:var(--gray-400)">de '+min+'</span>',fmtFecha(sem.desde)+' – '+fmtFecha(sem.hasta),colSem)}
      ${cmKpi('SEGUIMIENTOS VENCIDOS',pend.length,'',pend.length?'var(--red)':'var(--green)')}
      ${cmKpi('VENTAS DEL MES',finGsFmt(tot),'neto '+finGsFmt(mtNeto(tot)),'var(--gray-800)')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin:4px 2px 6px"><b style="font-size:13px">📅 Mi agenda y lo que logré</b><span style="color:var(--green);cursor:pointer;font-weight:600;font-size:12px" onclick="openPlanSemana()">editar agenda ›</span></div>
    <div id="mtbPerf"></div>
    ${metaHtml||'<div class="card"><div class="card-b" style="font-size:12px;color:var(--gray-500)">Todavía no tenés meta cargada para este mes.</div></div>'}
    ${anioHtml}
    <div class="card"><div class="card-h"><span>Resultados de mis visitas · ${esc(typeof finMesLbl==='function'?finMesLbl(ym):ym)}</span></div><div class="card-b">
      ${Object.keys(res).length?CM_RESULTADOS.filter(r=>res[r[0]]).map(r=>`<div style="display:flex;justify-content:space-between;font-size:13px;padding:3px 0"><span>${esc(r[1])}</span><b>${res[r[0]]}</b></div>`).join(''):'<div style="font-size:12px;color:var(--gray-400)">Sin visitas este mes.</div>'}
    </div></div>
    <div class="card"><div class="card-h"><span>Mis pedidos de cotización</span></div><div>
      ${sol.length?sol.map(v=>{ const c=clienteById(v.cliente_id), ct=v.comercial.cotiz; return `<div class="li" onclick="verVisita('${v.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(c?c.nombre:'—')}</div><div class="li-s">${fmtFecha(v.fecha)} · ${(ct.items||[]).map(i=>esc(i.producto)).join(', ')}</div></div><span class="chip" style="background:${ct.estado==='pendiente'?'#fef3c7':'#dcfce7'};color:${ct.estado==='pendiente'?'#92400e':'#166534'}">${esc(ct.estado)}</span></div>`; }).join(''):'<div style="padding:10px 12px;font-size:12px;color:var(--gray-400)">Ninguno.</div>'}
    </div></div>
    <div class="card"><div class="card-h"><span>Mis ventas confirmadas del mes</span><span style="color:var(--gray-400);font-weight:500">${mv.length}</span></div><div>
      ${mv.length?mv.slice().sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))).map(v=>`<div class="li" style="cursor:default"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(v.cliente||((clienteById(v.cliente_id)||{}).nombre)||'—')}</div><div class="li-s">${fmtFecha(v.fecha)}${v.factura?' · Fact. '+esc(v.factura):''}</div></div><b style="font-size:13px">${finGsFmt(finGs(v,v.monto))}</b></div>`).join(''):'<div style="padding:10px 12px;font-size:12px;color:var(--gray-400)">Todavía no hay ventas facturadas a tu nombre este mes.</div>'}
    </div></div>
    <div class="card"><div class="card-h"><span>Mis clientes sin contacto hace +${CM_DIAS_SIN_CONTACTO} días</span><span style="color:var(--gray-400);font-weight:500">${sinC.length}</span></div><div>
      ${sinC.slice(0,15).map(x=>`<div class="li" onclick="openVisitaRapida('${x.c.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(x.c.nombre)}</div><div class="li-s">${x.ult?'último contacto '+fmtFecha(x.ult):'nunca contactado'}</div></div><div class="li-chev">›</div></div>`).join('')||'<div style="padding:10px 12px;font-size:12px;color:var(--green)">✔ Todos contactados.</div>'}
    </div></div>`;
  _cmPf={ nombre:yo, desde:cmSemana(h).desde, dest:'mtbPerf' }; cmPerfPintar();
}

// ══════════════════════════════════════════════════════════
//  TABLERO COMERCIAL (gerente)
// ══════════════════════════════════════════════════════════
function cmComerciales(){
  const s=new Map(); const add=n=>{ const t=String(n||'').trim(); if(t && !s.has(cmNorm(t))) s.set(cmNorm(t),t); };
  getClientes().forEach(c=>add(c.comercial)); getMetas().forEach(m=>add(m.comercial));
  const desde=cmAddDias(hoy(),-60); getVisitas().forEach(v=>{ if(v.fecha>=desde) add(v.tecnico); });
  return [...s.values()].sort((a,b)=>a.localeCompare(b));
}
function openTabCom(){ if(!esGerente()){ showToast('Sólo gerencia'); return; } showScreen('sTabCom','Tablero comercial','Equipo, pendientes y pedidos',true); cmRenderTabCom(); }
function cmRenderTabCom(){
  const h=hoy(), vis=getVisitas(), cl=getClientes(), cfg=getComCfg(), ym=h.slice(0,7), ini=ym+'-01', hace30=cmAddDias(h,-30);
  const coms=cmComerciales();
  let filasMeta=[]; try{ filasMeta=rankingMes(getVentas(),getMetas(),ym,_finComDe,finGs); }catch(e){}
  const rows=coms.map(n=>{ const sem=cmVisitasSemana(vis,n,h), min=cmMinimo(cfg,n), pend=cmPendientes(cl,n,h).length, rep=cmReprogramaciones(cl,n,hace30);
    const cont=cmVisitasEnRango(vis,n,ini,h,false).length; const fm=filasMeta.find(f=>cmMismo(f.comercial,n));
    const d=cmDatos(), lun=cmSemana(h).desde;
    const ps=cmDesempeno(d,n,lun), p8=cmDesempeno(d,n,cmAddDias(lun,-49),cmAddDias(lun,6)), pa=cmDesempeno(d,n,cmAddDias(lun,-7));
    return { n, sem, min, pend, rep, cont, fm, ps:ps.t, p8:p8.t, pa:pa.t }; });
  const sol=cmSolicitudes(vis).filter(v=>v.comercial.cotiz.estado==='pendiente');
  const ped=vis.filter(v=>v.tipo==='rapida' && (v.comercial||{}).resultado==='pedido' && v.fecha>=cmAddDias(h,-14));
  const svv=cmVentasSinVisita(getVentas(),vis,cl,cmAddDias(h,-60));
  const sc=(ok,mid)=>ok?'var(--green)':(mid?'#b54708':'var(--red)');
  gs('tcBody').innerHTML=`
    <div class="card"><div class="card-h"><span>Equipo · semana actual</span><span style="color:var(--green);cursor:pointer;font-size:12px;font-weight:600" onclick="cmMinModal()">⚙ Mínimos</span></div><div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="background:var(--gray-100);color:var(--gray-500);font-size:10px;text-align:right"><th style="text-align:left;padding:6px 8px">Comercial</th><th style="padding:6px">Agenda sem. pasada</th><th style="padding:6px">Agenda esta sem.</th><th style="padding:6px">Visitas sem.</th><th style="padding:6px">Vencidos</th><th style="padding:6px">Reprog. 30d</th><th style="padding:6px">8 sem: contact. › cotiz. ped./pres. › ventas</th><th style="padding:6px 8px">Venta vs meta</th></tr></thead>
        <tbody>${rows.map(r=>`<tr style="border-top:1px solid var(--gray-100);text-align:right">
          <td style="text-align:left;padding:7px 8px;font-weight:600"><span style="color:var(--green);cursor:pointer;text-decoration:underline" onclick="openComDet('${esc(r.n).replace(/'/g,"\\'")}')">${esc(r.n)}</span></td>
          <td style="padding:6px;font-weight:700;color:${cmPctCol(r.pa.pctAgenda,0.8,0.5)}">${r.pa.agendados?cmPct(r.pa.pctAgenda)+' <span style="font-weight:400;color:var(--gray-400)">('+r.pa.agendaContactados+'/'+r.pa.agendados+')</span>':'—'}</td>
          <td style="padding:6px;color:${r.ps.agendados>=r.min?'var(--gray-700)':'var(--red)'}">${r.ps.agendaContactados}/${r.ps.agendados}${r.ps.agendados<r.min?' ⚠':''}</td>
          <td style="padding:6px;font-weight:700;color:${sc(r.sem>=r.min,r.sem>=Math.ceil(r.min*0.6))}">${r.sem}/${r.min}</td>
          <td style="padding:6px;font-weight:700;color:${r.pend?'var(--red)':'var(--green)'}">${r.pend}</td>
          <td style="padding:6px;color:${r.rep>3?'#b54708':'var(--gray-600)'}">${r.rep}</td>
          <td style="padding:6px;white-space:nowrap">${r.p8.contactados} › ${r.p8.cotSol}/${r.p8.cotPres} › <b>${r.p8.ventasClientes}</b> <span style="color:var(--gray-400)">(${cmPct(r.p8.pctVenta)})</span></td>
          <td style="padding:6px 8px">${r.fm&&r.fm.meta>0?`<b style="color:${_mtColor(r.fm.pct)}">${Math.round((r.fm.pct||0)*100)}%</b>`:'—'}</td></tr>`).join('')||'<tr><td colspan="8" style="padding:10px;color:var(--gray-400)">Sin comerciales.</td></tr>'}</tbody>
      </table></div>
      <div style="padding:6px 12px 9px;font-size:10.5px;color:var(--gray-400)">Tocá un nombre para ver su desempeño semana por semana y cliente por cliente.</div></div>
    <div class="card"><div class="card-h"><span>📨 Pedidos de cotización pendientes</span><span style="color:var(--gray-400);font-weight:500">${sol.length}</span></div><div>
      ${sol.map(v=>{ const c=clienteById(v.cliente_id), ct=v.comercial.cotiz; const d=cmDiffDias(v.fecha,h);
        return `<div style="padding:9px 12px;border-top:1px solid var(--gray-100)">
          <div style="display:flex;justify-content:space-between;gap:6px"><b style="font-size:13px">${esc(c?c.nombre:'—')}</b><span style="font-size:11px;color:${d>2?'var(--red)':'var(--gray-500)'}">${d===0?'hoy':'hace '+d+' d'}</span></div>
          <div style="font-size:12px;color:var(--gray-600)">${esc(v.tecnico)} · ${(ct.items||[]).map(i=>esc(i.producto)+(i.kg?' '+Number(i.kg).toLocaleString('es-PY')+' kg':'')).join(' · ')}${ct.cond?' · '+esc(ct.cond):''}</div>
          ${v.comercial.nota?`<div style="font-size:11px;color:var(--gray-500)">${esc(v.comercial.nota)}</div>`:''}
          <div style="display:flex;gap:6px;margin-top:6px"><button class="btn btn-primary" style="flex:1;padding:7px;font-size:12px" onclick="cmSolEstado('${v.id}','cotizada')">✓ Cotizada</button><button class="btn btn-sec" style="flex:1;padding:7px;font-size:12px" onclick="cmSolEstado('${v.id}','enviada')">📤 Enviada</button><button class="btn btn-sec" style="flex:0 0 auto;padding:7px 10px;font-size:12px;color:var(--red)" onclick="cmSolEstado('${v.id}','descartada')">✕</button></div>
        </div>`; }).join('')||'<div style="padding:10px 12px;font-size:12px;color:var(--green)">✔ Ninguno pendiente.</div>'}
    </div></div>
    <div class="card"><div class="card-h"><span>✅ Pedidos informados (14 días)</span><span style="color:var(--gray-400);font-weight:500">${ped.length}</span></div><div>
      ${ped.map(v=>{ const c=clienteById(v.cliente_id); return `<div class="li" onclick="verVisita('${v.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(c?c.nombre:'—')}</div><div class="li-s">${fmtFecha(v.fecha)} · ${esc(v.tecnico)}${v.comercial.pedido&&v.comercial.pedido.monto?' · aprox. '+finGsFmt(v.comercial.pedido.monto):''}</div></div><div class="li-chev">›</div></div>`; }).join('')||'<div style="padding:10px 12px;font-size:12px;color:var(--gray-400)">Ninguno.</div>'}
    </div></div>
    <div class="card"><div class="card-h"><span>⚠️ Ventas sin visita previa (60 días)</span><span style="color:var(--gray-400);font-weight:500">${svv.length}</span></div><div>
      <div style="padding:6px 12px;font-size:11px;color:var(--gray-500)">Facturas de clientes que su comercial no visitó ni contactó en los ${CM_DIAS_VENTA} días anteriores.</div>
      ${svv.slice(0,30).map(v=>`<div class="li" style="cursor:default"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(v.cliente||((clienteById(v.cliente_id)||{}).nombre)||'—')}</div><div class="li-s">${fmtFecha(v.fecha)} · ${esc(v.comercial)}${v.factura?' · Fact. '+esc(v.factura):''}</div></div><b style="font-size:12px">${finGsFmt(finGs(v,v.monto))}</b></div>`).join('')||'<div style="padding:10px 12px;font-size:12px;color:var(--green)">✔ Todas las ventas tienen visita o contacto previo.</div>'}
    </div></div>`;
  const sub=gs('tileTabComSub'); if(sub) sub.textContent=sol.length?(sol.length+' cotización'+(sol.length!==1?'es':'')+' por armar'):'equipo, pendientes y pedidos';
}
function cmSolEstado(id, est){
  const vs=getVisitas(); const v=vs.find(x=>x.id===id); if(!v||!v.comercial||!v.comercial.cotiz) return;
  if(est==='cotizada'){ const r=prompt('N° de cotización (opcional):',''); if(r===null) return; v.comercial.cotiz.ref=r.trim(); }
  if(est==='descartada'){ const r=prompt('Motivo:',''); if(r===null) return; v.comercial.cotiz.ref=r.trim(); }
  v.comercial.cotiz.estado=est; v.comercial.cotiz.ts_estado=new Date().toISOString(); v.comercial.cotiz.por=cmYo();
  v.ts=new Date().toISOString(); v.pending=true; saveVisitas(vs); cloudPush('visitas',v);
  showToast('✓ Marcada como '+est); cmRenderTabCom();
}
function cmMinModal(){
  const cfg=getComCfg(); const coms=cmComerciales();
  gs('modalBox').innerHTML=`<h3>Mínimos de cada comercial</h3>
    <div style="font-size:12px;color:var(--gray-500)">Cuentan sólo las presenciales (no llamadas ni WhatsApp).</div>
    <label class="fl">Exigir agenda y seguimientos desde</label><input type="date" id="mnDesde" value="${cfg.exigir_desde||CM_EXIGIR_DESDE}">
    <div style="font-size:11px;color:var(--gray-500)">Desde esa fecha, un comercial con seguimientos vencidos o sin la agenda de la semana cargada no puede usar el resto de la app.</div>
    <label class="fl">Para todos</label><input type="number" id="mnDef" inputmode="numeric" value="${Number(cfg.min_semana)||CM_MIN_DEFAULT}">
    <div class="row2"><div><label class="fl">Llamadas / WhatsApp por semana</label><input type="number" id="mnLlam" inputmode="numeric" value="${Number(cfg.min_llamadas)||(typeof MTB_LLAM_DEFAULT!=='undefined'?MTB_LLAM_DEFAULT:10)}"></div><div><label class="fl">Cotizaciones pedidas por mes</label><input type="number" id="mnCot" inputmode="numeric" value="${Number(cfg.min_cotiz_mes)||(typeof MTB_COT_DEFAULT!=='undefined'?MTB_COT_DEFAULT:8)}"></div></div>
    <div style="font-size:12px;font-weight:700;margin-top:10px">Repaso de cartera (días)</div>
    <div style="display:flex;gap:8px"><div style="flex:1"><label class="fl">🟡 sin contacto</label><input type="number" id="mnCartAm" inputmode="numeric" value="${Number(cfg.cart_cont_am)||30}"></div><div style="flex:1"><label class="fl">🔴 sin contacto</label><input type="number" id="mnCartRo" inputmode="numeric" value="${Number(cfg.cart_cont_rojo)||45}"></div><div style="flex:1"><label class="fl">🔴 sin comprar</label><input type="number" id="mnCartCo" inputmode="numeric" value="${Number(cfg.cart_compra_rojo)||60}"></div></div>
    <div style="font-size:12px;font-weight:700;margin-top:8px">Distinto para alguno <span style="font-weight:400;color:var(--gray-400)">(vacío = el de todos)</span></div>
    ${coms.map((n,i)=>{ let v=''; Object.keys(cfg.por||{}).forEach(k=>{ if(cmMismo(k,n)) v=cfg.por[k]; }); return `<div style="display:flex;gap:8px;align-items:center;margin-top:5px"><span style="flex:1;font-size:13px">${esc(n)}</span><input type="number" inputmode="numeric" id="mn_${i}" value="${v}" style="width:80px"></div>`; }).join('')}
    <div class="row2" style="margin-top:12px"><button class="btn btn-sec" onclick="cerrarModal()">Cancelar</button><button class="btn btn-primary" onclick="cmMinGuardar()">Guardar</button></div>`;
  gs('modal').classList.add('show');
}
function cmMinGuardar(){
  const coms=cmComerciales(); const por={};
  coms.forEach((n,i)=>{ const v=Number(gs('mn_'+i).value); if(v>0) por[n]=v; });
  setComCfg({ ...getComCfg(), min_semana:Number(gs('mnDef').value)||CM_MIN_DEFAULT, min_llamadas:Number(gs('mnLlam').value)||10, min_cotiz_mes:Number(gs('mnCot').value)||8, por, exigir_desde:gs('mnDesde').value||CM_EXIGIR_DESDE, cart_cont_am:Number(gs('mnCartAm').value)||30, cart_cont_rojo:Number(gs('mnCartRo').value)||45, cart_compra_rojo:Number(gs('mnCartCo').value)||60, ts:new Date().toISOString() });
  pushComCfg(); cerrarModal(); showToast('✓ Mínimos guardados'); cmRenderTabCom();
}

// ══════════════════════════════════════════════════════════
//  CLIENTE NUEVO desde la visita o la agenda
//  Abre la ficha de alta normal con el nombre ya escrito; al guardar vuelve
//  a donde estaba con el cliente elegido y asignado al comercial.
// ══════════════════════════════════════════════════════════
let _cmNuevoCli=null;
function cmNuevoCliente(nombre, origen){
  if(!canEdit()){ showToast('Sin permiso'); return; }
  clienteModal(); const n=gs('mNombre'); if(n){ n.value=nombre||''; }
  _cmNuevoCli={ origen, antes:new Set(getClientes().map(c=>c.id)) };   // después de abrir: clienteModal no cierra el modal
}
function cmTrasNuevoCliente(p){
  const nuevo=getClientes().find(c=>!p.antes.has(c.id)); if(!nuevo) return;
  const cl=getClientes(); const c=cl.find(x=>x.id===nuevo.id);
  if(!String(c.comercial||'').trim()) c.comercial=cmYo();
  if(!c.estado) c.estado='Prospecto';
  c.ts=new Date().toISOString(); c.pending=true; saveClientes(cl); cloudPush('clientes',c);
  if(p.origen==='vr'){ _vr.cliente_id=c.id; _vr.prospecto=''; _vr.q=''; showScreen('sVisitaRapida','Registrar visita','En 20 segundos',true); cmVrRender(); }
  else if(p.origen==='ps'){ showScreen('sPlanSemana','Mi semana','Planificá a quién vas a ver',!cmBloqueado()); cmPsAdd(c.id); }
}

// ══════════════════════════════════════════════════════════
//  INFORME PARA EL CLIENTE (1 página)
//  Sólo lo que el comercial escribió PARA el cliente: nunca la nota interna,
//  la ubicación ni las etiquetas internas del resultado.
// ══════════════════════════════════════════════════════════
const CM_MOTIVO_CLIENTE = { presentacion:'Presentación de productos', seguimiento:'Visita de seguimiento', pide_cotiz:'Relevamiento de necesidades',
  pedido:'Confirmación de pedido', reclamo:'Atención de consulta', cobranza:'Gestión administrativa', sin_interes:'Visita comercial' };
function cmProxCliente(com, fecha){
  if(!fecha || com.prox_tipo==='ninguno') return '';
  const f=fmtFecha(fecha);
  if(com.prox_tipo==='llamar') return 'Nos comunicaremos con usted el '+f+'.';
  if(com.prox_tipo==='enviar') return 'Le haremos llegar la información conversada; próximo contacto el '+f+'.';
  return 'Próxima visita prevista: '+f+'.';
}
function cmInformePDF(id){
  const v=getVisitas().find(x=>x.id===id); if(!v){ showToast('Visita no encontrada'); return; }
  const c=clienteById(v.cliente_id)||{}; const com=v.comercial||{}; const inf=com.informe||{};
  const nom=c.nombre||'—'; const presencial=(com.medio||'Visita')==='Visita';
  const items=(com.cotiz&&com.cotiz.items)||[];
  const prox=cmProxCliente(com, v.proxima);
  const w=window.open('','_blank'); if(!w){ showToast('Permití las ventanas emergentes'); return; }
  const fname='Informe-visita-'+String(nom).replace(/[^\w\-]+/g,'_')+'-'+String(v.fecha||'')+'.pdf';
  const base=location.origin+location.pathname.replace(/[^/]*$/,'');
  const bloque=(t,b)=>b?`<h2>${t}</h2><div class="txt">${esc(b)}</div>`:'';
  w.document.write(`<html><head><meta charset="utf-8"><title>Informe de visita — ${esc(nom)}</title><style>
    *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#1a202c;margin:0;font-size:12.5px}
    .wrap{max-width:760px;margin:0 auto;padding:24px}
    .top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0a6640;padding-bottom:10px;margin-bottom:14px}
    .top img{height:48px} .tit{text-align:right} .tit b{display:block;font-size:17px;color:#0a6640;letter-spacing:.5px} .tit span{font-size:11px;color:#718096}
    table.d{width:100%;border-collapse:collapse;margin-bottom:6px} table.d td{padding:4px 6px} .k{color:#718096;font-size:11px;width:110px} .v{font-weight:600}
    h2{font-size:12.5px;color:#0a6640;text-transform:uppercase;letter-spacing:.4px;margin:16px 0 6px;border-bottom:1px solid #c6e3d4;padding-bottom:3px}
    .txt{white-space:pre-wrap;line-height:1.5;background:#f6fbf8;border-left:3px solid #0a6640;padding:9px 12px;border-radius:6px}
    table.p{width:100%;border-collapse:collapse} table.p td,table.p th{border:1px solid #c6e3d4;padding:6px 8px;text-align:left} table.p th{background:#eaf5ef;font-size:11px}
    .prox{margin-top:14px;padding:10px 12px;border:1.5px solid #0a6640;border-radius:8px;font-weight:600;color:#0a6640}
    .firma{margin-top:26px;font-size:12px} .firma b{display:block;font-size:13px}
    .foot{margin-top:22px;border-top:1px solid #cbd5e0;padding-top:8px;color:#718096;font-size:10.5px;text-align:center}
    @media print{.wrap{padding:12mm} .noprint{display:none}}
  </style></head><body><div class="wrap"><div id="pg">
    <div class="top"><img src="${base}logo.jpg" alt="BioInnova"><div class="tit"><b>${presencial?'INFORME DE VISITA':'RESUMEN DE CONTACTO'}</b><span>${fmtFecha(v.fecha)}</span></div></div>
    <table class="d"><tr><td class="k">Cliente</td><td class="v">${esc(nom)}</td><td class="k">Fecha</td><td class="v">${fmtFecha(v.fecha)}</td></tr>
      <tr><td class="k">${presencial?'Visitado por':'Atendido por'}</td><td class="v">${esc(v.tecnico||'—')}</td><td class="k">Motivo</td><td class="v">${esc(CM_MOTIVO_CLIENTE[com.resultado]||'Visita comercial')}</td></tr>
      ${c.contacto?`<tr><td class="k">Contacto</td><td class="v" colspan="3">${esc(c.contacto)}</td></tr>`:''}</table>
    ${bloque(presencial?'Qué vimos en la visita':'Qué conversamos',inf.vimos)}
    ${bloque('Nuestra recomendación',inf.reco)}
    ${items.length?`<h2>Productos de interés</h2><table class="p"><thead><tr><th>Producto</th><th style="width:140px">Cantidad aprox.</th></tr></thead><tbody>${items.map(i=>`<tr><td>${esc(i.producto)}</td><td>${i.kg?Number(i.kg).toLocaleString('es-PY')+' kg':'—'}</td></tr>`).join('')}</tbody></table>
      ${com.cotiz&&com.cotiz.estado==='pendiente'?'<div style="font-size:11.5px;color:#4a5568;margin-top:5px">Le enviaremos la cotización a la brevedad.</div>':''}`:''}
    ${prox?`<div class="prox">${esc(prox)}</div>`:''}
    <div class="firma">Atentamente,<b>${esc(v.tecnico||'')}</b>Bioinnova S.A.</div>
    <div class="foot">Bioinnova S.A.  ·  Nutrición de bovinos de corte</div>
  </div>
    <div class="noprint" style="display:flex;gap:8px;justify-content:center;margin-top:18px">
      <button onclick="guardarPDF(this)" style="background:#0a6640;color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer">📄 Guardar PDF</button>
      <button onclick="window.print()" style="background:#1e3f63;color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer">🖨️ Imprimir</button>
      <button onclick="window.close()" style="background:#e2e8f0;color:#334155;border:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer">← Volver</button>
    </div>
  </div>
  <script src="${base}html2pdf.bundle.min.js"><\/script>
  <script>
  var PDF_NAME=${JSON.stringify(fname)};
  function guardarPDF(btn){ if(typeof html2pdf==='undefined'){ alert('No se pudo cargar el generador de PDF. Verificá tu conexión.'); return; }
    var t=btn?btn.textContent:''; if(btn){ btn.textContent='Generando…'; btn.disabled=true; }
    var opt={ margin:8, filename:PDF_NAME, image:{type:'jpeg',quality:0.95}, html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff'}, jsPDF:{unit:'mm',format:'a4',orientation:'portrait'} };
    var done=function(){ if(btn){ btn.textContent=t; btn.disabled=false; } };
    html2pdf().set(opt).from(document.getElementById('pg')).save().then(done).catch(function(){ done(); alert('No se pudo generar el PDF.'); });
  }
  <\/script></body></html>`);
  w.document.close();
}

// ══════════════════════════════════════════════════════════
//  ENGANCHES
// ══════════════════════════════════════════════════════════
(function cmEnganchar(){
  if(typeof showScreen!=='function') return;
  cmInyectar();
  // Alta de cliente desde la visita/agenda: después de guardar, volver con el cliente elegido.
  const _gc=guardarCliente;
  guardarCliente=function(id){ const p=_cmNuevoCli; _cmNuevoCli=null; const r=_gc(id);
    if(p && !id){ if(getClientes().some(c=>!p.antes.has(c.id))) cmTrasNuevoCliente(p); else _cmNuevoCli=p; }   // si no guardó (falta el nombre) sigue esperando
    return r; };
  const _cm=cerrarModal;
  cerrarModal=function(){ _cmNuevoCli=null; return _cm(); };
  const _show=showScreen;
  // Pendientes primero: un comercial con seguimientos vencidos sólo puede ver esas dos pantallas.
  showScreen=function(id,titulo,sub,back){
    const bq=cmBloqueo();
    if(bq && id!=='sPendientes' && id!=='sVisitaRapida' && id!=='sPlanSemana' && id!=='sCierre'){
      if(bq==='plan'){ _show('sPlanSemana','Mi semana','Planificá a quién vas a ver',false); cmRenderPlan(); }
      else if(bq==='cierre'){ _show('sCierre','Cierre de la semana','Lo que quedó sin contactar',false); cmRenderCierre(); }
      else { _show('sPendientes','Seguimientos vencidos','Resolvelos para seguir',false); cmRenderPendientes(); }
      return; }
    return _show(id,titulo,sub,back);
  };
  const _apply=applyRoleUI;
  applyRoleUI=function(){ _apply();
    const sh=(id,v)=>{ const el=gs(id); if(el) el.style.display=v?'':'none'; };
    sh('tileMiTab', puedeVer('visita') && !esGerente());
    sh('tileTabCom', esGerente() && puedeVer('tablerocom'));
    if(typeof grupoVisible==='function') grupoVisible('hdrComercial','grpComercial');
    cmHomeTop();
  };
  const _refresh=refreshVista;
  refreshVista=function(){ const act=document.querySelector('.screen.active');
    if(act && act.id==='sPendientes') return cmRenderPendientes();
    if(act && act.id==='sPlanSemana') return cmRenderPlan();
    if(act && act.id==='sCierre') return cmRenderCierre();
    if(act && act.id==='sComDet') return cmPerfPintar();
    if(act && act.id==='sMiTablero') return cmRenderMiTablero();
    if(act && act.id==='sTabCom') return cmRenderTabCom();
    if(act && act.id==='sHome') cmHomeTop();
    if(act && act.id==='sVisitaRapida') return;   // no pisar lo que se está escribiendo
    return _refresh(); };
  const _reopen=reopenScreen;
  reopenScreen=function(id){ if(id==='sMiTablero') return openMiTablero(); if(id==='sTabCom') return openTabCom(); if(id==='sPendientes') return openPendientes(); if(id==='sPlanSemana') return openPlanSemana(); if(id==='sCierre') return openCierre(); if(id==='sComDet') return openTabCom(); if(id==='sVisitaRapida') return goHome(); return _reopen(id); };
})();

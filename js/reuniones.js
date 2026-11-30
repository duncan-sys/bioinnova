// ═════════════════════════════════════════════════════════════════
//  REUNIONES MENSUALES DE METAS (gerente ↔ comercial)
//  Idea de Martín (30/11/2026): una reunión por mes con cada comercial para ver
//  su avance contra la meta. Acá queda registrado lo conversado y los
//  compromisos; en la reunión siguiente se marca si se cumplieron.
//  · El gerente la carga desde Metas → Año (con el comercial elegido).
//  · El comercial la ve en su vista Año y sus compromisos abiertos en Mi tablero;
//    puede marcar "Lo vi" (el gerente ve que la leyó). No puede editarla.
//  Cálculo puro (reuUltima, reuResumen, reuCompromisosDeTexto) en js/metas.js.
// ═════════════════════════════════════════════════════════════════
const REU_EST={ pendiente:{lbl:'Pendiente',ico:'⏳',col:'#b54708',bg:'#fffaeb'}, cumplido:{lbl:'Cumplido',ico:'✔',col:'#067647',bg:'#ecfdf3'}, no:{lbl:'No cumplido',ico:'✘',col:'#b42318',bg:'#fef3f2'} };
function getReuniones(){ return getArr('bio:reuniones'); }
function saveReuniones(a){ setArr('bio:reuniones',a); }
function reuRow(r){ return { id:r.id, comercial:r.comercial||'', mes:r.mes||'', fecha:r.fecha||'', de:r.de||'', conversado:r.conversado||'', compromisos:Array.isArray(r.compromisos)?r.compromisos:[], visto_ts:r.visto_ts||null, ts:r.ts||null }; }
function rowReu(r){ let c=r.compromisos; if(typeof c==='string'){ try{ c=JSON.parse(c); }catch{ c=[]; } } if(!Array.isArray(c)) c=[];
  return { id:r.id, comercial:r.comercial||'', mes:r.mes||'', fecha:r.fecha||'', de:r.de||'', conversado:r.conversado||'', compromisos:c, visto_ts:r.visto_ts||'', ts:r.ts||'', pending:false }; }
SYNC_DEFS.reunion={ get:getReuniones, save:saveReuniones, table:'bio_reuniones', toRow:reuRow, fromRow:rowReu, criticos:['compromisos'] };

function reuMismo(a,b){ return typeof cmMismo==='function' ? cmMismo(a,b) : String(a||'')===String(b||''); }
function reuId(com,mes){ return metaId(com,0).replace(/^META-0-/,'RE-'+mes+'-'); }
function reuDe(com){ return getReuniones().filter(r=>reuMismo(r.comercial,com)).sort((a,b)=>String(b.mes).localeCompare(String(a.mes))); }
function reuGuardar(r){ r.ts=new Date().toISOString(); r.pending=true; saveReuniones([r,...getReuniones().filter(x=>x.id!==r.id)]); cloudPush('reunion',r); }
function reuRefrescar(){ const a=document.querySelector('.screen.active'); if(!a) return;
  if(a.id==='sMetas') renderMetas(); else if(a.id==='sGestion' && typeof gsRenderGestion==='function') gsRenderGestion(); else if(typeof refreshVista==='function') refreshVista(); }
function _reuJs(s){ return esc(String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'")); }

// ── un compromiso con su estado ──
function reuItemHtml(r,i,editable){
  const x=r.compromisos[i], e=REU_EST[x.estado]||REU_EST.pendiente;
  const btn=(k)=>{ const t=REU_EST[k]; const on=(x.estado||'pendiente')===k;
    return `<button onclick="event.stopPropagation();reuEstado('${r.id}',${i},'${k}')" style="border:1px solid ${t.col};background:${on?t.col:'#fff'};color:${on?'#fff':t.col};border-radius:6px;padding:2px 7px;font-size:11px;cursor:pointer">${t.ico}</button>`; };
  return `<div style="display:flex;gap:7px;align-items:flex-start;padding:5px 0;border-bottom:1px dashed var(--gray-200)">
    <span style="flex-shrink:0;font-size:10.5px;font-weight:700;color:${e.col};background:${e.bg};border-radius:5px;padding:1px 6px;min-width:76px;text-align:center">${e.ico} ${e.lbl}</span>
    <span style="flex:1;font-size:13px">${esc(x.t)}</span>
    ${editable?`<span style="display:flex;gap:3px;flex-shrink:0">${btn('cumplido')}${btn('no')}${btn('pendiente')}</span>`:''}</div>`;
}
function reuEstado(id,i,est){ if(!esGerente()) return; const r=getReuniones().find(x=>x.id===id); if(!r||!r.compromisos[i]) return;
  r.compromisos[i].estado=est; reuGuardar(r); reuRefrescar();
  const box=gs('reuAnt'); if(box && box.dataset.id===id) box.innerHTML=r.compromisos.map((_,k)=>reuItemHtml(r,k,true)).join(''); }

// ── tarjeta de una reunión ──
function reuTarjetaHtml(r,ger){
  const s=reuResumen(r);
  return `<div style="border:1px solid var(--gray-200);border-radius:10px;padding:9px 11px;margin-bottom:8px">
    <div style="display:flex;justify-content:space-between;gap:6px;align-items:baseline">
      <b style="font-size:13px">Reunión de ${esc(finMesLbl(r.mes))}</b>
      <span style="font-size:11px;color:var(--gray-500)">${r.fecha?fmtFecha(r.fecha):''}${ger?(r.visto_ts?' · <span style="color:#067647">✓ la vio</span>':' · <span style="color:#b54708">sin ver</span>'):''}</span></div>
    ${r.conversado?`<div style="font-size:12.5px;color:var(--gray-700);white-space:pre-wrap;margin-top:5px">${esc(r.conversado)}</div>`:''}
    ${s.total?`<div style="font-size:10.5px;font-weight:700;color:var(--gray-500);margin-top:7px">COMPROMISOS · ${s.cumplidos} cumplido${s.cumplidos===1?'':'s'}, ${s.no} no, ${s.pendientes} pendiente${s.pendientes===1?'':'s'}</div>
      ${r.compromisos.map((_,i)=>reuItemHtml(r,i,ger)).join('')}`:''}
    ${ger?`<div style="text-align:right;margin-top:6px"><span style="color:var(--green);font-weight:600;font-size:12px;cursor:pointer" onclick="reuEditor('${_reuJs(r.comercial)}','${r.mes}')">editar ›</span></div>`:''}
  </div>`;
}

// ── bloque para Metas → Año ──
function reuCardHtml(com){
  if(!com) return '';
  const ger=esGerente(), ym=String(hoy()).slice(0,7), lista=reuDe(com), actual=lista.find(r=>r.mes===ym);
  const ver=lista.slice(0,6);
  const noVistas=!ger?lista.filter(r=>!r.visto_ts):[];
  return `<div class="card"><div class="card-h"><span>📝 Reuniones mensuales</span><span style="font-weight:500;color:var(--gray-400)">${lista.length||''}</span></div><div class="card-b">
    ${ger?`<button class="btn btn-primary btn-block" style="margin-bottom:9px" onclick="reuEditor('${_reuJs(com)}','${ym}')">${actual?'✎ Editar la reunión de '+esc(finMesLbl(ym)):'＋ Registrar la reunión de '+esc(finMesLbl(ym))}</button>`:''}
    ${noVistas.length?`<button class="btn btn-sec btn-block" style="margin-bottom:9px" onclick="reuVisto('${_reuJs(com)}')">✓ Lo vi</button>`:''}
    ${ver.map(r=>reuTarjetaHtml(r,ger)).join('')||`<div style="font-size:12px;color:var(--gray-400)">${ger?'Todavía no hay reuniones registradas con '+esc(_finComLbl(com))+'.':'Todavía no hay reuniones registradas.'}</div>`}
  </div></div>`;
}
function reuVisto(com){ const ahora=new Date().toISOString(); reuDe(com).filter(r=>!r.visto_ts).forEach(r=>{ r.visto_ts=ahora; reuGuardar(r); }); showToast('✓ Listo'); reuRefrescar(); }

// ── Mi tablero: los compromisos abiertos de la última reunión ──
function reuTableroHtml(nombre,propio){
  try{
    const r=reuUltima(getReuniones(),nombre,reuMismo); if(!r) return '';
    const abiertos=r.compromisos.map((x,i)=>({x,i})).filter(o=>(o.x.estado||'pendiente')==='pendiente' && String(o.x.t||'').trim());
    if(!abiertos.length && r.visto_ts) return '';
    const nuevo=propio && !r.visto_ts;
    return `<div class="card" style="border-left:4px solid ${nuevo?'#b54708':'var(--green)'};cursor:pointer" onclick="openMetasAnio('${_reuJs(r.comercial)}')"><div class="card-h"><span>📝 ${propio?'Tus':'Sus'} compromisos · reunión de ${esc(finMesLbl(r.mes))}</span>${nuevo?'<span style="color:#b54708;font-weight:700">nuevo</span>':''}</div><div class="card-b" style="padding-top:4px">
      ${abiertos.length?abiertos.map(o=>`<div style="font-size:13px;padding:3px 0">⏳ ${esc(o.x.t)}</div>`).join(''):'<div style="font-size:12px;color:var(--gray-500)">Sin compromisos pendientes.</div>'}
      <div style="font-size:11px;color:var(--green);font-weight:600;margin-top:5px">ver la reunión ›</div></div></div>`;
  }catch(e){ return ''; }
}

// ── editor (gerente) ──
function reuEditor(com,mes){
  if(!esGerente()){ showToast('Sólo gerencia'); return; }
  const id=reuId(com,mes), r=getReuniones().find(x=>x.id===id)||{ id, comercial:com, mes, fecha:hoy(), conversado:'', compromisos:[] };
  const ant=reuUltima(getReuniones(),com,reuMismo,mes);
  const antHtml = ant && reuResumen(ant).total ? `<label class="fl">Compromisos de la reunión de ${esc(finMesLbl(ant.mes))}: ¿se cumplieron?</label>
      <div style="border:1px solid var(--gray-200);border-radius:8px;padding:4px 9px;margin-bottom:4px" id="reuAnt" data-id="${ant.id}">${ant.compromisos.map((_,i)=>reuItemHtml(ant,i,true)).join('')}</div>` : '';
  gs('modalBox').innerHTML=`<h3>📝 Reunión con ${esc(_finComLbl(com))} · ${esc(finMesLbl(mes))}</h3>
    ${antHtml}
    <label class="fl">Fecha</label><input type="date" id="reuFecha" value="${esc(r.fecha||hoy())}">
    <label class="fl">Lo conversado</label><textarea id="reuConv" rows="4" placeholder="Cómo viene el mes, qué clientes, qué lo frena…">${esc(r.conversado||'')}</textarea>
    <label class="fl">Compromisos para el próximo mes <span style="font-weight:400;color:var(--gray-400)">(uno por línea)</span></label>
    <textarea id="reuComp" rows="4" placeholder="Ej: visitar a los 5 clientes grandes de la zona norte&#10;Cerrar la cotización de …">${esc((r.compromisos||[]).map(x=>x.t).join('\n'))}</textarea>
    <div class="row2" style="margin-top:12px"><button class="btn btn-sec" onclick="cerrarModal()">Cancelar</button><button class="btn btn-primary" onclick="reuEditorGuardar('${_reuJs(com)}','${mes}')">Guardar</button></div>`;
  gs('modal').classList.add('show');
}
function reuEditorGuardar(com,mes){
  const id=reuId(com,mes), prev=getReuniones().find(x=>x.id===id);
  const conv=(gs('reuConv').value||'').trim(), comp=reuCompromisosDeTexto(gs('reuComp').value, prev&&prev.compromisos);
  if(!conv && !comp.length){ showToast('Escribí lo conversado o algún compromiso'); return; }
  const s=getSession();
  const r={ ...(prev||{}), id, comercial:com, mes, fecha:gs('reuFecha').value||hoy(), de:(s&&s.nombre)||'Gerencia', conversado:conv, compromisos:comp,
    visto_ts: prev && prev.conversado===conv && JSON.stringify((prev.compromisos||[]).map(x=>x.t))===JSON.stringify(comp.map(x=>x.t)) ? (prev.visto_ts||null) : null };
  reuGuardar(r); cerrarModal(); showToast('✓ Reunión guardada'); reuRefrescar();
}

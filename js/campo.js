// ═════════════════════════════════════════════════════════════════
//  SALIDAS DE CAMPO (visitas técnicas con datos) — módulo aparte de lo comercial
//  Martín (01/12/2026): separar las visitas técnicas, "para un seguimiento bien
//  específico tipo salidas de campo con datos", de la parte comercial, que tiene
//  que ser simple. Las hacen los vendedores y gerencia.
//  · Las técnicas NO cuentan en las métricas comerciales (cmEsTecnica, comercial.js).
//  · Formulario, KPIs e informe PDF son los de siempre (nuevaVisita / verVisita).
//  · Lo nuevo: el listado propio y el SEGUIMIENTO por estancia y lote, con la
//    evolución de cada KPI de una salida a otra.
// ═════════════════════════════════════════════════════════════════
let _cp = { tab: 'lista', q: '', tec: '', est: '' };

function cpEsTecnica(v){ return (v && (v.tipo || 'tecnica')) === 'tecnica'; }
function cpVisitas(){
  const all = getVisitas().filter(cpEsTecnica);
  if(esGerente()) return _cp.tec ? all.filter(v => cmMismo(v.tecnico, _cp.tec)) : all;
  const yo = cmYo(); return all.filter(v => cmMismo(v.tecnico, yo));
}
function openCampo(){
  if(!puedeVer('campo')){ showToast('Sin permiso'); return; }
  showScreen('sCampo', 'Salidas de campo', 'Visitas técnicas con datos', true); cpRender();
}
function cpSetTab(t){ _cp.tab = t; cpRender(); }
function cpBuscar(q){ _cp.q = q; clearTimeout(cpBuscar._t); cpBuscar._t = setTimeout(() => { cpRender(); const i = document.querySelector('#sCampoBody input[type=search]'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); }

function cpRender(){
  const el = gs('sCampoBody'); if(!el) return;
  const vis = cpVisitas(), mes = hoy().slice(0, 7);
  const ests = new Set(vis.map(v => v.estancia_id).filter(Boolean));
  const tecs = esGerente() ? [...new Set(getVisitas().filter(cpEsTecnica).map(v => String(v.tecnico || '').trim()).filter(Boolean))].sort() : [];
  const kpi = (t, v) => `<div style="flex:1;min-width:90px"><div style="font-size:10px;color:var(--gray-500);font-weight:700">${t}</div><div style="font-size:18px;font-weight:800;color:var(--green-d)">${v}</div></div>`;
  let cuerpo = '';
  if(_cp.tab === 'seguimiento') cuerpo = cpSeguimientoHtml(vis);
  else {
    const q = cmNorm(_cp.q || '');
    let l = vis.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(b.ts || '').localeCompare(String(a.ts || '')));
    if(q) l = l.filter(v => { const c = clienteById(v.cliente_id), e = estanciaById(v.estancia_id); return cmNorm((c && c.nombre) || '').includes(q) || cmNorm((e && e.nombre) || '').includes(q); });
    cuerpo = `<input type="search" placeholder="🔎 Buscar cliente o estancia…" value="${esc(_cp.q)}" oninput="cpBuscar(this.value)" style="margin-bottom:8px">
      <div class="card"><div class="card-h"><span>Salidas registradas</span><span style="font-weight:500;color:var(--gray-400)">${l.length}</span></div>
      <div>${l.slice(0, 120).map(v => visitaLi(v)).join('') || '<div class="empty">Todavía no hay salidas de campo.<br>Tocá <b>＋ Nueva salida de campo</b>.</div>'}</div></div>`;
  }
  el.innerHTML = `<button class="btn btn-primary btn-block" style="font-size:16px;padding:13px;margin-bottom:10px" onclick="nuevaVisita()">＋ Nueva salida de campo</button>
    ${tecs.length ? `<select onchange="_cp.tec=this.value;cpRender()" style="margin-bottom:8px"><option value="">Todos los que hacen salidas</option>${tecs.map(t => `<option ${_cp.tec === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
    <div class="card"><div class="card-b" style="display:flex;gap:8px;flex-wrap:wrap">${kpi('SALIDAS ESTE MES', vis.filter(v => String(v.fecha || '').startsWith(mes)).length)}${kpi('SALIDAS EN TOTAL', vis.length)}${kpi('ESTANCIAS', ests.size)}</div></div>
    ${gsTabs(_cp.tab, [['lista', '📋 Salidas'], ['seguimiento', '📈 Seguimiento por lote']], 'cpSetTab')}${cuerpo}`;
}

// ── Seguimiento: una estancia, sus lotes, y cada KPI a lo largo de las salidas ──
function cpSeguimientoHtml(vis){
  const porEst = {};
  vis.forEach(v => { if(!v.estancia_id) return; (porEst[v.estancia_id] = porEst[v.estancia_id] || []).push(v); });
  const ids = Object.keys(porEst).sort((a, b) => { const fa = porEst[a].reduce((m, v) => v.fecha > m ? v.fecha : m, ''), fb = porEst[b].reduce((m, v) => v.fecha > m ? v.fecha : m, ''); return fb.localeCompare(fa); });
  if(!ids.length) return '<div class="card"><div class="card-b" style="font-size:12.5px;color:var(--gray-500)">Todavía no hay salidas con estancia cargada.</div></div>';
  if(!_cp.est || !porEst[_cp.est]) _cp.est = ids[0];
  const lbl = id => { const e = estanciaById(id), v = porEst[id][0], c = v ? clienteById(v.cliente_id) : null; return ((c && c.nombre) ? c.nombre + ' · ' : '') + ((e && e.nombre) || 'Estancia'); };
  const sel = `<select onchange="_cp.est=this.value;cpRender()" style="margin-bottom:8px;font-weight:600">${ids.map(id => `<option value="${id}" ${id === _cp.est ? 'selected' : ''}>🏡 ${esc(lbl(id))} (${porEst[id].length})</option>`).join('')}</select>`;
  const salidas = porEst[_cp.est].slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  // Grupos categoría + lote; en cada uno, cada KPI con su valor por salida.
  const grupos = {};
  salidas.forEach(v => (visitaEvals(v) || []).forEach(ev => {
    const key = (ev.categoria || 'Sin categoría') + '|' + (ev.lote || '') + '|' + (ev.componente || '');
    const g = grupos[key] || (grupos[key] = { cat: ev.categoria || 'Sin categoría', lote: ev.lote || '', comp: ev.componente || '', fechas: [], kpis: {} });
    if(!g.fechas.includes(v.fecha)) g.fechas.push(v.fecha);
    (ev.kpis || []).forEach(k => { if(k.valor === '' || k.valor == null) return; const r = g.kpis[k.k] || (g.kpis[k.k] = { u: k.u || '', min: k.min, max: k.max, val: {} }); r.val[v.fecha] = { v: k.valor, e: k.estado }; });
  }));
  const col = e => !e || e === '—' ? 'var(--gray-500)' : (String(e).includes('rango') ? 'var(--green)' : '#b54708');
  const bloques = Object.values(grupos).map(g => {
    const fs = g.fechas.sort().slice(-6); const ks = Object.keys(g.kpis);
    if(!ks.length) return '';
    return `<div class="card"><div class="card-h"><span>${esc(g.cat)}${g.lote ? ' · lote ' + esc(g.lote) : ''}${g.comp ? ' · ' + esc(g.comp) : ''}</span><span style="font-weight:500;color:var(--gray-400);font-size:12px">${g.fechas.length} salida${g.fechas.length > 1 ? 's' : ''}</span></div>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr><th style="text-align:left;padding:5px 8px;font-size:10px;color:var(--gray-500);border-bottom:1px solid var(--gray-200)">KPI</th>${fs.map(f => `<th style="text-align:right;padding:5px 8px;font-size:10px;color:var(--gray-500);border-bottom:1px solid var(--gray-200)">${fmtFecha(f).slice(0, 5)}</th>`).join('')}</tr></thead>
        <tbody>${ks.map(k => { const r = g.kpis[k]; return `<tr><td style="padding:5px 8px;border-bottom:1px solid var(--gray-100)">${esc(k)} <span style="color:var(--gray-400);font-size:10px">${esc(unidadCorta(r.u))}${r.min != null && r.max != null && r.min !== '' ? ' · obj. ' + esc(r.min) + '–' + esc(r.max) : ''}</span></td>${fs.map(f => { const x = r.val[f]; return `<td style="padding:5px 8px;text-align:right;border-bottom:1px solid var(--gray-100);font-weight:700;color:${x ? col(x.e) : 'var(--gray-300)'}">${x ? esc(x.v) : '·'}</td>`; }).join('')}</tr>`; }).join('')}</tbody>
      </table></div></div>`;
  }).join('');
  return sel + `<div style="font-size:11px;color:var(--gray-500);margin:-2px 2px 8px">Verde: en el rango objetivo · naranja: fuera de rango. Se muestran las últimas 6 salidas de cada lote.</div>`
    + (bloques || '<div class="card"><div class="card-b" style="font-size:12.5px;color:var(--gray-500)">Las salidas de esta estancia no tienen KPIs cargados.</div></div>')
    + `<div class="card"><div class="card-h"><span>Salidas a esta estancia</span></div><div>${salidas.slice().reverse().map(v => visitaLi(v)).join('')}</div></div>`;
}

// ── enganches: pantalla, acceso en el inicio y permisos ──
(function cpEnganchar(){
  if(typeof showScreen !== 'function') return;
  const home = gs('sHome');
  if(home && !gs('sCampo')){
    const d = document.createElement('div'); d.className = 'screen'; d.id = 'sCampo'; d.innerHTML = '<div id="sCampoBody"></div>'; home.parentNode.appendChild(d);
    const hdr = gs('hdrComercial');
    if(hdr) hdr.insertAdjacentHTML('beforebegin', '<div class="sect-t" id="hdrCampo" style="display:none">Técnico</div><div class="tiles" id="grpCampo" style="display:none">'
      + '<div class="tile" id="tileCampo" onclick="openCampo()"><div class="ico">🔬</div><div class="tlab">Salidas de campo</div><div class="tsub">visitas técnicas con datos</div></div></div>');
  }
  if(typeof applyRoleUI === 'function'){ const _a = applyRoleUI; applyRoleUI = function(){ _a.apply(this, arguments);
    const v = puedeVer('campo'); ['hdrCampo', 'grpCampo'].forEach(id => { const el = gs(id); if(el) el.style.display = v ? '' : 'none'; }); }; }
  if(typeof refreshVista === 'function'){ const _r = refreshVista; refreshVista = function(){ const a = document.querySelector('.screen.active'); if(a && a.id === 'sCampo') return cpRender(); return _r.apply(this, arguments); }; }
})();

// ══════════════════════════════════════════════════════════
//  PORTADA SIMPLE (v193)
//  · Comercial: un solo botón grande, "Mi gestión", con cómo va el mes.
//  · Gerente:   "Hoy" (lo que espera su respuesta) + tres áreas: Comercial, Producción, Administración.
//  · Los demás roles (planta, supervisor, asesor) y el modo sin login ven la portada de siempre.
//  Las pantallas de adentro no cambian: el área muestra los mismos botones que antes estaban sueltos.
// ══════════════════════════════════════════════════════════
let _inArea = '';
const IN_AREAS = {
  com:  { ico: '🧭', tit: 'Comercial',      sub: 'equipo, cotizaciones, metas y viáticos', grupos: ['grpComercial', 'grpCampo'] },
  prod: { ico: '🏭', tit: 'Producción',     sub: 'órdenes de trabajo, productos e inventario', grupos: ['grpProduccion'] },
  adm:  { ico: '📊', tit: 'Administración', sub: 'finanzas, Directorio, caja y usuarios', grupos: ['grpAdmin'] }
};

function inModo(){
  if (typeof currentRol === 'undefined' || !currentRol) return '';
  if (typeof cmEsComercial === 'function' && cmEsComercial()) return 'com';
  if (currentRol === 'gerente') return 'ger';
  return '';
}

// Botones visibles de un área (copias de los de la portada, que ya respetan los permisos de cada uno).
function inTilesArea(k){
  const a = IN_AREAS[k]; if (!a) return [];
  const out = [];
  a.grupos.forEach(g => { const grp = gs(g); if (!grp) return;
    grp.querySelectorAll('.tile').forEach(t => { if (t.style.display === 'none') return;
      const c = t.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); c.style.display = ''; out.push(c.outerHTML); }); });
  if (k === 'adm' && typeof esGerente === 'function' && esGerente() && puedeVer('finanzas') && typeof finSetTab === 'function')
    out.splice(1, 0, `<div class="tile" onclick="openFinanzas();finSetTab('dir')"><div class="ico">🏛</div><div class="tlab">Directorio</div><div class="tsub">flujo proyectado y presupuesto</div></div>`);
  return out;
}

function openArea(k){
  const a = IN_AREAS[k]; if (!a) return; _inArea = k;
  showScreen('sArea', a.tit, a.sub, true); inRenderArea();
}
function inRenderArea(){
  const el = gs('sAreaBody'); if (!el) return; const k = _inArea, t = inTilesArea(k);
  el.innerHTML = (k === 'com' && puedeVer('visita') && canEdit() ? `<button class="btn btn-primary btn-block" style="font-size:16px;padding:13px;margin-bottom:12px" onclick="openVisitaRapida()">⚡ Registrar visita o contacto</button>` : '')
    + (t.length ? `<div class="tiles">${t.join('')}</div>` : '<div class="card"><div class="card-b" style="font-size:12px;color:var(--gray-500)">No tenés accesos en esta área.</div></div>');
}

// ── Lo que espera respuesta del gerente ──
function inPendientes(){
  const l = [];
  try { if (typeof gsBandeja === 'function'){ const b = gsBandeja();
    if (b.sol.length) l.push(['📨', `${b.sol.length} cotizaci${b.sol.length !== 1 ? 'ones' : 'ón'} por armar`, "openGestCom()", 'var(--red)']);
    if (b.gsc.length) l.push(['💎', `${b.gsc.length} cliente${b.gsc.length !== 1 ? 's' : ''} que compra${b.gsc.length !== 1 ? 'n' : ''} y nadie visita`, "openGestCom()", '#b54708']);
    if (b.rep.length) l.push(['⏰', `${b.rep.length} comercial${b.rep.length !== 1 ? 'es' : ''} con muchas reprogramaciones`, "openGestCom()", '#b54708']); } } catch (e) {}
  try { if (typeof getRend === 'function' && puedeVer('viaticos')){ const n = getRend().filter(r => r.estado === 'rendida').length;
    if (n) l.push(['🧾', `${n} rendici${n !== 1 ? 'ones' : 'ón'} de viáticos por liquidar`, "openViaticos()", '#b54708']); } } catch (e) {}
  try { if (typeof planDe === 'function' && typeof cmComerciales === 'function'){ const ym = String(hoy()).slice(0, 7);
    const sin = cmComerciales().filter(n => { const p = planDe(n, ym); return !p || !(p.items || []).length; });
    if (sin.length) l.push(['🎯', `${sin.length} comercial${sin.length !== 1 ? 'es' : ''} sin plan de ventas de ${finMesLbl(ym)}`, "_gst.gtab='equipo';openGestCom()", 'var(--gray-500)']); } } catch (e) {}
  try { if (typeof getOTs === 'function' && puedeVer('ot')){ const n = getOTs().filter(o => o.estado !== 'producida').length;
    if (n) l.push(['🏭', `${n} OT sin producir`, "openOTList(true)", 'var(--gray-500)']); } } catch (e) {}
  return l;
}

function inHomeHtml(modo){
  if (modo === 'com'){
    const yo = cmYo(); const h = hoy(), ym = h.slice(0, 7); const lin = [];
    try { const f = rankingMes(getVentas(), getMetas(), ym, _finComDe, finGs).find(x => cmMismo(x.comercial, yo));
      if (f && f.meta > 0) lin.push(`${finMesLbl(ym)}: <b style="color:${_mtColor(f.pct)}">${Math.round((f.pct || 0) * 100)}%</b> de la meta`); } catch (e) {}
    try { const n = getAgenda().filter(a => cmMismo(a.comercial, yo) && a.fecha === h && !cmEsSinDia(a) && a.estado !== 'hecha').length;
      const v = cmPendientes(getClientes(), yo, h).length;
      lin.push(`hoy ${n} visita${n !== 1 ? 's' : ''} agendada${n !== 1 ? 's' : ''}${v ? ` · <span style="color:var(--red)">${v} vencido${v !== 1 ? 's' : ''}</span>` : ''}`); } catch (e) {}
    return `<div class="tile" onclick="openGestion('inicio')" style="padding:26px 16px;margin-top:6px;border:2px solid var(--green)">
      <div class="ico" style="font-size:40px">🧭</div><div class="tlab" style="font-size:20px">Mi gestión</div>
      <div class="tsub" style="font-size:12.5px;margin-top:6px;line-height:1.6">${lin.join('<br>') || 'semana, metas, performance y clientes'}</div></div>`;
  }
  // Gerente
  const p = inPendientes();
  const hoyC = `<div class="card"><div class="card-h"><span>📌 Hoy</span><span style="font-weight:700;color:${p.length ? 'var(--red)' : 'var(--green)'}">${p.length || '✔'}</span></div><div>
    ${p.length ? p.map(x => `<div class="li" onclick="${x[2]}"><div class="li-t" style="font-size:13.5px">${x[0]} ${x[1]}</div><div class="li-chev" style="color:${x[3]}">›</div></div>`).join('')
      : '<div class="card-b" style="font-size:13px;color:var(--green);font-weight:600">✔ Nada esperando tu respuesta.</div>'}</div></div>`;
  const areas = Object.keys(IN_AREAS).filter(k => inTilesArea(k).length);
  return hoyC + `<div style="display:grid;gap:10px;margin-top:4px">${areas.map(k => { const a = IN_AREAS[k];
    return `<div class="tile" onclick="openArea('${k}')" style="display:flex;align-items:center;gap:14px;text-align:left;padding:16px 14px"><div class="ico" style="font-size:32px;margin:0">${a.ico}</div><div style="flex:1"><div class="tlab" style="font-size:16px">${a.tit}</div><div class="tsub">${a.sub}</div></div><div style="color:var(--green);font-weight:700;font-size:18px">›</div></div>`; }).join('')}</div>`;
}

function inPintarHome(){
  const home = gs('sHome'), box = gs('inHome'); if (!home || !box) return;
  const modo = inModo();
  home.classList.toggle('in-simple', !!modo);
  box.innerHTML = modo ? inHomeHtml(modo) : '';
}

(function inEnganchar(){
  if (typeof showScreen !== 'function') return;
  const home = gs('sHome');
  if (home && !gs('inHome')){
    const st = document.createElement('style');
    st.textContent = '#sHome.in-simple > *:not(.in-keep){display:none !important}';
    document.head.appendChild(st);
    // El logo y la versión quedan; todo lo demás de la portada se esconde en el modo simple.
    [...home.children].slice(0, 2).forEach(c => c.classList.add('in-keep'));
    const box = document.createElement('div'); box.id = 'inHome'; box.className = 'in-keep';
    home.children[1].insertAdjacentElement('afterend', box);
    const d = document.createElement('div'); d.className = 'screen'; d.id = 'sArea'; d.innerHTML = '<div id="sAreaBody"></div>'; home.parentNode.appendChild(d);
  }
  if (typeof applyRoleUI === 'function'){ const _a = applyRoleUI; applyRoleUI = function(){ const r = _a.apply(this, arguments); try { inPintarHome(); } catch (e) {} return r; }; }
  if (typeof renderHome === 'function'){ const _h = renderHome; renderHome = function(){ const r = _h.apply(this, arguments); try { inPintarHome(); } catch (e) {} return r; }; }
  if (typeof reopenScreen === 'function'){ const _r = reopenScreen; reopenScreen = function(id){ if (id === 'sArea') return openArea(_inArea); return _r.apply(this, arguments); }; }
  if (typeof refreshVista === 'function'){ const _rv = refreshVista; refreshVista = function(){ const a = document.querySelector('.screen.active');
    if (a && a.id === 'sArea') return inRenderArea(); if (a && a.id === 'sHome'){ try { inPintarHome(); } catch (e) {} } return _rv.apply(this, arguments); }; }
  // ← Volver dentro de Mi gestión sube un nivel (Armar ventas → Metas → menú) antes de salir de la pantalla.
  if (typeof navBack === 'function'){ const _nb = navBack; navBack = function(){ const a = document.querySelector('.screen.active');
    if (a && a.id === 'sGestion' && typeof _gst !== 'undefined' && typeof GS_PADRE !== 'undefined' && GS_PADRE[_gst.tab]){ gsSetTab(GS_PADRE[_gst.tab]); return; }
    return _nb.apply(this, arguments); }; }
})();

// ═════════════════════════════════════════════════════════════════
//  PLAN DEL MES DEL COMERCIAL (Mi gestión → 🎯 Mi plan)
//  Idea de Martín (03/12/2026): que cada comercial arme su estrategia para la
//  meta: a qué clientes les va a vender en el mes, cuánto y, si quiere, qué
//  productos. La app compara el plan con la meta antes de que empiece el mes y,
//  durante el mes, cada línea con lo facturado a ese cliente.
//  · Una fila por comercial por mes (tabla bio_planes).
//  · Montos CON IVA, igual que las metas y las ventas de la app.
//  · Al arrancar el mes el plan se congela solo en `inicial`: se puede seguir
//    corrigiendo, pero queda lo que se planificó al principio.
//  · El comercial edita el suyo; el gerente ve todos (y puede editar).
//    Los meses ya cerrados no se editan.
//  Cálculo puro arriba (probado en tests.html); pantallas abajo.
// ═════════════════════════════════════════════════════════════════

// ── cálculo puro ─────────────────────────────────────────────────
const PLAN_PROB = {
  seguro:   { lbl: 'Seguro',     ico: '🟢', col: '#067647', bg: '#ecfdf3' },
  probable: { lbl: 'Probable',   ico: '🟡', col: '#b54708', bg: '#fffaeb' },
  trabajar: { lbl: 'A trabajar', ico: '⚪', col: '#475467', bg: '#f2f4f7' }
};
const PLAN_PROB_ORDEN = ['seguro', 'probable', 'trabajar'];

function planNum(v){ const n = Number(v); return isFinite(n) ? n : 0; }
// Monto de una línea: la suma de sus productos (kg × precio/kg) si tiene; si no, el monto escrito.
function planMontoItem(it){
  const ps = (it && Array.isArray(it.productos)) ? it.productos.filter(p => p && (planNum(p.kg) > 0)) : [];
  if(ps.length) return Math.round(ps.reduce((a, p) => a + planNum(p.kg) * planNum(p.pkg), 0));
  return Math.round(planNum(it && it.monto));
}
// Totales del plan por probabilidad.
function planSuma(items){
  const t = { total: 0, seguro: 0, probable: 0, trabajar: 0, n: 0 };
  (items || []).forEach(it => { const m = planMontoItem(it); t.total += m; t.n++; const k = PLAN_PROB[it.prob] ? it.prob : 'trabajar'; t[k] += m; });
  return t;
}
// Ventas de un mes que corresponden al cliente de una línea (por id; un prospecto o una venta sin ficha, por nombre).
function planVentasItem(ventas, it, ym){
  const id = it && it.cliente_id, nom = String((it && it.cliente) || '').trim().toLowerCase();
  return (ventas || []).filter(v => String(v.fecha || '').slice(0, 7) === ym &&
    ((id && v.cliente_id === id) || (nom && String(v.cliente || '').trim().toLowerCase() === nom && (!v.cliente_id || !id))));
}
// Estado de una línea: vendido (≥ 95% de lo planificado), parcial, pendiente (mes en curso) o no vendido (mes cerrado).
function planEstadoItem(vendido, monto, mesCerrado){
  if(vendido > 0 && (monto <= 0 || vendido >= monto * 0.95)) return 'vendido';
  if(vendido > 0) return 'parcial';
  return mesCerrado ? 'no' : 'pendiente';
}
// Plan contra lo facturado en el mes.
//  cmp(v): nombre del comercial de una venta; gs(v,monto): monto en guaraníes.
function planCruce(plan, ventas, comercial, ym, cmp, gs, hoyIso){
  const g = gs || ((v, x) => Math.round(Number(x) || 0));
  const cerrado = String(hoyIso || '').slice(0, 7) > ym;
  const items = ((plan && plan.items) || []).map(it => {
    const vs = planVentasItem(ventas, it, ym), vendido = vs.reduce((a, v) => a + g(v, v.monto), 0), monto = planMontoItem(it);
    return { it, monto, vendido, estado: planEstadoItem(vendido, monto, cerrado), ventas: vs };
  });
  const usadas = new Set(); items.forEach(x => x.ventas.forEach(v => usadas.add(v)));
  const del = (ventas || []).filter(v => String(v.fecha || '').slice(0, 7) === ym && cmp(v) === comercial);
  const fueraV = del.filter(v => !usadas.has(v));
  const grupos = {};
  fueraV.forEach(v => { const k = v.cliente_id || ('n:' + String(v.cliente || 'Sin cliente').trim().toLowerCase());
    const gr = grupos[k] || (grupos[k] = { cliente_id: v.cliente_id || '', nombre: String(v.cliente || 'Sin cliente').trim(), total: 0 }); gr.total += g(v, v.monto); });
  const fuera = Object.values(grupos).sort((a, b) => b.total - a.total);
  const planificado = items.reduce((a, x) => a + x.monto, 0);
  const vendidoPlan = items.reduce((a, x) => a + x.vendido, 0);
  const facturado = del.reduce((a, v) => a + g(v, v.monto), 0);
  const nVend = items.filter(x => x.estado === 'vendido' || x.estado === 'parcial').length;
  return { items, fuera, planificado, vendidoPlan, facturado, fueraTotal: fuera.reduce((a, x) => a + x.total, 0), nVend, cerrado };
}
// Congela el plan al arrancar el mes: la primera vez que se lo ve o guarda desde el día 1, si tiene líneas.
function planFijarInicial(plan, hoyIso, ahoraIso){
  if(!plan || plan.inicial || !(plan.items || []).length) return false;
  if(String(hoyIso || '') < plan.mes + '-01') return false;
  plan.inicial = plan.items.map(it => ({ cliente_id: it.cliente_id || '', cliente: it.cliente || '', monto: planMontoItem(it), prob: it.prob || 'trabajar' }));
  plan.inicial_ts = ahoraIso || new Date().toISOString();
  return true;
}
function planYmSuma(ym, n){ const a = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + n; const y = a + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1; return y + '-' + String(mm).padStart(2, '0'); }

// ── datos y sincronización ───────────────────────────────────────
function getPlanes(){ return getArr('bio:planes'); }
function savePlanes(a){ setArr('bio:planes', a); }
function planRow(p){ return { id: p.id, comercial: p.comercial || '', mes: p.mes || '', items: Array.isArray(p.items) ? p.items : [], inicial: p.inicial || null, inicial_ts: p.inicial_ts || null, ts: p.ts || null }; }
function rowPlan(r){ const js = (x, d) => { if(typeof x === 'string'){ try{ return JSON.parse(x); }catch{ return d; } } return x == null ? d : x; };
  const it = js(r.items, []);
  return { id: r.id, comercial: r.comercial || '', mes: r.mes || '', items: Array.isArray(it) ? it : [], inicial: js(r.inicial, null), inicial_ts: r.inicial_ts || '', ts: r.ts || '', pending: false }; }
if(typeof SYNC_DEFS !== 'undefined') SYNC_DEFS.plan = { get: getPlanes, save: savePlanes, table: 'bio_planes', toRow: planRow, fromRow: rowPlan, criticos: ['items'] };

function planMismo(a, b){ return typeof cmMismo === 'function' ? cmMismo(a, b) : String(a || '') === String(b || ''); }
function planId(com, ym){ return metaId(com, 0).replace(/^META-0-/, 'PL-' + ym + '-'); }
function planDe(com, ym){ return getPlanes().find(p => p.mes === ym && planMismo(p.comercial, com)) || null; }
function planGuardar(p){ p.ts = new Date().toISOString(); p.pending = true; savePlanes([p, ...getPlanes().filter(x => x.id !== p.id)]); cloudPush('plan', p); }
function planMeta(com, ym){ try{ const f = getMetas().find(x => planMismo(x.comercial, com) && Number(x.anio) === Number(ym.slice(0, 4))); return metaDelMes(f, Number(ym.slice(5, 7))); }catch(e){ return 0; } }
function planPuedeEditar(com, ym){ if(ym < String(hoy()).slice(0, 7)) return false; return esGerente() || planMismo(cmYo(), com); }
// Si el mes ya arrancó y el plan no está congelado, se congela (y se sube).
function planAsegurarInicial(p){ if(p && planFijarInicial(p, hoy())) planGuardar(p); return p; }
function _plJs(s){ return esc(String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")); }
function planRefrescar(){ const a = document.querySelector('.screen.active'); if(!a) return;
  if(a.id === 'sGestion' && typeof gsRenderGestion === 'function') gsRenderGestion();
  else if(a.id === 'sGestComDet' && typeof gsRenderGestComDet === 'function') gsRenderGestComDet();
  else if(a.id === 'sGestCom' && typeof gsRenderGestCom === 'function') gsRenderGestCom();
  else if(typeof refreshVista === 'function') refreshVista(); }
// Promedio mensual de compra de un cliente en los 6 meses cerrados anteriores a ym (con IVA).
function planPromCliente(c, ym){
  if(!c) return 0; const desde = planYmSuma(ym, -6);
  const vs = cartVentasDe(getVentas(), c).filter(v => { const y = String(v.fecha || '').slice(0, 7); return y >= desde && y < ym; });
  return Math.round(vs.reduce((a, v) => a + finGs(v, v.monto), 0) / 6);
}

// ── pantalla del plan (comercial o gerente) ──────────────────────
let _plMes = {};   // mes elegido por comercial
function planMesSel(com){ return _plMes[cmNorm(com)] || String(hoy()).slice(0, 7); }
function planSetMes(com, ym){ _plMes[cmNorm(com)] = ym; planRefrescar(); }

function planHtml(com, propio){
  if(!com) return '<div class="card"><div class="card-b" style="font-size:12px;color:var(--gray-400)">Sin comercial.</div></div>';
  const ymHoy = String(hoy()).slice(0, 7), ym = planMesSel(com), p = planAsegurarInicial(planDe(com, ym));
  const edit = planPuedeEditar(com, ym), meta = planMeta(com, ym), items = (p && p.items) || [], t = planSuma(items);
  const yo = propio ? 'tu' : 'su', Yo = propio ? 'Tu' : 'Su';
  const meses = [planYmSuma(ymHoy, -3), planYmSuma(ymHoy, -2), planYmSuma(ymHoy, -1), ymHoy, planYmSuma(ymHoy, 1)];
  const arranco = ym <= ymHoy;
  const cr = arranco ? planCruce(p, getVentas(), cmNorm(com), ym, v => cmNorm(_finComDe(v)), finGs, hoy()) : null;
  const fmt = finGsFmt, pct = (a, b) => b > 0 ? Math.round(a / b * 100) + '%' : '—';
  const falta = meta - t.total;
  const barra = (() => { if(meta <= 0) return ''; const w = k => Math.max(0, Math.min(100, t[k] / meta * 100));
    return `<div style="height:12px;background:var(--gray-200);border-radius:6px;overflow:hidden;display:flex;margin:6px 0 3px">
      <div style="width:${w('seguro')}%;background:#12b76a"></div><div style="width:${w('probable')}%;background:#fdb022"></div><div style="width:${w('trabajar')}%;background:#98a2b3"></div></div>
      <div style="font-size:10.5px;color:var(--gray-500)">🟢 seguro ${fmt(t.seguro)} · 🟡 probable ${fmt(t.probable)} · ⚪ a trabajar ${fmt(t.trabajar)}</div>`; })();
  const kpi = (l, v, s, col) => `<div style="flex:1;min-width:105px"><div style="font-size:9.5px;color:var(--gray-500);font-weight:700">${l}</div><div style="font-size:16px;font-weight:800;${col ? 'color:' + col : ''}">${v}</div>${s ? `<div style="font-size:10px;color:var(--gray-400)">${s}</div>` : ''}</div>`;
  const msg = meta <= 0 ? `${Yo} meta de ${esc(finMesLbl(ym))} no está cargada: el plan se puede armar igual.`
    : (falta > 0 ? `${propio ? 'Te' : 'Le'} faltan <b>${fmt(falta)}</b> para cubrir la meta con el plan.` : `✔ El plan cubre la meta${t.seguro >= meta ? ', y con lo seguro alcanza' : `; lo seguro cubre el ${pct(t.seguro, meta)}`}.`);
  // líneas
  const EST = { vendido: ['✔ Vendido', '#067647', '#ecfdf3'], parcial: ['◐ Parcial', '#b54708', '#fffaeb'], pendiente: ['⏳ Pendiente', '#475467', '#f2f4f7'], no: ['✘ No vendido', '#b42318', '#fef3f2'] };
  const filas = (cr ? cr.items : items.map(it => ({ it, monto: planMontoItem(it), vendido: 0, estado: null })))
    .slice().sort((a, b) => PLAN_PROB_ORDEN.indexOf(a.it.prob) - PLAN_PROB_ORDEN.indexOf(b.it.prob) || b.monto - a.monto)
    .map(x => { const it = x.it, pr = PLAN_PROB[it.prob] || PLAN_PROB.trabajar, e = x.estado ? EST[x.estado] : null;
      const prods = (it.productos || []).filter(q => q && planNum(q.kg) > 0).map(q => esc(q.n) + ' ' + planNum(q.kg).toLocaleString('es-PY') + ' kg').join(' · ');
      return `<div class="li" ${edit ? `onclick="planItemModal('${_plJs(com)}','${ym}','${it.id}')"` : (it.cliente_id ? `onclick="openFicha('${it.cliente_id}')"` : '')}><div style="min-width:0;flex:1">
        <div class="li-t" style="font-size:13px">${pr.ico} ${esc(it.cliente || '—')}${!it.cliente_id ? ' <span style="font-size:10px;color:#6941c6">prospecto</span>' : ''}</div>
        ${prods ? `<div class="li-s">${prods}</div>` : ''}${it.nota ? `<div class="li-s" style="font-style:italic">${esc(it.nota)}</div>` : ''}
        ${e ? `<div class="li-s"><span style="font-weight:700;color:${e[1]};background:${e[2]};border-radius:5px;padding:0 6px">${e[0]}</span>${x.vendido ? ' facturado ' + fmt(x.vendido) : ''}</div>` : ''}</div>
        <div style="text-align:right;flex-shrink:0"><b style="font-size:13px">${fmt(x.monto)}</b>${edit ? '<div style="color:var(--green);font-size:11px;font-weight:600">editar ›</div>' : ''}</div></div>`; }).join('');
  const prev = planDe(com, planYmSuma(ym, -1));
  const ini = p && p.inicial ? p.inicial.reduce((a, x) => a + planNum(x.monto), 0) : null;
  return `<div class="card"><div class="card-h"><span>🎯 ${Yo} plan de ${esc(finMesLbl(ym))}</span>
      <select onchange="planSetMes('${_plJs(com)}',this.value)" style="width:auto;padding:4px 8px;font-size:12px" aria-label="Mes del plan">${meses.map(y => `<option value="${y}"${y === ym ? ' selected' : ''}>${esc(finMesLbl(y))}${y === ymHoy ? ' (este mes)' : ''}</option>`).join('')}</select></div>
    <div class="card-b">
      <div style="display:flex;gap:8px;flex-wrap:wrap">${kpi('META DEL MES', meta > 0 ? fmt(meta) : '—', 'con IVA')}${kpi('PLAN', fmt(t.total), t.n + ' cliente' + (t.n === 1 ? '' : 's') + (meta > 0 ? ' · ' + pct(t.total, meta) + ' de la meta' : ''), meta > 0 ? (t.total >= meta ? 'var(--green)' : '#b54708') : '')}${kpi('SEGURO', fmt(t.seguro), meta > 0 ? pct(t.seguro, meta) + ' de la meta' : '')}</div>
      ${barra}
      <div style="font-size:12.5px;margin-top:8px">${msg}</div>
      ${cr ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:8px;border-top:1px dashed var(--gray-200)">${kpi('FACTURADO EN EL MES', fmt(cr.facturado), meta > 0 ? pct(cr.facturado, meta) + ' de la meta' : '', 'var(--gray-800)')}${kpi('DE LO PLANIFICADO', fmt(cr.vendidoPlan), cr.nVend + ' de ' + cr.items.length + ' clientes con compra')}${kpi('FUERA DEL PLAN', fmt(cr.fueraTotal), cr.fuera.length + ' cliente' + (cr.fuera.length === 1 ? '' : 's'))}</div>` : ''}
      ${ini != null && Math.abs(ini - t.total) > 1 ? `<div style="font-size:11px;color:var(--gray-500);margin-top:6px">Plan al arrancar el mes: ${fmt(ini)} (${(p.inicial || []).length} clientes). Desde entonces ${t.total > ini ? 'subió' : 'bajó'} ${fmt(Math.abs(t.total - ini))}.</div>` : ''}
    </div></div>
    <div class="card"><div class="card-h"><span>Clientes del plan</span><span style="font-weight:500;color:var(--gray-400)">${t.n || ''}</span></div>
      ${filas || `<div class="card-b" style="font-size:12.5px;color:var(--gray-500)">${edit ? `Todavía no hay clientes en ${yo} plan de ${esc(finMesLbl(ym))}. Agregá a quién le vas a vender y cuánto.` : 'Sin plan cargado para este mes.'}</div>`}
      ${edit ? `<div style="padding:8px 12px 12px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-primary" style="flex:1" onclick="planItemModal('${_plJs(com)}','${ym}','')">＋ Agregar cliente</button>
        ${!items.length && prev && (prev.items || []).length ? `<button class="btn btn-sec" style="flex:1" onclick="planCopiarAnterior('${_plJs(com)}','${ym}')">⧉ Copiar de ${esc(finMesLbl(planYmSuma(ym, -1)))}</button>` : ''}</div>` : ''}
    </div>
    ${cr && cr.fuera.length ? `<div class="card"><div class="card-h"><span>Vendido fuera del plan</span><b>${fmt(cr.fueraTotal)}</b></div>${cr.fuera.map(x => `<div class="li" ${x.cliente_id ? `onclick="openFicha('${x.cliente_id}')"` : ''}><div class="li-t" style="font-size:13px">${esc(x.nombre)}</div><b style="font-size:12.5px">${fmt(x.total)}</b></div>`).join('')}</div>` : ''}
    <div style="font-size:10.5px;color:var(--gray-400);margin:-4px 4px 10px">Montos con IVA, como las metas. 🟢 seguro: ya está hablado · 🟡 probable · ⚪ a trabajar. Al arrancar el mes el plan queda guardado como estaba; se puede seguir corrigiendo.</div>`;
}

function planCopiarAnterior(com, ym){
  if(!planPuedeEditar(com, ym)) return;
  const prev = planDe(com, planYmSuma(ym, -1)); if(!prev) return;
  const p = planDe(com, ym) || { id: planId(com, ym), comercial: com, mes: ym, items: [] };
  const n = Date.now();
  p.items = (prev.items || []).map((it, i) => Object.assign({}, it, { id: 'it' + n + i, productos: (it.productos || []).map(q => Object.assign({}, q)) }));
  planGuardar(p); showToast('✓ Copiado: revisá los montos'); planRefrescar();
}

// ── editor de una línea ──────────────────────────────────────────
let _plEd = null;   // { com, ym, it }
function planItemModal(com, ym, itemId){
  if(!planPuedeEditar(com, ym)){ showToast('Este plan no se puede editar'); return; }
  const p = planDe(com, ym), it0 = itemId && p ? (p.items || []).find(x => x.id === itemId) : null;
  const it = it0 ? JSON.parse(JSON.stringify(it0)) : { id: 'it' + Date.now(), cliente_id: '', cliente: '', monto: '', prob: 'probable', productos: [], nota: '' };
  _plEd = { com, ym, it };
  const cart = (typeof cartDe === 'function' ? cartDe(com) : []).map(c => c.nombre);
  const otros = getClientes().filter(c => c.estado !== 'Perdido' && !cart.includes(c.nombre)).map(c => c.nombre);
  gs('modalBox').innerHTML = `<h3>🎯 ${it0 ? 'Editar cliente del plan' : 'Agregar cliente al plan'} · ${esc(finMesLbl(ym))}</h3>
    <label class="fl">Cliente</label><input id="plCli" list="plCliList" autocomplete="off" placeholder="Elegí de tu cartera o escribí un prospecto" value="${esc(it.cliente)}" oninput="planCliHint()">
    <datalist id="plCliList">${[...cart, ...otros].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div id="plCliHint" style="font-size:11px;color:var(--gray-500);margin-top:3px"></div>
    <label class="fl">¿Qué tan seguro?</label>
    <div style="display:flex;gap:6px">${PLAN_PROB_ORDEN.map(k => `<button type="button" id="plProb_${k}" onclick="planProbSet('${k}')" style="flex:1;border:1.5px solid ${PLAN_PROB[k].col};border-radius:8px;padding:7px 4px;font-size:12.5px;cursor:pointer;background:#fff;color:${PLAN_PROB[k].col}">${PLAN_PROB[k].ico} ${PLAN_PROB[k].lbl}</button>`).join('')}</div>
    <label class="fl">Productos <span style="font-weight:400;color:var(--gray-400)">(opcional: si los cargás, el monto se calcula solo)</span></label>
    <div id="plProds"></div>
    <button type="button" class="btn btn-sec" style="padding:6px 10px;font-size:12px" onclick="planProdAdd()">＋ Producto</button>
    <datalist id="plProdList">${precioList().map(q => `<option value="${esc(q.n)}">`).join('')}</datalist>
    <label class="fl">Monto del mes con IVA (₲)</label><input id="plMonto" type="number" inputmode="numeric" placeholder="0" value="${it.monto === '' ? '' : esc(planMontoItem(it))}">
    <label class="fl">Nota <span style="font-weight:400;color:var(--gray-400)">(opcional)</span></label><input id="plNota" placeholder="Ej: entra el lote de recría, pide 60 días" value="${esc(it.nota || '')}">
    <div class="row2" style="margin-top:12px">${it0 ? `<button class="btn btn-sec" style="color:var(--red)" onclick="planItemBorrar()">Quitar</button>` : `<button class="btn btn-sec" onclick="cerrarModal()">Cancelar</button>`}<button class="btn btn-primary" onclick="planItemGuardar()">Guardar</button></div>`;
  gs('modal').classList.add('show');
  planProbSet(it.prob || 'probable'); planProdPintar(); planCliHint();
}
function planProbSet(k){ if(!_plEd) return; _plEd.it.prob = k; PLAN_PROB_ORDEN.forEach(x => { const b = gs('plProb_' + x); if(!b) return; const on = x === k; b.style.background = on ? PLAN_PROB[x].col : '#fff'; b.style.color = on ? '#fff' : PLAN_PROB[x].col; }); }
function planCliHint(){
  const el = gs('plCliHint'); if(!el || !_plEd) return;
  const nom = String((gs('plCli') || {}).value || '').trim(), c = getClientes().find(x => String(x.nombre).trim().toLowerCase() === nom.toLowerCase());
  if(!nom){ el.textContent = ''; return; }
  if(!c){ el.innerHTML = '<span style="color:#6941c6">Prospecto: no está en la lista de clientes.</span>'; return; }
  const pr = planPromCliente(c, _plEd.ym), uc = cartUltimaCompra(getVentas(), c, hoy(), finGs);
  el.innerHTML = (pr ? 'Compra en promedio ' + finGsFmt(pr) + ' por mes (últimos 6 meses)' : 'Sin compras en los últimos 6 meses') + (uc ? ' · última compra ' + fmtFecha(uc.fecha) + ' (' + finGsFmt(uc.monto) + ')' : '')
    + (c.comercial && !planMismo(c.comercial, _plEd.com) ? ` · <span style="color:#b54708">es de ${esc(c.comercial)}</span>` : '');
}
function planProdSync(){ if(!_plEd) return; (_plEd.it.productos || []).forEach((q, i) => { const n = gs('plPn' + i), k = gs('plPk' + i), pk = gs('plPp' + i); if(n) q.n = n.value; if(k) q.kg = k.value; if(pk) q.pkg = pk.value; }); }
function planProdPintar(){
  const el = gs('plProds'); if(!el || !_plEd) return; const ps = _plEd.it.productos || (_plEd.it.productos = []);
  el.innerHTML = ps.map((q, i) => `<div style="display:flex;gap:5px;align-items:center;margin-bottom:5px">
      <input id="plPn${i}" list="plProdList" autocomplete="off" placeholder="Producto" value="${esc(q.n || '')}" style="flex:2;min-width:0" onchange="planProdElegido(${i})">
      <input id="plPk${i}" type="number" inputmode="numeric" placeholder="kg" value="${esc(q.kg == null ? '' : q.kg)}" style="flex:1;min-width:0" oninput="planProdTotal()">
      <input id="plPp${i}" type="number" inputmode="numeric" placeholder="₲/kg" value="${esc(q.pkg == null ? '' : q.pkg)}" style="flex:1;min-width:0" oninput="planProdTotal()" title="Precio por kg con IVA (lista contado)">
      <button type="button" onclick="planProdQuitar(${i})" style="border:none;background:none;color:var(--red);font-size:16px;cursor:pointer;flex-shrink:0" aria-label="Quitar producto">✕</button></div>`).join('')
    + (ps.length ? `<div id="plProdTot" style="font-size:11.5px;color:var(--gray-600);margin-bottom:4px"></div>` : '');
  planProdTotal();
}
function planProdAdd(){ planProdSync(); _plEd.it.productos.push({ n: '', kg: '', pkg: '' }); planProdPintar(); const i = _plEd.it.productos.length - 1; const el = gs('plPn' + i); if(el) el.focus(); }
function planProdQuitar(i){ planProdSync(); _plEd.it.productos.splice(i, 1); planProdPintar(); }
function planProdElegido(i){ planProdSync(); const q = _plEd.it.productos[i]; const pr = precioList().find(x => x.n === q.n); if(pr && !planNum(q.pkg)){ q.pkg = Math.round(pr.p0 || 0); const el = gs('plPp' + i); if(el) el.value = q.pkg; } planProdTotal(); }
function planProdTotal(){ planProdSync(); if(!_plEd) return; const ps = (_plEd.it.productos || []).filter(q => planNum(q.kg) > 0);
  const tot = gs('plProdTot'); const m = ps.length ? planMontoItem(_plEd.it) : null;
  if(tot) tot.textContent = ps.length ? 'Total de los productos: ' + finGsFmt(m) + ' · ' + ps.reduce((a, q) => a + planNum(q.kg), 0).toLocaleString('es-PY') + ' kg' : '';
  const mo = gs('plMonto'); if(mo && ps.length){ mo.value = m; mo.readOnly = true; mo.style.background = 'var(--gray-100)'; } else if(mo){ mo.readOnly = false; mo.style.background = ''; } }
function planItemGuardar(){
  if(!_plEd) return; planProdSync();
  const { com, ym, it } = _plEd;
  const nom = String(gs('plCli').value || '').trim(); if(!nom){ showToast('Elegí el cliente'); return; }
  const c = getClientes().find(x => String(x.nombre).trim().toLowerCase() === nom.toLowerCase());
  it.cliente = c ? c.nombre : nom; it.cliente_id = c ? c.id : '';
  it.productos = (it.productos || []).filter(q => String(q.n || '').trim() && planNum(q.kg) > 0).map(q => ({ n: String(q.n).trim(), kg: planNum(q.kg), pkg: Math.round(planNum(q.pkg)) }));
  it.monto = it.productos.length ? planMontoItem(it) : Math.round(planNum(gs('plMonto').value));
  if(!(it.monto > 0)){ showToast('Poné el monto (o los productos con kg y precio)'); return; }
  it.nota = String(gs('plNota').value || '').trim();
  const p = planDe(com, ym) || { id: planId(com, ym), comercial: com, mes: ym, items: [] };
  if((p.items || []).some(x => x.id !== it.id && ((it.cliente_id && x.cliente_id === it.cliente_id) || (!it.cliente_id && String(x.cliente).trim().toLowerCase() === it.cliente.toLowerCase())))){ showToast(it.cliente + ' ya está en el plan: editá esa línea'); return; }
  p.items = [...(p.items || []).filter(x => x.id !== it.id), it];
  planFijarInicial(p, hoy()); planGuardar(p); cerrarModal(); _plEd = null; showToast('✓ Plan guardado'); planRefrescar();
}
function planItemBorrar(){
  if(!_plEd) return; const { com, ym, it } = _plEd; const p = planDe(com, ym); if(!p) return;
  if(!confirm('¿Quitar ' + (it.cliente || 'este cliente') + ' del plan?')) return;
  p.items = (p.items || []).filter(x => x.id !== it.id); planGuardar(p); cerrarModal(); _plEd = null; planRefrescar();
}

// ── vista del equipo (gerente) ───────────────────────────────────
function planEquipoHtml(){
  if(!esGerente()) return '';
  try{
    const ymHoy = String(hoy()).slice(0, 7), ym = _plMes.__equipo || ymHoy, coms = cmComerciales(), ven = getVentas();
    const filas = coms.map(n => { const p = planDe(n, ym), t = planSuma((p && p.items) || []), meta = planMeta(n, ym);
      const fact = ym <= ymHoy ? facturadoMes(ven, cmNorm(n), ym, v => cmNorm(_finComDe(v)), finGs) : 0; return { n, t, meta, fact }; });
    const T = filas.reduce((a, f) => ({ meta: a.meta + f.meta, plan: a.plan + f.t.total, seg: a.seg + f.t.seguro, fact: a.fact + f.fact }), { meta: 0, plan: 0, seg: 0, fact: 0 });
    const ppto = (typeof DIR_PPTO !== 'undefined' && DIR_PPTO[ym]) ? DIR_PPTO[ym][0] : 0;
    const fmtM = v => (Math.round(v / 1e5) / 10).toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const pc = (a, b) => b > 0 ? Math.round(a / b * 100) + '%' : '—';
    const col = (a, b) => b <= 0 ? 'var(--gray-500)' : (a >= b ? 'var(--green)' : (a >= b * 0.8 ? '#b54708' : 'var(--red)'));
    const td = 'padding:5px 4px;text-align:right;white-space:nowrap';
    const meses = [planYmSuma(ymHoy, -1), ymHoy, planYmSuma(ymHoy, 1)];
    return `<div class="card"><div class="card-h"><span>🎯 Planes del equipo</span>
        <select onchange="_plMes.__equipo=this.value;planRefrescar()" style="width:auto;padding:4px 8px;font-size:12px" aria-label="Mes">${meses.map(y => `<option value="${y}"${y === ym ? ' selected' : ''}>${esc(finMesLbl(y))}</option>`).join('')}</select></div>
      <div style="overflow-x:auto;padding:0 8px 4px"><table style="width:100%;border-collapse:collapse;font-size:12px">
        <tr style="font-size:10px;color:var(--gray-500)"><th style="text-align:left;padding:4px">Comercial</th><th style="${td}">Meta</th><th style="${td}">Plan</th><th style="${td}">Seguro</th><th style="${td}">Plan/meta</th>${ym <= ymHoy ? `<th style="${td}">Facturado</th>` : ''}</tr>
        ${filas.map(f => `<tr style="border-top:1px solid var(--gray-100);cursor:pointer" onclick="_gst.ctab='plan';_plMes[cmNorm('${_plJs(f.n)}')]='${ym}';openGestComercial('${_plJs(f.n)}')"><td style="padding:5px 4px">${esc(f.n)}</td><td style="${td}">${f.meta ? fmtM(f.meta) : '—'}</td><td style="${td};font-weight:700">${f.t.n ? fmtM(f.t.total) : '<span style="color:var(--red);font-weight:600">sin plan</span>'}</td><td style="${td}">${f.t.n ? fmtM(f.t.seguro) : ''}</td><td style="${td};font-weight:700;color:${col(f.t.total, f.meta)}">${pc(f.t.total, f.meta)}</td>${ym <= ymHoy ? `<td style="${td}">${fmtM(f.fact)}</td>` : ''}</tr>`).join('')}
        <tr style="border-top:2px solid var(--gray-300);font-weight:800"><td style="padding:5px 4px">Equipo</td><td style="${td}">${fmtM(T.meta)}</td><td style="${td}">${fmtM(T.plan)}</td><td style="${td}">${fmtM(T.seg)}</td><td style="${td};color:${col(T.plan, T.meta)}">${pc(T.plan, T.meta)}</td>${ym <= ymHoy ? `<td style="${td}">${fmtM(T.fact)}</td>` : ''}</tr>
      </table></div>
      <div style="padding:2px 12px 10px;font-size:11px;color:var(--gray-500)">Millones de ₲ con IVA.${ppto ? ` Presupuesto del Directorio para ${esc(finMesLbl(ym))}: ${fmtM(ppto)} neto = ${fmtM(ppto * 1.1)} con IVA; los planes cubren el ${pc(T.plan, ppto * 1.1)}.` : ''} Tocá un comercial para ver su plan.</div></div>`;
  }catch(e){ return ''; }
}

// ── enganches: sincronización ────────────────────────────────────
(function planEnganchar(){
  if(typeof cloudPullAll !== 'function') return;
  const _cpa = cloudPullAll; cloudPullAll = async function(){ const r = await _cpa.apply(this, arguments); try{ await cloudPull('plan'); }catch(e){} return r; };
})();

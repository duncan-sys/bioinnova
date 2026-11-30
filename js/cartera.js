// ═════════════════════════════════════════════════════════════════
//  CARTERA DEL VENDEDOR · repaso de clientes · detalle del mes por cliente
//  Idea de Martín (30/11/2026):
//   · cada vendedor agrega sus clientes activos ("Mi cartera"); la app le
//     recuerda cómo está con cada uno (semáforo de contacto y compra);
//   · en la revisión mensual (Metas → Año) el gerente elige un mes y ve a qué
//     clientes le vendió, cuánto (con las facturas) y qué clientes de su
//     cartera no compraron.
//  La cartera NO es una tabla nueva: es el campo `comercial` del cliente (el
//  mismo que usan Mis clientes, el CRM y las alertas). El vendedor sólo puede
//  tomar clientes sin comercial; reasignar uno ajeno lo hace el gerente.
//  Cálculo puro arriba (probado en tests.html); pantallas abajo.
// ═════════════════════════════════════════════════════════════════

// ── cálculo puro ─────────────────────────────────────────────────
const CART_DEF = { contAm: 30, contRojo: 45, compraRojo: 60 };
// Umbrales (días) del semáforo, configurables por el gerente en Mínimos.
function cartCfg(cfg){
  const c = cfg || {};
  return { contAm: Number(c.cart_cont_am) || CART_DEF.contAm, contRojo: Number(c.cart_cont_rojo) || CART_DEF.contRojo, compraRojo: Number(c.cart_compra_rojo) || CART_DEF.compraRojo };
}
function cartDias(desde, hasta){
  if(!desde || !hasta) return null;
  const a = Date.parse(String(desde).slice(0, 10) + 'T00:00:00'), b = Date.parse(String(hasta).slice(0, 10) + 'T00:00:00');
  return isNaN(a) || isNaN(b) ? null : Math.round((b - a) / 86400000);
}
// Ventas de un cliente (por id; si la venta no tiene id, por nombre exacto).
function cartVentasDe(ventas, cliente){
  const id = cliente && cliente.id, nom = String((cliente && cliente.nombre) || '').trim().toLowerCase();
  return (ventas || []).filter(v => (id && v.cliente_id === id) || (!v.cliente_id && nom && String(v.cliente || '').trim().toLowerCase() === nom));
}
// Última compra hasta una fecha (inclusive): { fecha, monto } del día de la última factura.
function cartUltimaCompra(ventas, cliente, hastaIso, gs){
  const g = gs || ((r, v) => Math.round(Number(v) || 0));
  const vs = cartVentasDe(ventas, cliente).filter(v => v.fecha && (!hastaIso || String(v.fecha).slice(0, 10) <= hastaIso));
  if(!vs.length) return null;
  const f = vs.reduce((m, v) => String(v.fecha).slice(0, 10) > m ? String(v.fecha).slice(0, 10) : m, '');
  return { fecha: f, monto: vs.filter(v => String(v.fecha).slice(0, 10) === f).reduce((a, v) => a + g(v, v.monto), 0) };
}
// Semáforo de un cliente de la cartera.
//  verde: compró este mes, o contacto reciente y sin compra vencida
//  amarillo: más de contAm días sin contacto
//  rojo: más de contRojo días sin contacto (o nunca), o más de compraRojo días sin comprar
function cartEstado(cliente, ultContacto, ventas, hoyIso, cfg, gs){
  const k = cartCfg(cfg), ym = String(hoyIso).slice(0, 7);
  const uc = cartUltimaCompra(ventas, cliente, hoyIso, gs);
  const dC = cartDias(ultContacto, hoyIso), dV = uc ? cartDias(uc.fecha, hoyIso) : null;
  const comproMes = !!uc && uc.fecha.slice(0, 7) === ym;
  let nivel = 'verde', motivo = comproMes ? 'compró este mes' : 'al día';
  if(!comproMes){
    const motivos = [];
    if(dC == null){ nivel = 'rojo'; motivos.push('nunca contactado'); }
    else if(dC > k.contRojo){ nivel = 'rojo'; motivos.push(dC + ' días sin contacto'); }
    else if(dC > k.contAm){ nivel = 'amarillo'; motivos.push(dC + ' días sin contacto'); }
    if(dV != null && dV > k.compraRojo){ nivel = 'rojo'; motivos.push(dV + ' días sin comprar'); }
    if(motivos.length) motivo = motivos.join(' · ');
  }
  // Para ordenar: rojo primero, después amarillo; dentro, el más atrasado primero.
  const peso = { rojo: 0, amarillo: 1, verde: 2 }[nivel];
  const atraso = Math.max(dC == null ? 9999 : dC, dV == null ? 0 : dV);
  return { nivel, motivo, ultContacto: ultContacto || '', diasContacto: dC, ultCompra: uc, diasCompra: dV, comproMes, peso, atraso };
}
// Ventas de un comercial en un mes, agrupadas por cliente, de mayor a menor.
function cartVentasMes(ventas, comercial, ym, cmp, gs){
  const g = gs || ((r, v) => Math.round(Number(v) || 0));
  const grupos = {};
  (ventas || []).forEach(v => {
    if(String(v.fecha || '').slice(0, 7) !== ym || cmp(v) !== comercial) return;
    const key = v.cliente_id || ('n:' + String(v.cliente || 'Sin cliente').trim().toLowerCase());
    const gr = grupos[key] || (grupos[key] = { key, cliente_id: v.cliente_id || '', nombre: String(v.cliente || 'Sin cliente').trim(), total: 0, facturas: [] });
    const m = g(v, v.monto); gr.total += m;
    gr.facturas.push({ fecha: String(v.fecha).slice(0, 10), factura: v.factura || '', monto: m, concepto: v.concepto || '' });
  });
  return Object.values(grupos).map(x => { x.facturas.sort((a, b) => a.fecha.localeCompare(b.fecha)); return x; }).sort((a, b) => b.total - a.total);
}
// Clientes de la cartera (activos) sin ninguna compra en el mes, con su última compra hasta fin de ese mes.
function cartSinVentaMes(clientes, ventas, comercial, ym, mismo, gs){
  const eq = mismo || ((a, b) => String(a || '') === String(b || ''));
  const fin = ym + '-31';
  return (clientes || []).filter(c => eq(c.comercial, comercial) && c.estado !== 'Perdido' && c.estado !== 'Inactivo')
    .filter(c => !cartVentasDe(ventas, c).some(v => String(v.fecha || '').slice(0, 7) === ym))
    .map(c => ({ c, ultCompra: cartUltimaCompra(ventas, c, fin, gs) }))
    .sort((a, b) => String((b.ultCompra && b.ultCompra.fecha) || '').localeCompare(String((a.ultCompra && a.ultCompra.fecha) || '')) || String(a.c.nombre).localeCompare(String(b.c.nombre)));
}

// ── pantallas ────────────────────────────────────────────────────
const CART_COL = { verde: 'var(--green)', amarillo: '#b54708', rojo: 'var(--red)' };
const CART_BG = { verde: '#ecfdf3', amarillo: '#fffaeb', rojo: '#fef3f2' };
const CART_ICO = { verde: '🟢', amarillo: '🟡', rojo: '🔴' };
function _cartMismo(a, b){ return typeof cmMismo === 'function' ? cmMismo(a, b) : String(a || '') === String(b || ''); }
function cartDe(nombre){ return getClientes().filter(c => _cartMismo(c.comercial, nombre) && c.estado !== 'Perdido' && c.estado !== 'Inactivo'); }
function cartEstados(nombre){
  const h = hoy(), vis = getVisitas(), ven = getVentas(), cfg = getComCfg();
  return cartDe(nombre).map(c => ({ c, e: cartEstado(c, cmUltimoContacto(c, vis), ven, h, cfg, finGs) }))
    .sort((a, b) => a.e.peso - b.e.peso || b.e.atraso - a.e.atraso || String(a.c.nombre).localeCompare(String(b.c.nombre)));
}

// Mi tablero: el repaso de la cartera. Los lunes se presenta como repaso semanal.
function cartRepasoHtml(nombre, propio){
  try{
    const l = cartEstados(nombre);
    if(!l.length){
      return propio ? `<div class="card" style="border-left:4px solid var(--blue)"><div class="card-b" style="font-size:13px">🗂 <b>Armá tu cartera:</b> agregá los clientes activos que atendés para que la app te recuerde cómo estás con cada uno.
        <button class="btn btn-sec btn-block" style="margin-top:8px" onclick="cartAgregarModal()">＋ Agregar a mi cartera</button></div></div>` : '';
    }
    const n = { verde: 0, amarillo: 0, rojo: 0 }; l.forEach(x => n[x.e.nivel]++);
    const lunes = new Date(hoy() + 'T00:00:00').getDay() === 1;
    const atr = l.filter(x => x.e.nivel !== 'verde');
    const fila = x => `<div class="li" onclick="openFicha('${x.c.id}')" style="background:${CART_BG[x.e.nivel]}"><div style="min-width:0">
        <div class="li-t" style="font-size:13px">${CART_ICO[x.e.nivel]} ${esc(x.c.nombre)}</div>
        <div class="li-s" style="color:${CART_COL[x.e.nivel]};font-weight:600">${esc(x.e.motivo)}</div>
        <div class="li-s">${x.e.ultContacto ? 'último contacto ' + fmtFecha(x.e.ultContacto) : 'sin contactos'}${x.e.ultCompra ? ' · última compra ' + fmtFecha(x.e.ultCompra.fecha) + ' (' + finGsFmt(x.e.ultCompra.monto) + ')' : ' · nunca compró'}</div></div>
        ${propio ? `<button class="btn btn-sec" style="padding:5px 9px;font-size:12px;flex-shrink:0" onclick="event.stopPropagation();openVisitaRapida('${x.c.id}')">📞 Registrar</button>` : '<span style="color:var(--green);font-weight:700">›</span>'}</div>`;
    return `<div class="card" style="border-left:4px solid ${n.rojo ? 'var(--red)' : (n.amarillo ? '#b54708' : 'var(--green)')}">
      <div class="card-h"><span>🗂 ${lunes ? 'Repaso semanal de ' + (propio ? 'tu' : 'su') + ' cartera' : (propio ? 'Tu' : 'Su') + ' cartera'} · ${l.length} cliente${l.length === 1 ? '' : 's'}</span>
        <span style="font-size:12px;font-weight:600">🟢 ${n.verde} · 🟡 ${n.amarillo} · 🔴 ${n.rojo}</span></div>
      ${atr.length ? `<div style="padding:2px 12px 6px;font-size:11.5px;color:var(--gray-600)">${lunes ? 'Es lunes: repasá estos clientes y agendalos para la semana.' : 'Los que necesitan atención, del más atrasado al menos.'}</div><div>${atr.slice(0, 8).map(fila).join('')}</div>`
        : '<div class="card-b" style="font-size:12.5px;color:var(--green);font-weight:600">✔ Toda la cartera al día.</div>'}
      ${(atr.length > 8 || l.length > atr.length) ? `<details style="padding:4px 12px 8px"><summary style="font-size:12px;color:var(--gray-500);cursor:pointer">Ver toda la cartera (${l.length})</summary><div style="margin-top:6px">${l.map(fila).join('')}</div></details>` : ''}
      ${propio ? `<div style="padding:0 12px 10px"><span style="color:var(--green);font-weight:600;font-size:12px;cursor:pointer" onclick="cartAgregarModal()">＋ Agregar clientes a mi cartera</span></div>` : ''}
    </div>`;
  }catch(e){ return ''; }
}

// Agregar a mi cartera: clientes sin comercial asignado.
let _cartQ = '';
function cartAgregarModal(){
  _cartQ = '';
  gs('modalBox').innerHTML = `<h3>＋ Agregar a mi cartera</h3>
    <div style="font-size:12px;color:var(--gray-500);margin-bottom:6px">Clientes sin vendedor asignado. Si el que buscás ya es de otro vendedor, pedíselo a gerencia.</div>
    <input type="search" id="cartQ" placeholder="🔎 Buscar cliente…" oninput="_cartQ=this.value;cartListaPintar()" style="margin-bottom:8px">
    <div id="cartLista" style="max-height:52vh;overflow:auto"></div>
    <button class="btn btn-sec btn-block" style="margin-top:10px" onclick="cerrarModal();if(typeof reuRefrescar==='function')reuRefrescar()">Listo</button>`;
  gs('modal').classList.add('show'); cartListaPintar(); setTimeout(() => { const i = gs('cartQ'); if(i) i.focus(); }, 60);
}
function cartListaPintar(){
  const el = gs('cartLista'); if(!el) return;
  const yo = cmYo(), q = cmNorm(_cartQ || ''), ven = getVentas();
  const mios = getClientes().filter(c => _cartMismo(c.comercial, yo)).length;
  let l = getClientes().filter(c => !String(c.comercial || '').trim() && c.estado !== 'Perdido' && c.estado !== 'Inactivo');
  if(q) l = l.filter(c => cmNorm(c.nombre).includes(q));
  l = l.map(c => ({ c, u: cartUltimaCompra(ven, c, hoy(), finGs) })).sort((a, b) => String((b.u && b.u.fecha) || '').localeCompare(String((a.u && a.u.fecha) || '')) || String(a.c.nombre).localeCompare(String(b.c.nombre)));
  const mis = getClientes().filter(c => _cartMismo(c.comercial, yo)).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  const misHtml = mis.length ? `<details style="margin-bottom:8px;border:1px solid var(--gray-200);border-radius:8px;padding:6px 9px"><summary style="cursor:pointer;font-size:12.5px;font-weight:600">Tu cartera (${mis.length}) · quitar los que no atendés</summary>
      <div style="margin-top:4px">${mis.map(c => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px dashed var(--gray-200);font-size:12.5px"><span style="min-width:0">${esc(c.nombre)}</span><button class="btn btn-sec" style="padding:3px 8px;font-size:11px;color:var(--red);flex-shrink:0" onclick="cartSoltar('${c.id}')">Quitar</button></div>`).join('')}</div></details>` : '';
  el.innerHTML = misHtml + `<div style="font-size:11px;color:var(--gray-400);margin-bottom:4px">Tenés ${mios} en tu cartera · ${l.length} disponible${l.length === 1 ? '' : 's'}${q ? ' con esa búsqueda' : ''}</div>`
    + (l.slice(0, 60).map(x => `<div class="li" onclick="cartTomar('${x.c.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(x.c.nombre)}</div>
        <div class="li-s">${x.u ? 'última compra ' + fmtFecha(x.u.fecha) : 'sin compras registradas'}${x.c.ubicacion ? ' · ' + esc(x.c.ubicacion) : ''}</div></div><span style="color:var(--green);font-weight:700;font-size:13px">＋ Agregar</span></div>`).join('')
      || '<div style="font-size:12.5px;color:var(--gray-400);padding:8px 2px">No hay clientes sin vendedor con ese nombre.</div>');
}
function cartTomar(id){
  const yo = cmYo(); if(!yo){ showToast('Sin sesión'); return; }
  const cl = getClientes(), c = cl.find(x => x.id === id); if(!c) return;
  if(String(c.comercial || '').trim() && !_cartMismo(c.comercial, yo)){ showToast('Ya es de ' + c.comercial + ': pedíselo a gerencia'); return; }
  c.comercial = yo; c.ts = new Date().toISOString(); c.pending = true; saveClientes(cl); cloudPush('clientes', c);
  showToast('✓ ' + c.nombre + ' agregado a tu cartera'); cartListaPintar();
}

// Quitar de mi cartera: el cliente queda sin vendedor (lo puede tomar otro o reasignarlo gerencia).
function cartSoltar(id){
  const yo = cmYo(), cl = getClientes(), c = cl.find(x => x.id === id); if(!c) return;
  if(!_cartMismo(c.comercial, yo) && !esGerente()){ showToast('Ese cliente no es de tu cartera'); return; }
  if(!confirm('¿Quitar ' + c.nombre + ' de tu cartera?')) return;
  c.comercial = ''; c.ts = new Date().toISOString(); c.pending = true; saveClientes(cl); cloudPush('clientes', c);
  showToast('Quitado de tu cartera'); const d = document.querySelector('#cartLista details'); const abierto = d && d.open; cartListaPintar();
  if(abierto){ const d2 = document.querySelector('#cartLista details'); if(d2) d2.open = true; }
}

// Revisión mensual (Metas → Año): el mes elegido, por cliente.
function cartDetalleMesHtml(com, ym){
  if(!com || !ym) return '';
  const ven = getVentas(), vend = cartVentasMes(ven, com, ym, _finComDe, finGs);
  const sin = cartSinVentaMes(getClientes(), ven, com, ym, _cartMismo, finGs);
  const cart = cartDe(com), idsCart = new Set(cart.map(c => c.id));
  const total = vend.reduce((a, x) => a + x.total, 0);
  // Una venta sin ficha de cliente cuenta como de su cartera si el nombre coincide con un cliente de ella.
  const nomCart = new Set(cart.map(c => String(c.nombre || '').trim().toLowerCase()));
  const deCart = x => x.cliente_id ? idsCart.has(x.cliente_id) : nomCart.has(String(x.nombre || '').trim().toLowerCase());
  const enCart = vend.filter(deCart);
  const fuera = vend.filter(x => !deCart(x)).reduce((a, x) => a + x.total, 0);
  const vis = getVisitas();
  const kpi = (t, v, s) => `<div style="flex:1;min-width:110px"><div style="font-size:10px;color:var(--gray-400);font-weight:700">${t}</div><div style="font-weight:800;font-size:15px">${v}</div>${s ? `<div style="font-size:10px;color:var(--gray-400)">${s}</div>` : ''}</div>`;
  const anio = ym.slice(0, 4), hasta = String(hoy()).slice(0, 7);
  const meses = []; for(let m = 1; m <= 12; m++){ const y = anio + '-' + String(m).padStart(2, '0'); if(y <= hasta) meses.push(y); }
  return `<div class="card" id="mtDetCard"><div class="card-h"><span>🔎 Detalle por cliente</span>
      <select onchange="mtDetMes(this.value)" style="width:auto;padding:4px 8px;font-size:12px" aria-label="Mes del detalle">${meses.map(y => `<option value="${y}"${y === ym ? ' selected' : ''}>${esc(finMesLbl(y))}</option>`).join('')}</select></div>
    <div class="card-b">
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        ${kpi('FACTURADO EN ' + esc(finMesLbl(ym)).toUpperCase(), finGsFmt(total), vend.length + ' cliente' + (vend.length === 1 ? '' : 's') + ' con compra')}
        ${kpi('CARTERA QUE COMPRÓ', cart.length ? enCart.length + ' de ' + cart.length : '—', cart.length ? Math.round(enCart.length / cart.length * 100) + '% de sus clientes' : 'todavía no armó su cartera')}
        ${kpi('FUERA DE SU CARTERA', finGsFmt(fuera), 'clientes que no tiene asignados')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--gray-500);margin:6px 0 4px">LE VENDIÓ A</div>
      ${vend.length ? vend.map(x => `<details style="border-bottom:1px solid var(--gray-100);padding:6px 0"><summary style="cursor:pointer;display:flex;justify-content:space-between;gap:8px;font-size:13px">
          <span style="min-width:0">${esc(x.nombre)}${!deCart(x) ? ' <span style="font-size:10px;color:var(--gray-400)">fuera de cartera</span>' : ''}${!x.cliente_id ? ' <span style="font-size:10px;color:#b54708">sin ficha</span>' : ''}</span>
          <span style="flex-shrink:0;font-weight:700">${finGsFmt(x.total)} <span style="font-weight:400;color:var(--gray-400);font-size:11px">· ${x.facturas.length} fact.</span></span></summary>
          <div style="padding:4px 0 2px 10px">${x.facturas.map(f => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--gray-600);padding:2px 0"><span>${fmtFecha(f.fecha)}${f.factura ? ' · Fact. ' + esc(f.factura) : ''}${f.concepto ? ' · ' + esc(String(f.concepto).slice(0, 60)) : ''}</span><span>${finGsFmt(f.monto)}</span></div>`).join('')}
          ${x.cliente_id ? `<div style="margin-top:3px"><span style="color:var(--green);font-weight:600;font-size:12px;cursor:pointer" onclick="openFicha('${x.cliente_id}')">ver ficha del cliente ›</span></div>` : ''}</div></details>`).join('')
        : '<div style="font-size:12.5px;color:var(--gray-400)">Sin ventas en ese mes.</div>'}
      <div style="font-size:11px;font-weight:700;color:var(--gray-500);margin:12px 0 4px">CLIENTES DE SU CARTERA SIN COMPRA EN ${esc(finMesLbl(ym)).toUpperCase()} · ${sin.length}</div>
      ${sin.length ? sin.map(x => { const uc = cmUltimoContacto(x.c, vis); return `<div class="li" onclick="openFicha('${x.c.id}')"><div style="min-width:0"><div class="li-t" style="font-size:13px">${esc(x.c.nombre)}</div>
          <div class="li-s">${x.ultCompra ? 'última compra ' + fmtFecha(x.ultCompra.fecha) + ' (' + finGsFmt(x.ultCompra.monto) + ')' : 'nunca compró'} · ${uc ? 'último contacto ' + fmtFecha(uc) : 'sin contactos'}</div></div><span style="color:var(--green);font-weight:700">›</span></div>`; }).join('')
        : `<div style="font-size:12.5px;color:var(--gray-400)">${cart.length ? '✔ Todos los clientes de su cartera compraron ese mes.' : 'Todavía no armó su cartera de clientes.'}</div>`}
      <div style="font-size:10px;color:var(--gray-400);margin-top:8px">Montos con IVA. La cartera es la actual: un cliente agregado después aparece como "sin compra" en los meses anteriores.</div>
    </div></div>`;
}

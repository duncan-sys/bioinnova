// ══════════════════════════════════════════════════════════
//  PRODUCTO DE TERCERO (v195)
//  Un proveedor nos entrega el producto ya embolsado, con precio de premix todo incluido.
//  Sobre ese precio solo sumamos lo que se marque acá (bolsa, etiqueta, mano de obra, merma,
//  gastos administrativos) y después el margen, la comisión y el IVA, igual que cualquier producto.
//  No lleva flete. Se guarda como producto: aparece en la lista de precios y en las cotizaciones,
//  pero no en Formulaciones ni en las OT (no se fabrica acá).
// ══════════════════════════════════════════════════════════
let _terEd = null;

function terOpcionesIns(re, sel){
  // Bolsas y etiquetas casi no tienen nombre en el maestro de insumos: se toman de las fórmulas que las usan.
  const vistos = {}, ops = [];
  const add = (c, n) => { if (!c || vistos[c] || !re.test(n || '')) return; vistos[c] = 1; ops.push({ c, n }); };
  PL_FORMULAS.forEach(f => { if (f.tercero) return; (f.ins || []).forEach(i => { if (i.t === 'b') add(i.c, i.n); }); });
  insumosAll().forEach(i => add(i.c, i.n));
  ops.sort((a, b) => String(a.n).localeCompare(String(b.n)));
  return ops.map(i => `<option value="${esc(i.c)}"${i.c === sel ? ' selected' : ''}>${esc(i.n)} · ${gsFmt(insPrecio(i.c))}</option>`).join('');
}

function terProxCodigo(){
  let max = 0; getTerceros().forEach(t => { const m = /^TER-(\d+)$/i.exec(t.c || ''); if (m) max = Math.max(max, +m[1]); });
  return 'TER-' + String(max + 1).padStart(3, '0');
}

function terceroEditor(id){
  if (!puedeEditarFormula()) { showToast('Sin permiso'); return; }
  const t = id ? getTerceros().find(x => x.id === id) : null;
  const e = (t && t.extras) || {};
  const cfg = getCostCfg();
  _terEd = { id: t ? t.id : null, origKey: t ? precioKey(t) : null };
  const kg = t ? (Number(t.kg) || 40) : 40;
  const margen = t && t.margen != null ? t.margen * 100 : (cfg.margen || 0) * 100;
  const chk = (k, def) => (t ? !!e[k] : def) ? ' checked' : '';
  gs('modalBox').innerHTML = `<h3>${t ? 'Editar' : 'Nuevo'} producto de tercero</h3>
    <div style="font-size:11.5px;color:var(--gray-500);margin-bottom:6px">Viene embolsado de un proveedor. Solo se suma lo que marques abajo, más margen, comisión e IVA. Sin flete.</div>
    <label class="fl">Nombre</label><input id="terN" value="${t ? esc(t.n) : ''}" placeholder="ej. Premix XX - 40 kg" oninput="terPreview()">
    <div class="row2"><div><label class="fl">Código</label><input id="terC" value="${t ? esc(t.c) : terProxCodigo()}"></div><div><label class="fl">Kg por bolsa</label><input type="number" id="terKg" value="${kg}" oninput="terPreview()"></div></div>
    <label class="fl">Proveedor</label><input id="terProv" value="${t ? esc(t.proveedor || '') : ''}" placeholder="quién lo entrega">
    <label class="fl">Precio del proveedor <b>sin IVA</b></label>
    <div class="row2"><div><input type="number" id="terPrecio" value="${t ? (e.por_bolsa ? Math.round((t.precio_kg || 0) * kg) : t.precio_kg) : ''}" placeholder="₲" oninput="terPreview()"></div>
      <div><select id="terPor" onchange="terPreview()"><option value="kg"${e.por_bolsa ? '' : ' selected'}>por kg</option><option value="bolsa"${e.por_bolsa ? ' selected' : ''}>por bolsa</option></select></div></div>
    <div style="font-weight:700;font-size:12px;color:var(--green);margin:12px 0 4px">Qué le sumamos nosotros</div>
    <label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;flex:0 0 auto" id="terBolsaOn"${chk('bolsa', false)} onchange="terPreview()"> Bolsa</label>
    <select id="terBolsa" onchange="terPreview()" style="margin-bottom:4px">${terOpcionesIns(/bolsa/i, e.bolsa || 'INS030')}</select>
    <label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;flex:0 0 auto" id="terEtiqOn"${t ? (e.etiqueta ? ' checked' : '') : ' checked'} onchange="terPreview()"> Etiqueta</label>
    <select id="terEtiq" onchange="terPreview()" style="margin-bottom:4px">${terOpcionesIns(/etiq/i, e.etiqueta || 'INS075')}</select>
    <label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;flex:0 0 auto" id="terMano"${chk('mano', false)} onchange="terPreview()"> Mano de obra</label>
    <label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;flex:0 0 auto" id="terMerma"${chk('merma', false)} onchange="terPreview()"> Merma (${((cfg.merma || 0) * 100).toLocaleString('es-PY')}%)</label>
    <label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;flex:0 0 auto" id="terAdm"${t ? (e.adm !== false ? ' checked' : '') : ' checked'} onchange="terPreview()"> Gastos administrativos (${((cfg.gastos_adm || 0) * 100).toLocaleString('es-PY')}%)</label>
    <label class="fl">Margen %</label><input type="number" id="terMargen" step="0.01" value="${Math.round(margen * 100) / 100}" oninput="terPreview()">
    <div id="terPrev" style="font-size:12px;margin-top:10px;background:var(--gray-50,#f8fafc);border-radius:8px;padding:8px 10px"></div>
    <div class="row2" style="margin-top:12px"><button class="btn btn-sec" onclick="${t ? `terceroBorrar('${t.id}')` : 'cerrarModal()'}"${t ? ' style="color:var(--red)"' : ''}>${t ? 'Quitar' : 'Cancelar'}</button><button class="btn btn-primary" onclick="terceroGuardar()">Guardar</button></div>`;
  gs('modal').classList.add('show');
  terPreview();
}

// Lee el formulario y arma el registro (sin guardar).
function terLeer(){
  const kg = num(gs('terKg').value) || 40;
  const pr = num(gs('terPrecio').value) || 0, porBolsa = gs('terPor').value === 'bolsa';
  const extras = {
    bolsa: gs('terBolsaOn').checked ? gs('terBolsa').value : '',
    etiqueta: gs('terEtiqOn').checked ? gs('terEtiq').value : '',
    mano: gs('terMano').checked, mano_c: 'INS019',
    merma: gs('terMerma').checked, adm: gs('terAdm').checked, por_bolsa: porBolsa
  };
  const mg = gs('terMargen').value;
  return { c: (gs('terC').value || '').trim(), n: (gs('terN').value || '').trim(), kg, proveedor: (gs('terProv').value || '').trim(),
    precio_kg: porBolsa ? pr / kg : pr, margen: mg === '' ? null : num(mg) / 100, extras };
}

function terPreview(){
  const el = gs('terPrev'); if (!el) return;
  const r = terLeer();
  if (!r.precio_kg) { el.innerHTML = '<span style="color:var(--gray-400)">Poné el precio del proveedor para ver el costo y el precio.</span>'; return; }
  const f = terAFormula(r), c = costoTerceroKg(f), kg = r.kg;
  const m = r.margen != null ? r.margen : (getCostCfg().margen || 0);
  const p = cond => precioBaseKg(f, cond, m);
  const fila = (l, v) => v ? `<div style="display:flex;justify-content:space-between"><span>${l}</span><span>${gsFmt(Math.round(v))}/kg</span></div>` : '';
  el.innerHTML = fila('Proveedor', c.materias) + fila('Merma', c.merma) + fila('Bolsa', c.bolsa) + fila('Etiqueta', c.etiqueta) + fila('Mano de obra', c.mano_obra) + fila('Gastos adm.', c.gastos_adm)
    + `<div style="display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--gray-200);margin-top:3px;padding-top:3px"><span>Costo</span><span>${gsFmt(Math.round(c.costo_kg))}/kg · ${gsFmt(Math.round(c.costo_kg * kg))}/bolsa</span></div>`
    + `<div style="display:flex;justify-content:space-between;font-weight:700;color:var(--green);margin-top:3px"><span>Precio contado (con IVA)</span><span>${gsFmt(p('p0'))}/kg · ${gsFmt(p('p0') * kg)}/bolsa</span></div>`
    + `<div style="color:var(--gray-500);margin-top:2px">Crédito 30: ${gsFmt(p('p30'))} · 60: ${gsFmt(p('p60'))} · 90: ${gsFmt(p('p90'))} /kg</div>`;
}

function terceroGuardar(){
  if (!puedeEditarFormula()) { showToast('Sin permiso'); return; }
  const r = terLeer();
  if (!r.n) { showToast('Poné el nombre del producto'); return; }
  if (!r.precio_kg) { showToast('Poné el precio del proveedor'); return; }
  const key = precioKey(r);
  const choca = PL_FORMULAS.some(f => precioKey(f) === key && !f.tercero) || getTerceros().some(x => !x.borrado && precioKey(x) === key && x.id !== _terEd.id);
  if (choca) { showToast('Ya hay un producto con ese código/nombre'); return; }
  const rec = Object.assign({ id: _terEd.id || ('TER-' + Date.now()), borrado: false, ts: new Date().toISOString(), pending: true }, r);
  const ls = getTerceros(); saveTerceros(ls.some(x => x.id === rec.id) ? ls.map(x => x.id === rec.id ? rec : x) : [rec, ...ls]);
  if (typeof cloudPush === 'function') cloudPush('tercero', rec);
  cerrarModal(); showToast('✓ Producto de tercero guardado');
  try { renderProductosCat(); } catch (e) {}
}

function terceroBorrar(id){
  if (!puedeEditarFormula()) { showToast('Sin permiso'); return; }
  if (!confirm('¿Quitar este producto de tercero? Las cotizaciones ya hechas no cambian.')) return;
  const ls = getTerceros(), t = ls.find(x => x.id === id); if (!t) return;
  const rec = Object.assign({}, t, { borrado: true, ts: new Date().toISOString(), pending: true });
  saveTerceros(ls.map(x => x.id === id ? rec : x));
  if (typeof cloudPush === 'function') cloudPush('tercero', rec);
  cerrarModal(); showToast('Producto quitado');
  try { renderProductosCat(); } catch (e) {}
}

(function terEnganchar(){
  if (typeof cloudPullAll === 'function'){ const _cpa = cloudPullAll; cloudPullAll = async function(){ const r = await _cpa.apply(this, arguments); try { await cloudPull('tercero'); } catch (e) {} return r; }; }
})();

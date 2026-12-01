// ═════════════════════════════════════════════════════════════════
//  EXPORTAR FINANZAS COMPLETO — un Excel (.xlsx) con una hoja por tema,
//  para conciliar con SAP (pedido de Guillermo vía Martín, 01/12/2026).
//  Detalle fila por fila: facturas de venta y compra, CADA cobro y CADA pago
//  (los "abonos" de las cuotas), vencimientos, cheques, préstamos, sueldos,
//  clientes (con RUC) y proveedores (derivados: la app no tiene maestro).
//  xlsxBuild es puro (probado en tests.html): arma un .xlsx real (zip sin
//  compresión) sin librerías externas.
// ═════════════════════════════════════════════════════════════════

// ── generador .xlsx mínimo ───────────────────────────────────────
const _XL_CRC = (() => { const t = new Uint32Array(256); for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
function _xlCrc(b){ let c = 0xFFFFFFFF; for(let i = 0; i < b.length; i++) c = _XL_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function _xlZip(files){ // files: [{name, data:Uint8Array}] → Uint8Array (método "store")
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  files.forEach(f => {
    const nm = enc.encode(f.name), crc = _xlCrc(f.data), sz = f.data.length;
    const head = [0x50,0x4b,0x03,0x04, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0)];
    parts.push(new Uint8Array(head), nm, f.data);
    central.push(new Uint8Array([0x50,0x4b,0x01,0x02, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += head.length + nm.length + sz;
  });
  const cenSize = central.reduce((a, x) => a + x.length, 0);
  const end = new Uint8Array([0x50,0x4b,0x05,0x06, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cenSize), ...u32(off), ...u16(0)]);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0;
  all.forEach(x => { out.set(x, p); p += x.length; }); return out;
}
function _xlEsc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ''); }
function _xlCol(i){ let s = ''; i++; while(i > 0){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
// sheets: [{ name, cols:[{h, w, t:'n'|'d2'|'s'}], rows:[[...]] }]  ('n' = número con miles, 'd2' = 2 decimales)
function xlsxBuild(sheets){
  const enc = new TextEncoder(), files = [];
  const nombre = s => String(s).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31);
  files.push({ name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>') });
  files.push({ name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
  files.push({ name: 'xl/workbook.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
    + sheets.map((s, i) => `<sheet name="${_xlEsc(nombre(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>') });
  files.push({ name: 'xl/_rels/workbook.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) });
  // estilos: 0 normal · 1 encabezado (negrita, fondo) · 2 #,##0 · 3 #,##0.00
  files.push({ name: 'xl/styles.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>') });
  sheets.forEach((s, i) => {
    const cols = s.cols || [];
    const cell = (v, r, c, t) => {
      const ref = _xlCol(c) + r;
      if(v == null || v === '') return '';
      if(typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${t === 'n' ? ' s="2"' : (t === 'd2' ? ' s="3"' : '')}><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${_xlEsc(v)}</t></is></c>`;
    };
    let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    if(cols.length) x += '<cols>' + cols.map((c, j) => `<col min="${j + 1}" max="${j + 1}" width="${c.w || 14}" customWidth="1"/>`).join('') + '</cols>';
    x += '<sheetData><row r="1">' + cols.map((c, j) => `<c r="${_xlCol(j)}1" t="inlineStr" s="1"><is><t>${_xlEsc(c.h)}</t></is></c>`).join('') + '</row>';
    (s.rows || []).forEach((row, k) => { x += `<row r="${k + 2}">` + row.map((v, j) => cell(v, k + 2, j, (cols[j] || {}).t)).join('') + '</row>'; });
    x += '</sheetData>' + (cols.length && (s.rows || []).length ? `<autoFilter ref="A1:${_xlCol(cols.length - 1)}${(s.rows || []).length + 1}"/>` : '') + '</worksheet>';
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(x) });
  });
  return _xlZip(files);
}

// ── datos de Finanzas ────────────────────────────────────────────
function finExportHojas(){
  const H = hoy(), gsv = (r, v) => finGs(r, v);
  const cli = {}; getClientes().forEach(c => cli[c.id] = c);
  const cliDe = v => cli[v.cliente_id] || null;
  const estado = (r, pag) => { const s = finSaldo(r); return s <= 0 ? pag : ((r.cuotas || []).some(c => finCuotaSaldo(c) > 0 && String(c.venc) < H) ? 'Vencida' : 'Pendiente'); };
  const cobrado = r => (r.cuotas || []).reduce((a, cu) => a + (cu.abonos || []).reduce((b, x) => b + (Number(x.monto) || 0), 0), 0);
  const ventas = getVentas().slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.factura).localeCompare(String(b.factura)));
  const compras = getCompras().slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.factura).localeCompare(String(b.factura)));
  const M = [{ h: 'Moneda', w: 8 }, { h: 'TC', w: 9, t: 'd2' }];
  const hojas = [];
  hojas.push({ name: 'Ventas', cols: [{ h: 'Fecha', w: 11 }, { h: 'Factura', w: 18 }, { h: 'Cliente', w: 34 }, { h: 'RUC', w: 13 }, { h: 'Código cliente', w: 12 }, { h: 'Comercial', w: 20 }, { h: 'Concepto', w: 40 }, ...M, { h: 'Monto', w: 15, t: 'n' }, { h: 'Monto en Gs.', w: 15, t: 'n' }, { h: 'Condición', w: 12 }, { h: 'Cuotas', w: 7 }, { h: 'Cobrado', w: 15, t: 'n' }, { h: 'Saldo', w: 15, t: 'n' }, { h: 'Estado', w: 10 }, { h: 'Cotización', w: 10 }, { h: 'ID app', w: 18 }],
    rows: ventas.map(v => { const c = cliDe(v); return [v.fecha, v.factura, v.cliente, c && c.ruc || '', c && c.codigo || '', v.comercial, v.concepto, v.moneda, v.moneda === 'USD' ? v.tc : null, Number(v.monto) || 0, gsv(v, v.monto), v.cond, (v.cuotas || []).length, cobrado(v), finSaldo(v), estado(v, 'Cobrada'), v.cotiz_num != null ? v.cotiz_num : '', v.id]; }) });
  const cob = [];
  ventas.forEach(v => { const c = cliDe(v); (v.cuotas || []).forEach(cu => (cu.abonos || []).forEach(a => cob.push([a.fecha, v.factura, v.cliente, c && c.ruc || '', cu.n || '', cu.venc || '', v.moneda, Number(a.monto) || 0, gsv(v, a.monto), a.nota || '', v.id]))); });
  cob.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  hojas.push({ name: 'Cobros', cols: [{ h: 'Fecha cobro', w: 11 }, { h: 'Factura', w: 18 }, { h: 'Cliente', w: 34 }, { h: 'RUC', w: 13 }, { h: 'Cuota', w: 6 }, { h: 'Vencimiento', w: 11 }, { h: 'Moneda', w: 8 }, { h: 'Monto', w: 15, t: 'n' }, { h: 'Monto en Gs.', w: 15, t: 'n' }, { h: 'Nota / medio', w: 30 }, { h: 'ID venta', w: 18 }], rows: cob });
  const vto = [];
  ventas.forEach(v => (v.cuotas || []).forEach(cu => { const ab = (cu.abonos || []).reduce((a, x) => a + (Number(x.monto) || 0), 0); vto.push([v.factura, v.cliente, cu.n || '', cu.venc || '', v.moneda, Number(cu.monto) || 0, ab, finCuotaSaldo(cu), finCuotaSaldo(cu) <= 0 ? 'Cobrada' : (String(cu.venc) < H ? 'Vencida' : 'A vencer'), v.id]); }));
  hojas.push({ name: 'Vencimientos venta', cols: [{ h: 'Factura', w: 18 }, { h: 'Cliente', w: 34 }, { h: 'Cuota', w: 6 }, { h: 'Vencimiento', w: 11 }, { h: 'Moneda', w: 8 }, { h: 'Monto cuota', w: 15, t: 'n' }, { h: 'Cobrado', w: 15, t: 'n' }, { h: 'Saldo', w: 15, t: 'n' }, { h: 'Estado', w: 10 }, { h: 'ID venta', w: 18 }], rows: vto });
  hojas.push({ name: 'Compras', cols: [{ h: 'Fecha', w: 11 }, { h: 'Factura', w: 18 }, { h: 'Proveedor', w: 34 }, { h: 'Categoría', w: 16 }, { h: 'Concepto', w: 40 }, ...M, { h: 'Monto', w: 15, t: 'n' }, { h: 'Monto en Gs.', w: 15, t: 'n' }, { h: 'Condición', w: 12 }, { h: 'Cuotas', w: 7 }, { h: 'Pagado', w: 15, t: 'n' }, { h: 'Saldo', w: 15, t: 'n' }, { h: 'Estado', w: 10 }, { h: 'ID app', w: 18 }],
    rows: compras.map(c => [c.fecha, c.factura, c.proveedor, c.categoria, c.concepto, c.moneda, c.moneda === 'USD' ? c.tc : null, Number(c.monto) || 0, gsv(c, c.monto), c.cond, (c.cuotas || []).length, cobrado(c), finSaldo(c), estado(c, 'Pagada'), c.id]) });
  const pag = [];
  compras.forEach(c => (c.cuotas || []).forEach(cu => (cu.abonos || []).forEach(a => pag.push([a.fecha, c.factura, c.proveedor, c.categoria, cu.n || '', cu.venc || '', c.moneda, Number(a.monto) || 0, gsv(c, a.monto), a.nota || '', c.id]))));
  pag.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  hojas.push({ name: 'Pagos', cols: [{ h: 'Fecha pago', w: 11 }, { h: 'Factura', w: 18 }, { h: 'Proveedor', w: 34 }, { h: 'Categoría', w: 16 }, { h: 'Cuota', w: 6 }, { h: 'Vencimiento', w: 11 }, { h: 'Moneda', w: 8 }, { h: 'Monto', w: 15, t: 'n' }, { h: 'Monto en Gs.', w: 15, t: 'n' }, { h: 'Nota / medio', w: 30 }, { h: 'ID compra', w: 18 }], rows: pag });
  const ch = (typeof getCheques === 'function' ? getCheques() : []).slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  hojas.push({ name: 'Cheques', cols: [{ h: 'Fecha de caída', w: 12 }, { h: 'Emitido', w: 11 }, { h: 'Proveedor', w: 34 }, { h: 'Banco', w: 16 }, { h: 'Número', w: 12 }, { h: 'Factura', w: 18 }, { h: 'Moneda', w: 8 }, { h: 'Monto', w: 15, t: 'n' }, { h: 'Estado', w: 11 }, { h: 'Nota', w: 30 }, { h: 'ID app', w: 18 }],
    rows: ch.map(c => [c.fecha, c.emitido, c.proveedor, c.banco, c.num, c.factura, c.moneda, Number(c.monto) || 0, c.estado, c.nota, c.id]) });
  const pr = (typeof getPrestamos === 'function' ? getPrestamos() : []).slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  hojas.push({ name: 'Préstamos', cols: [{ h: 'Fecha', w: 11 }, { h: 'Concepto', w: 30 }, { h: 'Banco', w: 18 }, { h: 'Proveedor', w: 26 }, { h: 'Grupo', w: 10 }, { h: 'Tipo', w: 10 }, { h: 'Moneda', w: 8 }, { h: 'Monto', w: 15, t: 'n' }, { h: 'Cuotas', w: 7 }, { h: 'Hasta', w: 11 }, { h: 'Saldo', w: 15, t: 'n' }, { h: 'Estado', w: 10 }, { h: 'Nota', w: 30 }, { h: 'ID app', w: 18 }],
    rows: pr.map(p => [p.fecha, p.concepto, p.banco, p.proveedor, p.grupo, p.tipo, p.moneda, Number(p.monto) || 0, p.cuotas_n, p.hasta, Number(p.saldo) || 0, p.estado, p.nota, p.id]) });
  const su = (typeof getSueldos === 'function' ? getSueldos() : []).slice().sort((a, b) => String(a.periodo).localeCompare(String(b.periodo)));
  hojas.push({ name: 'Sueldos', cols: [{ h: 'Período', w: 9 }, { h: 'Fecha', w: 11 }, { h: 'Empleado', w: 28 }, { h: 'Base', w: 14, t: 'n' }, { h: 'Horas extra', w: 14, t: 'n' }, { h: 'Bonos', w: 14, t: 'n' }, { h: 'Descuentos', w: 14, t: 'n' }, { h: 'Total', w: 15, t: 'n' }, { h: 'Pagado', w: 15, t: 'n' }, { h: 'Saldo', w: 15, t: 'n' }, { h: 'ID app', w: 18 }],
    rows: su.map(s => [s.periodo, s.fecha, s.empleado, Number(s.base) || 0, Number(s.he_v) || 0, Number(s.bonos) || 0, Number(s.descuentos) || 0, Number(s.total) || 0, cobrado(s), finSaldo(s), s.id]) });
  // Clientes: el maestro de la app, con lo facturado y el saldo.
  const porCli = {}; ventas.forEach(v => { const k = v.cliente_id || ('n:' + String(v.cliente || '').trim().toLowerCase()); const g = porCli[k] || (porCli[k] = { n: 0, t: 0, s: 0 }); g.n++; g.t += gsv(v, v.monto); g.s += gsv(v, finSaldo(v)); });
  hojas.push({ name: 'Clientes', cols: [{ h: 'Código', w: 10 }, { h: 'Nombre', w: 36 }, { h: 'RUC', w: 13 }, { h: 'Estado CRM', w: 11 }, { h: 'Comercial', w: 20 }, { h: 'Teléfono', w: 14 }, { h: 'Email', w: 24 }, { h: 'Facturas', w: 8 }, { h: 'Facturado Gs.', w: 15, t: 'n' }, { h: 'Saldo Gs.', w: 15, t: 'n' }, { h: 'ID app', w: 18 }],
    rows: getClientes().slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map(c => { const g = porCli[c.id] || { n: 0, t: 0, s: 0 }; return [c.codigo, c.nombre, c.ruc, c.estado, c.comercial, c.tel, c.email, g.n, g.t, g.s, c.id]; }) });
  // Proveedores: la app no tiene maestro; se arma con los nombres usados en compras, cheques y préstamos.
  const prov = {}; const pv = n => { const k = String(n || '').trim(); if(!k) return null; return prov[k.toLowerCase()] || (prov[k.toLowerCase()] = { nom: k, n: 0, t: 0, s: 0, ch: 0, pr: 0 }); };
  compras.forEach(c => { const p = pv(c.proveedor); if(p){ p.n++; p.t += gsv(c, c.monto); p.s += gsv(c, finSaldo(c)); } });
  ch.forEach(c => { const p = pv(c.proveedor); if(p) p.ch++; }); pr.forEach(x => { const p = pv(x.proveedor); if(p) p.pr++; });
  hojas.push({ name: 'Proveedores', cols: [{ h: 'Proveedor (como figura en la app)', w: 38 }, { h: 'Facturas', w: 8 }, { h: 'Comprado Gs.', w: 15, t: 'n' }, { h: 'Saldo Gs.', w: 15, t: 'n' }, { h: 'Cheques', w: 8 }, { h: 'Préstamos', w: 9 }],
    rows: Object.values(prov).sort((a, b) => a.nom.localeCompare(b.nom)).map(p => [p.nom, p.n, p.t, p.s, p.ch, p.pr]) });
  const resumen = { name: 'Resumen', cols: [{ h: 'Hoja', w: 22 }, { h: 'Filas', w: 8 }, { h: 'Qué contiene', w: 90 }], rows: [
    ['Ventas', hojas[0].rows.length, 'Una fila por factura de venta, con RUC del cliente (si la venta está atada a la ficha), cobrado y saldo.'],
    ['Cobros', cob.length, 'Una fila por cobro registrado (abono a una cuota), con su fecha. Base para conciliar cobranzas.'],
    ['Vencimientos venta', vto.length, 'Una fila por cuota de cada venta: monto, cobrado y saldo (cuentas por cobrar).'],
    ['Compras', hojas[3].rows.length, 'Una fila por factura de compra o gasto, con pagado y saldo.'],
    ['Pagos', pag.length, 'Una fila por pago registrado a proveedores, con su fecha.'],
    ['Cheques', ch.length, 'Cheques emitidos, con fecha de caída y estado.'],
    ['Préstamos', pr.length, 'Préstamos bancarios y de proveedores.'],
    ['Sueldos', su.length, 'Liquidaciones de sueldos.'],
    ['Clientes', hojas[8].rows.length, 'Maestro de clientes de la app, con RUC y lo facturado.'],
    ['Proveedores', hojas[9].rows.length, 'La app no tiene maestro de proveedores: es la lista de nombres usados en compras, cheques y préstamos.'],
    ['', '', ''],
    ['Generado', '', fmtFecha(H) + ' · BioInnova app v' + (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '') + ' · montos tal como están cargados (con IVA); "Monto en Gs." convierte USD al tipo de cambio de cada documento.'] ] };
  return [resumen, ...hojas];
}
function finExportarTodo(){
  if(!esGerente()){ showToast('Sólo gerencia'); return; }
  try{
    const bytes = xlsxBuild(finExportHojas());
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'BioInnova_Finanzas_completo_' + hoy() + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    showToast('✓ Excel descargado');
  }catch(e){ showToast('No se pudo generar el Excel: ' + e.message); }
}

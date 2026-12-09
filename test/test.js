/*
 * Pruebas de Code.gs con servicios de Google simulados.
 * Uso: npm test   (o: TZ=America/Costa_Rica node test/test.js)
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { crearEntornoGAS } = require('../dev/gas-mock.js');

// Los objetos creados dentro del contexto vm tienen otro prototipo: se comparan como JSON.
const igual = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, msg);

const CODE = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');

function nuevoEntorno() {
  const env = crearEntornoGAS();
  const ctx = vm.createContext(Object.assign({ console }, env));
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });
  ctx.setup();
  return ctx;
}

function hoja(ctx, nombre) {
  return ctx._libro.getSheetByName(nombre);
}

/** Columna (1-based) de un encabezado en la hoja Registros. */
function col(ctx, header) {
  const sh = hoja(ctx, 'Registros');
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf(header) + 1;
}

function sinFechas(o, ruta = 'resultado') {
  if (Object.prototype.toString.call(o) === '[object Date]') throw new Error('Date en ' + ruta + ' (google.script.run no lo permite)');
  if (o && typeof o === 'object') Object.keys(o).forEach((k) => sinFechas(o[k], ruta + '.' + k));
}

const SIN_SEGURO = ['Pareja primera vez', 'Pareja control', 'Mediciones'];

const pruebas = [];
const prueba = (nombre, fn) => pruebas.push({ nombre, fn });

prueba('setup crea las hojas con tarifas, comisiones, seguro y descuento iniciales', () => {
  const ctx = nuevoEntorno();
  ctx.setup();
  const nombres = ctx._libro.getSheets().map((h) => h.getName());
  igual(nombres, ['Registros', 'Tarifas', 'Ubicaciones', 'Aseguradoras', 'Descuentos', 'Tipos de cita', 'Formas de pago', 'Config',
    'Eventos descartados', 'Seguimiento pacientes', 'Cambios de agenda', 'Agenda (foto)']);
  igual(ctx._libro.getSheets().filter((h) => h.isSheetHidden()).map((h) => h.getName()), ['Agenda (foto)']);
  const t = hoja(ctx, 'Tarifas');
  igual(t.getRange(1, 1, 6, 4).getValues(), [
    ['Tipo de cita', 'Escazú', 'Curridabat', 'Domicilio'],
    ['Primera vez', 50000, 40000, 35000],
    ['Control', 35000, 30000, 30000],
    ['Pareja primera vez', 47000, 35000, 30000],
    ['Pareja control', 32000, 27000, 25000],
    ['Mediciones', 14000, 'No aplica', 12000],
  ]);
  const reg = hoja(ctx, 'Registros');
  assert.strictEqual(reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()[0].length, 21);
  assert.strictEqual(hoja(ctx, 'Config').getLastRow(), 11, 'Config no debe duplicar claves');
  igual(hoja(ctx, 'Formas de pago').getRange(2, 1, 2, 1).getValues(), [['SINPE'], ['Tarjeta']]);
  igual(hoja(ctx, 'Ubicaciones').getRange(2, 1, 3, 3).getValues(), [
    ['Escazú', 'Andrea R.', 0.4],
    ['Curridabat', 'Raquel D.', 0.4],
    ['Domicilio', 'Andrea R.', 0.2],
  ]);
  igual(hoja(ctx, 'Ubicaciones').getRange(5, 1, 1, 3).getValues(), [['Virtual', '', 0]]);
  igual(hoja(ctx, 'Descuentos').getRange(2, 1, 3, 3).getValues(), [['VOLK', 0.1, 'Domicilio'], ['Convenio Bicell', 0.15, 'Escazú'], ['Regalía', 1, '']]);
});

prueba('setup sobre una hoja vieja completa vacíos sin pisar datos', () => {
  const env = crearEntornoGAS();
  const ctx = vm.createContext(Object.assign({ console }, env));
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });
  const libro = ctx._libro;
  const a = libro.insertSheet('Aseguradoras');
  a.getRange(1, 1, 2, 3).setValues([['Aseguradora', 'Monto por consulta', 'Activa'], ['Sana Sana', '', 'Sí']]);
  const u = libro.insertSheet('Ubicaciones');
  u.getRange(1, 1, 3, 5).setValues([
    ['Ubicación', 'Encargado / a quién se paga', '% comisión', 'Base de comisión', 'Activa'],
    ['Escazú', 'Andrea', '', 'Total facturado', 'Sí'],
    ['Curridabat', 'Encargado Curridabat', 0.35, 'Total facturado', 'Sí'],
  ]);
  ctx.setup();
  igual(a.getRange(1, 1, 2, 6).getValues(), [
    ['Aseguradora', 'Monto aseguradora', 'Activa', 'Monto paciente', 'Ubicaciones', 'Excepto tipos'],
    ['Sana Sana', 8500, 'Sí', 16000, 'Escazú', 'Pareja primera vez, Pareja control, Mediciones'],
  ]);
  igual(u.getRange(2, 1, 2, 3).getValues(), [['Escazú', 'Andrea', 0.4], ['Curridabat', 'Encargado Curridabat', 0.35]]);
  const b = ctx.getBootstrap();
  igual(b.cats.aseguradoras, [{ nombre: 'Sana Sana', monto: 8500, montoPaciente: 16000, ubicaciones: ['Escazú'], exceptoTipos: SIN_SEGURO }]);
});

prueba('sincronizarTarifas agrega ubicaciones nuevas sin perder montos ni recargar', () => {
  const ctx = nuevoEntorno();
  const t = hoja(ctx, 'Tarifas');
  t.getRange(3, 2).setValue(36000);
  hoja(ctx, 'Ubicaciones').getRange(5, 1, 1, 5).setValues([['Virtual', '', 0, 'Total facturado', 'Sí']]);
  ctx.sincronizarTarifas();
  const tar = ctx.tarifas_();
  assert.strictEqual(tar['Control']['Escazú'], 36000);
  assert.strictEqual(tar['Control']['Virtual'], null);
  assert.strictEqual(tar['Mediciones']['Curridabat'], false);
});

prueba('bootstrap entrega catálogos y nada con Date', () => {
  const ctx = nuevoEntorno();
  const b = ctx.getBootstrap();
  sinFechas(b);
  igual(b.cats.formas, ['SINPE', 'Tarjeta']);
  igual(b.cats.ubicaciones.map((u) => [u.nombre, u.porcentaje]), [['Escazú', 0.4], ['Curridabat', 0.4], ['Domicilio', 0.2], ['Virtual', 0]]);
  igual(b.cats.aseguradoras, [{ nombre: 'Sana Sana', monto: 8500, montoPaciente: 16000, ubicaciones: ['Escazú'], exceptoTipos: SIN_SEGURO }]);
  igual(b.cats.descuentos, [{ nombre: 'VOLK', porcentaje: 0.1, ubicaciones: ['Domicilio'], exceptoTipos: ['Mediciones'] },
    { nombre: 'Convenio Bicell', porcentaje: 0.15, ubicaciones: ['Escazú'], exceptoTipos: [] },
    { nombre: 'Regalía', porcentaje: 1, ubicaciones: [], exceptoTipos: [] }]);
  assert.strictEqual(b.tarifas['Primera vez']['Curridabat'], 40000);
  assert.strictEqual(b.tarifas['Mediciones']['Curridabat'], false);
  assert.strictEqual(b.cats.tipos.filter((t) => t.pareja).length, 2);
});

prueba('consulta simple: fecha real, hora texto, tarifa de lista', () => {
  const ctx = nuevoEntorno();
  const r = ctx.guardarRegistro({
    fecha: '2026-10-13', hora: '8:05', paciente: ' María Fernández ', tipo: 'Control', ubicacion: 'Escazú',
    conSeguro: false, pago1: 35000, forma1: 'SINPE',
  });
  sinFechas(r);
  assert.strictEqual(r.registro.paciente, 'María Fernández');
  assert.strictEqual(r.registro.hora, '08:05');
  assert.strictEqual(r.registro.totalFacturado, 35000);
  assert.strictEqual(r.registro.tarifa, 35000);
  const fila = hoja(ctx, 'Registros').getRange(2, 1, 1, 21).getValues()[0];
  assert.ok(Object.prototype.toString.call(fila[1]) === '[object Date]', 'Fecha debe guardarse como fecha');
  assert.strictEqual(fila[1].getDate(), 13);
  assert.strictEqual(fila[col(ctx, 'Con seguro') - 1], 'No');
  assert.strictEqual(r.recientes.length, 1);
  assert.strictEqual(r.pacientes[0].n, 'María Fernández');
});

prueba('pareja: cada persona en su propio registro, con la tarifa por persona y un solo pago', () => {
  const ctx = nuevoEntorno();
  const ana = ctx.guardarRegistro({
    fecha: '2026-10-14', paciente: 'Ana Solís', tipo: 'Pareja primera vez', ubicacion: 'Curridabat',
    pago1: 35000, forma1: 'SINPE',
  }).registro;
  igual([ana.tarifa, ana.totalFacturado], [35000, 35000]);
  assert.ok(!('paciente2' in ana) && !('pago2' in ana) && !('forma2' in ana));
  ctx.guardarRegistro({
    fecha: '2026-10-14', paciente: 'Luis Mora', tipo: 'Pareja primera vez', ubicacion: 'Curridabat', pago1: 35000, forma1: 'Tarjeta',
  });
  const r = ctx.getReporteMes('2026-10');
  igual([r.totales.consultas, r.totales.facturado], [2, 70000]);
  igual(r.formas.map((f) => [f.nombre, f.monto]), [['SINPE', 35000], ['Tarjeta', 35000]]);
  // La hoja ya no tiene las columnas de segunda persona ni segundo pago
  const reg = hoja(ctx, 'Registros');
  const cab = reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()[0];
  ['Paciente 2', 'Pago 2', 'Forma de pago 2'].forEach((h) => assert.ok(cab.indexOf(h) < 0, 'sobra ' + h));
});

prueba('reparar hojas: quita Paciente 2 / Pago 2 / Forma de pago 2 vacías y deja las que tienen datos', () => {
  const ctx = nuevoEntorno();
  ctx.guardarRegistro({ fecha: '2026-10-14', paciente: 'Ana', tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE' });
  const reg = hoja(ctx, 'Registros');
  const n = reg.getLastColumn();
  // Como una hoja de una versión anterior: con las tres columnas viejas al final
  reg.getRange(1, n + 1, 1, 3).setValues([['Paciente 2', 'Pago 2', 'Forma de pago 2']]);
  reg.getRange(2, n + 2).setValue(5000);
  ctx.setup();
  let cab = reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()[0];
  igual(['Paciente 2', 'Pago 2', 'Forma de pago 2'].map((h) => cab.indexOf(h) >= 0), [false, true, false]);
  assert.strictEqual(ctx.getRecientes(1)[0].pago1, 35000, 'los datos no se mueven');
  reg.getRange(2, cab.indexOf('Pago 2') + 1).setValue('');
  ctx.setup();
  cab = reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()[0];
  assert.ok(cab.indexOf('Pago 2') < 0);
  igual([ctx.getRecientes(1)[0].paciente, ctx.getRecientes(1)[0].totalFacturado], ['Ana', 35000]);
});

prueba('Sana Sana: 16 000 paciente + 8 500 aseguradora, solo en Escazú y no en pareja ni Mediciones', () => {
  const ctx = nuevoEntorno();
  const base = { fecha: '2026-10-14', paciente: 'Pedro', tipo: 'Control', conSeguro: true, aseguradora: 'Sana Sana',
    montoAseguradora: 8500, pago1: 16000, forma1: 'SINPE' };
  const r = ctx.guardarRegistro(Object.assign({ ubicacion: 'Escazú' }, base)).registro;
  assert.strictEqual(r.totalFacturado, 24500);
  assert.strictEqual(r.estadoAseguradora, 'Pendiente');
  assert.throws(() => ctx.guardarRegistro(Object.assign({ ubicacion: 'Curridabat' }, base)), /solo aplica en Escazú/);
  assert.throws(() => ctx.guardarRegistro(Object.assign({}, base, { ubicacion: 'Escazú', tipo: 'Mediciones' })),
    /Sana Sana no aplica a Mediciones/);
  assert.throws(() => ctx.guardarRegistro(Object.assign({}, base, { ubicacion: 'Escazú', tipo: 'Pareja control' })),
    /Sana Sana no aplica a Pareja control/);
  ctx.guardarRegistro(Object.assign({}, base, { ubicacion: 'Escazú', tipo: 'Primera vez' }));
});

prueba('Mediciones no se ofrece en Curridabat', () => {
  const ctx = nuevoEntorno();
  assert.throws(() => ctx.guardarRegistro({ fecha: '2026-10-14', paciente: 'X', tipo: 'Mediciones', ubicacion: 'Curridabat', pago1: 0 }),
    /Mediciones no se ofrece en Curridabat/);
});

prueba('descuento VOLK: 10% en Domicilio, no en Mediciones ni otras sedes', () => {
  const ctx = nuevoEntorno();
  const g = (d) => ctx.guardarRegistro(Object.assign({ fecha: '2026-10-14', paciente: 'X', forma1: 'SINPE', descuento: 'VOLK' }, d)).registro;
  const r = g({ tipo: 'Control', ubicacion: 'Domicilio', pago1: 27000 });
  assert.strictEqual(r.tarifa, 30000);
  assert.strictEqual(r.montoDescuento, 3000);
  assert.strictEqual(r.descuento, 'VOLK');
  const p = g({ tipo: 'Pareja control', ubicacion: 'Domicilio', pago1: 22500 });
  assert.strictEqual(p.tarifa, 25000);
  assert.strictEqual(p.montoDescuento, 2500);
  // Convenio Bicell: 15 % solo en Escazú
  const b = g({ tipo: 'Control', ubicacion: 'Escazú', descuento: 'Convenio Bicell', pago1: 29750 });
  igual([b.tarifa, b.montoDescuento, b.totalFacturado], [35000, 5250, 29750]);
  assert.throws(() => g({ tipo: 'Control', ubicacion: 'Curridabat', descuento: 'Convenio Bicell', pago1: 25500 }),
    /Convenio Bicell no aplica a Control en Curridabat/);
  // Regalía: 100 %, en cualquier sede y tipo; paga 0 y no genera comisión
  const rg = g({ tipo: 'Primera vez', ubicacion: 'Curridabat', descuento: 'Regalía', pago1: 0 });
  igual([rg.tarifa, rg.montoDescuento, rg.totalPaciente, rg.totalFacturado, rg.forma1], [40000, 40000, 0, 0, '']);
  // Virtual: sin tarifa, monto digitado y sin comisión
  const v = g({ tipo: 'Control', ubicacion: 'Virtual', descuento: '', pago1: 28000 });
  igual([v.tarifa, v.totalFacturado], [null, 28000]);
  assert.strictEqual(ctx.getReporteMes('2026-10').ubicaciones.find((u) => u.nombre === 'Virtual').comision, 0);
  assert.throws(() => g({ tipo: 'Mediciones', ubicacion: 'Domicilio', pago1: 12000 }), /VOLK no aplica a Mediciones/);
  assert.throws(() => g({ tipo: 'Control', ubicacion: 'Escazú', pago1: 31500 }), /no aplica a Control en Escazú/);
});

prueba('descuento puntual "Otro" con monto digitado', () => {
  const ctx = nuevoEntorno();
  const base = { fecha: '2026-10-02', paciente: 'Mónica', tipo: 'Primera vez', ubicacion: 'Escazú', forma1: 'SINPE', descuento: 'Otro' };
  const r = ctx.guardarRegistro(Object.assign({ montoDescuento: 10000, pago1: 40000 }, base)).registro;
  igual([r.tarifa, r.descuento, r.montoDescuento, r.totalFacturado], [50000, 'Otro', 10000, 40000]);
  assert.throws(() => ctx.guardarRegistro(Object.assign({ pago1: 40000 }, base)), /monto del descuento/);
});

prueba('validaciones', () => {
  const ctx = nuevoEntorno();
  const base = { fecha: '2026-10-13', paciente: 'X', tipo: 'Control', ubicacion: 'Escazú', pago1: 1000, forma1: 'SINPE' };
  const falla = (cambio, texto) => assert.throws(() => ctx.guardarRegistro(Object.assign({}, base, cambio)), (e) => e.message.includes(texto));
  falla({ fecha: '13/10/2026' }, 'fecha');
  falla({ paciente: ' ' }, 'nombre del paciente');
  falla({ conSeguro: true }, 'aseguradora');
  falla({ forma1: '' }, 'forma de pago');
  falla({ pago1: -5 }, 'montos válidos');
  falla({ hora: '8am' }, 'hora');
  // Paciente que no paga (cubre todo la aseguradora) es válido sin forma de pago
  ctx.guardarRegistro(Object.assign({}, base, { pago1: 0, forma1: '', conSeguro: true, aseguradora: 'Sana Sana', montoAseguradora: 20000 }));
});

prueba('editar y eliminar conservan la fila correcta', () => {
  const ctx = nuevoEntorno();
  const a = ctx.guardarRegistro({ fecha: '2026-10-01', paciente: 'A', tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE' }).registro;
  const b = ctx.guardarRegistro({ fecha: '2026-10-02', paciente: 'B', tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE' }).registro;
  const e = ctx.guardarRegistro(Object.assign({}, a, { id: a.id, paciente: 'A editada', pago1: 30000 })).registro;
  assert.strictEqual(e.id, a.id);
  assert.strictEqual(e.creado, a.creado);
  assert.strictEqual(hoja(ctx, 'Registros').getLastRow(), 3);
  assert.strictEqual(hoja(ctx, 'Registros').getRange(2, col(ctx, 'Paciente')).getValue(), 'A editada');
  const rest = ctx.eliminarRegistro(a.id);
  igual(rest.recientes.map((r) => r.id), [b.id]);
  assert.throws(() => ctx.guardarRegistro(Object.assign({}, a, { id: 'noexiste' })), /No se encontró/);
});

prueba('totales se recalculan si se editan montos directo en la hoja', () => {
  const ctx = nuevoEntorno();
  ctx.guardarRegistro({ fecha: '2026-10-01', paciente: 'A', tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE' });
  hoja(ctx, 'Registros').getRange(2, col(ctx, 'Pago 1')).setValue(40000);
  assert.strictEqual(ctx.getReporteMes('2026-10').totales.facturado, 40000);
});

/** Mes de ejemplo con las reglas reales. */
function mesDeEjemplo(ctx) {
  const g = (d) => ctx.guardarRegistro(Object.assign({ hora: '10:00', forma1: 'SINPE' }, d));
  g({ fecha: '2026-10-01', paciente: 'A', tipo: 'Primera vez', ubicacion: 'Escazú', pago1: 50000 });
  g({ fecha: '2026-10-02', paciente: 'B', tipo: 'Control', ubicacion: 'Escazú', pago1: 16000, conSeguro: true, aseguradora: 'Sana Sana', montoAseguradora: 8500 });
  g({ fecha: '2026-10-03', paciente: 'C', tipo: 'Control', ubicacion: 'Curridabat', pago1: 30000, forma1: 'Tarjeta' });
  g({ fecha: '2026-10-04', paciente: 'D', tipo: 'Pareja control', ubicacion: 'Domicilio', descuento: 'VOLK', pago1: 22500 });
  g({ fecha: '2026-10-04', paciente: 'E', tipo: 'Pareja control', ubicacion: 'Domicilio', descuento: 'VOLK', pago1: 22500, forma1: 'Tarjeta' });
  g({ fecha: '2026-11-01', paciente: 'F', tipo: 'Control', ubicacion: 'Escazú', pago1: 99999 });
}

prueba('reporte del mes: parte de cada sede, de Moni y por colaboradora', () => {
  const ctx = nuevoEntorno();
  mesDeEjemplo(ctx);
  const r = ctx.getReporteMes('2026-10');
  sinFechas(r);
  assert.strictEqual(r.etiqueta, 'Octubre 2026');
  const t = r.totales;
  igual([t.consultas, t.facturado, t.descuentos, t.porCobrar], [5, 149500, 5000, 8500]);
  igual(r.ubicaciones.map((u) => [u.nombre, u.facturado, u.comision, u.nutricionista]), [
    ['Escazú', 74500, 29800, 44700],
    ['Curridabat', 30000, 12000, 18000],
    ['Domicilio', 45000, 9000, 36000],
  ]);
  assert.strictEqual(t.comisiones, 50800);
  assert.strictEqual(t.neto, 98700);
  igual(r.encargados.map((e) => [e.nombre, e.ubicaciones, e.consultas, e.comision]), [
    ['Andrea R.', ['Escazú', 'Domicilio'], 4, 38800],
    ['Raquel D.', ['Curridabat'], 1, 12000],
  ]);
  igual(r.formas.map((f) => [f.nombre, f.monto]), [['SINPE', 88500], ['Tarjeta', 52500]]);

  // Base "Pago paciente" en Escazú: la comisión no incluye lo de la aseguradora
  hoja(ctx, 'Ubicaciones').getRange(2, 4).setValue('Pago paciente');
  assert.strictEqual(ctx.getReporteMes('2026-10').ubicaciones[0].comision, 26400);
  hoja(ctx, 'Ubicaciones').getRange(2, 4).setValue('Total facturado');

  const m = ctx.marcarEstadoAseguradora('2026-10', 'Sana Sana', 'Pendiente', 'Facturado');
  assert.strictEqual(m.cambiados, 1);
  assert.strictEqual(m.reporte.aseguradoras[0].Facturado, 8500);
  assert.strictEqual(m.reporte.totales.porCobrar, 8500);
  ctx.marcarEstadoAseguradora('2026-10', 'Sana Sana', 'Facturado', 'Pagado');
  assert.strictEqual(ctx.getReporteMes('2026-10').totales.porCobrar, 0);
});

prueba('montos escritos a mano en la hoja como texto', () => {
  const ctx = nuevoEntorno();
  igual(['35.000', '35,000', '₡ 35 000', '1.250.000', 35000, '', 'abc'].map(ctx.num_), [35000, 35000, 35000, 1250000, 35000, 0, 0]);
});

prueba('exportar reportes: general, sede, colaboradora y aseguradora', () => {
  const ctx = nuevoEntorno();
  mesDeEjemplo(ctx);
  const texto = (i) => {
    const sh = ctx._creados[i].getSheets()[0];
    return JSON.stringify(sh.getRange(1, 1, sh.getLastRow(), 8).getValues());
  };
  const casos = [
    [{ tipo: 'general' }, ['Monto para Moni', '98700', '"Comisiones",50800']],
    [{ tipo: 'sede', filtro: 'Curridabat' }, ['Monto a pagar a Raquel D.', '12000', 'Monto para Moni', '18000']],
    [{ tipo: 'encargado', filtro: 'Andrea R.' }, ['Resumen por sede', '["Escazú",2,74500,0.4,29800', '["Domicilio",2,45000,0.2,9000',
      '["Total",4,119500,"",38800', 'Total a pagar a Andrea R.', 'Consultas por tipo de cita',
      '["Tipo de cita","Escazú","Domicilio","Total"', '["Primera vez",1,0,1', '["Control",1,0,1', '["Pareja control",0,2,2',
      '["Total",2,2,4', 'Consultas con seguro', '["Sana Sana",1,0,1']],
    [{ tipo: 'aseguradora', filtro: 'Sana Sana' }, ['"B"', '8500', 'Total a cobrar a Sana Sana']],
  ];
  casos.forEach(([opc, esperado], i) => {
    const r = ctx.exportarReporte(Object.assign({ mes: '2026-10', nombres: true }, opc));
    assert.ok(r.pdf.includes('format=pdf'));
    const tx = texto(i);
    assert.ok(tx.includes('Hábitos con propósito'));
    esperado.forEach((e) => assert.ok(tx.includes(e), opc.tipo + ': falta ' + e + '\n' + tx));
  });
  assert.ok(ctx.exportarReporte({ tipo: 'encargado', filtro: 'Raquel D.', mes: '2026-10', nombres: false }).nombre.startsWith('Raquel D. · '));
  assert.ok(!texto(4).includes('"C"'), 'sin nombres de pacientes');
  // El reporte general trae el detalle de todas las consultas, con o sin nombres
  ['"A"', '"B"', '"C"', '"D', 'Detalle de consultas'].forEach((n) => assert.ok(texto(0).includes(n), 'general: falta ' + n));
  ctx.exportarReporte({ tipo: 'general', mes: '2026-10', nombres: false });
  assert.ok(texto(5).includes('Detalle de consultas') && !texto(5).includes('"A"') && !texto(0).includes('"F"'), 'general sin nombres y solo el mes');
  // La liquidación por persona es solo el resumen: sin detalle ni nombres de pacientes
  assert.ok(!texto(2).includes('"A"') && !texto(2).includes('"D"') && !texto(2).includes('Detalle'));
});

prueba('importar registros desde la pestaña Importar: por nombre de columna y sin duplicar', () => {
  const ctx = nuevoEntorno();
  // Registros con columnas en otro orden (como una hoja creada con una versión anterior)
  const reg = hoja(ctx, 'Registros');
  const cab = reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()[0];
  const movidas = cab.filter((h) => h !== 'Descuento' && h !== 'Monto descuento').concat(['Descuento', 'Monto descuento']);
  reg.getRange(1, 1, 1, movidas.length).setValues([movidas]);

  const imp = ctx._libro.insertSheet('Importar');
  imp.getRange(1, 1, 3, 9).setValues([
    ['ID', 'Fecha', 'Paciente', 'Tipo de cita', 'Ubicación', 'Descuento', 'Pago 1', 'Forma de pago 1', 'Con seguro'],
    ['H0001', new Date(2026, 8, 7), 'Carlos', 'Primera vez', 'Domicilio', 'VOLK', 31500, 'Tarjeta', 'No'],
    ['H0002', '2026-09-26', 'Paula', 'Control', 'Escazú', '', 35000, 'SINPE', 'No'],
  ]);
  const r1 = ctx.importarDesdeHoja_('Importar');
  assert.strictEqual(r1.importados, 2);
  const regs = ctx.getRecientes(10);
  const carlos = regs.find((r) => r.id === 'H0001');
  igual([carlos.fecha, carlos.descuento, carlos.pago1, carlos.forma1, carlos.ubicacion], ['2026-09-07', 'VOLK', 31500, 'Tarjeta', 'Domicilio']);
  assert.strictEqual(regs.find((r) => r.id === 'H0002').fecha, '2026-09-26');
  assert.strictEqual(reg.getRange(2, movidas.indexOf('Descuento') + 1).getValue(), 'VOLK');

  const r2 = ctx.importarDesdeHoja_('Importar');
  igual([r2.importados, r2.repetidos], [0, 2]);
  assert.strictEqual(ctx.getReporteMes('2026-09').totales.facturado, 66500);
});

prueba('eventos de Google: sugerencias de paciente, tipo y ubicación', () => {
  const ctx = nuevoEntorno();
  const { eventos, error } = ctx.getEventos('2026-10-13');
  assert.strictEqual(error, '');
  sinFechas(eventos);
  const por = (h) => eventos.find((e) => e.hora === h);
  igual(pick(por('08:00')), { paciente: 'María Fernández', tipo: 'Control', ubicacion: 'Escazú' });
  igual(pick(por('09:30')), { paciente: 'Laura Jiménez', tipo: 'Primera vez', ubicacion: 'Escazú' });
  igual(pick(por('11:00')), { paciente: 'Ana Solís y Luis Mora', tipo: 'Pareja primera vez', ubicacion: 'Curridabat' });
  igual(pick(por('14:00')), { paciente: 'Sofía Rojas', tipo: 'Control', ubicacion: 'Curridabat' });
  igual(pick(por('16:00')), { paciente: 'Carlos Vargas', tipo: 'Mediciones', ubicacion: 'Domicilio' });
  assert.strictEqual(por('11:00').horaFin, '13:00');

  // Marcar como registrado
  const ev = por('08:00');
  ctx.guardarRegistro({ fecha: '2026-10-13', paciente: 'María', tipo: 'Control', ubicacion: 'Escazú', pago1: 0, eventoId: ev.id });
  assert.strictEqual(ctx.getEventos('2026-10-13').eventos.find((e) => e.hora === '08:00').registrado, true);

  // Filtro por palabra clave
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'Solo eventos que contengan') + 1;
  cfg.getRange(fila, 2).setValue('control');
  assert.strictEqual(ctx.getEventos('2026-10-13').eventos.length, 2);
});

prueba('un calendario por sede: la ubicación sale del calendario', () => {
  const ctx = nuevoEntorno();
  ctx._eventosPorCalendario['Escazú HCP'] = [[9, 0, 60, 'Laura Jiménez - Control', ''], [11, 0, 60, 'Pedro Soto primera vez Curridabat', '']];
  ctx._eventosPorCalendario['abc123@group.calendar.google.com'] = [[10, 0, 120, 'Ana y Luis pareja control', '']];
  const u = hoja(ctx, 'Ubicaciones');
  const cab = u.getRange(1, 1, 1, u.getLastColumn()).getValues()[0];
  const col = cab.indexOf('Calendario') + 1;
  assert.ok(col > 0, 'Ubicaciones tiene la columna Calendario');
  u.getRange(2, col).setValue('Escazú HCP');
  u.getRange(3, col).setValue('abc123@group.calendar.google.com');
  u.getRange(4, col).setValue('Domicilio que no existe');

  const r = ctx.getEventos('2026-11-10');
  igual(r.eventos.map((e) => [e.hora, e.ubicacion, e.paciente, e.tipo]), [
    ['09:00', 'Escazú', 'Laura Jiménez', 'Control'],
    ['10:00', 'Curridabat', 'Ana y Luis', 'Pareja control'],
    // El calendario de la sede manda aunque el título diga otra sede
    ['11:00', 'Escazú', 'Pedro Soto', 'Primera vez'],
  ]);
  assert.ok(r.error.includes('Domicilio que no existe'), 'avisa del calendario que no encuentra');
  // Con calendarios por sede ya no se lee el principal
  assert.ok(!r.eventos.some((e) => e.titulo === 'Gimnasio'));
});

prueba('por registrar: citas pasadas que faltan, sin las registradas, importadas ni descartadas', () => {
  const ctx = nuevoEntorno();
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'Días hacia atrás para pendientes') + 1;
  cfg.getRange(fila, 2).setValue(3);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hoy = new Date();
  const ayer = iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1));
  const antier = iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 2));

  const r = ctx.getPendientes();
  assert.strictEqual(r.dias, 3);
  sinFechas(r);
  assert.ok(r.pendientes.every((e) => e.inicioMs <= Date.now()), 'solo citas que ya empezaron');
  assert.strictEqual(r.pendientes[0].fecha >= r.pendientes[r.pendientes.length - 1].fecha, true, 'lo más reciente primero');
  const deAyer = r.pendientes.filter((e) => e.fecha === ayer);
  assert.strictEqual(deAyer.length, 5, '"Gimnasio" no parece cita');
  assert.ok(r.ocultos.some((e) => e.fecha === ayer && e.titulo === 'Gimnasio' && e.noEsCita === 'Dice "gimnasio"'));

  // 1) registrada desde el calendario (con ID de evento)
  const maria = deAyer.find((e) => e.hora === '08:00');
  ctx.guardarRegistro({ fecha: ayer, paciente: maria.paciente, tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE', eventoId: maria.id });
  // 2) importada del Excel: sin ID de evento, mismo día y mismo nombre (más completo)
  ctx.guardarRegistro({ fecha: ayer, paciente: 'Laura Jiménez Mora', tipo: 'Primera vez', ubicacion: 'Escazú', pago1: 50000, forma1: 'SINPE' });
  // 3) descartada: no se presentó
  const carlos = deAyer.find((e) => e.hora === '16:00');
  const tras = ctx.descartarEvento(carlos, 'No se presentó');
  const quedan = tras.pendientes.filter((e) => e.fecha === ayer).map((e) => e.hora);
  igual(quedan, ['14:00', '11:00']);
  // El mismo nombre en otro día no cuenta como registrado
  assert.ok(tras.pendientes.some((e) => e.fecha === antier && e.paciente === 'Laura Jiménez'));
  // En "Citas del día" la descartada se marca y las registradas salen con ✓
  const dia = ctx.getEventos(ayer).eventos;
  assert.strictEqual(dia.find((e) => e.hora === '16:00').descartado, 'No se presentó');
  assert.strictEqual(dia.find((e) => e.hora === '09:30').registrado, true);
});

prueba('no registradas: solo citas, no reuniones ni eventos personales', () => {
  const ctx = nuevoEntorno();
  ctx._eventosPorCalendario['Escazú HCP'] = [
    [8, 0, 60, 'Laura Jiménez - Control', ''],          // tipo en el título → cita
    [9, 0, 60, 'Michelle', ''],                          // un solo nombre, pero ya es paciente → cita
    [10, 0, 60, 'Pedro Soto', ''],                       // nombre y apellido → cita
    [11, 0, 60, 'Reunión con Andrea DS', ''],            // palabra "reunión" → no
    [12, 0, 60, 'Almuerzo', ''],                         // palabra "almuerzo" → no
    [13, 0, 60, 'Revisión de contenido Instagram', ''],  // palabra "contenido" → no
    [14, 0, 60, 'Sesión equipo HCP', '', 3],             // invitados sin tipo de cita → no
    [15, 0, 60, 'Ana Solís - control', '', 1],           // invitados pero dice el tipo → cita
    [16, 0, 60, 'Equipo marketing', ''],                 // dos palabras sin palabra de la lista: pasa como cita
    [17, 0, 60, 'Mentoría', ''],                          // una palabra, no es paciente → no
  ];
  const u = hoja(ctx, 'Ubicaciones');
  const col = u.getRange(1, 1, 1, u.getLastColumn()).getValues()[0].indexOf('Calendario') + 1;
  u.getRange(2, col).setValue('Escazú HCP');
  const cfg = hoja(ctx, 'Config');
  const filaDias = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'Días hacia atrás para pendientes') + 1;
  cfg.getRange(filaDias, 2).setValue(1);
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const ayerIso = ayer.getFullYear() + '-' + String(ayer.getMonth() + 1).padStart(2, '0') + '-' + String(ayer.getDate()).padStart(2, '0');
  // Michelle ya vino antes (otro día)
  ctx.guardarRegistro({ fecha: '2026-09-19', paciente: 'Michelle', tipo: 'Primera vez', ubicacion: 'Curridabat', pago1: 35000, forma1: 'SINPE' });

  const r = ctx.getPendientes();
  const deAyer = (lista) => lista.filter((e) => e.fecha === ayerIso).map((e) => e.titulo).sort();
  igual(deAyer(r.pendientes), ['Ana Solís - control', 'Equipo marketing', 'Laura Jiménez - Control', 'Michelle', 'Pedro Soto']);
  igual(deAyer(r.ocultos), ['Almuerzo', 'Mentoría', 'Reunión con Andrea DS', 'Revisión de contenido Instagram', 'Sesión equipo HCP']);
  igual(r.ocultos.filter((e) => e.fecha === ayerIso).map((e) => [e.titulo, e.noEsCita]).sort(), [
    ['Almuerzo', 'Dice "almuerzo"'],
    ['Mentoría', 'No parece el nombre de un paciente'],
    ['Reunión con Andrea DS', 'Dice "reunion"'],
    ['Revisión de contenido Instagram', 'Dice "contenido"'],
    ['Sesión equipo HCP', 'Tiene invitados y no dice el tipo de cita'],
  ]);

  // Lo que se marca "No es consulta" no vuelve a salir aunque sea otro día (reuniones que se repiten)
  const equipo = r.pendientes.find((e) => e.titulo === 'Equipo marketing');
  ctx.descartarEvento(equipo, 'No es consulta');
  cfg.getRange(filaDias, 2).setValue(2);   // anteayer también tiene "Equipo marketing" (sin depender de la hora)
  const r2 = ctx.getPendientes();
  assert.ok(!r2.pendientes.some((e) => e.titulo === 'Equipo marketing'), 'ningún día');
  assert.ok(r2.ocultos.some((e) => e.titulo === 'Equipo marketing' && e.noEsCita.includes('No es consulta')));

  // La lista de palabras se puede editar en Config
  const filaPal = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'Eventos que no son citas') + 1;
  cfg.getRange(filaPal, 2).setValue('reunión, soto');
  const r3 = ctx.getPendientes();
  assert.ok(!r3.pendientes.some((e) => e.titulo === 'Pedro Soto'));
  assert.ok(r3.pendientes.some((e) => e.titulo === 'Almuerzo') === false, '"Almuerzo" sigue fuera: una sola palabra');
});

prueba('pestañas ocultas: la app sigue funcionando y reparar hojas no las muestra', () => {
  const ctx = nuevoEntorno();
  ['Tarifas', 'Ubicaciones', 'Aseguradoras', 'Descuentos', 'Tipos de cita', 'Formas de pago', 'Config', 'Eventos descartados', 'Registros']
    .forEach((n) => hoja(ctx, n).hideSheet());
  ctx.setup();
  const ocultas = ctx._libro.getSheets().filter((h) => h.isSheetHidden()).map((h) => h.getName());
  igual(ocultas, ['Registros', 'Tarifas', 'Ubicaciones', 'Aseguradoras', 'Descuentos', 'Tipos de cita', 'Formas de pago', 'Config',
    'Eventos descartados', 'Agenda (foto)']);
  const b = ctx.getBootstrap();
  assert.strictEqual(b.tarifas['Control']['Escazú'], 35000);
  const r = ctx.guardarRegistro({ fecha: '2026-10-01', paciente: 'A', tipo: 'Control', ubicacion: 'Escazú', pago1: 35000, forma1: 'SINPE' });
  assert.strictEqual(r.recientes.length, 1);
  assert.strictEqual(ctx.getReporteMes('2026-10').totales.facturado, 35000);
});

prueba('descartar varias citas a la vez', () => {
  const ctx = nuevoEntorno();
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'Días hacia atrás para pendientes') + 1;
  cfg.getRange(fila, 2).setValue(2);
  const antes = ctx.getPendientes().pendientes;
  const elegidas = antes.slice(0, 3);
  const r = ctx.descartarEventos(elegidas, 'Cancelada o reprogramada');
  assert.strictEqual(r.descartadas, 3);
  assert.strictEqual(r.pendientes.length, antes.length - 3);
  assert.ok(!r.pendientes.some((e) => elegidas.some((x) => x.id === e.id)));
  const d = hoja(ctx, 'Eventos descartados');
  assert.strictEqual(d.getLastRow(), 4);
  assert.strictEqual(d.getRange(2, 5).getValue(), 'Cancelada o reprogramada');
  assert.throws(() => ctx.descartarEventos([], 'X'), /al menos una cita/);
  assert.strictEqual(ctx.getBootstrap().encabezado, 'Doctora Moni');
});

function pick(e) {
  return { paciente: e.paciente, tipo: e.tipo, ubicacion: e.ubicacion };
}

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:uno@agenda',
  'DTSTART;TZID=America/Costa_Rica:20261013T070000',
  'DTEND;TZID=America/Costa_Rica:20261013T080000',
  'SUMMARY:Control - Pedro Castro\\, Escazú',
  'BEGIN:VALARM',
  'SUMMARY:alarma que no es evento',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:dos@agenda',
  'DTSTART:20261013T140000Z', // 08:00 en Costa Rica (UTC-6), duplicado del evento de Google
  'DTEND:20261013T150000Z',
  'SUMMARY:María Fernández - Control',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:semanal@agenda',
  'DTSTART:20260901T190000',
  'DTEND:20260901T200000',
  'RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=20',
  'EXDATE:20261020T190000',
  'SUMMARY:Pareja control Rosa y Juan',
  'LOCATION:Currida',
  ' bat',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:semanal@agenda',
  'RECURRENCE-ID:20261027T190000',
  'DTSTART:20261027T170000',
  'DTEND:20261027T180000',
  'SUMMARY:Pareja control Rosa y Juan',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:cancelada@agenda',
  'DTSTART:20261013T100000',
  'STATUS:CANCELLED',
  'SUMMARY:Cancelada',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:dia@agenda',
  'DTSTART;VALUE=DATE:20261013',
  'SUMMARY:Feriado',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

prueba('iCal: zonas horarias, repeticiones, excepciones y duplicados', () => {
  const ctx = nuevoEntorno();
  ctx._icsPorUrl['https://agenda.example/cal.ics'] = ICS;
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((r) => r[0] === 'iCal (enlaces .ics)') + 1;
  cfg.getRange(fila, 2).setValue('webcal://agenda.example/cal.ics');

  const dia13 = ctx.getEventos('2026-10-13').eventos;
  const ics13 = dia13.filter((e) => e.fuente === 'iCal');
  igual(ics13.map((e) => e.hora + ' ' + e.titulo), [
    '07:00 Control - Pedro Castro, Escazú',
    '19:00 Pareja control Rosa y Juan',
  ]);
  assert.strictEqual(dia13.filter((e) => e.hora === '08:00').length, 1, 'el duplicado Google/iCal se muestra una vez');
  const rosa = ics13[1];
  igual(pick(rosa), { paciente: 'Rosa y Juan', tipo: 'Pareja control', ubicacion: 'Curridabat' });
  assert.strictEqual(pick(ics13[0]).paciente, 'Pedro Castro');

  const solo = (f) => ctx.getEventos(f).eventos.filter((e) => e.fuente === 'iCal').map((e) => e.hora);
  igual(solo('2026-10-20'), [], 'EXDATE');
  igual(solo('2026-10-27'), ['17:00'], 'RECURRENCE-ID reemplaza la ocurrencia');
  igual(solo('2026-10-14'), [], 'solo martes');
  igual(solo('2027-01-19'), [], 'COUNT=20 termina el 12 de enero');
  igual(solo('2027-01-12'), ['19:00']);

  // Enlace caído: avisa pero no rompe las citas de Google
  cfg.getRange(fila, 2).setValue('https://agenda.example/otra.ics');
  const r = ctx.getEventos('2026-10-13');
  assert.ok(r.error.includes('404'));
  assert.ok(r.eventos.length > 0);
});

/* ───────── Seguimiento de pacientes ───────── */

function entornoPacientes() {
  const ctx = nuevoEntorno();
  // Solo el calendario de Escazú (sin el principal de demostración)
  const u = hoja(ctx, 'Ubicaciones');
  const cab = u.getRange(1, 1, 1, u.getLastColumn()).getValues()[0];
  u.getRange(2, cab.indexOf('Calendario') + 1).setValue('Agenda Escazú');
  ctx._eventosPorCalendario['Agenda Escazú'] = [[10, 0, 60, 'Control Sofía Rojas', '']];
  const isoD = (dias) => {
    const d = new Date();
    d.setDate(d.getDate() - dias);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const g = (paciente, dias, ubicacion) => ctx.guardarRegistro({
    fecha: isoD(dias), paciente, tipo: 'Control', ubicacion: ubicacion || 'Escazú', pago1: 35000, forma1: 'SINPE' });
  g('Pedro Soto', 200);
  g('Pedro Soto', 75, 'Curridabat');
  g('Lucía Mora', 52);
  g('Sofía Rojas', 80);
  g('Raúl Vega', 10);
  g('Marta Quesada', 90);
  // Reprogramaciones y ausencias marcadas en "No registradas"
  const d = hoja(ctx, 'Eventos descartados');
  d.getRange(2, 1, 3, 5).setValues([
    ['e1', isoD(40), '10:00', 'Control Pedro Soto', 'Cancelada o reprogramada'],
    ['e2', isoD(20), '10:00', 'Control - Pedro', 'Cancelada o reprogramada'],
    ['e3', isoD(5), '09:00', 'Primera vez Elena Castro', 'No se presentó'],
  ]);
  return { ctx, isoD };
}

prueba('pacientes: sin volver, pronto, agendados, al día y reprogramaciones', () => {
  const { ctx, isoD } = entornoPacientes();
  const r = ctx.getSeguimiento();
  sinFechas(r);
  assert.strictEqual(r.meses, 2);
  const por = (n) => r.pacientes.find((p) => p.nombre === n);
  const pedro = por('Pedro Soto');
  igual([pedro.estado, pedro.consultas, pedro.ultima, pedro.diasSin, pedro.reprogramadas, pedro.ultimaReprogramacion],
    ['sin-volver', 2, isoD(75), 75, 2, isoD(20)]);
  assert.ok(['Escazú', 'Curridabat'].includes(pedro.sede));
  assert.strictEqual(por('Lucía Mora').estado, 'pronto');
  const sofia = por('Sofía Rojas');
  igual([sofia.estado, sofia.proximaHora, sofia.proximaSede], ['agendado', '10:00', 'Escazú']);
  assert.ok(sofia.proxima > r.hoy || sofia.proxima === r.hoy);
  assert.strictEqual(por('Raúl Vega').estado, 'al-dia');
  const nueva = por('Elena Castro');
  igual([nueva.estado, nueva.consultas, nueva.noSePresento], ['sin-consulta', 0, 1]);
  igual([r.cuenta['sin-volver'], r.cuenta.pronto, r.cuenta.agendado, r.cuenta.reprogramaron], [2, 1, 1, 2]);
  assert.strictEqual(r.error, '');

  // Contactado: deja de contar como "sin volver"; No dar seguimiento: archivado; vacío: vuelve
  let s = ctx.marcarSeguimiento('Pedro Soto', 'Contactado', 'Le escribí por WhatsApp');
  const p2 = s.pacientes.find((p) => p.nombre === 'Pedro Soto');
  igual([p2.estado, p2.seguimiento, p2.nota, p2.seguimientoFecha], ['contactado', 'Contactado', 'Le escribí por WhatsApp', s.hoy]);
  s = ctx.marcarSeguimiento('Marta Quesada', 'No dar seguimiento');
  assert.strictEqual(s.pacientes.find((p) => p.nombre === 'Marta Quesada').estado, 'archivado');
  s = ctx.marcarSeguimiento('Marta Quesada', '');
  assert.strictEqual(s.pacientes.find((p) => p.nombre === 'Marta Quesada').estado, 'sin-volver');
  assert.strictEqual(hoja(ctx, 'Seguimiento pacientes').getLastRow(), 3, 'una fila por paciente');
  assert.throws(() => ctx.marcarSeguimiento('X', 'Otro'), /no válido/);

  // El plazo sale de Config
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((x) => x[0] === 'Meses sin agendar para avisar') + 1;
  cfg.getRange(fila, 2).setValue(3);
  assert.strictEqual(ctx.getSeguimiento().pacientes.find((p) => p.nombre === 'Marta Quesada').estado, 'pronto');
});

prueba('pacientes: aviso por correo una vez por ausencia, y activador diario', () => {
  const { ctx } = entornoPacientes();
  igual(ctx.getSeguimiento().avisos, { activo: false, correo: 'habitos@demo' });
  igual(ctx.activarAvisos(), { activo: true, correo: 'habitos@demo' });
  ctx.activarAvisos();
  assert.strictEqual(ctx.ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'avisarPacientesSinVolver').length, 1,
    'no duplica el activador');

  let r = ctx.avisarPacientesSinVolver();
  igual([r.enviados, r.sinVolver], [2, 2]);
  const correo = ctx._correos[0];
  assert.strictEqual(correo.to, 'habitos@demo');
  assert.ok(correo.subject.includes('2 pacientes con más de 2 meses sin agendar'));
  assert.ok(correo.htmlBody.includes('Pedro Soto') && correo.htmlBody.includes('Marta Quesada') && correo.htmlBody.includes('reprogramó 2'));
  assert.ok(!correo.htmlBody.includes('Lucía') && !correo.htmlBody.includes('Sofía'));

  // Al día siguiente no se repite
  r = ctx.avisarPacientesSinVolver();
  igual([r.enviados, ctx._correos.length], [0, 1]);
  // "Enviar aviso ahora" manda la lista completa
  r = ctx.enviarAvisoAhora();
  igual([r.enviados, ctx._correos.length], [2, 2]);
  assert.strictEqual(r.seguimiento.pacientes.find((p) => p.nombre === 'Pedro Soto').avisado, r.seguimiento.hoy);

  // Correo en Config
  const cfg = hoja(ctx, 'Config');
  const fila = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues().findIndex((x) => x[0] === 'Correo para avisos') + 1;
  cfg.getRange(fila, 2).setValue('moni@demo');
  ctx.enviarAvisoAhora();
  assert.strictEqual(ctx._correos[2].to, 'moni@demo');
  igual(ctx.desactivarAvisos(), { activo: false, correo: 'moni@demo' });
});

prueba('agenda: detecta citas movidas de día, borradas, borradas y creadas de nuevo, y no se confunde', () => {
  const { ctx, isoD } = entornoPacientes();
  const cal = ctx._eventosPorCalendario['Agenda Escazú'];
  cal.length = 0;   // solo citas sueltas (las que se repiten todos los días no cuentan)
  const en = (dias, h) => { const d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d; };
  const cita = (id, dias, titulo) => ({ id, inicio: en(dias, 10), dur: 60, titulo });
  cal.push(cita('a', 5, 'Control Pedro Soto'), cita('b', 8, 'Control Marta Quesada'), cita('c', 12, 'Lucía Mora control'),
    cita('d', 3, 'Control Raúl Vega'), cita('e', 20, 'Primera vez Elena Castro'), cita('f', 6, 'Almuerzo con mamá'));

  // 1.ª revisión: solo guarda la foto
  let r = ctx.revisarAgenda();
  igual([r.ok, r.primera, r.citas, r.cambios.length], [true, false, 5, 0]);
  // (setup ya tomó una primera foto vacía; "Almuerzo" no es cita y no entra)
  assert.strictEqual(hoja(ctx, 'Agenda (foto)').isSheetHidden(), true);
  assert.strictEqual(hoja(ctx, 'Cambios de agenda').getLastRow(), 1, 'las citas nuevas no son cambios');

  // Al día siguiente: Pedro movida a otro día, Marta borrada, Lucía borrada y creada de nuevo otro día,
  // Raúl movida de hora el mismo día (no cuenta), Elena sigue igual
  cal.splice(0, cal.length,
    cita('a', 15, 'Control Pedro Soto'),
    cita('c2', 19, 'Control Lucía Mora'),
    { id: 'd', inicio: en(3, 15), dur: 60, titulo: 'Control Raúl Vega' },
    cita('e', 20, 'Primera vez Elena Castro'));
  r = ctx.revisarAgenda();
  igual(r.cambios.map((c) => [c.paciente, c.cambio, c.de.slice(0, 10), c.a.slice(0, 10)]), [
    ['Pedro Soto', 'Reprogramada', isoD(-5), isoD(-15)],
    ['Marta Quesada', 'Cancelada', isoD(-8), ''],
    ['Lucía Mora', 'Reprogramada', isoD(-12), isoD(-19)],
  ]);
  const shc = hoja(ctx, 'Cambios de agenda');
  assert.strictEqual(shc.getLastRow(), 4);
  // Sin cambios nuevos no se repite nada
  igual(ctx.revisarAgenda().cambios, []);
  assert.strictEqual(shc.getLastRow(), 4);

  // Se suman en Pacientes
  const s = ctx.getSeguimiento();
  const por = (n) => s.pacientes.find((p) => p.nombre === n);
  igual([por('Pedro Soto').reprogramadas, por('Pedro Soto').ultimoCambio.cambio, por('Pedro Soto').ultimoCambio.a], [3, 'Reprogramada', isoD(-15)]);
  igual([por('Marta Quesada').canceladas, por('Marta Quesada').reprogramadas], [1, 0]);
  igual([por('Lucía Mora').reprogramadas, por('Raúl Vega').reprogramadas], [1, 0]);
  assert.strictEqual(s.cuenta.reprogramaron, 4);
  ctx.avisarPacientesSinVolver();
  assert.ok(ctx._correos[0].htmlBody.includes('canceló 1'));

  // Si desaparece la mayoría de golpe (cambio de calendarios), no se anotan como canceladas
  cal.push(cita('g', 30, 'Control Ana Brenes'), cita('h', 31, 'Control José Mora'), cita('i', 32, 'Control Luis Arce'));
  ctx.revisarAgenda();
  cal.length = 0;
  r = ctx.revisarAgenda();
  igual([r.cambios.length, shc.getLastRow()], [0, 4]);
  assert.ok(r.aviso.includes('de golpe'));

  // Si un calendario no se puede leer, no se compara ni se toca la foto
  const u = hoja(ctx, 'Ubicaciones');
  u.getRange(2, u.getRange(1, 1, 1, u.getLastColumn()).getValues()[0].indexOf('Calendario') + 1).setValue('No existe');
  r = ctx.revisarAgenda();
  igual([r.ok, r.cambios.length], [false, 0]);
  assert.ok(r.error.includes('No existe'));

  // Sin horario propio: el único activador es el aviso de las 7 a. m.
  ctx.setup();
  ctx.activarAvisos();
  igual(ctx.ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction()), ['avisarPacientesSinVolver']);

  // Al abrir Pacientes se revisa sola si pasaron más de 6 horas
  u.getRange(2, u.getRange(1, 1, 1, u.getLastColumn()).getValues()[0].indexOf('Calendario') + 1).setValue('Agenda Escazú');
  cal.push(cita('k', 9, 'Control Raúl Vega'));
  ctx.revisarAgenda();
  cal.length = 0;
  ctx.getSeguimiento();
  assert.strictEqual(shc.getLastRow(), 4, 'recién revisada: no vuelve a revisar');
  ctx.PropertiesService.getScriptProperties().setProperty('agendaFotoTomada', String(Date.now() - 7 * 3600000));
  const s2 = ctx.getSeguimiento();
  assert.strictEqual(shc.getLastRow(), 5);
  assert.strictEqual(s2.pacientes.find((p) => p.nombre === 'Raúl Vega').canceladas, 1);
});

let fallas = 0;
pruebas.forEach(({ nombre, fn }) => {
  try {
    fn();
    console.log('  ✓ ' + nombre);
  } catch (e) {
    fallas++;
    console.log('  ✗ ' + nombre + '\n    ' + (e.stack || e.message).split('\n').slice(0, 30).join('\n    '));
  }
});
console.log(`\n${pruebas.length - fallas}/${pruebas.length} pruebas pasaron`);
process.exit(fallas ? 1 : 0);

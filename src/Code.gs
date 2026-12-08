/**
 * Hábitos con propósito · Bitácora de consultas
 *
 * Web app de Apps Script ligada a una Google Sheet. La usa solo la administradora:
 * registra cada atención en una única tabla (hoja "Registros"), lee tarifas y
 * catálogos desde hojas editables y genera reportes mensuales.
 */

/** Versión del código: se ve al pie de la app. Subirla en cada cambio (ver ACTUALIZAR.md). */
const VERSION_APP = '1.13';

const TZ = 'America/Costa_Rica';

const HOJAS = {
  registros: 'Registros',
  tarifas: 'Tarifas',
  ubicaciones: 'Ubicaciones',
  aseguradoras: 'Aseguradoras',
  descuentos: 'Descuentos',
  tipos: 'Tipos de cita',
  formas: 'Formas de pago',
  config: 'Config',
  descartados: 'Eventos descartados',
  seguimiento: 'Seguimiento pacientes',
  cambios: 'Cambios de agenda',
  agenda: 'Agenda (foto)',
};

const ESTADOS_ASEGURADORA = ['Pendiente', 'Facturado', 'Pagado'];
const BASES_COMISION = ['Total facturado', 'Pago paciente'];
const NO_APLICA = 'No aplica';
const DESCUENTO_OTRO = 'Otro';

const COLOR = {
  crema: '#F7F2E8',
  crema2: '#FBF8F1',
  linea: '#E6DECD',
  verdeClaro: '#D2DCA1',
  salvia: '#A8B77A',
  oscuro: '#304323',
  amarillo: '#F4D978',
  amarilloSuave: '#FBF0C6',
  gris: '#939A85',
  grisSuave: '#ECEAE4',
};

/** Claves de la hoja Config con su valor inicial. */
const CONFIG_INICIAL = [
  ['Nutricionista', 'Moni', 'Nombre de la nutricionista en los reportes (su parte de cada sede).'],
  ['Nombre en el encabezado', 'Doctora Moni', 'Cómo saluda la app: "Buenos días, Doctora Moni".'],
  ['Calendarios de Google', '', 'Otros calendarios a revisar (sin sede), por nombre o ID, separados por coma. Los calendarios de cada sede van en Ubicaciones → Calendario. Si no hay ninguno, se lee el calendario principal. "ninguno" = no leer Google.'],
  ['iCal (enlaces .ics)', '', 'Opcional: enlaces .ics / webcal:// de la agenda, separados por coma. Se leen directo (más actualizado que la suscripción de Google).'],
  ['Solo eventos que contengan', '', 'Opcional: muestra solo eventos cuyo título contenga este texto.'],
  ['Carpeta de reportes', 'Hábitos con propósito · Reportes', 'Carpeta de Drive donde se guardan los reportes exportados.'],
  ['Días hacia atrás para pendientes', 30, 'Cuántos días atrás revisa la app las citas del calendario que faltan por registrar.'],
  ['Eventos que no son citas', 'reunión, reuniones, meeting, junta, llamada, videollamada, call, zoom, meet, teams, webinar, capacitación, clase, curso, taller, charla, conferencia, almuerzo, cena, cumpleaños, gimnasio, gym, entreno, dentista, médico, banco, trámite, viaje, vuelo, vacaciones, feriado, personal, bloqueo, bloqueado, ocupado, no disponible, recordatorio, pago, factura, contabilidad, planificación, grabación, contenido, instagram, podcast, entrevista, planificar, tareas, oficina, administrativo, compras, supermercado',
    'Palabras que marcan un evento como no-cita (reuniones, personales…). Esos eventos no salen en "No registradas". Separadas por coma.'],
  ['Meses sin agendar para avisar', 2, 'Pestaña Pacientes: avisa de los pacientes que llevan estos meses desde su última consulta sin cita en el calendario.'],
  ['Correo para avisos', '', 'Correo que recibe el aviso diario de pacientes sin agendar. Vacío = el correo de la cuenta dueña de la app.'],
];

/** Tarifas iniciales (por persona en pareja). Solo se cargan si la hoja Tarifas está vacía. */
const TARIFAS_INICIALES = {
  'Primera vez': { 'Escazú': 50000, 'Curridabat': 40000, 'Domicilio': 35000 },
  'Control': { 'Escazú': 35000, 'Curridabat': 30000, 'Domicilio': 30000 },
  'Pareja primera vez': { 'Escazú': 47000, 'Curridabat': 35000, 'Domicilio': 30000 },
  'Pareja control': { 'Escazú': 32000, 'Curridabat': 27000, 'Domicilio': 25000 },
  'Mediciones': { 'Escazú': 14000, 'Curridabat': NO_APLICA, 'Domicilio': 12000 },
};

const MONEDA = '"₡"#,##0';
const FECHA = 'dd/mm/yyyy';
const FECHA_HORA = 'dd/mm/yyyy hh:mm';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Columnas de la hoja Registros. Se localizan por encabezado, no por posición. */
const COLUMNAS = [
  { key: 'id', header: 'ID', ancho: 80, formato: '@' },
  { key: 'fecha', header: 'Fecha', ancho: 90, formato: FECHA },
  { key: 'hora', header: 'Hora', ancho: 60, formato: '@' },
  { key: 'paciente', header: 'Paciente', ancho: 180, formato: '@' },
  { key: 'tipo', header: 'Tipo de cita', ancho: 140, formato: '@' },
  { key: 'ubicacion', header: 'Ubicación', ancho: 100, formato: '@' },
  { key: 'conSeguro', header: 'Con seguro', ancho: 80, formato: '@' },
  { key: 'aseguradora', header: 'Aseguradora', ancho: 110, formato: '@' },
  { key: 'tarifa', header: 'Tarifa de lista', ancho: 100, formato: MONEDA },
  { key: 'descuento', header: 'Descuento', ancho: 90, formato: '@' },
  { key: 'montoDescuento', header: 'Monto descuento', ancho: 110, formato: MONEDA },
  { key: 'pago1', header: 'Pago 1', ancho: 90, formato: MONEDA },
  { key: 'forma1', header: 'Forma de pago 1', ancho: 110, formato: '@' },
  { key: 'totalPaciente', header: 'Total paciente', ancho: 100, formato: MONEDA },
  { key: 'montoAseguradora', header: 'Monto aseguradora', ancho: 120, formato: MONEDA },
  { key: 'estadoAseguradora', header: 'Estado aseguradora', ancho: 120, formato: '@' },
  { key: 'totalFacturado', header: 'Total facturado', ancho: 110, formato: MONEDA },
  { key: 'notas', header: 'Notas', ancho: 220, formato: '@' },
  { key: 'eventoId', header: 'Evento Calendar', ancho: 120, formato: '@' },
  { key: 'creado', header: 'Registrado', ancho: 130, formato: FECHA_HORA },
  { key: 'modificado', header: 'Modificado', ancho: 130, formato: FECHA_HORA },
];

/* ───────────────────────── Setup de la hoja ───────────────────────── */

/**
 * Crea las hojas que falten con encabezados, valores iniciales y formato.
 * Es seguro correrlo varias veces: no borra datos; solo agrega columnas que
 * falten y completa celdas vacías de los valores iniciales.
 */
function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);

  crearCatalogo_(ss, HOJAS.tipos, ['Tipo de cita', 'Es pareja', 'Activo'], [
    ['Primera vez', 'No', 'Sí'],
    ['Control', 'No', 'Sí'],
    ['Pareja primera vez', 'Sí', 'Sí'],
    ['Pareja control', 'Sí', 'Sí'],
    ['Mediciones', 'No', 'Sí'],
  ], [180, 90, 70], function (sh) {
    sh.getRange(1, 2).setNote('Sí = cita de pareja. Cada persona se registra por separado con la tarifa por persona y un solo pago.');
  });

  crearCatalogo_(ss, HOJAS.ubicaciones, ['Ubicación', 'Encargado / a quién se paga', '% comisión', 'Base de comisión', 'Activa', 'Calendario'], [
    ['Escazú', 'Andrea R.', 0.4, 'Total facturado', 'Sí', ''],
    ['Curridabat', 'Raquel D.', 0.4, 'Total facturado', 'Sí', ''],
    ['Domicilio', 'Andrea R.', 0.2, 'Total facturado', 'Sí', ''],
    ['Virtual', '', 0, 'Total facturado', 'Sí', ''],
  ], [130, 240, 100, 140, 70, 260], function (sh) {
    sh.getRange(2, 3, sh.getMaxRows() - 1, 1).setNumberFormat('0.##%');
    sh.getRange(2, 4, sh.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(BASES_COMISION, true).build());
    sh.getRange(1, 2).setNote('Si el mismo nombre aparece en varias ubicaciones, los reportes suman lo que se le paga en total.');
    sh.getRange(1, 3).setNote('Porcentaje que se le paga al encargado. El resto es de la nutricionista. Ej.: 40%.');
    sh.getRange(1, 4).setNote('"Total facturado" = paciente + aseguradora. "Pago paciente" = solo lo que paga el paciente.');
    const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const colCal = cab.indexOf('Calendario') + 1;
    if (colCal) {
      sh.getRange(1, colCal).setNote('Nombre (tal como aparece en Google Calendar) o ID del calendario de esta sede. ' +
        'Las citas de ese calendario llegan a la app con la ubicación ya elegida.');
    }
  });

  crearCatalogo_(ss, HOJAS.aseguradoras, ['Aseguradora', 'Monto aseguradora', 'Monto paciente', 'Ubicaciones', 'Excepto tipos', 'Activa'], [
    ['Sana Sana', 8500, 16000, 'Escazú', 'Pareja primera vez, Pareja control, Mediciones', 'Sí'],
  ], [160, 140, 130, 160, 300, 70], function (sh) {
    sh.getRange(2, 2, sh.getMaxRows() - 1, 2).setNumberFormat(MONEDA);
    sh.getRange(1, 2).setNote('Monto fijo que paga la aseguradora por consulta. En la app se puede editar.');
    sh.getRange(1, 3).setNote('Monto que se le cobra al paciente cuando usa este seguro. En la app se puede editar.');
    sh.getRange(1, 4).setNote('Ubicaciones donde se acepta, separadas por coma. Vacío = todas.');
    sh.getRange(1, 5).setNote('Tipos de cita en los que NO se acepta, separados por coma.');
  }, { 'Monto por consulta': 'Monto aseguradora' });

  crearCatalogo_(ss, HOJAS.descuentos, ['Descuento', '% descuento', 'Ubicaciones', 'Excepto tipos', 'Activo'], [
    ['VOLK', 0.1, 'Domicilio', 'Mediciones', 'Sí'],
    ['Convenio Bicell', 0.15, 'Escazú', '', 'Sí'],
    ['Regalía', 1, '', '', 'Sí'],
  ], [140, 110, 200, 200, 70], function (sh) {
    sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setNumberFormat('0.##%');
    sh.getRange(1, 3).setNote('Ubicaciones donde aplica, separadas por coma. Vacío = todas.');
    sh.getRange(1, 4).setNote('Tipos de cita a los que NO aplica, separados por coma.');
  });

  crearCatalogo_(ss, HOJAS.formas, ['Forma de pago', 'Activa'], [
    ['SINPE', 'Sí'],
    ['Tarjeta', 'Sí'],
  ], [160, 70]);

  const config = crearCatalogo_(ss, HOJAS.config, ['Clave', 'Valor', 'Descripción'], CONFIG_INICIAL, [200, 260, 420]);
  asegurarClavesConfig_(config);

  crearRegistros_(ss);
  crearDescartados_(ss);
  crearSeguimiento_(ss);
  crearCambiosAgenda_(ss);
  crearAgendaFoto_(ss);
  sincronizarTarifas();

  // Orden de pestañas. Activar una pestaña la vuelve a mostrar, así que se recuerdan las que
  // estaban ocultas y se ocultan de nuevo al final.
  const orden = [HOJAS.registros, HOJAS.tarifas, HOJAS.ubicaciones, HOJAS.aseguradoras, HOJAS.descuentos,
    HOJAS.tipos, HOJAS.formas, HOJAS.config, HOJAS.descartados, HOJAS.seguimiento, HOJAS.cambios, HOJAS.agenda];
  const ocultas = ss.getSheets().filter(function (sh) { return sh.isSheetHidden(); });
  orden.forEach(function (n, i) {
    const sh = ss.getSheetByName(n);
    if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
  });
  const visible = ss.getSheets().filter(function (sh) { return ocultas.indexOf(sh) < 0; })[0];
  if (visible) ss.setActiveSheet(visible);
  ocultas.forEach(function (sh) { sh.hideSheet(); });

  // Borrar la hoja vacía que trae un archivo nuevo
  ['Hoja 1', 'Sheet1', 'Hoja1'].forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  // Revisión de la agenda de cada noche (y la primera foto, si no hay)
  try {
    activarRevisionAgenda_();
    if (!PropertiesService.getScriptProperties().getProperty(PROP_FOTO)) revisarAgenda_();
  } catch (e) { /* sin permiso para activadores o calendario: se activa desde el menú */ }
}

/** Columnas que ya no se usan (cada persona va en su propio registro con un solo pago). */
const COLUMNAS_RETIRADAS = ['Paciente 2', 'Pago 2', 'Forma de pago 2'];

/** Borra de Registros las columnas retiradas que estén vacías; las que tengan datos se dejan. */
function quitarColumnasRetiradas_(sh) {
  const nCols = sh.getLastColumn();
  const last = sh.getLastRow();
  if (!nCols) return [];
  const cab = sh.getRange(1, 1, 1, nCols).getValues()[0].map(function (h) { return normTxt_(h); });
  const conDatos = [];
  for (let c = nCols; c >= 1; c--) {
    const h = COLUMNAS_RETIRADAS.filter(function (x) { return normTxt_(x) === cab[c - 1]; })[0];
    if (!h) continue;
    const vals = last > 1 ? sh.getRange(2, c, last - 1, 1).getValues() : [];
    if (vals.some(function (v) { return v[0] !== '' && v[0] !== null; })) { conDatos.push(h); continue; }
    sh.deleteColumn(c);
  }
  return conDatos;
}

function crearRegistros_(ss) {
  let sh = ss.getSheetByName(HOJAS.registros);
  if (!sh) sh = ss.insertSheet(HOJAS.registros);
  const conDatos = quitarColumnasRetiradas_(sh);
  if (conDatos.length) {
    try {
      ss.toast('Estas columnas ya no se usan pero tienen datos, así que se dejaron: ' + conDatos.join(', ') +
        '. Páselos a registros separados y vuelva a correr "Configurar / reparar hojas".', 'Hábitos', 15);
    } catch (e) { /* aviso opcional */ }
  }
  const nCols = Math.max(sh.getLastColumn(), 1);
  const actuales = sh.getRange(1, 1, 1, nCols).getValues()[0].map(function (h) { return String(h).trim(); });
  const idx = indiceColumnas_(actuales);
  const headers = actuales.filter(function (h) { return h; });
  COLUMNAS.forEach(function (c) { if (idx[c.key] < 0) headers.push(c.header); });
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  estiloEncabezado_(sh, headers.length);

  const fin = indiceColumnas_(headers);
  const filas = sh.getMaxRows() - 1;
  COLUMNAS.forEach(function (c) {
    const col = fin[c.key] + 1;
    sh.setColumnWidth(col, c.ancho);
    sh.getRange(2, col, filas, 1).setNumberFormat(c.formato);
  });
  sh.setFrozenColumns(Math.max(fin.paciente + 1, 0));

  // Filtro en el encabezado para poder filtrar y ordenar por cualquier columna.
  try {
    const filtro = sh.getFilter();
    if (filtro && filtro.getRange().getNumColumns() < headers.length) filtro.remove();
    if (!sh.getFilter()) sh.getRange(1, 1, sh.getMaxRows(), headers.length).createFilter();
  } catch (e) { /* el filtro es una comodidad */ }

  // Listas desplegables (aceptan valores fuera de la lista, solo avisan)
  const lista = function (hoja) {
    const h = ss.getSheetByName(hoja);
    return SpreadsheetApp.newDataValidation().requireValueInRange(h.getRange(2, 1, h.getMaxRows() - 1, 1), true)
      .setAllowInvalid(true).build();
  };
  const opciones = function (arr) {
    return SpreadsheetApp.newDataValidation().requireValueInList(arr, true).setAllowInvalid(true).build();
  };
  const validar = function (key, regla) { if (fin[key] >= 0) sh.getRange(2, fin[key] + 1, filas, 1).setDataValidation(regla); };
  validar('tipo', lista(HOJAS.tipos));
  validar('ubicacion', lista(HOJAS.ubicaciones));
  validar('aseguradora', lista(HOJAS.aseguradoras));
  validar('descuento', lista(HOJAS.descuentos));
  validar('forma1', lista(HOJAS.formas));
  validar('conSeguro', opciones(['Sí', 'No']));
  validar('estadoAseguradora', opciones(ESTADOS_ASEGURADORA));

  try {
    if (!sh.getBandings().length) {
      sh.getRange(1, 1, sh.getMaxRows(), headers.length)
        .applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREEN, true, false)
        .setHeaderRowColor(COLOR.oscuro).setFirstRowColor('#FFFFFF').setSecondRowColor(COLOR.crema2);
    }
  } catch (e) { /* el banding es solo estético */ }
  return sh;
}

/**
 * Crea o actualiza una hoja de catálogo. Si ya existe: renombra encabezados viejos,
 * agrega columnas que falten y completa solo las celdas vacías de las filas iniciales.
 */
function crearCatalogo_(ss, nombre, headers, iniciales, anchos, extra, renombrar) {
  let sh = ss.getSheetByName(nombre);
  if (!sh) sh = ss.insertSheet(nombre);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (iniciales.length) sh.getRange(2, 1, iniciales.length, headers.length).setValues(iniciales);
  } else {
    completarCatalogo_(sh, headers, iniciales, renombrar || {});
  }
  estiloEncabezado_(sh, Math.max(headers.length, sh.getLastColumn()));
  anchos.forEach(function (a, i) { sh.setColumnWidth(i + 1, a); });
  if (extra) extra(sh);
  return sh;
}

function completarCatalogo_(sh, headers, iniciales, renombrar) {
  const nCols = Math.max(sh.getLastColumn(), 1);
  const v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), nCols).getValues().map(function (r) { return r.slice(); });
  let cab = v[0].map(function (h) { const t = String(h).trim(); return renombrar[t] || t; });
  headers.forEach(function (h) {
    if (cab.indexOf(h) < 0) {
      cab.push(h);
      v.forEach(function (r) { r.push(''); });
    }
  });
  v[0] = cab;
  iniciales.forEach(function (ini) {
    const clave = normTxt_(ini[0]);
    const fila = v.slice(1).filter(function (r) { return normTxt_(r[0]) === clave; })[0];
    if (!fila) {
      // Fila inicial nueva (p. ej. una ubicación o un descuento agregados en una versión nueva).
      const nueva = cab.map(function () { return ''; });
      headers.forEach(function (h, i) { nueva[cab.indexOf(h)] = ini[i]; });
      v.push(nueva);
      return;
    }
    headers.forEach(function (h, i) {
      const j = cab.indexOf(h);
      if ((fila[j] === '' || fila[j] == null) && ini[i] !== '') fila[j] = ini[i];
    });
  });
  sh.getRange(1, 1, v.length, cab.length).setValues(v);
}

/** Agrega a Config las claves nuevas que no existan (sin tocar valores). */
function asegurarClavesConfig_(sh) {
  const n = sh.getLastRow();
  const claves = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  const faltan = CONFIG_INICIAL.filter(function (f) { return claves.indexOf(f[0]) < 0; });
  if (faltan.length) sh.getRange(n + 1, 1, faltan.length, 3).setValues(faltan);
}

/** Ajusta la hoja Tarifas a los tipos y ubicaciones activos, sin perder montos. */
function sincronizarTarifas() {
  const ss = ss_();
  const cats = catalogos_();
  let sh = ss.getSheetByName(HOJAS.tarifas);
  if (!sh) sh = ss.insertSheet(HOJAS.tarifas);

  let v = sh.getLastRow() ? sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), 1)).getValues() : [['Tipo de cita']];
  v = v.map(function (r) { return r.slice(); });
  v[0][0] = 'Tipo de cita';
  const cols = v[0].map(function (h) { return String(h).trim(); });
  cats.ubicaciones.forEach(function (u) {
    if (cols.indexOf(u.nombre) < 0) {
      cols.push(u.nombre);
      v.forEach(function (r, i) { r.push(i === 0 ? u.nombre : ''); });
    }
  });
  const tipos = v.slice(1).map(function (r) { return String(r[0]).trim(); });
  cats.tipos.forEach(function (t) {
    if (tipos.indexOf(t.nombre) < 0) v.push([t.nombre].concat(cols.slice(1).map(function () { return ''; })));
  });

  // Hoja recién creada (sin ningún monto): cargar las tarifas iniciales.
  const vacia = v.slice(1).every(function (r) { return r.slice(1).every(function (x) { return x === '' || x == null; }); });
  if (vacia) {
    v.slice(1).forEach(function (r) {
      const ini = TARIFAS_INICIALES[String(r[0]).trim()] || {};
      for (let j = 1; j < cols.length; j++) if (ini[cols[j]] !== undefined) r[j] = ini[cols[j]];
    });
  }

  sh.getRange(1, 1, v.length, cols.length).setValues(v);
  estiloEncabezado_(sh, cols.length);
  sh.setFrozenColumns(1);
  sh.setColumnWidth(1, 180);
  for (let c = 2; c <= cols.length; c++) sh.setColumnWidth(c, 120);
  if (v.length > 1 && cols.length > 1) {
    const datos = sh.getRange(2, 2, v.length - 1, cols.length - 1);
    datos.setNumberFormat(MONEDA).setHorizontalAlignment('right');
    sh.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenCellEmpty().setBackground(COLOR.amarilloSuave).setRanges([datos]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(NO_APLICA).setBackground(COLOR.grisSuave)
        .setFontColor(COLOR.gris).setRanges([datos]).build(),
    ]);
  }
  sh.getRange(1, 1).setNote('Tarifa por tipo de cita y ubicación. En citas de pareja es el monto POR PERSONA. ' +
    'Celda vacía (amarilla) = sin tarifa: en la app se digita el monto. "' + NO_APLICA + '" = ese tipo no se ofrece en esa ubicación.');
}

function estiloEncabezado_(sh, n) {
  sh.getRange(1, 1, 1, n)
    .setBackground(COLOR.oscuro).setFontColor(COLOR.crema).setFontWeight('bold')
    .setFontFamily('Montserrat').setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  sh.setRowHeight(1, 30);
}

/* ───────────────────────────── Web app ───────────────────────────── */

function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('Hábitos con propósito · Bitácora')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(nombre) {
  return HtmlService.createHtmlOutputFromFile(nombre).getContent();
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Hábitos')
    .addItem('Abrir la app', 'abrirApp')
    .addSeparator()
    .addItem('Configurar / reparar hojas', 'setup')
    .addItem('Sincronizar tarifas con catálogos', 'sincronizarTarifas')
    .addItem('Importar registros (pestaña "Importar")', 'importarRegistros')
    .addSeparator()
    .addItem('Activar avisos de pacientes por correo', 'activarAvisosMenu')
    .addItem('Desactivar avisos por correo', 'desactivarAvisosMenu')
    .addItem('Revisar cambios de agenda ahora', 'revisarAgendaMenu')
    .addSeparator()
    .addItem('Borrar todos los registros (datos de prueba)', 'limpiarRegistros')
    .addToUi();
}

/* ─────────────────────── API para el cliente ─────────────────────── */

/** Todo lo que el formulario necesita al cargar. */
function getBootstrap() {
  if (!ss_().getSheetByName(HOJAS.registros)) setup();
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  const cfg = config_();
  return {
    cats: catalogos_(),
    tarifas: tarifas_(),
    pacientes: pacientes_(regs),
    recientes: recientes_(regs, 10),
    hoy: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
    version: VERSION_APP,
    nutricionista: cfg['Nutricionista'] || '',
    encabezado: cfg['Nombre en el encabezado'] || cfg['Nutricionista'] || '',
  };
}

/**
 * Citas de un día (yyyy-MM-dd) desde los calendarios de Google configurados y
 * los enlaces iCal (.ics), con sugerencias para llenar el formulario.
 */
function getEventos(fechaStr) {
  const ini = aFecha_(fechaStr);
  if (!ini) throw new Error('Fecha inválida.');
  const fin = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 1);
  const cfg = config_();
  const cats = catalogos_();
  const avisos = [];
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  const descartados = eventosDescartados_();
  const eventos = eventosEntre_(ini, fin, cfg, cats, avisos).map(function (e) {
    e.registrado = yaRegistrado_(e, regs);
    e.descartado = descartados[e.id] || '';
    return e;
  });
  return { eventos: eventos, error: avisos.join(' ') };
}

/**
 * Citas de los últimos días que ya pasaron y no están en la bitácora ni descartadas.
 * Config → "Días hacia atrás para pendientes" (30 por defecto).
 */
function getPendientes() {
  const cfg = config_();
  const cats = catalogos_();
  const dias = Math.max(1, Math.min(120, parseInt(cfg['Días hacia atrás para pendientes'], 10) || 30));
  const ahora = new Date();
  const ini = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - dias);
  const avisos = [];
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  const descartados = eventosDescartados_();
  const criterio = criterioCita_(cfg, regs, descartados);
  const sinRegistrar = eventosEntre_(ini, ahora, cfg, cats, avisos)
    .filter(function (e) { return e.inicioMs <= ahora.getTime() && !descartados[e.id] && !yaRegistrado_(e, regs); })
    .reverse();   // lo más reciente primero
  const pendientes = [];
  const ocultos = [];
  sinRegistrar.forEach(function (e) {
    const motivo = criterio(e);
    if (motivo) { e.noEsCita = motivo; ocultos.push(e); } else pendientes.push(e);
  });
  return { pendientes: pendientes, ocultos: ocultos, dias: dias, error: avisos.join(' ') };
}

/**
 * Devuelve una función que dice por qué un evento NO parece una cita ('' si sí parece).
 * Parece cita: el título dice el tipo (control, primera vez, pareja, medición), el nombre es de un
 * paciente de la bitácora, o parece nombre y apellido. No parece cita: tiene una palabra de
 * Config → "Eventos que no son citas", su título ya se marcó como "No es consulta", o tiene
 * invitados sin decir el tipo de cita.
 */
function criterioCita_(cfg, regs, descartados) {
  const palabras = listaConfig_(cfg['Eventos que no son citas']).map(normTxt_).filter(Boolean);
  const titulosNoCita = descartados._titulosNoCita || {};
  const pacientes = pacientes_(regs).map(function (p) { return p.n; });
  const tienePalabra = function (texto, palabra) {
    return (' ' + texto.replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ') + ' ').indexOf(' ' + palabra + ' ') >= 0;
  };
  return function (e) {
    const t = normTxt_(e.titulo);
    if (titulosNoCita[t]) return 'Ya se marcó como "No es consulta"';
    const palabra = palabras.filter(function (p) { return tienePalabra(t, p); })[0];
    if (palabra) return 'Dice "' + palabra + '"';
    if (e.tipo) return '';
    const conocido = pacientes.some(function (n) { return mismoNombre_(n, e.paciente); });
    if (conocido) return '';
    if (e.invitados) return 'Tiene invitados y no dice el tipo de cita';
    if (normTxt_(e.paciente).split(' ').filter(Boolean).length < 2) return 'No parece el nombre de un paciente';
    return '';
  };
}

/** Marca una cita del calendario como "no se registra" (no vino, cancelada, no es consulta). */
function descartarEvento(ev, motivo) {
  return descartarEventos([ev], motivo);
}

/** Marca varias citas a la vez con el mismo motivo. */
function descartarEventos(evs, motivo) {
  evs = (evs || []).filter(function (e) { return e && e.id; });
  if (!evs.length) throw new Error('Falta elegir al menos una cita.');
  const ss = ss_();
  let sh = ss.getSheetByName(HOJAS.descartados);
  if (!sh) sh = crearDescartados_(ss);
  const ahora = new Date();
  const filas = evs.map(function (ev) {
    return [String(ev.id), aFecha_(ev.fecha) || '', ev.hora || '', ev.titulo || '', motivo || 'Descartada', ahora];
  });
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, 6).setValues(filas);
  const r = getPendientes();
  r.descartadas = filas.length;
  return r;
}

function crearDescartados_(ss) {
  return crearCatalogo_(ss, HOJAS.descartados, ['Evento', 'Fecha', 'Hora', 'Título', 'Motivo', 'Descartado'], [],
    [200, 90, 60, 260, 140, 130], function (sh) {
      sh.getRange(1, 1).setNote('Citas del calendario que no se registran en la bitácora. Borre la fila para que vuelva a salir en "Por registrar".');
      sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setNumberFormat(FECHA);
      sh.getRange(2, 3, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
}

function eventosDescartados_() {
  const out = {};
  const titulosNoCita = {};
  leerTabla_(HOJAS.descartados).forEach(function (r) {
    if (!r['Evento']) return;
    const motivo = String(r['Motivo'] || 'Descartada');
    out[String(r['Evento']).trim()] = motivo;
    if (normTxt_(motivo) === 'no es consulta' && r['Título']) titulosNoCita[normTxt_(r['Título'])] = true;
  });
  // Propiedad no enumerable: no se confunde con un ID de evento.
  Object.defineProperty(out, '_titulosNoCita', { value: titulosNoCita, enumerable: false });
  return out;
}

/**
 * Una cita ya está en la bitácora si un registro tiene su ID de evento, o si hay un registro
 * del mismo día con el mismo paciente (p. ej. consultas importadas del Excel, sin enlace al calendario).
 */
function yaRegistrado_(e, regs) {
  return regs.some(function (r) {
    if (r.eventoId) return r.eventoId === e.id;
    if (r.fecha !== e.fecha) return false;
    return mismoNombre_(r.paciente, e.paciente);
  });
}

/** Dos nombres coinciden si todas las palabras del más corto están en el más largo (sin tildes ni mayúsculas). */
function mismoNombre_(a, b) {
  const ta = normTxt_(a).split(' ').filter(Boolean);
  const tb = normTxt_(b).split(' ').filter(Boolean);
  if (!ta.length || !tb.length) return false;
  const corto = ta.length <= tb.length ? ta : tb;
  const largo = ta.length <= tb.length ? tb : ta;
  return corto.every(function (t) { return largo.indexOf(t) >= 0; });
}

/** Citas (Google Calendar + iCal) entre dos fechas, ordenadas, sin duplicados y con sugerencias de llenado. */
function eventosEntre_(ini, fin, cfg, cats, avisos) {
  let crudos = [];
  calendarios_(cfg, cats, avisos).forEach(function (c) {
    try {
      c.cal.getEvents(ini, fin).forEach(function (e) {
        if (e.isAllDayEvent()) return;
        let invitados = 0;
        try { invitados = (e.getGuestList() || []).length; } catch (err) { /* sin permiso para ver invitados */ }
        crudos.push({ id: e.getId(), titulo: e.getTitle(), lugar: e.getLocation() || '',
          inicio: e.getStartTime(), fin: e.getEndTime(), fuente: 'Google', ubicacion: c.ubicacion, invitados: invitados });
      });
    } catch (err) {
      avisos.push('No se pudo leer un calendario de Google: ' + err.message);
    }
  });

  listaConfig_(cfg['iCal (enlaces .ics)']).forEach(function (url) {
    try {
      eventosIcs_(url, ini, fin).forEach(function (e) { crudos.push(e); });
    } catch (err) {
      avisos.push('No se pudo leer el iCal: ' + err.message);
    }
  });

  // La misma cita puede venir de Google (calendario suscrito) y del .ics: se deja una.
  const vistos = {};
  crudos = crudos
    .sort(function (a, b) { return a.inicio - b.inicio; })
    .filter(function (e) {
      const k = normTxt_(e.titulo) + '|' + Utilities.formatDate(e.inicio, TZ, 'yyyy-MM-dd HH:mm');
      if (vistos[k]) return false;
      vistos[k] = true;
      return true;
    });

  const filtro = normTxt_(cfg['Solo eventos que contengan'] || '');
  return crudos
    .filter(function (e) { return !filtro || normTxt_(e.titulo).indexOf(filtro) >= 0; })
    .map(function (e) {
      const sug = sugerirDesdeEvento_(e.titulo, e.lugar, cats);
      return {
        id: e.id + '|' + Utilities.formatDate(e.inicio, TZ, "yyyy-MM-dd'T'HH:mm"),
        titulo: e.titulo,
        lugar: e.lugar,
        fuente: e.fuente,
        fecha: Utilities.formatDate(e.inicio, TZ, 'yyyy-MM-dd'),
        hora: Utilities.formatDate(e.inicio, TZ, 'HH:mm'),
        horaFin: e.fin ? Utilities.formatDate(e.fin, TZ, 'HH:mm') : '',
        inicioMs: e.inicio.getTime(),
        invitados: e.invitados || 0,
        paciente: sug.paciente,
        tipo: sug.tipo,
        // El calendario de la sede manda sobre lo que se deduce del título.
        ubicacion: e.ubicacion || sug.ubicacion,
      };
    });
}

/** Crea (sin id) o actualiza (con id) un registro. */
function guardarRegistro(data) {
  const reg = normalizarRegistro_(data || {}, catalogos_(), tarifas_());

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let guardado;
  try {
    const sh = hoja_(HOJAS.registros);
    const nCols = sh.getLastColumn();
    const headers = sh.getRange(1, 1, 1, nCols).getValues()[0];
    const idx = indiceColumnas_(headers);
    const ahora = new Date();
    let fila;
    let actual;
    if (reg.id) {
      fila = buscarFila_(sh, idx, reg.id);
      if (!fila) throw new Error('No se encontró el registro a editar (¿lo borraron de la hoja?).');
      actual = sh.getRange(fila, 1, 1, nCols).getValues()[0];
      reg.creado = idx.creado >= 0 ? actual[idx.creado] : '';
    } else {
      reg.id = Utilities.getUuid().slice(0, 8);
      fila = sh.getLastRow() + 1;
      actual = headers.map(function () { return ''; });
      reg.creado = ahora;
    }
    reg.modificado = ahora;

    const valores = actual.slice();
    COLUMNAS.forEach(function (c) {
      if (idx[c.key] >= 0) valores[idx[c.key]] = valorCelda_(c.key, reg[c.key]);
    });
    const rango = sh.getRange(fila, 1, 1, nCols);
    rango.setNumberFormats([formatosFila_(sh, fila, nCols, idx)]);
    rango.setValues([valores]);
    guardado = filaAObjeto_(valores, idx);
  } finally {
    lock.releaseLock();
  }
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  return { registro: guardado, recientes: recientes_(regs, 10), pacientes: pacientes_(regs) };
}

function getRecientes(n) {
  return recientes_(leerRegistros_().map(function (x) { return x.reg; }), n || 10);
}

function eliminarRegistro(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = hoja_(HOJAS.registros);
    const idx = indiceColumnas_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
    const fila = buscarFila_(sh, idx, id);
    if (!fila) throw new Error('No se encontró el registro.');
    sh.deleteRow(fila);
  } finally {
    lock.releaseLock();
  }
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  return { recientes: recientes_(regs, 10), pacientes: pacientes_(regs) };
}

/** Resumen del mes (yyyy-MM) para la pantalla de reportes. */
function getReporteMes(mes) {
  validarMes_(mes);
  const regs = registrosDelMes_(mes);
  const r = resumen_(regs, catalogos_());
  r.mes = mes;
  r.etiqueta = etiquetaMes_(mes);
  return r;
}

/**
 * Cambia el estado de cobro de las consultas con seguro de un mes
 * (p. ej. Pendiente → Facturado al enviar la factura a la aseguradora).
 */
function marcarEstadoAseguradora(mes, aseguradora, desde, hacia) {
  validarMes_(mes);
  if (ESTADOS_ASEGURADORA.indexOf(hacia) < 0) throw new Error('Estado inválido.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let cambiados = 0;
  try {
    const sh = hoja_(HOJAS.registros);
    const last = sh.getLastRow();
    if (last >= 2) {
      const nCols = sh.getLastColumn();
      const valores = sh.getRange(1, 1, last, nCols).getValues();
      const idx = indiceColumnas_(valores[0]);
      if (idx.estadoAseguradora < 0) throw new Error('Falta la columna "Estado aseguradora".');
      const colEstado = [];
      const colMod = [];
      const ahora = new Date();
      for (let i = 1; i < valores.length; i++) {
        const r = filaAObjeto_(valores[i], idx);
        let estado = valores[i][idx.estadoAseguradora];
        let mod = idx.modificado >= 0 ? valores[i][idx.modificado] : '';
        if (r.conSeguro && r.fecha.slice(0, 7) === mes && r.aseguradora === aseguradora &&
            (r.estadoAseguradora || 'Pendiente') === desde) {
          estado = hacia;
          mod = ahora;
          cambiados++;
        }
        colEstado.push([estado]);
        colMod.push([mod]);
      }
      sh.getRange(2, idx.estadoAseguradora + 1, colEstado.length, 1).setValues(colEstado);
      if (idx.modificado >= 0) sh.getRange(2, idx.modificado + 1, colMod.length, 1).setValues(colMod);
    }
  } finally {
    lock.releaseLock();
  }
  return { cambiados: cambiados, reporte: getReporteMes(mes) };
}

/**
 * Genera un reporte como Google Sheet nueva (carpeta de reportes en Drive)
 * y devuelve enlaces para abrirla o descargarla en PDF / Excel.
 * opc: { tipo: 'general' | 'sede' | 'encargado' | 'aseguradora', mes: 'yyyy-MM', filtro, nombres: bool }
 */
function exportarReporte(opc) {
  opc = opc || {};
  validarMes_(opc.mes);
  const cats = catalogos_();
  const regs = registrosDelMes_(opc.mes);
  const etiqueta = etiquetaMes_(opc.mes);
  let titulo;
  if (opc.tipo === 'sede') titulo = 'Sede ' + opc.filtro + ' · ' + etiqueta;
  else if (opc.tipo === 'encargado') titulo = opc.filtro + ' · ' + etiqueta;
  else if (opc.tipo === 'aseguradora') titulo = 'Cobro ' + opc.filtro + ' · ' + etiqueta;
  else titulo = 'Reporte general · ' + etiqueta;

  const ss = SpreadsheetApp.create(titulo);
  ss.setSpreadsheetTimeZone(TZ);
  const sh = ss.getSheets()[0];
  sh.setName('Reporte');
  const w = escritor_(sh);
  w.encabezado(titulo, 'Generado el ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy'));

  if (opc.tipo === 'sede') reporteSede_(w, regs, cats, opc);
  else if (opc.tipo === 'encargado') reporteEncargado_(w, regs, cats, opc);
  else if (opc.tipo === 'aseguradora') reporteAseguradora_(w, regs, opc);
  else reporteGeneral_(w, regs, cats, opc);

  w.cerrar();
  moverACarpeta_(ss.getId());
  SpreadsheetApp.flush();
  return {
    nombre: titulo,
    url: ss.getUrl(),
    pdf: urlExport_(ss.getId(), sh.getSheetId(), 'pdf'),
    xlsx: urlExport_(ss.getId(), sh.getSheetId(), 'xlsx'),
  };
}

/* ───────────────────────── Registros ───────────────────────── */

/** Valida y completa un registro; calcula tarifa de lista y descuento. */
function normalizarRegistro_(d, cats, tarifas) {
  const s = function (v) { return v == null ? '' : String(v).trim(); };
  const faltan = [];

  const fecha = s(d.fecha);
  if (!aFecha_(fecha)) faltan.push('fecha');
  const hora = s(d.hora);
  if (hora && !/^\d{1,2}:\d{2}$/.test(hora)) faltan.push('hora (HH:MM)');

  const tipo = s(d.tipo);
  if (!tipo) faltan.push('tipo de cita');
  const tipoCat = cats.tipos.filter(function (t) { return t.nombre === tipo; })[0];
  const pareja = tipoCat ? tipoCat.pareja : /pareja/i.test(tipo);

  const ubicacion = s(d.ubicacion);
  if (!ubicacion) faltan.push('ubicación');
  const paciente = s(d.paciente);
  if (!paciente) faltan.push('nombre del paciente');

  const conSeguro = d.conSeguro === true || esSi_(d.conSeguro);
  const aseguradora = conSeguro ? s(d.aseguradora) : '';
  if (conSeguro && !aseguradora) faltan.push('aseguradora');

  const pago1 = monto_(d.pago1);
  const montoAseguradora = conSeguro ? monto_(d.montoAseguradora) : 0;
  if (isNaN(pago1) || isNaN(montoAseguradora)) faltan.push('montos válidos (números enteros ≥ 0)');

  const forma1 = pago1 > 0 ? s(d.forma1) : '';
  if (pago1 > 0 && !forma1) faltan.push('forma de pago');

  if (faltan.length) throw new Error('Falta completar: ' + faltan.join(', ') + '.');

  // Reglas de catálogo: tipo ofrecido en la ubicación, seguro y descuento permitidos.
  const tarifaBase = tarifas[tipo] ? tarifas[tipo][ubicacion] : null;
  if (tarifaBase === false) throw new Error(tipo + ' no se ofrece en ' + ubicacion + '.');
  const aseg = cats.aseguradoras.filter(function (a) { return a.nombre === aseguradora; })[0];
  if (conSeguro && aseg && !aplicaEn_(aseg.ubicaciones, ubicacion)) {
    throw new Error(aseguradora + ' solo aplica en ' + aseg.ubicaciones.join(', ') + '.');
  }
  if (conSeguro && aseg && excluyeTipo_(aseg.exceptoTipos, tipo)) {
    throw new Error(aseguradora + ' no aplica a ' + tipo + '.');
  }
  // La tarifa es por persona (en pareja, la mitad de la cita).
  const tarifa = typeof tarifaBase === 'number' ? tarifaBase : '';
  const descuento = conSeguro ? '' : s(d.descuento);
  let montoDescuento = '';
  if (descuento) {
    const desc = cats.descuentos.filter(function (x) { return x.nombre === descuento; })[0];
    if (desc && !descuentoAplica_(desc, ubicacion, tipo)) {
      throw new Error('El descuento ' + descuento + ' no aplica a ' + tipo + ' en ' + ubicacion + '.');
    }
    if (desc && tarifa !== '') montoDescuento = Math.round(tarifa * desc.porcentaje);
    if (!desc) {
      // Descuento puntual ("Otro", fuera del catálogo): el monto se digita a mano.
      montoDescuento = monto_(d.montoDescuento);
      if (isNaN(montoDescuento) || !montoDescuento) throw new Error('Falta completar: monto del descuento.');
    }
  }

  const estado = conSeguro
    ? (ESTADOS_ASEGURADORA.indexOf(s(d.estadoAseguradora)) >= 0 ? s(d.estadoAseguradora) : 'Pendiente')
    : '';
  const totalPaciente = pago1;
  return {
    id: s(d.id),
    fecha: fecha,
    hora: hora ? pad2_(hora.split(':')[0]) + ':' + hora.split(':')[1] : '',
    paciente: paciente,
    tipo: tipo,
    ubicacion: ubicacion,
    conSeguro: conSeguro,
    aseguradora: aseguradora,
    tarifa: tarifa,
    descuento: descuento,
    montoDescuento: montoDescuento,
    pago1: pago1,
    forma1: forma1,
    totalPaciente: totalPaciente,
    montoAseguradora: conSeguro ? montoAseguradora : '',
    estadoAseguradora: estado,
    totalFacturado: totalPaciente + montoAseguradora,
    notas: s(d.notas),
    eventoId: s(d.eventoId),
  };
}

/** Convierte un valor del registro al valor que se escribe en la celda. */
function valorCelda_(key, v) {
  if (key === 'fecha') return aFecha_(v);
  if (key === 'conSeguro') return v ? 'Sí' : 'No';
  if (v === undefined || v === null) return '';
  return v;
}

function leerRegistros_() {
  const sh = hoja_(HOJAS.registros);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const valores = sh.getRange(1, 1, last, sh.getLastColumn()).getValues();
  const idx = indiceColumnas_(valores[0]);
  const out = [];
  for (let i = 1; i < valores.length; i++) {
    const reg = filaAObjeto_(valores[i], idx);
    if (reg.id || reg.paciente) out.push({ fila: i + 1, reg: reg });
  }
  return out;
}

/** Fila de la hoja → objeto plano (sin Date, apto para google.script.run). */
function filaAObjeto_(fila, idx) {
  const g = function (k) { return idx[k] >= 0 ? fila[idx[k]] : ''; };
  const s = function (k) { const v = g(k); return v == null ? '' : String(v).trim(); };
  const conSeguro = esSi_(g('conSeguro'));
  const pago1 = num_(g('pago1'));
  const montoAseguradora = conSeguro ? num_(g('montoAseguradora')) : 0;
  // Los totales se recalculan siempre, por si alguien edita montos directo en la hoja.
  const totalPaciente = pago1;
  return {
    id: s('id'),
    fecha: fechaStr_(g('fecha')),
    hora: horaStr_(g('hora')),
    paciente: s('paciente'),
    tipo: s('tipo'),
    ubicacion: s('ubicacion'),
    conSeguro: conSeguro,
    aseguradora: conSeguro ? s('aseguradora') : '',
    tarifa: g('tarifa') === '' ? null : num_(g('tarifa')),
    descuento: s('descuento'),
    montoDescuento: num_(g('montoDescuento')),
    pago1: pago1,
    forma1: s('forma1'),
    totalPaciente: totalPaciente,
    montoAseguradora: montoAseguradora,
    estadoAseguradora: conSeguro ? (s('estadoAseguradora') || 'Pendiente') : '',
    totalFacturado: totalPaciente + montoAseguradora,
    notas: s('notas'),
    eventoId: s('eventoId'),
    creado: fechaHoraStr_(g('creado')),
    modificado: fechaHoraStr_(g('modificado')),
  };
}

function indiceColumnas_(headers) {
  const norm = headers.map(function (h) { return normTxt_(h); });
  const idx = {};
  COLUMNAS.forEach(function (c) { idx[c.key] = norm.indexOf(normTxt_(c.header)); });
  return idx;
}

function buscarFila_(sh, idx, id) {
  const last = sh.getLastRow();
  if (last < 2 || idx.id < 0) return 0;
  const ids = sh.getRange(2, idx.id + 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(id).trim()) return i + 2;
  return 0;
}

function formatosFila_(sh, fila, nCols, idx) {
  const formatos = sh.getRange(fila, 1, 1, nCols).getNumberFormats()[0].slice();
  COLUMNAS.forEach(function (c) { if (idx[c.key] >= 0) formatos[idx[c.key]] = c.formato; });
  return formatos;
}

function recientes_(regs, n) {
  return regs.slice()
    .map(function (r, i) { return { r: r, i: i }; })
    .sort(function (a, b) {
      if (a.r.creado !== b.r.creado) return a.r.creado < b.r.creado ? 1 : -1;
      return b.i - a.i;
    })
    .slice(0, n)
    .map(function (x) { return x.r; });
}

/** Pacientes conocidos con su última consulta, para autocompletar. */
function pacientes_(regs) {
  const mapa = {};
  regs.forEach(function (r) {
    const n = r.paciente;
    if (!n) return;
    const k = normTxt_(n);
    if (!mapa[k] || mapa[k].u < r.fecha) mapa[k] = { n: n, u: r.fecha };
  });
  return Object.keys(mapa).map(function (k) { return mapa[k]; })
    .sort(function (a, b) { return a.n.localeCompare(b.n, 'es'); });
}

function registrosDelMes_(mes) {
  return leerRegistros_()
    .map(function (x) { return x.reg; })
    .filter(function (r) { return r.fecha.slice(0, 7) === mes; })
    .sort(function (a, b) { return (a.fecha + a.hora) < (b.fecha + b.hora) ? -1 : 1; });
}

/* ───────────────────────── Catálogos ───────────────────────── */

function catalogos_() {
  const activo = function (r, col) { return !esNo_(r[col]); };
  const tipos = leerTabla_(HOJAS.tipos)
    .filter(function (r) { return r['Tipo de cita'] && activo(r, 'Activo'); })
    .map(function (r) { return { nombre: String(r['Tipo de cita']).trim(), pareja: esSi_(r['Es pareja']) }; });
  const ubicaciones = leerTabla_(HOJAS.ubicaciones)
    .filter(function (r) { return r['Ubicación'] && activo(r, 'Activa'); })
    .map(function (r) {
      return {
        nombre: String(r['Ubicación']).trim(),
        encargado: String(r['Encargado / a quién se paga'] || '').trim(),
        porcentaje: pct_(r['% comisión']),
        base: BASES_COMISION.indexOf(String(r['Base de comisión']).trim()) >= 0
          ? String(r['Base de comisión']).trim() : BASES_COMISION[0],
        calendario: String(r['Calendario'] || '').trim(),
      };
    });
  const montoONull = function (m) { return m === '' || m == null ? null : num_(m); };
  const aseguradoras = leerTabla_(HOJAS.aseguradoras)
    .filter(function (r) { return r['Aseguradora'] && activo(r, 'Activa'); })
    .map(function (r) {
      return {
        nombre: String(r['Aseguradora']).trim(),
        monto: montoONull(r['Monto aseguradora'] !== undefined ? r['Monto aseguradora'] : r['Monto por consulta']),
        montoPaciente: montoONull(r['Monto paciente']),
        ubicaciones: listaConfig_(r['Ubicaciones']),
        exceptoTipos: listaConfig_(r['Excepto tipos']),
      };
    });
  const descuentos = leerTabla_(HOJAS.descuentos)
    .filter(function (r) { return r['Descuento'] && activo(r, 'Activo'); })
    .map(function (r) {
      return {
        nombre: String(r['Descuento']).trim(),
        porcentaje: pct_(r['% descuento']),
        ubicaciones: listaConfig_(r['Ubicaciones']),
        exceptoTipos: listaConfig_(r['Excepto tipos']),
      };
    });
  const formas = leerTabla_(HOJAS.formas)
    .filter(function (r) { return r['Forma de pago'] && activo(r, 'Activa'); })
    .map(function (r) { return String(r['Forma de pago']).trim(); });
  return {
    tipos: tipos, ubicaciones: ubicaciones, aseguradoras: aseguradoras, descuentos: descuentos,
    formas: formas, estados: ESTADOS_ASEGURADORA,
  };
}

/** Lista de ubicaciones vacía = aplica en todas. */
function aplicaEn_(lista, ubicacion) {
  if (!lista || !lista.length) return true;
  const u = normTxt_(ubicacion);
  return lista.some(function (x) { return normTxt_(x) === u; });
}

function excluyeTipo_(lista, tipo) {
  const t = normTxt_(tipo);
  return (lista || []).some(function (x) { return normTxt_(x) === t; });
}

function descuentoAplica_(desc, ubicacion, tipo) {
  return aplicaEn_(desc.ubicaciones, ubicacion) && !excluyeTipo_(desc.exceptoTipos, tipo);
}

/**
 * Tarifas en matriz: filas = tipo de cita, columnas = ubicación (por persona en pareja).
 * Valor: número, null (vacío = sin tarifa) o false ("No aplica" = no se ofrece ahí).
 */
function tarifas_() {
  const sh = ss_().getSheetByName(HOJAS.tarifas);
  const out = {};
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 2) return out;
  const v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const ubic = v[0].map(function (h) { return String(h).trim(); });
  for (let i = 1; i < v.length; i++) {
    const tipo = String(v[i][0]).trim();
    if (!tipo) continue;
    out[tipo] = {};
    for (let j = 1; j < ubic.length; j++) {
      if (!ubic[j]) continue;
      const x = v[i][j];
      if (x === '' || x == null) out[tipo][ubic[j]] = null;
      else if (typeof x === 'string' && !/\d/.test(x)) out[tipo][ubic[j]] = false;
      else out[tipo][ubic[j]] = num_(x);
    }
  }
  return out;
}

function config_() {
  const out = {};
  leerTabla_(HOJAS.config).forEach(function (r) {
    if (r['Clave']) out[String(r['Clave']).trim()] = r['Valor'] == null ? '' : String(r['Valor']).trim();
  });
  return out;
}

function leerTabla_(nombre) {
  const sh = ss_().getSheetByName(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const headers = v[0].map(function (h) { return String(h).trim(); });
  return v.slice(1)
    .filter(function (r) { return r.some(function (x) { return x !== '' && x != null; }); })
    .map(function (r) {
      const o = {};
      headers.forEach(function (h, i) { if (h) o[h] = r[i]; });
      return o;
    });
}

/* ───────────────────────── Calendar ───────────────────────── */

/**
 * Calendarios de Google a revisar, cada uno con su sede si la tiene:
 *  - Ubicaciones → columna "Calendario": las citas de ese calendario son de esa sede.
 *  - Config → "Calendarios de Google": otros calendarios, separados por coma (sin sede).
 * Si no hay ninguno configurado se lee el calendario principal. "ninguno" = no leer Google (solo iCal).
 */
function calendarios_(cfg, cats, avisos) {
  const pedidos = cats.ubicaciones
    .filter(function (u) { return u.calendario; })
    .map(function (u) { return { nombre: u.calendario, ubicacion: u.nombre }; });
  listaConfig_(cfg['Calendarios de Google']).forEach(function (v) { pedidos.push({ nombre: v, ubicacion: '' }); });
  if (!pedidos.length) pedidos.push({ nombre: 'principal', ubicacion: '' });

  const out = [];
  const vistos = {};
  pedidos.forEach(function (p) {
    const n = normTxt_(p.nombre);
    if (n === 'ninguno') return;
    try {
      const cal = n === 'principal'
        ? CalendarApp.getDefaultCalendar()
        : CalendarApp.getCalendarById(p.nombre) || CalendarApp.getCalendarsByName(p.nombre)[0];
      if (!cal) {
        avisos.push('No se encontró el calendario "' + p.nombre + '"' + (p.ubicacion ? ' (' + p.ubicacion + ')' : '') + '.');
        return;
      }
      if (vistos[cal.getId()]) return;
      vistos[cal.getId()] = true;
      out.push({ cal: cal, ubicacion: p.ubicacion });
    } catch (err) {
      avisos.push('No se pudo abrir el calendario "' + p.nombre + '": ' + err.message);
    }
  });
  return out;
}

function listaConfig_(v) {
  return String(v || '').split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
}

/* ─────────────── iCal (.ics) ─────────────── */

/** Eventos de un enlace .ics que empiezan dentro de [ini, fin). */
function eventosIcs_(url, ini, fin) {
  const texto = descargarIcs_(url);
  const out = [];
  parsearIcs_(texto).forEach(function (ev) {
    if (!ev.inicio || ev.todoElDia || ev.cancelado) return;
    const dur = ev.fin ? ev.fin - ev.inicio : 60 * 60000;
    ocurrencias_(ev, ini, fin).forEach(function (inicio) {
      out.push({ id: 'ics:' + ev.uid, titulo: ev.titulo, lugar: ev.lugar, inicio: inicio,
        fin: new Date(inicio.getTime() + dur), fuente: 'iCal' });
    });
  });
  return out;
}

/** Descarga el .ics (webcal:// → https://) con caché de 5 minutos. */
function descargarIcs_(url) {
  url = url.replace(/^webcal:\/\//i, 'https://');
  const cache = CacheService.getScriptCache();
  const clave = 'ics:' + Utilities.base64Encode(url).slice(0, 200);
  const enCache = cache.get(clave);
  if (enCache) return enCache;
  const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  if (resp.getResponseCode() !== 200) throw new Error('el enlace respondió ' + resp.getResponseCode());
  const texto = resp.getContentText();
  try { cache.put(clave, texto, 300); } catch (e) { /* demasiado grande para la caché */ }
  return texto;
}

/** Lector simple de iCalendar (RFC 5545): VEVENT con UID, SUMMARY, LOCATION, DTSTART, DTEND, RRULE. */
function parsearIcs_(texto) {
  const lineas = String(texto).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const eventos = [];
  let ev = null;
  let anidado = 0;
  lineas.forEach(function (linea) {
    if (linea === 'BEGIN:VEVENT') { ev = { uid: '', titulo: '', lugar: '', exdates: {} }; anidado = 0; return; }
    if (!ev) return;
    if (linea === 'END:VEVENT') { eventos.push(ev); ev = null; return; }
    if (/^BEGIN:/.test(linea)) { anidado++; return; } // VALARM, etc.
    if (/^END:/.test(linea)) { anidado--; return; }
    if (anidado > 0) return;
    const m = /^([A-Z-]+)((?:;[^:]*)?):(.*)$/.exec(linea);
    if (!m) return;
    const prop = m[1];
    const params = m[2];
    const valor = m[3];
    const tzid = (/;TZID=("?)([^;:"]+)\1/.exec(params) || [])[2];
    if (prop === 'UID') ev.uid = valor;
    else if (prop === 'SUMMARY') ev.titulo = textoIcs_(valor);
    else if (prop === 'LOCATION') ev.lugar = textoIcs_(valor);
    else if (prop === 'STATUS') ev.cancelado = valor.toUpperCase() === 'CANCELLED';
    else if (prop === 'RRULE') ev.rrule = valor;
    else if (prop === 'RECURRENCE-ID') ev.recurrenceId = fechaIcs_(valor, tzid);
    else if (prop === 'DTSTART') {
      ev.todoElDia = /VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(valor);
      ev.inicio = fechaIcs_(valor, tzid);
    } else if (prop === 'DTEND') ev.fin = fechaIcs_(valor, tzid);
    else if (prop === 'EXDATE') {
      valor.split(',').forEach(function (v) {
        const d = fechaIcs_(v, tzid);
        if (d) ev.exdates[d.getTime()] = true;
      });
    }
  });
  // Una instancia modificada de una serie (RECURRENCE-ID) reemplaza a la ocurrencia original.
  const series = {};
  eventos.forEach(function (e) {
    e.uid = e.uid || ('sin-uid-' + e.titulo + (e.inicio ? e.inicio.getTime() : ''));
    if (e.rrule && !e.recurrenceId) series[e.uid] = e;
  });
  eventos.forEach(function (e) {
    if (!e.recurrenceId) return;
    if (series[e.uid]) series[e.uid].exdates[e.recurrenceId.getTime()] = true;
    e.uid = e.uid + '#' + e.recurrenceId.getTime();
    e.rrule = '';
  });
  return eventos;
}

function textoIcs_(v) {
  return String(v).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

/** 20261013T080000Z (UTC) · 20261013T080000 con TZID o flotante · 20261013 (día). */
function fechaIcs_(v, tzid) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(v).trim());
  if (!m) return null;
  if (!m[4]) return new Date(+m[1], +m[2] - 1, +m[3]);
  if (m[7]) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
  const texto = m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + (m[6] || '00');
  try {
    return Utilities.parseDate(texto, tzid || TZ, 'yyyy-MM-dd HH:mm:ss');
  } catch (e) {
    return Utilities.parseDate(texto, TZ, 'yyyy-MM-dd HH:mm:ss');
  }
}

/**
 * Inicios del evento dentro de [ini, fin). Soporta repeticiones DAILY / WEEKLY / MONTHLY
 * con INTERVAL, COUNT, UNTIL, BYDAY (semanal) y EXDATE, que es lo que usan las agendas normales.
 */
function ocurrencias_(ev, ini, fin) {
  const dentro = function (d) { return d >= ini && d < fin && !ev.exdates[d.getTime()]; };
  if (!ev.rrule) return dentro(ev.inicio) ? [ev.inicio] : [];

  const r = {};
  ev.rrule.split(';').forEach(function (p) { const kv = p.split('='); r[kv[0].toUpperCase()] = kv[1]; });
  const freq = r.FREQ;
  const intervalo = Math.max(1, +(r.INTERVAL || 1));
  const limite = r.COUNT ? +r.COUNT : Infinity;
  const hasta = r.UNTIL ? fechaIcs_(r.UNTIL) : null;
  const dias = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const porDia = freq === 'WEEKLY' && r.BYDAY
    ? r.BYDAY.split(',').map(function (d) { return dias[d.replace(/^[+-]?\d+/, '')]; })
    : null;

  const s = ev.inicio;
  const conHora = function (y, mo, d) {
    return new Date(y, mo, d, s.getHours(), s.getMinutes(), s.getSeconds());
  };
  const out = [];
  let n = 0;
  for (let paso = 0; paso < 3000; paso++) {
    let candidatos;
    if (freq === 'DAILY') candidatos = [conHora(s.getFullYear(), s.getMonth(), s.getDate() + paso * intervalo)];
    else if (freq === 'WEEKLY') {
      const lunes = s.getDate() - ((s.getDay() + 6) % 7) + paso * 7 * intervalo;
      candidatos = (porDia || [s.getDay()]).map(function (dw) {
        return conHora(s.getFullYear(), s.getMonth(), lunes + ((dw + 6) % 7));
      }).sort(function (a, b) { return a - b; });
    } else if (freq === 'MONTHLY') {
      const c = conHora(s.getFullYear(), s.getMonth() + paso * intervalo, s.getDate());
      candidatos = c.getDate() === s.getDate() ? [c] : [];
    } else return dentro(s) ? [s] : [];

    for (let i = 0; i < candidatos.length; i++) {
      const c = candidatos[i];
      if (c < s) continue;
      if ((hasta && c > hasta) || n >= limite || c >= fin) return out;
      n++;
      if (dentro(c)) out.push(c);
    }
  }
  return out;
}

/** Intenta deducir paciente(s), tipo y ubicación del título y lugar de un evento. */
function sugerirDesdeEvento_(titulo, lugar, cats) {
  titulo = String(titulo || '');
  const t = normTxt_(titulo);
  const l = normTxt_(lugar || '');
  const tiene = function (re) { return re.test(t); };
  const buscar = function (fn) {
    const x = cats.tipos.filter(function (tp) { return fn(normTxt_(tp.nombre), tp); })[0];
    return x ? x.nombre : '';
  };

  const pareja = tiene(/\bpareja\b/);
  const control = tiene(/control|seguimiento/);
  const primera = tiene(/primera|inicial|\bnuev[oa]\b/);
  let tipo = '';
  if (tiene(/medici/)) tipo = buscar(function (n) { return n.indexOf('medic') >= 0; });
  else if (pareja && control) tipo = buscar(function (n, tp) { return tp.pareja && n.indexOf('control') >= 0; });
  else if (pareja && primera) tipo = buscar(function (n, tp) { return tp.pareja && n.indexOf('primera') >= 0; });
  else if (!pareja && control) tipo = buscar(function (n, tp) { return !tp.pareja && n.indexOf('control') >= 0; });
  else if (!pareja && primera) tipo = buscar(function (n, tp) { return !tp.pareja && n.indexOf('primera') >= 0; });

  let ubicacion = '';
  cats.ubicaciones.forEach(function (u) {
    const n = normTxt_(u.nombre);
    if (!ubicacion && n && (l.indexOf(n) >= 0 || t.indexOf(n) >= 0)) ubicacion = u.nombre;
  });

  // Nombre: quitar palabras clave en cualquier lugar y conectores sueltos en los extremos.
  const clave = {};
  ['cita', 'consulta', 'nutricion', 'nutri', 'control', 'seguimiento', 'primera', 'vez', 'pareja',
    'mediciones', 'medicion', 'inicial', 'nuevo', 'nueva', 'paciente', 'sesion', 'virtual', 'presencial']
    .forEach(function (k) { clave[k] = true; });
  cats.ubicaciones.forEach(function (u) { normTxt_(u.nombre).split(' ').forEach(function (k) { if (k) clave[k] = true; }); });
  const conectores = { de: 1, del: 1, en: 1, con: 1, la: 1, el: 1, los: 1, las: 1, y: 1, a: 1 };
  let tokens = titulo.replace(/[-–—|:/()[\]·•]+/g, ' ').split(/\s+/)
    .filter(function (tk) { return tk && !clave[normTxt_(tk).replace(/[.,]/g, '')]; });
  while (tokens.length && conectores[normTxt_(tokens[0])]) tokens.shift();
  while (tokens.length && conectores[normTxt_(tokens[tokens.length - 1])]) tokens.pop();
  const nombre = tokens.join(' ').replace(/\s*,\s*$/, '').trim();

  return { paciente: nombre, tipo: tipo, ubicacion: ubicacion };
}

/* ───────────────────────── Reportes ───────────────────────── */

function resumen_(regs, cats) {
  const tot = { consultas: 0, pagoPacientes: 0, aseguradoras: 0, facturado: 0, descuentos: 0, comisiones: 0, porCobrar: 0 };
  const porUbic = {};
  const porAseg = {};
  const porTipo = {};
  const porForma = {};
  const porEnc = {};
  const cfgUbic = configUbicaciones_(cats);
  const obtener = function (mapa, k, init) { if (!mapa[k]) mapa[k] = init(); return mapa[k]; };

  regs.forEach(function (r) {
    const comision = comisionDe_(r, cfgUbic);
    tot.consultas++;
    tot.pagoPacientes += r.totalPaciente;
    tot.aseguradoras += r.montoAseguradora;
    tot.facturado += r.totalFacturado;
    tot.descuentos += r.montoDescuento || 0;
    tot.comisiones += comision;

    const nombreU = r.ubicacion || '(sin ubicación)';
    const u = obtener(porUbic, nombreU, function () {
      return { nombre: nombreU, consultas: 0, pagoPacientes: 0, aseguradoras: 0, facturado: 0, montoBase: 0, comision: 0 };
    });
    u.consultas++;
    u.pagoPacientes += r.totalPaciente;
    u.aseguradoras += r.montoAseguradora;
    u.facturado += r.totalFacturado;
    u.montoBase += baseComision_(r, cfgUbic);
    u.comision += comision;

    const enc = (cfgUbic[r.ubicacion] || {}).encargado;
    if (enc) {
      const e = obtener(porEnc, enc, function () { return { nombre: enc, ubicaciones: [], consultas: 0, facturado: 0, comision: 0 }; });
      if (e.ubicaciones.indexOf(r.ubicacion) < 0) e.ubicaciones.push(r.ubicacion);
      e.consultas++;
      e.facturado += r.totalFacturado;
      e.comision += comision;
    }

    if (r.conSeguro) {
      const a = obtener(porAseg, r.aseguradora || '(sin aseguradora)', function () {
        return { nombre: r.aseguradora || '(sin aseguradora)', consultas: 0, monto: 0, Pendiente: 0, Facturado: 0, Pagado: 0 };
      });
      const estado = ESTADOS_ASEGURADORA.indexOf(r.estadoAseguradora) >= 0 ? r.estadoAseguradora : 'Pendiente';
      a.consultas++;
      a.monto += r.montoAseguradora;
      a[estado] += r.montoAseguradora;
      if (estado !== 'Pagado') tot.porCobrar += r.montoAseguradora;
    }

    const tp = obtener(porTipo, r.tipo || '(sin tipo)', function () {
      return { nombre: r.tipo || '(sin tipo)', consultas: 0, facturado: 0 };
    });
    tp.consultas++;
    tp.facturado += r.totalFacturado;

    if (r.pago1) {
      const fp = r.forma1 || '(sin forma)';
      const f = obtener(porForma, fp, function () { return { nombre: fp, pagos: 0, monto: 0 }; });
      f.pagos++;
      f.monto += r.pago1;
    }
  });

  const ubicaciones = ordenar_(porUbic, cats.ubicaciones.map(function (u) { return u.nombre; }))
    .map(function (u) {
      const cfg = cfgUbic[u.nombre] || {};
      u.encargado = cfg.encargado || '';
      u.porcentaje = cfg.porcentaje || 0;
      u.base = cfg.base || BASES_COMISION[0];
      u.nutricionista = u.facturado - u.comision;
      return u;
    });
  tot.neto = tot.facturado - tot.comisiones;

  return {
    totales: tot,
    ubicaciones: ubicaciones,
    encargados: ordenar_(porEnc, []),
    aseguradoras: ordenar_(porAseg, cats.aseguradoras.map(function (a) { return a.nombre; })),
    tipos: ordenar_(porTipo, cats.tipos.map(function (t) { return t.nombre; })),
    formas: ordenar_(porForma, cats.formas),
  };
}

function configUbicaciones_(cats) {
  const m = {};
  cats.ubicaciones.forEach(function (u) { m[u.nombre] = u; });
  return m;
}

function baseComision_(r, cfgUbic) {
  const cfg = cfgUbic[r.ubicacion];
  if (!cfg) return 0;
  return cfg.base === 'Pago paciente' ? r.totalPaciente : r.totalFacturado;
}

/** Lo que se le paga al encargado de la ubicación por esta consulta. */
function comisionDe_(r, cfgUbic) {
  const cfg = cfgUbic[r.ubicacion];
  return cfg ? Math.round(baseComision_(r, cfgUbic) * cfg.porcentaje) : 0;
}

/** Valores del mapa en el orden del catálogo; lo que no esté en el catálogo va al final. */
function ordenar_(mapa, orden) {
  const out = [];
  orden.forEach(function (k) { if (mapa[k]) { out.push(mapa[k]); delete mapa[k]; } });
  Object.keys(mapa).sort().forEach(function (k) { out.push(mapa[k]); });
  return out;
}

function nombreNutricionista_() {
  return config_()['Nutricionista'] || 'la nutricionista';
}

function reporteSede_(w, regs, cats, opc) {
  const u = cats.ubicaciones.filter(function (x) { return x.nombre === opc.filtro; })[0] ||
    { nombre: opc.filtro, encargado: '', porcentaje: 0, base: BASES_COMISION[0] };
  const filas = regs.filter(function (r) { return r.ubicacion === u.nombre; });
  const res = resumen_(filas, cats);
  const ub = res.ubicaciones[0] || { facturado: 0, montoBase: 0, comision: 0, consultas: 0, nutricionista: 0 };

  w.subtitulo('Detalle de consultas');
  const conNombres = opc.nombres !== false;
  const headers = ['Fecha', 'Hora'].concat(conNombres ? ['Paciente(s)'] : [])
    .concat(['Tipo de cita', 'Pago paciente', 'Aseguradora', 'Total facturado']);
  const formatos = [FECHA, '@'].concat(conNombres ? ['@'] : []).concat(['@', MONEDA, MONEDA, MONEDA]);
  const rows = filas.map(function (r) {
    return [aFecha_(r.fecha), r.hora].concat(conNombres ? [nombres_(r)] : [])
      .concat([r.tipo + (r.descuento ? ' (' + r.descuento + ')' : ''), r.totalPaciente, r.montoAseguradora, r.totalFacturado]);
  });
  const total = ['Total', ''].concat(conNombres ? [''] : [])
    .concat([filas.length + ' consultas', res.totales.pagoPacientes, res.totales.aseguradoras, res.totales.facturado]);
  w.tabla(headers, rows, formatos, total);

  w.subtitulo('Resumen');
  w.pares([
    ['Consultas atendidas', ub.consultas, '0'],
    ['Total facturado', ub.facturado || 0, MONEDA],
    ['Base de cálculo', u.base, '@'],
    ['Porcentaje acordado', u.porcentaje, '0.##%'],
    ['Monto para ' + nombreNutricionista_(), ub.nutricionista || 0, MONEDA],
  ]);
  w.destacado('Monto a pagar' + (u.encargado ? ' a ' + u.encargado : ''), ub.comision || 0, MONEDA);
}

/** Reporte de una persona que cobra en una o varias ubicaciones (p. ej. Andrea: Escazú + Domicilio). */
function reporteEncargado_(w, regs, cats, opc) {
  const cfgUbic = configUbicaciones_(cats);
  const ubics = cats.ubicaciones.filter(function (u) { return u.encargado === opc.filtro; });
  const nombresU = ubics.map(function (u) { return u.nombre; });
  const filas = regs.filter(function (r) { return nombresU.indexOf(r.ubicacion) >= 0; });
  const res = resumen_(filas, cats);
  // Solo el resumen por sede: consultas, facturado, porcentaje y monto (sin detalle de pacientes).
  const porSede = ubics.map(function (u) {
    return res.ubicaciones.filter(function (x) { return x.nombre === u.nombre; })[0] ||
      { nombre: u.nombre, consultas: 0, facturado: 0, porcentaje: cfgUbic[u.nombre].porcentaje, comision: 0 };
  });
  const tot = porSede.reduce(function (t, u) {
    return { consultas: t.consultas + u.consultas, facturado: t.facturado + u.facturado, comision: t.comision + u.comision };
  }, { consultas: 0, facturado: 0, comision: 0 });

  w.subtitulo('Resumen por sede');
  w.tabla(['Sede', 'Consultas', 'Total facturado', 'Porcentaje', 'A pagar'],
    porSede.map(function (u) { return [u.nombre, u.consultas, u.facturado, cfgUbic[u.nombre].porcentaje, u.comision]; }),
    ['@', '0', MONEDA, '0.##%', MONEDA],
    ['Total', tot.consultas, tot.facturado, '', tot.comision]);
  w.destacado('Total a pagar a ' + opc.filtro, tot.comision, MONEDA);

  // Conteo de consultas por tipo de cita en cada sede.
  const porTipo = {};
  filas.forEach(function (r) {
    const t = r.tipo || '(sin tipo)';
    if (!porTipo[t]) porTipo[t] = { nombre: t, sedes: {}, total: 0 };
    porTipo[t].sedes[r.ubicacion] = (porTipo[t].sedes[r.ubicacion] || 0) + 1;
    porTipo[t].total++;
  });
  const tipos = ordenar_(porTipo, cats.tipos.map(function (t) { return t.nombre; }));
  if (tipos.length) {
    w.subtitulo('Consultas por tipo de cita');
    w.tabla(['Tipo de cita'].concat(nombresU, ['Total']),
      tipos.map(function (t) {
        return [t.nombre].concat(nombresU.map(function (n) { return t.sedes[n] || 0; }), [t.total]);
      }),
      ['@'].concat(nombresU.map(function () { return '0'; }), ['0']),
      ['Total'].concat(porSede.map(function (u) { return u.consultas; }), [tot.consultas]));
  }

  // Cuántas consultas fueron con seguro (p. ej. Sana Sana), por sede.
  const porAseg = {};
  filas.forEach(function (r) {
    if (!r.conSeguro) return;
    const a = r.aseguradora || '(sin aseguradora)';
    if (!porAseg[a]) porAseg[a] = { nombre: a, sedes: {}, total: 0 };
    porAseg[a].sedes[r.ubicacion] = (porAseg[a].sedes[r.ubicacion] || 0) + 1;
    porAseg[a].total++;
  });
  const asegs = ordenar_(porAseg, cats.aseguradoras.map(function (a) { return a.nombre; }));
  if (asegs.length) {
    w.subtitulo('Consultas con seguro');
    w.tabla(['Aseguradora'].concat(nombresU, ['Total']),
      asegs.map(function (a) {
        return [a.nombre].concat(nombresU.map(function (n) { return a.sedes[n] || 0; }), [a.total]);
      }),
      ['@'].concat(nombresU.map(function () { return '0'; }), ['0']), null);
  }
}

function reporteAseguradora_(w, regs, opc) {
  const filas = regs.filter(function (r) { return r.conSeguro && r.aseguradora === opc.filtro; });
  const conNombres = opc.nombres !== false;
  w.subtitulo('Consultas con seguro');
  const headers = ['Fecha'].concat(conNombres ? ['Paciente(s)'] : [])
    .concat(['Tipo de cita', 'Ubicación', 'Monto aseguradora', 'Estado']);
  const formatos = [FECHA].concat(conNombres ? ['@'] : []).concat(['@', '@', MONEDA, '@']);
  const rows = filas.map(function (r) {
    return [aFecha_(r.fecha)].concat(conNombres ? [nombres_(r)] : [])
      .concat([r.tipo, r.ubicacion, r.montoAseguradora, r.estadoAseguradora]);
  });
  const suma = function (estado) {
    return filas.reduce(function (s, r) { return s + (!estado || r.estadoAseguradora === estado ? r.montoAseguradora : 0); }, 0);
  };
  const total = ['Total'].concat(conNombres ? [''] : []).concat([filas.length + ' consultas', '', suma(), '']);
  w.tabla(headers, rows, formatos, total);

  w.subtitulo('Estado de cobro');
  w.pares(ESTADOS_ASEGURADORA.map(function (e) { return [e, suma(e), MONEDA]; }));
  w.destacado('Total a cobrar a ' + opc.filtro, suma(), MONEDA);
}

function reporteGeneral_(w, regs, cats, opc) {
  const res = resumen_(regs, cats);
  const t = res.totales;
  const nutri = nombreNutricionista_();
  w.subtitulo('Resumen del mes');
  w.pares([
    ['Consultas', t.consultas, '0'],
    ['Pagado por pacientes', t.pagoPacientes, MONEDA],
    ['Monto aseguradoras', t.aseguradoras, MONEDA],
    ['Total facturado', t.facturado, MONEDA],
    ['Descuentos aplicados', t.descuentos, MONEDA],
    ['Comisiones', t.comisiones, MONEDA],
    ['Por cobrar a aseguradoras', t.porCobrar, MONEDA],
  ]);
  w.destacado('Monto para ' + nutri, t.neto, MONEDA);

  w.subtitulo('Por ubicación');
  w.tabla(['Ubicación', 'Consultas', 'Pago pacientes', 'Aseguradoras', 'Total facturado', '% sede', 'Sede', nutri],
    res.ubicaciones.map(function (u) {
      return [u.nombre, u.consultas, u.pagoPacientes, u.aseguradoras, u.facturado, u.porcentaje, u.comision, u.nutricionista];
    }),
    ['@', '0', MONEDA, MONEDA, MONEDA, '0.##%', MONEDA, MONEDA],
    ['Total', t.consultas, t.pagoPacientes, t.aseguradoras, t.facturado, '', t.comisiones, t.neto]);

  w.subtitulo('Por aseguradora');
  w.tabla(['Aseguradora', 'Consultas', 'Monto', 'Pendiente', 'Facturado', 'Pagado'],
    res.aseguradoras.map(function (a) { return [a.nombre, a.consultas, a.monto, a.Pendiente, a.Facturado, a.Pagado]; }),
    ['@', '0', MONEDA, MONEDA, MONEDA, MONEDA], null);

  w.subtitulo('Por tipo de cita');
  w.tabla(['Tipo de cita', 'Consultas', 'Total facturado'],
    res.tipos.map(function (x) { return [x.nombre, x.consultas, x.facturado]; }),
    ['@', '0', MONEDA], null);

  w.subtitulo('Pagos de pacientes por forma de pago');
  w.tabla(['Forma de pago', 'Pagos', 'Monto'],
    res.formas.map(function (x) { return [x.nombre, x.pagos, x.monto]; }),
    ['@', '0', MONEDA], null);

  // Detalle de todas las consultas del mes (con o sin nombres de pacientes).
  const conNombres = !opc || opc.nombres !== false;
  w.subtitulo('Detalle de consultas');
  const headers = ['Fecha', 'Hora'].concat(conNombres ? ['Paciente(s)'] : [])
    .concat(['Ubicación', 'Tipo de cita', 'Forma de pago', 'Pago paciente', 'Aseguradora', 'Total facturado']);
  const formatos = [FECHA, '@'].concat(conNombres ? ['@'] : []).concat(['@', '@', '@', MONEDA, MONEDA, MONEDA]);
  const rows = regs.map(function (r) {
    return [aFecha_(r.fecha), r.hora].concat(conNombres ? [nombres_(r)] : [])
      .concat([r.ubicacion, r.tipo + (r.descuento ? ' (' + r.descuento + ')' : ''),
        r.forma1 || (r.conSeguro ? r.aseguradora : ''), r.totalPaciente, r.montoAseguradora, r.totalFacturado]);
  });
  const total = ['Total', ''].concat(conNombres ? [''] : [])
    .concat([regs.length + ' consultas', '', '', t.pagoPacientes, t.aseguradoras, t.facturado]);
  w.tabla(headers, rows, formatos, total);
}

function formatoColones_(n) {
  return '₡' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Pequeño ayudante para escribir reportes con el estilo de la marca. */
function escritor_(sh) {
  let fila = 1;
  let maxCols = 2;
  const fuente = 'Montserrat';
  return {
    encabezado: function (titulo, sub) {
      sh.getRange(fila, 1).setValue('Hábitos con propósito')
        .setFontFamily('DM Serif Display').setFontSize(20).setFontColor(COLOR.gris);
      fila++;
      sh.getRange(fila, 1).setValue(titulo)
        .setFontFamily('Poppins').setFontWeight('bold').setFontSize(14).setFontColor(COLOR.oscuro);
      fila++;
      sh.getRange(fila, 1).setValue(sub).setFontFamily(fuente).setFontSize(9).setFontColor(COLOR.gris);
      fila += 2;
    },
    subtitulo: function (texto) {
      sh.getRange(fila, 1).setValue(texto)
        .setFontFamily('Poppins').setFontWeight('bold').setFontSize(11).setFontColor(COLOR.oscuro);
      fila++;
    },
    tabla: function (headers, rows, formatos, total) {
      const nc = headers.length;
      maxCols = Math.max(maxCols, nc);
      const inicio = fila;
      sh.getRange(fila, 1, 1, nc).setValues([headers])
        .setBackground(COLOR.salvia).setFontColor(COLOR.oscuro).setFontWeight('bold').setFontFamily(fuente);
      fila++;
      if (rows.length) {
        sh.getRange(fila, 1, rows.length, nc)
          .setNumberFormats(rows.map(function () { return formatos; }))
          .setValues(rows).setFontFamily(fuente);
        fila += rows.length;
      } else {
        sh.getRange(fila, 1).setValue('Sin registros en este periodo')
          .setFontStyle('italic').setFontColor(COLOR.gris).setFontFamily(fuente);
        fila++;
      }
      if (total) {
        sh.getRange(fila, 1, 1, nc).setNumberFormats([formatos.map(function (f) { return f === FECHA ? '@' : f; })])
          .setValues([total]).setFontWeight('bold').setBackground(COLOR.verdeClaro).setFontFamily(fuente);
        fila++;
      }
      sh.getRange(inicio, 1, fila - inicio, nc)
        .setHorizontalAlignment('center').setVerticalAlignment('middle')
        .setBorder(true, true, true, true, false, true, COLOR.linea, SpreadsheetApp.BorderStyle.SOLID);
      fila++;
    },
    pares: function (pares) {
      pares.forEach(function (p) {
        sh.getRange(fila, 1).setValue(p[0]).setFontFamily(fuente).setFontColor(COLOR.oscuro);
        sh.getRange(fila, 2).setNumberFormat(p[2] || '@').setValue(p[1]).setFontFamily(fuente).setHorizontalAlignment('center');
        fila++;
      });
    },
    destacado: function (etiqueta, valor, formato) {
      sh.getRange(fila, 1, 1, 2).setBackground(COLOR.amarilloSuave).setFontWeight('bold')
        .setFontFamily('Poppins').setFontColor(COLOR.oscuro);
      sh.getRange(fila, 1).setValue(etiqueta);
      sh.getRange(fila, 2).setNumberFormat(formato).setValue(valor).setHorizontalAlignment('center');
      fila += 2;
    },
    cerrar: function () {
      sh.setHiddenGridlines(true);
      sh.setColumnWidth(1, 230);
      for (let c = 2; c <= maxCols; c++) sh.setColumnWidth(c, 125);
    },
  };
}

function nombres_(r) {
  return r.paciente;
}

function moverACarpeta_(id) {
  try {
    const nombre = config_()['Carpeta de reportes'] || 'Hábitos con propósito · Reportes';
    const it = DriveApp.getFoldersByName(nombre);
    const carpeta = it.hasNext() ? it.next() : DriveApp.createFolder(nombre);
    DriveApp.getFileById(id).moveTo(carpeta);
  } catch (e) {
    console.warn('No se pudo mover el reporte a la carpeta: ' + e.message);
  }
}

function urlExport_(id, gid, formato) {
  const base = 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=' + formato + '&gid=' + gid;
  if (formato !== 'pdf') return base;
  return base + '&size=letter&portrait=true&fitw=true&gridlines=false&printtitle=false' +
    '&sheetnames=false&pagenum=UNDEFINED&top_margin=0.6&bottom_margin=0.6&left_margin=0.6&right_margin=0.6';
}

/* ───────────────────────── Menú ───────────────────────── */

function abrirApp() {
  const ui = SpreadsheetApp.getUi();
  const url = ScriptApp.getService().getUrl();
  if (!url) {
    ui.alert('La app todavía no está publicada.\n\nEn el editor de Apps Script: Implementar → Nueva implementación → Aplicación web.');
    return;
  }
  const html = HtmlService.createHtmlOutput(
    '<p style="font-family:Montserrat,Arial,sans-serif">' +
    '<a href="' + url + '" target="_blank" style="color:#304323;font-weight:bold">Abrir la bitácora →</a></p>')
    .setWidth(320).setHeight(90);
  ui.showModalDialog(html, 'Hábitos con propósito');
}

/** Menú: copia a Registros las filas de la pestaña "Importar" (por nombre de columna, sin duplicar IDs). */
function importarRegistros() {
  const ui = SpreadsheetApp.getUi();
  try {
    const r = importarDesdeHoja_('Importar');
    ui.alert('Importación', r.importados + ' registro(s) importados' +
      (r.repetidos ? ', ' + r.repetidos + ' ya existían y se omitieron' : '') +
      '.\n\nYa puede borrar la pestaña "Importar".', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Importación', e.message, ui.ButtonSet.OK);
  }
}

function importarDesdeHoja_(nombre) {
  const src = ss_().getSheetByName(nombre);
  if (!src || src.getLastRow() < 2) throw new Error('No hay una pestaña "' + nombre + '" con datos.');
  const v = src.getRange(1, 1, src.getLastRow(), src.getLastColumn()).getValues();
  const de = indiceColumnas_(v[0]);
  if (de.fecha < 0 || de.paciente < 0) throw new Error('La pestaña "' + nombre + '" debe tener las columnas Fecha y Paciente.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = hoja_(HOJAS.registros);
    const nCols = sh.getLastColumn();
    const idx = indiceColumnas_(sh.getRange(1, 1, 1, nCols).getValues()[0]);
    const existentes = {};
    leerRegistros_().forEach(function (x) { existentes[x.reg.id] = true; });

    const filas = [];
    let repetidos = 0;
    v.slice(1).forEach(function (fila) {
      if (!fila.some(function (x) { return x !== '' && x != null; })) return;
      const id = de.id >= 0 ? String(fila[de.id]).trim() : '';
      if (id && existentes[id]) { repetidos++; return; }
      const out = [];
      for (let i = 0; i < nCols; i++) out.push('');
      COLUMNAS.forEach(function (c) {
        if (idx[c.key] >= 0 && de[c.key] >= 0) out[idx[c.key]] = fila[de[c.key]];
      });
      if (idx.id >= 0) out[idx.id] = id || Utilities.getUuid().slice(0, 8);
      out[idx.fecha] = aFecha_(fechaStr_(fila[de.fecha])) || fila[de.fecha];
      if (idx.hora >= 0) out[idx.hora] = de.hora >= 0 ? horaStr_(fila[de.hora]) : '';
      existentes[out[idx.id]] = true;
      filas.push(out);
    });
    if (filas.length) {
      const inicio = sh.getLastRow() + 1;
      const formatos = formatosFila_(sh, inicio, nCols, idx);
      sh.getRange(inicio, 1, filas.length, nCols)
        .setNumberFormats(filas.map(function () { return formatos; }))
        .setValues(filas);
    }
    return { importados: filas.length, repetidos: repetidos };
  } finally {
    lock.releaseLock();
  }
}

function limpiarRegistros() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.alert('Borrar registros',
    'Se van a borrar TODAS las filas de la hoja Registros (los catálogos y tarifas se mantienen). ¿Continuar?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const sh = hoja_(HOJAS.registros);
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
}

/* ───────────────────────── Utilidades ───────────────────────── */

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function hoja_(nombre) {
  const sh = ss_().getSheetByName(nombre);
  if (!sh) throw new Error('No existe la hoja "' + nombre + '". Corra Hábitos → Configurar / reparar hojas.');
  return sh;
}

function esFecha_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

function aFecha_(v) {
  if (esFecha_(v)) return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
}

function fechaStr_(v) {
  if (esFecha_(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return m[3] + '-' + pad2_(m[2]) + '-' + pad2_(m[1]);
  return '';
}

function horaStr_(v) {
  if (esFecha_(v)) return Utilities.formatDate(v, TZ, 'HH:mm');
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '').trim());
  return m ? pad2_(m[1]) + ':' + m[2] : '';
}

function fechaHoraStr_(v) {
  return esFecha_(v) ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v || '');
}

function validarMes_(mes) {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) throw new Error('Mes inválido.');
}

function etiquetaMes_(mes) {
  return MESES[+mes.slice(5, 7) - 1] + ' ' + mes.slice(0, 4);
}

function pad2_(n) {
  return ('0' + String(n).trim()).slice(-2);
}

/** Monto de entrada: entero ≥ 0, vacío = 0, inválido = NaN. */
function monto_(v) {
  if (v === '' || v == null) return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[₡\s,]/g, ''));
  if (!isFinite(n) || n < 0) return NaN;
  return Math.round(n);
}

/** Número leído de una celda (tolerante). */
function num_(v) {
  if (typeof v === 'number') return v;
  let t = String(v == null ? '' : v).replace(/[₡\s]/g, '');
  // Miles con punto o coma escritos como texto: "35.000", "35,000", "1.250.000".
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  else t = t.replace(/,/g, '.');
  const n = Number(t);
  return isFinite(n) ? n : 0;
}

/** Porcentaje: acepta 0.2, 20 o "20%". */
function pct_(v) {
  if (v === '' || v == null) return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[%\s]/g, '').replace(',', '.'));
  if (!isFinite(n)) return 0;
  return typeof v === 'string' && v.indexOf('%') >= 0 ? n / 100 : (n > 1 ? n / 100 : n);
}

function esSi_(v) {
  if (v === true) return true;
  return ['si', 's', 'true', 'x', 'yes'].indexOf(normTxt_(v)) >= 0;
}

function esNo_(v) {
  if (v === false) return true;
  return ['no', 'n', 'false'].indexOf(normTxt_(v)) >= 0;
}

function normTxt_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/* ───────────────────────── Seguimiento de pacientes ───────────────────────── */

const ESTADOS_SEGUIMIENTO = ['Contactado', 'No dar seguimiento'];
const DIAS_CONTACTADO = 30;      // "Contactado" silencia el aviso por este tiempo (o hasta su próxima consulta)
const DIAS_PRONTO = 14;          // "Pronto": le faltan estos días o menos para cumplir el plazo sin agendar
const DIAS_PROXIMAS_CITAS = 90;  // Cuántos días hacia adelante se buscan citas agendadas en el calendario

function crearSeguimiento_(ss) {
  return crearCatalogo_(ss, HOJAS.seguimiento, ['Paciente', 'Estado', 'Nota', 'Fecha', 'Último aviso'], [],
    [220, 150, 280, 100, 110], function (sh) {
      sh.getRange(1, 1).setNote('Lo llena la app (pestaña Pacientes). Estado: "Contactado" o "No dar seguimiento". ' +
        'Borre la fila para que el paciente vuelva al seguimiento normal.');
      sh.getRange(2, 4, sh.getMaxRows() - 1, 2).setNumberFormat(FECHA);
      sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(ESTADOS_SEGUIMIENTO, true).setAllowInvalid(true).build());
    });
}

function hojaSeguimiento_() {
  const ss = ss_();
  return ss.getSheetByName(HOJAS.seguimiento) || crearSeguimiento_(ss);
}

/** Paciente (normalizado) → { fila, estado, nota, fecha, aviso } de la hoja Seguimiento pacientes. */
function leerSeguimiento_() {
  const sh = ss_().getSheetByName(HOJAS.seguimiento);
  const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  v.forEach(function (r, i) {
    const k = normTxt_(r[0]);
    if (!k) return;
    out[k] = { fila: i + 2, nombre: String(r[0]).trim(), estado: String(r[1] || '').trim(), nota: String(r[2] || '').trim(),
      fecha: fechaStr_(r[3]), aviso: fechaStr_(r[4]) };
  });
  return out;
}

function mesesSinAgendar_(cfg) {
  const n = parseFloat(String(cfg['Meses sin agendar para avisar'] || '').replace(',', '.'));
  return isFinite(n) && n > 0 ? n : 2;
}

/** yyyy-MM-dd + n meses (acepta medios meses: 1.5 = 1 mes y 15 días). */
function sumarMeses_(fechaStr, n) {
  const d = aFecha_(fechaStr);
  const enteros = Math.floor(n);
  const dias = Math.round((n - enteros) * 30);
  return Utilities.formatDate(new Date(d.getFullYear(), d.getMonth() + enteros, d.getDate() + dias), TZ, 'yyyy-MM-dd');
}

function diasEntre_(a, b) {
  return Math.round((aFecha_(b).getTime() - aFecha_(a).getTime()) / 86400000);
}

/**
 * Análisis de pacientes: cuándo fue su última consulta, si ya tienen cita agendada en el calendario,
 * cuántas veces reprogramaron o no se presentaron, y quiénes llevan más de N meses sin agendar
 * (Config → "Meses sin agendar para avisar", 2 por defecto).
 */
function getSeguimiento() {
  const cfg = config_();
  const cats = catalogos_();
  const meses = mesesSinAgendar_(cfg);
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const avisos = [];
  const seg = leerSeguimiento_();

  // 1) Consultas de la bitácora, agrupadas por paciente
  const mapa = {};
  const lista = [];
  const nuevo = function (nombre) {
    const p = { nombre: nombre, consultas: 0, primera: '', ultima: '', ultimaSede: '', ultimoTipo: '', proxima: '',
      proximaHora: '', proximaSede: '', reprogramadas: 0, noSePresento: 0, canceladas: 0, ultimaReprogramacion: '',
      ultimoCambio: null, sedes: {} };
    mapa[normTxt_(nombre)] = p;
    lista.push(p);
    return p;
  };
  leerRegistros_().map(function (x) { return x.reg; })
    .filter(function (r) { return r.paciente && r.fecha; })
    .sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; })
    .forEach(function (r) {
      const p = mapa[normTxt_(r.paciente)] || nuevo(r.paciente);
      if (r.fecha > hoy) {
        // Registro con fecha futura: cuenta como cita agendada
        if (!p.proxima || r.fecha < p.proxima) { p.proxima = r.fecha; p.proximaHora = r.hora; p.proximaSede = r.ubicacion; }
        return;
      }
      p.consultas++;
      if (!p.primera) p.primera = r.fecha;
      p.ultima = r.fecha;
      p.ultimaSede = r.ubicacion;
      p.ultimoTipo = r.tipo;
      p.sedes[r.ubicacion] = (p.sedes[r.ubicacion] || 0) + 1;
    });

  /** El paciente de un evento: coincidencia exacta, o la única que coincide por nombre. */
  const buscar = function (nombre) {
    const k = normTxt_(nombre);
    if (!k) return null;
    if (mapa[k]) return mapa[k];
    const parecidos = lista.filter(function (p) { return mismoNombre_(p.nombre, nombre); });
    return parecidos.length === 1 ? parecidos[0] : null;
  };

  // 2) Reprogramaciones y ausencias (citas marcadas en "No registradas")
  leerTabla_(HOJAS.descartados).forEach(function (r) {
    const motivo = normTxt_(r['Motivo']);
    const reprogramo = motivo === 'cancelada o reprogramada';
    const falto = motivo === 'no se presento';
    if (!reprogramo && !falto) return;
    const nombre = sugerirDesdeEvento_(r['Título'], '', cats).paciente;
    if (!nombre) return;
    const p = buscar(nombre) || nuevo(nombre);
    if (reprogramo) p.reprogramadas++;
    else p.noSePresento++;
    const f = fechaStr_(r['Fecha']);
    if (f && f > p.ultimaReprogramacion) p.ultimaReprogramacion = f;
  });

  // 2b) Citas movidas o borradas en el calendario (las detecta la revisión de cada noche)
  leerTabla_(HOJAS.cambios).forEach(function (r) {
    const nombre = String(r['Paciente'] || '').trim();
    const cambio = normTxt_(r['Cambio']);
    if (!nombre || (cambio !== 'reprogramada' && cambio !== 'cancelada')) return;
    const p = buscar(nombre) || nuevo(nombre);
    if (cambio === 'reprogramada') p.reprogramadas++;
    else p.canceladas++;
    const de = fechaStr_(r['Fecha original']);
    if (de && de > p.ultimaReprogramacion) p.ultimaReprogramacion = de;
    const detectado = fechaStr_(r['Detectado']);
    if (!p.ultimoCambio || detectado >= p.ultimoCambio.detectado) {
      p.ultimoCambio = { cambio: cambio === 'reprogramada' ? 'Reprogramada' : 'Cancelada', detectado: detectado,
        de: de, a: fechaStr_(r['Fecha nueva']) };
    }
  });

  // 3) Próximas citas agendadas en el calendario
  const descartados = eventosDescartados_();
  const ahora = new Date();
  const hasta = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + DIAS_PROXIMAS_CITAS + 1);
  let futuras = [];
  try {
    futuras = eventosEntre_(ahora, hasta, cfg, cats, avisos);
  } catch (e) {
    avisos.push('No se pudieron leer los calendarios: ' + e.message);
  }
  futuras.forEach(function (e) {
    if (!e.paciente || descartados[e.id]) return;
    const p = buscar(e.paciente);
    if (!p || (p.proxima && p.proxima <= e.fecha)) return;
    p.proxima = e.fecha;
    p.proximaHora = e.hora;
    p.proximaSede = e.ubicacion || '';
  });

  // 4) Estado de cada paciente
  const pacientes = lista.map(function (p) {
    const s = seg[normTxt_(p.nombre)] || {};
    const limite = p.ultima ? sumarMeses_(p.ultima, meses) : '';
    let estado;
    if (s.estado === 'No dar seguimiento') estado = 'archivado';
    else if (p.proxima) estado = 'agendado';
    else if (!p.ultima) estado = 'sin-consulta';
    else if (hoy >= limite) {
      const contactoVigente = s.estado === 'Contactado' && s.fecha && s.fecha >= p.ultima && diasEntre_(s.fecha, hoy) < DIAS_CONTACTADO;
      estado = contactoVigente ? 'contactado' : 'sin-volver';
    } else if (diasEntre_(hoy, limite) <= DIAS_PRONTO) estado = 'pronto';
    else estado = 'al-dia';
    const sedeHabitual = Object.keys(p.sedes).sort(function (a, b) { return p.sedes[b] - p.sedes[a]; })[0] || p.ultimaSede;
    return {
      nombre: p.nombre,
      estado: estado,
      consultas: p.consultas,
      primera: p.primera,
      ultima: p.ultima,
      diasSin: p.ultima ? diasEntre_(p.ultima, hoy) : null,
      limite: limite,
      sede: sedeHabitual || '',
      ultimoTipo: p.ultimoTipo,
      proxima: p.proxima,
      proximaHora: p.proximaHora,
      proximaSede: p.proximaSede,
      reprogramadas: p.reprogramadas,
      noSePresento: p.noSePresento,
      canceladas: p.canceladas,
      ultimaReprogramacion: p.ultimaReprogramacion,
      ultimoCambio: p.ultimoCambio,
      seguimiento: s.estado || '',
      seguimientoFecha: s.fecha || '',
      nota: s.nota || '',
      avisado: s.aviso || '',
    };
  });

  const cuenta = {};
  pacientes.forEach(function (p) { cuenta[p.estado] = (cuenta[p.estado] || 0) + 1; });
  cuenta.reprogramaron = pacientes.filter(function (p) { return p.reprogramadas + p.noSePresento + p.canceladas > 0; }).length;

  return {
    hoy: hoy,
    meses: meses,
    diasProximas: DIAS_PROXIMAS_CITAS,
    pacientes: pacientes,
    cuenta: cuenta,
    avisos: estadoAvisos_(cfg),
    error: avisos.join(' '),
  };
}

/** Marca un paciente como "Contactado", "No dar seguimiento" o lo devuelve al seguimiento normal (estado vacío). */
function marcarSeguimiento(nombre, estado, nota) {
  nombre = String(nombre || '').trim();
  estado = String(estado || '').trim();
  if (!nombre) throw new Error('Falta el nombre del paciente.');
  if (estado && ESTADOS_SEGUIMIENTO.indexOf(estado) < 0) throw new Error('Estado no válido: ' + estado);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = hojaSeguimiento_();
    const actual = leerSeguimiento_()[normTxt_(nombre)];
    const hoy = aFecha_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'));
    const aviso = actual && actual.aviso ? aFecha_(actual.aviso) : '';
    const fila = [nombre, estado, nota == null ? (actual ? actual.nota : '') : String(nota).trim(), estado ? hoy : '', aviso];
    const n = actual ? actual.fila : sh.getLastRow() + 1;
    sh.getRange(n, 1, 1, 5).setValues([fila]);
  } finally {
    lock.releaseLock();
  }
  return getSeguimiento();
}

/* ── Avisos por correo ── */

const FUNCION_AVISO = 'avisarPacientesSinVolver';

function correoAvisos_(cfg) {
  const c = String(cfg['Correo para avisos'] || '').trim();
  if (c) return c;
  try { return Session.getEffectiveUser().getEmail(); } catch (e) { return ''; }
}

function estadoAvisos_(cfg) {
  let activo = false;
  try {
    activo = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === FUNCION_AVISO; });
  } catch (e) { /* sin permiso para ver activadores */ }
  return { activo: activo, correo: correoAvisos_(cfg), agenda: revisionAgendaActiva_() };
}

/** Crea el aviso diario (7 a. m.) por correo. */
function activarAvisos() {
  desactivarAvisos_();
  ScriptApp.newTrigger(FUNCION_AVISO).timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  activarRevisionAgenda_();
  const r = estadoAvisos_(config_());
  if (!r.correo) throw new Error('No se encontró un correo para los avisos. Escríbalo en Config → "Correo para avisos".');
  return r;
}

function desactivarAvisos() {
  desactivarAvisos_();
  return estadoAvisos_(config_());
}

function desactivarAvisos_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === FUNCION_AVISO) ScriptApp.deleteTrigger(t);
  });
}

/** Desde el menú de la hoja. */
function activarAvisosMenu() {
  const r = activarAvisos();
  SpreadsheetApp.getUi().alert('Avisos activados', 'Cada día a las 7 a. m. se revisan los pacientes y se envía un correo a ' +
    r.correo + ' si alguno cumplió ' + mesesSinAgendar_(config_()) + ' meses sin agendar.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function desactivarAvisosMenu() {
  desactivarAvisos();
  SpreadsheetApp.getUi().alert('Avisos por correo desactivados.');
}

/**
 * Revisa los pacientes y manda un correo con los que cumplieron el plazo sin agendar.
 * Cada paciente se avisa una sola vez por ausencia (se anota en "Último aviso").
 * todos = true: manda la lista completa de "sin volver", aunque ya se hubieran avisado.
 */
function avisarPacientesSinVolver(todos) {
  todos = todos === true;
  const cfg = config_();
  const correo = correoAvisos_(cfg);
  if (!correo) throw new Error('Falta el correo para los avisos (Config → "Correo para avisos").');
  const r = getSeguimiento();
  const sinVolver = r.pacientes.filter(function (p) { return p.estado === 'sin-volver'; });
  const nuevos = sinVolver.filter(function (p) { return todos || !p.avisado || p.avisado < p.limite; });
  if (!nuevos.length) return { enviados: 0, correo: correo, sinVolver: sinVolver.length };

  nuevos.sort(function (a, b) { return a.ultima < b.ultima ? -1 : 1; });
  const fecha = function (s) { return s ? Utilities.formatDate(aFecha_(s), TZ, 'dd/MM/yyyy') : ''; };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  const filas = nuevos.map(function (p) {
    const extra = [];
    if (p.reprogramadas) extra.push('reprogramó ' + p.reprogramadas);
    if (p.canceladas) extra.push('canceló ' + p.canceladas);
    if (p.noSePresento) extra.push('no se presentó ' + p.noSePresento);
    return '<tr>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD"><b>' + esc(p.nombre) + '</b></td>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD;text-align:center">' + fecha(p.ultima) + '</td>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD;text-align:center">' + Math.floor(p.diasSin / 30) + ' meses</td>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD">' + esc(p.sede) + ' · ' + esc(p.ultimoTipo) + '</td>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD;text-align:center">' + p.consultas + '</td>' +
      '<td style="padding:6px 10px;border-bottom:1px solid #E6DECD;color:#939A85">' + esc(extra.join(' · ')) + '</td></tr>';
  }).join('');
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { /* sin URL */ }
  const n = nuevos.length;
  const asunto = 'Hábitos · ' + n + (n === 1 ? ' paciente' : ' pacientes') + ' con más de ' + r.meses + ' meses sin agendar';
  const html = '<div style="font-family:Arial,sans-serif;color:#304323">' +
    '<h2 style="margin:0 0 6px">Pacientes para contactar</h2>' +
    '<p style="margin:0 0 14px;color:#939A85">Llevan más de ' + r.meses + ' meses desde su última consulta y no tienen cita en el calendario.</p>' +
    '<table style="border-collapse:collapse;font-size:14px"><tr style="background:#A8B77A">' +
    ['Paciente', 'Última consulta', 'Sin venir', 'Sede · tipo', 'Consultas', 'Notas'].map(function (h) {
      return '<th style="padding:6px 10px;text-align:left">' + h + '</th>';
    }).join('') + '</tr>' + filas + '</table>' +
    (url ? '<p style="margin-top:16px"><a href="' + url + '" style="background:#304323;color:#F7F2E8;padding:8px 14px;border-radius:16px;text-decoration:none">Abrir la app → Pacientes</a></p>' : '') +
    '<p style="color:#939A85;font-size:12px;margin-top:16px">En la app puede marcarlos como "Contactado" o "No dar seguimiento".</p></div>';
  MailApp.sendEmail({ to: correo, subject: asunto, htmlBody: html, name: 'Hábitos con propósito' });

  // Anotar el aviso
  const sh = hojaSeguimiento_();
  const seg = leerSeguimiento_();
  const hoy = aFecha_(r.hoy);
  nuevos.forEach(function (p) {
    const s = seg[normTxt_(p.nombre)];
    if (s) sh.getRange(s.fila, 5).setValue(hoy);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues([[p.nombre, '', '', '', hoy]]);
  });
  return { enviados: n, correo: correo, sinVolver: sinVolver.length };
}

/** Botón "Enviar aviso ahora" de la app: manda la lista completa de pacientes sin volver. */
function enviarAvisoAhora() {
  const r = avisarPacientesSinVolver(true);
  r.seguimiento = getSeguimiento();
  return r;
}


/* ── Cambios de agenda: reprogramaciones y cancelaciones detectadas en el calendario ── */

const DIAS_FOTO_AGENDA = 365;   // Cuántos días hacia adelante entran en la foto de la agenda
const DIAS_ATRAS_FOTO = 30;     // También se miran 30 días atrás, por si una cita se adelantó
const FUNCION_AGENDA = 'revisarAgenda';
const PROP_FOTO = 'agendaFotoTomada';

function crearAgendaFoto_(ss) {
  const nueva = !ss.getSheetByName(HOJAS.agenda);
  const sh = crearCatalogo_(ss, HOJAS.agenda, ['Evento', 'Inicio', 'Título', 'Sede', 'Paciente'], [],
    [260, 140, 260, 120, 200], function (sh) {
      sh.getRange(1, 1).setNote('Foto de las citas que vienen en el calendario. La app la compara cada noche con el calendario ' +
        'para detectar citas movidas o borradas. No hace falta tocarla.');
      sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setNumberFormat(FECHA_HORA);
    });
  if (nueva) sh.hideSheet();
  return sh;
}

function crearCambiosAgenda_(ss) {
  return crearCatalogo_(ss, HOJAS.cambios,
    ['Detectado', 'Paciente', 'Cambio', 'Fecha original', 'Hora original', 'Fecha nueva', 'Hora nueva', 'Sede', 'Título', 'Evento'], [],
    [100, 200, 120, 110, 90, 110, 90, 110, 260, 200], function (sh) {
      sh.getRange(1, 1).setNote('Lo llena la app cada noche comparando el calendario con el día anterior: una cita movida a otro día es ' +
        '"Reprogramada" y una borrada antes de su fecha es "Cancelada". Borre una fila si no corresponde.');
      [1, 4, 6].forEach(function (c) { sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat(FECHA); });
      [5, 7].forEach(function (c) { sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat('@'); });
    });
}

/** Citas del calendario (las que parecen consultas) por ID de evento. Los eventos que se repiten no entran. */
function fotoAgenda_(cfg, cats, avisos) {
  const ahora = new Date();
  const ini = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - DIAS_ATRAS_FOTO);
  const fin = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + DIAS_FOTO_AGENDA + 1);
  const regs = leerRegistros_().map(function (x) { return x.reg; });
  const noCita = criterioCita_(cfg, regs, eventosDescartados_());
  const porId = {};
  const repetidos = {};
  eventosEntre_(ini, fin, cfg, cats, avisos).forEach(function (e) {
    if (!e.paciente || noCita(e)) return;
    const id = e.id.slice(0, e.id.lastIndexOf('|'));
    if (porId[id]) { repetidos[id] = true; return; }
    porId[id] = { id: id, inicio: new Date(e.inicioMs), fecha: e.fecha, hora: e.hora, titulo: e.titulo,
      sede: e.ubicacion || '', paciente: e.paciente };
  });
  Object.keys(repetidos).forEach(function (id) { delete porId[id]; });
  return porId;
}

/** La foto guardada (null si todavía no se ha tomado ninguna). */
function leerFotoAgenda_(sh) {
  if (!PropertiesService.getScriptProperties().getProperty(PROP_FOTO)) return null;
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (r) {
    const id = String(r[0] || '').trim();
    if (!id || !esFecha_(r[1])) return;
    out[id] = { id: id, inicio: r[1], fecha: Utilities.formatDate(r[1], TZ, 'yyyy-MM-dd'), hora: Utilities.formatDate(r[1], TZ, 'HH:mm'),
      titulo: String(r[2] || ''), sede: String(r[3] || ''), paciente: String(r[4] || '') };
  });
  return out;
}

/**
 * Compara el calendario con la foto del día anterior y anota en "Cambios de agenda":
 *  - Reprogramada: la cita se movió a otro día (o se borró y se creó otra para el mismo paciente en otro día).
 *  - Cancelada: la cita se borró antes de su fecha y no hay otra nueva para ese paciente.
 * Después guarda la foto nueva. Lo corre el activador de cada noche.
 */
function revisarAgenda() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return revisarAgenda_();
  } finally {
    lock.releaseLock();
  }
}

function revisarAgenda_() {
  const ss = ss_();
  const cfg = config_();
  const cats = catalogos_();
  const avisos = [];
  const nueva = fotoAgenda_(cfg, cats, avisos);
  // Si un calendario no se pudo leer, sus citas parecerían borradas: mejor no comparar hoy.
  if (avisos.length) return { ok: false, error: avisos.join(' '), cambios: [], citas: 0 };

  const sh = ss.getSheetByName(HOJAS.agenda) || crearAgendaFoto_(ss);
  const vieja = leerFotoAgenda_(sh);
  const ahora = new Date();
  const cambios = [];
  let aviso = '';
  if (vieja) {
    const nuevasIds = Object.keys(nueva).filter(function (id) { return !vieja[id]; })
      .sort(function (a, b) { return nueva[a].inicio - nueva[b].inicio; });
    const usados = {};
    const pendientes = Object.keys(vieja).map(function (id) { return vieja[id]; })
      .filter(function (v) { return v.inicio >= ahora; })
      .sort(function (a, b) { return a.inicio - b.inicio; });
    let borradas = [];
    pendientes.forEach(function (v) {
      const n = nueva[v.id];
      if (!n) borradas.push(v);
      else if (n.fecha !== v.fecha) cambios.push({ cambio: 'Reprogramada', de: v, a: n });
    });
    // Si de un día para otro desaparece la mayoría de las citas, seguramente cambió la configuración
    // de calendarios (no que todos cancelaran): no se anota nada y se toma la foto nueva.
    if (borradas.length >= 5 && borradas.length > pendientes.length / 2) {
      aviso = 'Desaparecieron ' + borradas.length + ' citas de golpe; parece un cambio de calendarios, no se anotaron como canceladas.';
      borradas = [];
    }
    borradas.forEach(function (v) {
      const otra = nuevasIds.filter(function (id) { return !usados[id] && mismoNombre_(nueva[id].paciente, v.paciente); })[0];
      if (otra) {
        usados[otra] = true;
        if (nueva[otra].fecha !== v.fecha) cambios.push({ cambio: 'Reprogramada', de: v, a: nueva[otra] });
      } else {
        cambios.push({ cambio: 'Cancelada', de: v, a: null });
      }
    });
  }

  // Foto nueva
  const filas = Object.keys(nueva).map(function (id) {
    const n = nueva[id];
    return [n.id, n.inicio, n.titulo, n.sede, n.paciente];
  });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 5).clearContent();
  if (filas.length) sh.getRange(2, 1, filas.length, 5).setValues(filas);
  PropertiesService.getScriptProperties().setProperty(PROP_FOTO, String(ahora.getTime()));

  // Anotar los cambios
  if (cambios.length) {
    const shc = ss.getSheetByName(HOJAS.cambios) || crearCambiosAgenda_(ss);
    const hoy = aFecha_(Utilities.formatDate(ahora, TZ, 'yyyy-MM-dd'));
    const filasC = cambios.map(function (c) {
      return [hoy, c.de.paciente, c.cambio, aFecha_(c.de.fecha), c.de.hora, c.a ? aFecha_(c.a.fecha) : '', c.a ? c.a.hora : '',
        c.de.sede || (c.a && c.a.sede) || '', c.de.titulo, c.de.id];
    });
    shc.getRange(shc.getLastRow() + 1, 1, filasC.length, 10).setValues(filasC);
  }
  return {
    ok: true,
    primera: !vieja,
    citas: filas.length,
    aviso: aviso,
    cambios: cambios.map(function (c) {
      return { paciente: c.de.paciente, cambio: c.cambio, de: c.de.fecha + ' ' + c.de.hora, a: c.a ? c.a.fecha + ' ' + c.a.hora : '' };
    }),
  };
}

function revisionAgendaActiva_() {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === FUNCION_AGENDA; });
  } catch (e) {
    return false;
  }
}

/** Activador de cada noche (≈ 1:40 a. m.) que revisa la agenda. No se duplica. */
function activarRevisionAgenda_() {
  if (revisionAgendaActiva_()) return true;
  ScriptApp.newTrigger(FUNCION_AGENDA).timeBased().everyDays(1).atHour(1).nearMinute(40).inTimezone(TZ).create();
  return true;
}

/** Desde el menú de la hoja: revisa ya y deja activa la revisión de cada noche. */
function revisarAgendaMenu() {
  activarRevisionAgenda_();
  const r = revisarAgenda();
  const ui = SpreadsheetApp.getUi();
  if (!r.ok) { ui.alert('No se pudo revisar la agenda', r.error, ui.ButtonSet.OK); return; }
  const txt = r.primera
    ? 'Se guardó la foto de ' + r.citas + ' citas. Desde mañana se anotan las que se muevan o se borren (pestaña "' + HOJAS.cambios + '").'
    : (r.cambios.length
      ? r.cambios.map(function (c) { return c.paciente + ': ' + c.cambio.toLowerCase() + ' (' + c.de + (c.a ? ' → ' + c.a : '') + ')'; }).join('\n')
      : 'Sin cambios desde la última revisión.') + (r.aviso ? '\n\n' + r.aviso : '');
  ui.alert('Agenda revisada', txt + '\n\nLa revisión corre sola cada noche.', ui.ButtonSet.OK);
}

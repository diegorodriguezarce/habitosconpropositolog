# Hábitos con propósito · Bitácora de consultas

App web (Google Apps Script + Google Sheets) para que Moni registre cada consulta desde el celular o la PC. Todo queda en **una sola tabla** y desde la PC se generan los reportes del mes por sede y por aseguradora.

- **Registrar**: formulario con autollenado. La tarifa sale de *ubicación × tipo de cita* (por persona en pareja), las citas del día salen de Google Calendar o iCal y el app sugiere *Primera vez / Control* según si el paciente ya vino. Los tipos que no se ofrecen en una ubicación (Mediciones en Curridabat) aparecen desactivados.
- **Descuentos**: VOLK, 10 % en Domicilio y no aplica a Mediciones; Convenio Bicell, 15 % en Escazú. Se configuran en la hoja *Descuentos*. La opción **Otro** sirve para un descuento puntual con un monto digitado a mano, por ejemplo "1era cita".
- **Seguro**: solo aparece en las ubicaciones donde se acepta (Sana Sana: solo en Escazú, no en citas de pareja ni Mediciones; ₡8 500 la aseguradora + ₡16 000 el paciente). Al marcar "Sí" aparecen la aseguradora, el total de la consulta con seguro, lo que paga la aseguradora (con monto fijo editable) y lo que paga el paciente, que se calcula solo. El estado del cobro es *Pendiente → Facturado → Pagado*.
- **Pareja**: cada persona se registra por separado, con la tarifa por persona y un solo pago.
- **No registradas**: pestaña con las citas pendientes de registrar en la bitácora: las citas del calendario de los últimos 30 días que todavía no están en la bitácora (el número aparece en la pestaña). Tocar a la persona abre el formulario lleno; con las casillas se marcan una o varias como *No se presentó*, *Cancelada o reprogramada* o *No es consulta*. Las consultas importadas del Excel se reconocen por fecha y nombre. Solo salen eventos que parecen citas: con el tipo en el título, con el nombre de un paciente de la bitácora o con nombre y apellido; las reuniones y eventos personales (palabras en Config → *Eventos que no son citas*, eventos con invitados sin tipo de cita y títulos ya marcados como *No es consulta*) quedan ocultos en un enlace aparte. Los días se cambian en Config → *Días hacia atrás para pendientes*; las marcadas quedan en la hoja *Eventos descartados* (borrar la fila la devuelve a la lista).
- **Citas del día**: con ‹ ›, el calendario o **Hoy** se cambia de día; cada cita tiene **✕ Cancelada / no vino** para marcarla sin registrarla.
- **Virtual**: ubicación con su propio calendario (Ubicaciones → Calendario), sin tarifa (el monto se digita) y sin comisión.
- **Recientes**: los últimos 10 registros, editables o eliminables.
- **Pacientes** (seguimiento): quién lleva más de 2 meses sin agendar (Config → "Meses sin agendar para avisar"), quién está por cumplirlos, quién reprogramó o no se presentó (según lo marcado en *No registradas*) y quién ya tiene cita en el calendario (próximos 90 días). Se marca "Contactado" (silencia 30 días o hasta su próxima consulta) o "No dar seguimiento"; queda en la hoja *Seguimiento pacientes*. **Avisos por correo** diarios a las 7 a. m. (una vez por paciente y ausencia) al correo de Config → "Correo para avisos" o al de la cuenta.
- **Cambios de agenda**: al abrir Pacientes (o con el aviso de las 7 a. m., como mucho cada 6 horas) se compara el calendario con la foto anterior (pestaña oculta *Agenda (foto)*); las citas movidas a otro día quedan como "Reprogramada" y las borradas antes de su fecha como "Cancelada" en la pestaña *Cambios de agenda*, y se suman en Pacientes. Los eventos que se repiten no cuentan; si desaparece la mayoría de golpe (cambio de calendarios) no se anota nada.
- **Reportes**: totales del mes por ubicación con la parte de la sede y la de Moni (Escazú 40/60 con Andrea R., Curridabat 40/60 con Raquel D., Domicilio 20/80 con Andrea R.), por aseguradora, por tipo de cita y por forma de pago. Se exportan a una hoja nueva en Drive (general, por persona —resumen por sede, conteo por tipo de cita y con seguro—, por sede o cobro a aseguradora) y se descargan en PDF o Excel.

Solo la usa la administradora: la app corre con su cuenta y nadie más tiene acceso.

Cómo cargar una actualización en la app de Moni: ver [ACTUALIZAR.md](ACTUALIZAR.md). Próximas mejoras: ver [TODO.md](TODO.md).

---

## Estructura

```
src/
  Code.gs          lógica del servidor (hojas, calendario, iCal, reportes)
  index.html       estructura de la app
  styles.html      estilo de la marca (colores y fuentes en variables CSS al inicio)
  app.html         lógica del formulario en el navegador
  appsscript.json  zona horaria, permisos y configuración de la web app
dev/
  gas-mock.js      simulación de los servicios de Google para probar sin publicar
  preview.js       arma dev/preview.html: la app completa con datos de ejemplo
test/
  test.js          pruebas automáticas del servidor
```

## Hojas que crea la app

| Hoja | Para qué |
|---|---|
| **Registros** | La tabla única: una fila por atención. Se puede ordenar, filtrar o usar en tablas dinámicas y Looker Studio. Las columnas se buscan por nombre, así que se pueden agregar columnas propias. |
| **Tarifas** | Matriz *tipo de cita × ubicación*. En pareja es el monto **por persona**. Celdas amarillas = sin tarifa (en la app se digita el monto). `No aplica` = ese tipo no se ofrece en esa ubicación. |
| **Ubicaciones** | Encargado (a quién se le paga), **% que se le paga** y base de cálculo (*Total facturado* = paciente + aseguradora). El resto es de la nutricionista. Si una persona aparece en varias ubicaciones, los reportes suman lo que se le paga en total. |
| **Aseguradoras** | Monto que paga la aseguradora, monto que paga el paciente, ubicaciones donde se acepta y tipos de cita excluidos (ambos montos se pueden editar en cada registro). |
| **Descuentos** | Nombre, %, ubicaciones donde aplica y tipos de cita excluidos. |
| **Tipos de cita** | Lista de tipos; *Es pareja = Sí* activa el segundo nombre. |
| **Formas de pago** | SINPE y Tarjeta. |
| **Config** | Nombre de la nutricionista, calendarios de Google, enlaces iCal, filtro de eventos y carpeta de reportes. |

Para agregar una ubicación, aseguradora o tipo nuevo basta con escribirlo en su hoja y correr **Hábitos → Sincronizar tarifas con catálogos**, que agrega la fila o columna en Tarifas. Para desactivar algo sin borrarlo, ponga *No* en la columna *Activo/Activa*.

---

## Instalación (la primera vez, en cualquier cuenta de Google)

1. Cree una **Google Sheet nueva** (por ejemplo "Bitácora Hábitos con propósito").
2. Abra **Extensiones → Apps Script**.
3. En el editor:
   - Reemplace el contenido de `Código.gs` con el de `src/Code.gs`.
   - Cree tres archivos HTML (**+ → HTML**) llamados exactamente `index`, `styles` y `app`, y pegue en cada uno el contenido de `src/index.html`, `src/styles.html` y `src/app.html`.
   - En **Configuración del proyecto** (ícono ⚙️) active *"Mostrar el archivo de manifiesto appsscript.json"* y reemplace su contenido con `src/appsscript.json`.
4. Arriba, elija la función **`setup`** (debe ser la primera de la lista; si aparece `doGet`, cámbiela) y presione **Ejecutar**. También se puede correr desde la hoja con **Hábitos → Configurar / reparar hojas**. Google pide permisos: acéptelos. Si sale *"Google no verificó esta app"*, entre a *Configuración avanzada → Ir a … (no seguro)*; es normal porque la app es suya. `setup` crea todas las hojas.
5. Vuelva a la hoja y revise los valores iniciales que ya vienen cargados:
   - **Tarifas**: Escazú, Curridabat y Domicilio para los 5 tipos de cita.
   - **Ubicaciones**: Andrea R. 40 % en Escazú y 20 % en Domicilio; Raquel D. 40 % en Curridabat.
   - **Aseguradoras**: Sana Sana, ₡8 500 + ₡16 000, solo en Escazú y excepto pareja y Mediciones.
   - **Descuentos**: VOLK 10 % en Domicilio, excepto Mediciones.
6. Publique la app: **Implementar → Nueva implementación → ⚙️ Aplicación web**.
   - *Ejecutar como*: **Yo**
   - *Quién tiene acceso*: **Solo yo**
   - Copie la URL que termina en `/exec`.
7. En el celular, abra esa URL en Chrome o Safari y use **Agregar a pantalla de inicio**.

> Si ya tenía la hoja de una versión anterior, después de pegar el código nuevo use **Hábitos → Configurar / reparar hojas**: agrega las hojas y columnas nuevas y completa solo las celdas vacías, sin borrar lo que ya existe.

> Cuando cambie el código, publique una nueva versión en **Implementar → Administrar implementaciones → ✏️ → Versión: Nueva**. Así la URL no cambia.

### Alternativa con `clasp` (desde la terminal)

```bash
npm i -g @google/clasp
clasp login
cp .clasp.json.example .clasp.json   # pegar el ID del script (Configuración del proyecto → ID de la secuencia de comandos)
clasp push
```

## Calendario e iCal

En la hoja **Config**:

- **Un calendario por sede**: en la hoja **Ubicaciones → Calendario**, ponga el nombre (tal como aparece en Google Calendar) o el ID del calendario de cada sede. Las citas de ese calendario llegan con la ubicación ya elegida.
- **Calendarios de Google** (Config): otros calendarios sin sede. Si no hay ninguno configurado (ni aquí ni en Ubicaciones), se usa el calendario principal. Se pueden poner varios IDs o nombres separados por coma, incluidos los calendarios suscritos a un iCal (en Google Calendar: *Configuración → el calendario → ID del calendario*). Con `ninguno` no se lee Google.
- **iCal (enlaces .ics)**: enlaces `https://…ics` o `webcal://…` de la agenda, separados por coma. El app los lee directo, así que las citas nuevas aparecen al instante (una suscripción en Google Calendar puede tardar varias horas en actualizarse). Si una cita viene por Google y por iCal a la vez, se muestra una sola vez.
- **Solo eventos que contengan**: opcional, para ocultar eventos personales.

El app intenta sacar del título del evento el nombre, el tipo y la ubicación, por ejemplo *"María Pérez – Control Escazú"* o *"Ana y Luis · Pareja primera vez"*. Siempre se puede corregir antes de guardar. Las citas ya registradas aparecen con ✓.

## Importar registros anteriores (bitácora en Excel)

`tools/importar_bitacora.py` convierte la bitácora vieja (bloques por mes y sede: DS = Escazú, Domicilio, Curridabat) al formato de Registros:

```bash
pip install openpyxl
python3 tools/importar_bitacora.py "Bitácora HCP 2026.xlsx" salida/
```

Genera dos archivos:

- `importar.xlsx`: una pestaña **Importar** con las consultas *Confirmadas*. Las parejas se unen en un registro, Datáfono pasa a Tarjeta, VOLK pasa a descuento y la columna SANA SANA pasa a seguro.
- `revision.xlsx`: la pestaña **Revisar** (canceladas, por reprogramar, pendientes y avisos) y la pestaña **Cuadre** (totales por mes y sede comparados con el Excel).

Para cargarlos en la hoja de la app:

1. **Archivo → Importar → Subir** `importar.xlsx` → *Insertar hojas nuevas*.
2. Menú **Hábitos → Importar registros**. Las filas pasan a *Registros* según el nombre de cada columna. Si se corre dos veces no duplica, porque los IDs repetidos se omiten.
3. Borre la pestaña *Importar*.

> Los archivos con datos de pacientes (`*.xlsx`, `*.csv`) están en `.gitignore`: nunca se suben al repositorio.

## Pasar de la cuenta de prueba a la cuenta de Hábitos

**Opción A (recomendada):** copiar la hoja completa.

1. Comparta la hoja de prueba con la cuenta de Hábitos (o descárguela).
2. Desde la cuenta de Hábitos: **Archivo → Hacer una copia**. La copia incluye el script.
3. En la copia: **Hábitos → Borrar todos los registros (datos de prueba)**.
4. Abra **Extensiones → Apps Script**, ejecute `setup` una vez para autorizar con la nueva cuenta y repita el paso 6 (publicar). La URL nueva es la que va en el celular de Moni.
5. Revise **Config**: los calendarios ahora son los de la cuenta de Hábitos.

**Opción B:** instalación limpia en la cuenta de Hábitos siguiendo los pasos de arriba, y copiar a mano las hojas Tarifas, Ubicaciones y Aseguradoras.

---

## Desarrollo y pruebas

```bash
npm test          # pruebas del servidor con Google simulado
npm run preview   # genera dev/preview.html: la app con datos de ejemplo, se abre en el navegador
```

Las pruebas cubren: creación de hojas, tarifas, registro simple, pareja por persona y seguro, validaciones, edición y eliminación, reportes y comisiones, cambio de estado de la aseguradora, exportación, sugerencias desde Calendar y lectura de iCal (zonas horarias, repeticiones semanales, excepciones, cancelaciones y duplicados).

### Notas técnicas

- Las fechas se guardan como fecha real y la hora como texto `HH:mm`, en la zona horaria `America/Costa_Rica`.
- Los totales (*Total paciente*, *Total facturado*) se recalculan al leer, así que si se corrige un monto directo en la hoja, los reportes salen bien.
- Las comisiones se calculan con el % vigente en la hoja Ubicaciones al momento de generar el reporte.
- Permisos que pide la app: Hojas de cálculo (bitácora y reportes), Calendar en solo lectura, Drive (carpeta de reportes), interfaz de la hoja (menú) y conexiones externas (leer el iCal).

# Cómo actualizar la app de Moni

**Flujo:** Diego hace los cambios en este repo de GitHub. Las actualizaciones se cargan desde la compu de Moni, con la cuenta de Hábitos.

> ⚠️ **La versión nueva siempre la publica la cuenta de Hábitos.** El app corre como *"Ejecutar como: Yo"* y *"Solo yo"*. Si publica otra cuenta, el app puede quedar a su nombre y dejar de abrirle a Moni.

## Pasos (en la compu de Moni, con la cuenta de Hábitos)

1. Abrir la hoja **Bitácora Hábitos con propósito** → **Extensiones → Apps Script**.
2. Por cada archivo que diga la versión (tabla de abajo):
   1. Abrirlo en GitHub, en la carpeta [`src/`](https://github.com/diegorodriguezarce/habitosconpropositolog/tree/claude/relaxed-lovelace-x3hb4k/src).
   2. Tocar el botón de **copiar** (*Copy raw file*).
   3. En Apps Script, abrir el archivo con el mismo nombre (`Code.gs` → `Código.gs`), seleccionar todo (Ctrl + A), pegar (Ctrl + V) y guardar (Ctrl + S).
   - **`appsscript.json`** no se ve por defecto: en Apps Script, ⚙️ **Configuración del proyecto** → marcar **"Mostrar el archivo de manifiesto appsscript.json en el editor"**. Ahí aparece en la lista de archivos.
3. Si la versión lo indica, ir a la hoja y correr **Hábitos → Configurar / reparar hojas**.
4. **Implementar → Administrar implementaciones → ✏️ (editar) → Versión: Nueva versión → Implementar.** La URL no cambia.
5. Abrir el app y revisar que **al pie diga la versión nueva**. Si sigue la anterior, recargar la página.

## Versiones

| Versión | Qué cambió | Archivos a pegar | ¿Reparar hojas? |
|---|---|---|---|
| **1.13** | **Reprogramaciones y cancelaciones automáticas**: al abrir la pestaña Pacientes (y con el aviso de las 7 a. m.) se compara el calendario con la revisión anterior, como mucho cada 6 horas; no tiene horario propio. Cita movida a otro día = reprogramada; borrada antes de su fecha = cancelada (si se borra y se crea otra para el mismo paciente, cuenta como reprogramada). Quedan en la pestaña nueva **Cambios de agenda** y se suman en Pacientes. Cuenta desde que se activa (Google no guarda historial). Menú Hábitos → "Revisar cambios de agenda ahora". | `Code.gs`, `index`, `app` | **Sí** (crea las pestañas y toma la primera foto) |
| **1.12** | Pestaña **Pacientes**: quién lleva más de 2 meses sin agendar, quién está por cumplirlos, quién reprogramó o no se presentó y quién ya tiene cita. Se puede marcar "Contactado" o "No dar seguimiento". **Avisos por correo** diarios (se activan en la pestaña o en el menú Hábitos). Pide permisos nuevos (correo y activadores): aceptarlos al abrir. | `Code.gs`, `index`, `styles`, `app`, **`appsscript.json`** | **Sí** |
| 1.11 | Tablas de los reportes **centradas**. Se quita la palabra "Liquidación" (ahora: *Reporte de Andrea R.*, *Reporte por sede*). | `Code.gs`, `app` | No |
| 1.10 | La liquidación por persona también cuenta las consultas **con seguro** (Sana Sana) por sede. | `Code.gs` | No |
| 1.9 | La **liquidación por persona** (p. ej. Andrea) trae un conteo de consultas por tipo de cita en cada sede. | `Code.gs` | No |
| 1.8 | Se quitan **Paciente 2**, **Pago 2** y **Forma de pago 2**: cada persona va en su propio registro con un solo pago. "Configurar / reparar hojas" borra esas columnas de Registros si están vacías. | `Code.gs`, `index`, `app` | **Sí** |
| 1.7 | Se quita **"Dividir en dos pagos"**: cada persona paga lo suyo en su propio registro. Los registros viejos con segundo pago se siguen viendo y editando. | `Code.gs`, `index`, `app` | No |
| 1.6 | Los montos escritos a mano en la hoja como texto con punto de miles ("35.000") ahora suman bien en los reportes. | `Code.gs` | No |
| 1.5 | En *No registradas* se puede marcar una cita como **Ya está registrada** (sale de la lista sin crear otro registro). | `Code.gs`, `index` | No |
| 1.4 | El **reporte general** trae el detalle de todas las consultas del mes (con nombres si se marca *Incluir nombres*). | `Code.gs` | No |
| 1.3 | Descuento **Regalía** (100 %, paga ₡0), en todas las sedes y tipos de cita. | `Code.gs` | **Sí** |
| 1.2 | Modalidad **Virtual** (su calendario en Ubicaciones → Calendario; monto a mano, sin comisión). **Pareja**: cada persona se registra por separado con la tarifa por persona; "Viene con" es opcional. Descuento **Convenio Bicell** 15 % en Escazú. | `Code.gs`, `index`, `app` | **Sí** |
| 1.1 | Número de versión al pie del app. Desde aquí cada actualización se anota en esta tabla. | `Code.gs`, `index`, `styles`, `app` | No |
| 1.0 | Base desplegada: registro con tarifas, Sana Sana, VOLK y "Otro"; calendarios por sede; pestaña *No registradas* (solo citas); reportes y liquidaciones (resumen por persona); logo oficial; "Doctora Moni"; filtro en Registros; pestañas ocultas respetadas. | Todos | Sí |

> **Para Diego:** en cada cambio, subir `VERSION_APP` en `src/Code.gs` y agregar una fila arriba en esta tabla.

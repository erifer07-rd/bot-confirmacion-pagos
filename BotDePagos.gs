/**
 * © 2026 Erika Fernanda Reyes Dorantes. Todos los derechos reservados.
 * Código publicado solo como muestra de portafolio. Prohibido copiarlo, modificarlo,
 * distribuirlo o usarlo sin autorización previa y por escrito de la autora.
 * Consulta el archivo LICENSE.
 */

/**
 * BOT DE CONFIRMACIÓN DE PAGOS
 * Autora: Erika Fernanda Reyes Dorantes
 *
 * Tu asistente que confirma pagos por ti:
 *  1. Revisa el correo y toma los comprobantes de pago que mandan tus clientes.
 *  2. Lee el comprobante con IA (Gemini): quién pagó, monto, fecha, referencia y cuenta destino.
 *  3. Identifica al cliente en tu catálogo (por correo o por nombre).
 *  4. Busca el pago en el estado de cuenta de la cuenta correcta.
 *  5. Le contesta al cliente con un correo profesional con el diseño, tono y datos de tu negocio.
 *  6. Etiqueta el correo y deja una bitácora de todo lo que hizo.
 *
 * Se adapta a cualquier giro (escuelas, gimnasios, rentas, despachos, servicios):
 * todo lo que cambia de un negocio a otro está en CONFIG y en PLANTILLAS.
 */

// ===================== 1. CONFIGURACIÓN DEL NEGOCIO =====================
const CONFIG = {
  NEGOCIO: {
    nombre: 'Colegio Ejemplo',
    area: 'Departamento de Administración',
    colorPrincipal: '#1f4e79',
    colorAcento: '#2e8b57',
    contacto: 'administracion@colegioejemplo.com'
  },

  // Catálogo de clientes (aquí también se escribe la bitácora)
  URL_CATALOGO: 'PEGA_AQUI_EL_LINK_DE_TU_HOJA',

  // Qué columna del catálogo es cada cosa (el bot busca la columna que CONTENGA este texto)
  COLUMNAS_CATALOGO: { id: 'matricula', pagador: 'tutor', correo: 'correo', cuenta: 'cuenta' },

  // Una entrada por cuenta bancaria: nombre como aparece en el comprobante + link a su estado de cuenta
  CUENTAS: [
    { nombre: 'Cuenta Norte', url: 'PEGA_AQUI_EL_LINK_DE_TU_HOJA' },
    { nombre: 'Cuenta Sur',   url: 'PEGA_AQUI_EL_LINK_DE_TU_HOJA' }
  ],
  COLUMNAS_BANCO: { fecha: 'fecha', referencia: 'referencia', nombre: 'nombre', monto: 'monto' },

  HOJA_BITACORA: 'Bitácora',
  // Solo toma correos cuyo asunto diga DEMO y "Comprobante de pago" (no toca ningún otro correo)
  BUSQUEDA_GMAIL: 'in:inbox subject:DEMO subject:"Comprobante de pago" has:attachment -label:Bot-Procesado',
  MODELO_GEMINI: 'gemini-3.5-flash-lite',
  DIAS_HABILES_ESPERA: 3,     // días que espera un pago no encontrado antes de pasarlo a revisión manual
  ENVIAR_RESPUESTAS: false    // false = deja borradores para revisar; true = contesta en automático
};

// ===================== 2. PLANTILLAS DE RESPUESTA =====================
// Usa {Nombre de columna} para cualquier dato del catálogo, más:
// {nombre} {pagador} {monto} {fecha} {referencia} {cuenta} {montoBanco} {negocio}
const PLANTILLAS = {
  CONFIRMADO: {
    asunto: '✅ Pago confirmado – {Alumno}',
    titulo: '¡Pago recibido con éxito!',
    mensaje: 'Estimado(a) {nombre}:<br><br>Le confirmamos que hemos recibido y aplicado correctamente su pago. ' +
             'Agradecemos su puntualidad y confianza en {negocio}.',
    detalle: { 'Alumno': '{Alumno}', 'Grado y grupo': '{Grado y grupo}', 'Matrícula': '{Matrícula}',
               'Monto': '{monto}', 'Fecha de pago': '{fecha}', 'Referencia': '{referencia}' },
    cierre: 'Si algún dato no es correcto, basta con responder a este correo y lo revisamos de inmediato.'
  },
  'DIFERENCIA DE MONTO': {
    asunto: 'Revisión de su pago – {Alumno}',
    titulo: 'Estamos revisando su pago',
    mensaje: 'Estimado(a) {nombre}:<br><br>Recibimos su comprobante, sin embargo el monto registrado en nuestro banco ' +
             'no coincide con el del comprobante. Un miembro de nuestro equipo revisará su caso y le contactará a la brevedad.',
    detalle: { 'Alumno': '{Alumno}', 'Monto en comprobante': '{monto}', 'Monto en banco': '{montoBanco}',
               'Fecha de pago': '{fecha}', 'Referencia': '{referencia}' },
    cierre: 'No es necesario que realice ninguna acción por ahora.'
  }
};
// =======================================================================

/** Ejecutar UNA vez: deja el bot revisando el correo cada 15 minutos. */
function activarAutomatico() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('procesarComprobantes').timeBased().everyMinutes(15).create();
  Logger.log('✅ Bot activado: revisará el correo cada 15 minutos.');
}

/** Proceso principal. */
function procesarComprobantes() {
  if (!obtenerApiKey_()) {
    throw new Error('Primero agrega GEMINI_API_KEY en Configuración del proyecto > Propiedades de la secuencia de comandos.');
  }
  const libro = SpreadsheetApp.openByUrl(CONFIG.URL_CATALOGO);
  const catalogo = leerCatalogo_(libro);
  const movimientos = leerTodasLasCuentas_();
  const bitacora = obtenerBitacora_(libro);

  const et = {
    procesado: etiqueta_('Bot-Procesado'),
    confirmado: etiqueta_('Bot-Confirmado'),
    revision: etiqueta_('Bot-Revisión manual'),
    pendiente: etiqueta_('Bot-Pendiente')
  };

  const hilos = GmailApp.search(CONFIG.BUSQUEDA_GMAIL, 0, 50);
  const resumen = {};

  hilos.forEach(hilo => {
    const msg = hilo.getMessages().pop();
    const adjunto = msg.getAttachments().find(a => /image|pdf/.test(a.getContentType()));
    if (!adjunto) return;

    let datos;
    try {
      datos = leerComprobanteConIA_(adjunto);
    } catch (e) {
      registrar_(bitacora, msg, {}, null, null, 'ERROR', 'No se pudo leer el comprobante: ' + e.message);
      hilo.addLabel(et.revision).addLabel(et.procesado);
      resumen.ERROR = (resumen.ERROR || 0) + 1;
      return;
    }

    const cliente = identificarCliente_(msg, datos, catalogo);
    const r = conciliar_(datos, cliente, movimientos);

    switch (r.estado) {
      case 'CONFIRMADO':
        responder_(msg, 'CONFIRMADO', datos, cliente, r.mov);
        hilo.addLabel(et.confirmado).addLabel(et.procesado).markRead();
        break;

      case 'DIFERENCIA DE MONTO':
        responder_(msg, 'DIFERENCIA DE MONTO', datos, cliente, r.mov);
        hilo.addLabel(et.revision).addLabel(et.procesado).markRead();
        break;

      case 'OTRA CUENTA':
      case 'CLIENTE NO IDENTIFICADO':
        hilo.addLabel(et.revision).addLabel(et.procesado).markRead();
        break;

      default: { // NO ENCONTRADO: reintenta hasta N días hábiles
        const dias = diasHabilesDesde_(msg.getDate());
        if (dias >= CONFIG.DIAS_HABILES_ESPERA) {
          r.estado = 'REVISIÓN MANUAL';
          r.detalle = `No apareció en banco tras ${dias} días hábiles.`;
          hilo.removeLabel(et.pendiente).addLabel(et.revision).addLabel(et.procesado);
        } else {
          r.estado = 'PENDIENTE';
          hilo.addLabel(et.pendiente).markUnread(); // se reintenta en la siguiente corrida
        }
      }
    }

    registrar_(bitacora, msg, datos, cliente, r.mov, r.estado, r.detalle);
    resumen[r.estado] = (resumen[r.estado] || 0) + 1;
  });

  Logger.log('Correos revisados: ' + hilos.length + '\n' + JSON.stringify(resumen, null, 2));
}

// ===================== IA: LECTURA DEL COMPROBANTE =====================
function leerComprobanteConIA_(adjunto) {
  const apiKey = obtenerApiKey_();
  if (!apiKey) throw new Error('Falta la API key: Configuración del proyecto > Propiedades de la secuencia de comandos > GEMINI_API_KEY');

  const prompt = 'Eres un asistente de conciliación bancaria. Lee este comprobante de pago y responde SOLO con JSON: ' +
    '{"nombre": "ordenante", "monto": número sin comas, "fecha": "YYYY-MM-DD", "referencia": "texto", ' +
    '"cuenta_destino": "nombre o terminación de la cuenta beneficiaria"}. Si un dato no aparece, usa null.';

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.MODELO_GEMINI}:generateContent?key=${apiKey}`;
  const payload = {
    contents: [{ parts: [
      { text: prompt },
      { inline_data: { mime_type: adjunto.getContentType(), data: Utilities.base64Encode(adjunto.getBytes()) } }
    ]}],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 }
  };

  const resp = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Gemini respondió ' + resp.getResponseCode() + ': ' + resp.getContentText().slice(0, 200));
  }

  const d = JSON.parse(JSON.parse(resp.getContentText()).candidates[0].content.parts[0].text);
  d.monto = Number(String(d.monto).replace(/[^0-9.]/g, ''));
  return d;
}

// ===================== LECTURA DE CATÁLOGO Y BANCOS =====================
function leerTabla_(hoja) {
  const filas = hoja.getDataRange().getValues();
  const enc = filas.shift().map(h => String(h).trim());
  return filas.filter(f => f.join('') !== '').map(f => {
    const o = {};
    enc.forEach((h, i) => o[h] = f[i]);
    return o;
  });
}

function campo_(fila, buscado) {
  const k = Object.keys(fila).find(h => normalizar_(h).includes(normalizar_(buscado)));
  return k ? fila[k] : '';
}

function leerCatalogo_(libro) {
  const c = CONFIG.COLUMNAS_CATALOGO;
  return leerTabla_(libro.getSheets()[0]).map(f => ({
    campos: f,                                        // todas las columnas, para las plantillas
    id: String(campo_(f, c.id)).trim(),
    pagador: String(campo_(f, c.pagador)).trim(),
    clave: normalizar_(campo_(f, c.pagador)),
    correo: String(campo_(f, c.correo)).trim().toLowerCase(),
    cuenta: String(campo_(f, c.cuenta)).trim()
  }));
}

function leerTodasLasCuentas_() {
  const c = CONFIG.COLUMNAS_BANCO;
  let todos = [];
  CONFIG.CUENTAS.forEach(cta => {
    const filas = leerTabla_(SpreadsheetApp.openByUrl(cta.url).getSheets()[0]);
    todos = todos.concat(filas.map(f => ({
      cuenta: cta.nombre,
      fecha: fechaISO_(campo_(f, c.fecha)),
      referencia: String(campo_(f, c.referencia)).trim().toUpperCase(),
      nombre: normalizar_(campo_(f, c.nombre)),
      monto: Number(campo_(f, c.monto))
    })));
  });
  return todos;
}

// ===================== IDENTIFICACIÓN Y CONCILIACIÓN =====================
function identificarCliente_(msg, datos, catalogo) {
  const correo = (msg.getFrom().match(/<(.+)>/) || [null, msg.getFrom()])[1].toLowerCase();
  return catalogo.find(c => c.correo && c.correo === correo) ||
         catalogo.find(c => c.clave === normalizar_(datos.nombre)) ||
         null;
}

/** Decide qué cuenta revisar: la del comprobante; si no viene, la asignada al cliente. */
function cuentaObjetivo_(datos, cliente) {
  const enComprobante = normalizar_(datos.cuenta_destino);
  const porComprobante = CONFIG.CUENTAS.find(c => enComprobante && enComprobante.includes(normalizar_(c.nombre)));
  if (porComprobante) return porComprobante.nombre;
  return cliente ? cliente.cuenta : null;
}

function buscarMovimiento_(datos, movs) {
  const ref = String(datos.referencia || '').trim().toUpperCase();
  const nombre = normalizar_(datos.nombre);
  return (ref && movs.find(m => m.referencia === ref)) ||                                   // 1) referencia
         movs.find(m => m.nombre === nombre && m.fecha === datos.fecha) ||                     // 2) nombre + fecha
         movs.find(m => m.nombre === nombre && Math.abs(m.monto - datos.monto) < 0.01) ||     // 3) nombre + monto
         null;
}

function conciliar_(datos, cliente, movimientos) {
  const cuenta = cuentaObjetivo_(datos, cliente);
  const enCuenta = cuenta ? movimientos.filter(m => m.cuenta === cuenta) : movimientos;
  const mov = buscarMovimiento_(datos, enCuenta);

  if (!mov && cuenta) {
    const enOtra = buscarMovimiento_(datos, movimientos.filter(m => m.cuenta !== cuenta));
    if (enOtra) return { estado: 'OTRA CUENTA', mov: enOtra,
      detalle: `Se esperaba en ${cuenta} pero el pago está en ${enOtra.cuenta}.` };
  }
  if (!mov) return { estado: 'NO ENCONTRADO', mov: null, detalle: `Sin movimiento en ${cuenta || 'ninguna cuenta'}.` };
  if (!cliente) return { estado: 'CLIENTE NO IDENTIFICADO', mov,
    detalle: 'El pago existe en banco pero quien pagó no está en el catálogo.' };
  if (!(Math.abs(mov.monto - datos.monto) < 0.01)) return { estado: 'DIFERENCIA DE MONTO', mov,
    detalle: `Comprobante $${formato_(datos.monto)} vs banco $${formato_(mov.monto)}.` };
  return { estado: 'CONFIRMADO', mov, detalle: `Coincide con ${mov.referencia} en ${mov.cuenta}.` };
}

// ===================== CORREO DE RESPUESTA =====================
function variables_(datos, cliente, mov) {
  const v = Object.assign({}, cliente ? cliente.campos : {});
  v.nombre = cliente ? cliente.pagador : (datos.nombre || '');
  v.pagador = v.nombre;
  v.monto = '$' + formato_(datos.monto) + ' MXN';
  v.montoBanco = mov ? '$' + formato_(mov.monto) + ' MXN' : '';
  v.fecha = fechaBonita_(datos.fecha);
  v.referencia = datos.referencia || '';
  v.cuenta = mov ? mov.cuenta : '';
  v.negocio = CONFIG.NEGOCIO.nombre;
  return v;
}

function rellenar_(texto, v) {
  return String(texto).replace(/\{([^}]+)\}/g, (_, k) => {
    const clave = Object.keys(v).find(x => normalizar_(x) === normalizar_(k));
    return clave !== undefined ? v[clave] : '';
  });
}

function correoHTML_(p, v) {
  const n = CONFIG.NEGOCIO;
  const filas = Object.keys(p.detalle).map(et => {
    const valor = rellenar_(p.detalle[et], v);
    return valor ? `<tr><td style="padding:10px 14px;color:#5f6b7a;border-bottom:1px solid #eef1f5">${et}</td>` +
                   `<td style="padding:10px 14px;font-weight:bold;color:#1d2733;border-bottom:1px solid #eef1f5;text-align:right">${valor}</td></tr>` : '';
  }).join('');

  return `<div style="background:#f3f5f9;padding:24px 0;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e3e8ef">
    <div style="background:${n.colorPrincipal};padding:20px 28px;color:#ffffff">
      <div style="font-size:20px;font-weight:bold">${n.nombre}</div>
      <div style="font-size:13px;opacity:.85">${n.area}</div>
    </div>
    <div style="padding:28px">
      <div style="font-size:22px;font-weight:bold;color:${n.colorAcento};margin-bottom:16px">${rellenar_(p.titulo, v)}</div>
      <div style="font-size:15px;line-height:1.6;color:#33404d">${rellenar_(p.mensaje, v)}</div>
      <table style="width:100%;border-collapse:collapse;margin:22px 0;font-size:14px;background:#fafbfd;border-radius:8px">${filas}</table>
      <div style="font-size:13px;line-height:1.6;color:#5f6b7a">${rellenar_(p.cierre, v)}</div>
      <div style="margin-top:24px;font-size:14px;color:#33404d">Atentamente,<br><b>${n.area}</b><br>${n.nombre}</div>
    </div>
    <div style="background:#f7f9fc;padding:14px 28px;font-size:11px;color:#8a96a3">
      Mensaje generado automáticamente · Dudas: ${n.contacto}
    </div>
  </div></div>`;
}

function responder_(msg, tipo, datos, cliente, mov) {
  const p = PLANTILLAS[tipo];
  if (!p) return;
  const v = variables_(datos, cliente, mov);
  const html = correoHTML_(p, v);
  const textoPlano = rellenar_(p.mensaje, v).replace(/<br>/g, '\n') + '\n\n' + rellenar_(p.cierre, v);
  const opciones = { htmlBody: html, subject: rellenar_(p.asunto, v) };
  if (CONFIG.ENVIAR_RESPUESTAS) msg.reply(textoPlano, opciones);
  else msg.createDraftReply(textoPlano, opciones);
}

// ===================== BITÁCORA Y UTILIDADES =====================
function obtenerBitacora_(libro) {
  let h = libro.getSheetByName(CONFIG.HOJA_BITACORA);
  if (!h) {
    h = libro.insertSheet(CONFIG.HOJA_BITACORA);
    const enc = ['Procesado', 'Remitente', 'Quién pagó', 'Monto', 'Fecha pago', 'Referencia',
                 'ID cliente', 'Cliente en catálogo', 'Cuenta', 'Resultado', 'Detalle'];
    h.appendRow(enc);
    h.getRange(1, 1, 1, enc.length).setFontWeight('bold').setBackground(CONFIG.NEGOCIO.colorPrincipal).setFontColor('#ffffff');
    h.setFrozenRows(1);
  }
  return h;
}

function registrar_(hoja, msg, d, cliente, mov, estado, detalle) {
  hoja.appendRow([new Date(), msg.getFrom(), d.nombre || '', d.monto || '', d.fecha || '', d.referencia || '',
    cliente ? cliente.id : '', cliente ? cliente.pagador : '', mov ? mov.cuenta : '', estado, detalle || '']);
  const colores = { 'CONFIRMADO': '#d9f2e6', 'DIFERENCIA DE MONTO': '#fff2cc', 'OTRA CUENTA': '#fff2cc',
    'PENDIENTE': '#e8eefc', 'REVISIÓN MANUAL': '#fde2e2', 'CLIENTE NO IDENTIFICADO': '#fde2e2', 'ERROR': '#fde2e2' };
  hoja.getRange(hoja.getLastRow(), 10).setBackground(colores[estado] || '#ffffff');
}

function etiqueta_(nombre) {
  return GmailApp.getUserLabelByName(nombre) || GmailApp.createLabel(nombre);
}

function diasHabilesDesde_(fecha) {
  let dias = 0;
  const d = new Date(fecha), hoy = new Date();
  while (true) {
    d.setDate(d.getDate() + 1);
    if (d > hoy) break;
    if (d.getDay() !== 0 && d.getDay() !== 6) dias++;
  }
  return dias;
}

function fechaISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v).slice(0, 10);
}

function fechaBonita_(iso) {
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const p = String(iso || '').split('-');
  return p.length === 3 ? `${Number(p[2])} de ${meses[Number(p[1]) - 1]} de ${p[0]}` : (iso || '');
}

function normalizar_(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

function formato_(n) {
  return Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Reinicia la demo: quita las etiquetas del bot a los correos DEMO, borra sus borradores y limpia la bitácora. */
function reiniciarDemo() {
  const nombres = ['Bot-Procesado', 'Bot-Confirmado', 'Bot-Revisión manual', 'Bot-Pendiente'];
  const hilos = GmailApp.search('in:inbox subject:DEMO subject:"Comprobante de pago"');
  hilos.forEach(h => {
    nombres.forEach(n => { const e = GmailApp.getUserLabelByName(n); if (e) h.removeLabel(e); });
    h.markUnread();
  });
  const ids = hilos.map(h => h.getId());
  GmailApp.getDrafts().forEach(d => { if (ids.indexOf(d.getMessage().getThread().getId()) >= 0) d.deleteDraft(); });
  const hoja = SpreadsheetApp.openByUrl(CONFIG.URL_CATALOGO).getSheetByName(CONFIG.HOJA_BITACORA);
  if (hoja) hoja.getParent().deleteSheet(hoja);
  Logger.log('🔄 Demo reiniciada: ' + hilos.length + ' correos listos para procesarse otra vez.');
}

/** Busca la API key aunque el nombre de la propiedad esté escrito distinto (Gemini_API_Key, gemini api key, etc.). */
function obtenerApiKey_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const clave = Object.keys(props).find(k => k.toUpperCase().replace(/[^A-Z]/g, '') === 'GEMINIAPIKEY');
  if (clave) return String(props[clave]).trim();
  const claves = Object.keys(props);
  Logger.log('Propiedades encontradas: ' + JSON.stringify(claves));
  // Si solo hay una propiedad, se asume que es la llave
  return claves.length === 1 ? String(props[claves[0]]).trim() : null;
}

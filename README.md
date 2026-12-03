# 🤖 Bot de confirmación de pagos con IA

Asistente que **revisa el correo, lee los comprobantes de pago con IA, los busca en los estados de cuenta y le contesta al cliente** con un mensaje profesional. Pensado para cualquier negocio que recibe muchos comprobantes por correo: escuelas, gimnasios, rentas, despachos o servicios.

> Versión **demo con datos ficticios** (un colegio con varias cuentas bancarias). Se adapta a las cuentas, la lista de clientes y el estilo de mensajes de cada negocio.

## 😩 El problema
Cuando llegan decenas o cientos de comprobantes al día, alguien tiene que abrir cada correo, buscar el pago en el banco, identificar al cliente y responderle. Es lento, repetitivo y propenso a errores.

## ✅ La solución
1. **Revisa Gmail** y toma los correos con comprobantes sin procesar.
2. **Lee el comprobante con IA (Gemini):** quién pagó, monto, fecha, referencia y cuenta destino.
3. **Identifica al cliente** en el catálogo (por correo o por nombre).
4. **Busca el pago** en el estado de cuenta correcto.
5. **Clasifica:** confirmado, diferencia de monto o no encontrado. Si no aparece, **reintenta hasta 3 días hábiles** antes de pasarlo a revisión manual.
6. **Responde al cliente** con un correo profesional (con el diseño, tono y datos del negocio), **etiqueta el correo** y deja una **bitácora** de todo.

## 🛠️ Tecnologías
Google Apps Script (JavaScript) · Gmail · Google Sheets · Gemini API · activadores automáticos

## 📈 Resultados
Una versión anterior de este bot funcionó en producción procesando **más de 100 comprobantes al día** que antes se revisaban a mano.

## ⚙️ Configuración (resumen)
- Todo lo que cambia de un negocio a otro está en `CONFIG` y en las plantillas de mensajes.
- La API key de Gemini se guarda en las **propiedades del proyecto**, nunca en el código.
- Los links a las hojas de cálculo se reemplazaron por `PEGA_AQUI_EL_LINK_DE_TU_HOJA`.

## 💼 ¿Lo quieres para tu negocio?
Lo adapto a tus cuentas, tus clientes y tus mensajes. Escríbeme por [LinkedIn](https://www.linkedin.com/in/erika-reyes-analisis/).

## © Derechos de autor
Todos los derechos reservados. El código se comparte solo como muestra de portafolio; no está permitido copiarlo, modificarlo, distribuirlo ni usarlo sin autorización por escrito. Consulta el archivo [LICENSE](LICENSE).

👩‍💻 **Erika Fernanda Reyes Dorantes**

# Plan: bandeja propia de WhatsApp para Celebra-me (directo con Meta)

**Estado:** propuesta para decisión del dueño (sin código, sin compra de chip ni cambios en Meta).
**Fecha de consulta de fuentes y código:** 28 de diciembre de 2026; precios, asistente e
identificadores de Meta, 29 de diciembre de 2026.

Este plan evalúa construir una bandeja dentro del panel de Celebra-me para leer y contestar mensajes
de WhatsApp directo con la Cloud API de Meta, usando un **número aparte** y sin proveedor
intermediario.

---

## 1. Resumen ejecutivo y contexto comprobado

- **Ya comprobado (26–28 de diciembre de 2026):** en la prueba documentada en
  `docs/WHATSAPP-CLOUD-API.md` (repositorio `fm-dev-mx/meta`, rama `meta`), se confirmó crear y
  publicar la app en Meta sin verificar el negocio (solo pidió política de privacidad, ningún pago),
  verificar el receptor (`webhook`) y suscribir `messages`. El **28 de diciembre de 2026** quedó
  comprobado **leer y contestar** usando el número de prueba de Meta.
- **Contestar no salió a la primera:** los envíos fallaron con el error 131031 mientras Meta
  reportaba tres faltas: método de pago, negocio sin verificar y perfil del negocio incompleto. La
  respuesta llegó después de completar el perfil, verificar el negocio y abrir un caso de soporte,
  sin registrar un método de pago. No se sabe cuál de los pasos lo resolvió; con un chip propio
  conviene contar con verificar el negocio.
- **Descartado:** usar el mismo número al mismo tiempo en la app del celular y en la API
  (coexistencia). Meta solo habilita esa modalidad mediante un Solution Partner o Tech Provider.
- **Sin comprobar todavía:** si Meta exige agregar método de pago desde el alta al registrar un
  número propio. El asistente automático de soporte de Meta dijo que sí; la página oficial de
  precios solo exige método de pago al terminar los 1,000 mensajes de servicio gratis del mes o al
  enviar plantillas de pago. Esto solo se confirma al registrar un chip real.
- **Qué pasa con el asistente actual de la app:** hoy el número actual usa el Meta Business Agent
  documentado en [`whatsapp-agent.md`](whatsapp-agent.md) (responde 24/7 con demos por evento,
  precio de _Invitación Completa_ en $999 MXN, qué incluye, extras, traspaso a asesor y seguimiento
  a las 3 horas). **Al usar un número aparte para la API, el número actual se queda intacto en la
  app y conserva ese asistente.** En el número nuevo la v1 contesta con personas desde la bandeja.
- **El asistente de Meta también existe para números de la API, con condiciones:** Meta lo ofrece en
  cuentas de WhatsApp Business Platform si el giro, el país y la verificación del negocio cumplen, y
  si no hay otro asistente activo en el número. Cobra por uso, sin mensajes gratis: $2.00 USD por
  millón de tokens, que Meta estima en 4 a 5 centavos de dólar por mensaje (~$0.74 a $0.92 MXN).
  **Sin comprobar:** si México está habilitado y si Celebra-me califica; se confirma con la consulta
  de elegibilidad de Meta. No está incluido en la v1 ni en su costo.

---

## 2. Opciones evaluadas

### Opción recomendada: bandeja mínima propia en `Ventas` con número aparte (directo con Meta)

Construir una versión mínima dentro del panel de administración de Celebra-me conectada directo a
WhatsApp Cloud API, sin intermediarios, empezando con un chip dedicado (por ejemplo, para anuncios
nuevos o tráfico del sitio) mientras el número actual sigue operando en la app con su asistente.

- **Por qué se recomienda si se decide dar el paso:** aprovecha la autenticación fuerte, la base de
  datos, Cloudflare Workers y el módulo `Ventas` que ya existen; evita pagar rentas mensuales de
  proveedores intermediarios ($400 a $1,800+ MXN/mes); vincula cada conversación directo con su
  ficha de cliente y pedido; y deja el número actual sin riesgo durante la transición.
- **Condición para que valga la pena:** tiene sentido construirla si se busca centralizar
  conversaciones en `Ventas`, dejar de usar el teléfono personal para prospectos o preparar
  automatizaciones futuras. Si el volumen diario sigue siendo cómodo desde el celular y el Meta
  Business Agent cubre bien el primer contacto, conviene esperar (Alternativa 1).

### Alternativa 1: no construir y seguir con la app WhatsApp Business

Mantener la operación actual en el celular con el número actual y el Meta Business Agent
(`docs/operations/whatsapp-agent.md`), registrando ventas manualmente en `/dashboard/ventas`.

- **Ventajas:** costo de desarrollo $0; cero mantenimiento de API, tokens ni webhooks; conserva el
  asistente 24/7 ya afinado, notificaciones nativas en el celular, llamadas, notas de voz y
  respuesta sin límite de 24 horas ni plantillas aprobadas.
- **Desventajas:** el número sigue mezclado con la operación en celular; los chats no se guardan ni
  cruzan solos con `Ventas`; no permite automatizaciones propias ni historial centralizado en
  Supabase.

### Alternativa 2: contratar un proveedor intermediario (BSP / Tech Provider)

Usar una plataforma de bandeja lista (con o sin coexistencia para conservar el mismo número en la
app y en la API).

- **Ventajas:** sale en días sin programar la bandeja; algunos Tech Providers habilitan coexistencia
  con la app del celular y traen app móvil propia con notificaciones push.
- **Desventajas:** renta mensual fija en dólares (por usuario o por conversaciones) más posibles
  sobreprecios sobre las tarifas de Meta; los datos quedan en un tercero fuera de `Ventas` (salvo
  integrar otro conector); añade un encargado más de datos personales.

### Comparativa rápida

| Criterio                                    | Opción recomendada (bandeja propia)                                | Alternativa 1 (seguir con la app) | Alternativa 2 (intermediario / BSP)      |
| ------------------------------------------- | ------------------------------------------------------------------ | --------------------------------- | ---------------------------------------- |
| Esfuerzo de construcción                    | 6 a 9 días-persona (v1)                                            | 0 días                            | 1 a 2 días de configuración              |
| Costo mensual estimado (volumen bajo/medio) | ~$100 a $260 MXN (chip + Meta)                                     | $0 adicional                      | ~$500 a $2,000+ MXN (renta + Meta)       |
| Asistente Meta Business Agent               | Se conserva en número actual; en el nuevo, de pago y sin comprobar | Se conserva íntegro               | Depende del proveedor (reemplazo propio) |
| Integración nativa con `Ventas`             | Sí (mismo panel y base de datos)                                   | Manual                            | Requiere conector aparte                 |
| Notificaciones y llamadas en celular        | No nativas (aviso ligero en v1; sin llamadas)                      | Sí, nativas                       | Según app móvil del proveedor            |
| Límite de ventana de 24 h                   | Aplica (plantillas pagadas fuera de 24 h)                          | No aplica                         | Aplica en la API                         |

---

## 3. Qué se reutiliza de Celebra-me (inventario con archivo y línea)

Celebra-me ya tiene casi toda la base de permisos, base de datos, despliegue y CRM comercial:

| Área                        | Archivo y líneas                                                                                                           | Qué se reutiliza para la bandeja                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pantalla de `Ventas`        | `src/pages/dashboard/ventas.astro:6-18`                                                                                    | Página protegida por `session?.isSuperAdmin` que monta el espacio comercial.                                                                                   |
| Vista maestro-detalle       | `src/components/dashboard/clients/ClientsWorkspace.tsx:1-79`                                                               | Patrón de lista + panel lateral responsivo y estado en URL para mostrar hilos junto al cliente.                                                                |
| Ficha de cliente            | `src/components/dashboard/clients/ClientPanel.tsx:1-31`                                                                    | Ya usa `getUsableWhatsAppE164`; permite enlazar o mostrar la conversación dentro de la ficha.                                                                  |
| Directorio comercial        | `src/lib/commercial/client-directory.service.ts:31-67`                                                                     | Consultas existentes de `leads`, `customers` y `sales_orders` con `phone_e164`.                                                                                |
| Repositorio de clientes     | `src/lib/commercial/customer.repository.ts:86-100`                                                                         | Búsqueda de leads/clientes por `phone_e164` para empatar chats entrantes cuando Meta envía el teléfono (ver sección 7, punto 6).                               |
| Normalización de teléfonos  | `src/lib/commercial/phone.ts:16-41`, `src/lib/commercial/phone.ts:57-73`                                                   | Normaliza teléfonos de México (`+52`) y EE. UU. (`+1`) a E.164.                                                                                                |
| Redirección de contacto     | `src/pages/api/whatsapp.ts:1-28`, `src/utils/whatsapp.ts:1-30`                                                             | Lee `CONTACT_WHATSAPP` en ejecución; permite cambiar el número del sitio sin recompilar.                                                                       |
| Middleware y rutas públicas | `src/middleware.ts:33-65`, `src/lib/server/middleware/route-guards.ts:51-57`                                               | Solo exige sesión en `/login`, `/dashboard*` y `/api/dashboard*`; un webhook en `/api/webhooks/whatsapp` queda libre para autenticarse por firma HMAC de Meta. |
| Menú lateral admin          | `src/layouts/DashboardLayout.astro:45-55`, `src/components/dashboard/shell/DashboardSidebar.astro:14-35`                   | Lista de secciones con `adminOnly: true` para añadir la bandeja o integrarla en `Ventas`.                                                                      |
| Permisos fuertes y CSRF     | `src/lib/server/authorization.ts:43-112`                                                                                   | `requireAdminStrongSession` (super admin + MFA o dispositivo confiable) y `requireAdminMutationAccess` (agrega rate limit + CSRF) para leer y enviar mensajes. |
| Límite de peticiones        | `src/lib/rsvp/security/admin-rate-limit.ts:15-70`, `wrangler.jsonc:50-150`                                                 | Catálogo tipado de rate limits sobre bindings de Cloudflare Workers ya configurados.                                                                           |
| Base de datos (servidor)    | `src/lib/server/supabase.ts:137`                                                                                           | `supabaseRestRequest` con `useServiceRole: true` para escribir desde el webhook sin sesión de usuario.                                                         |
| Retención y cron diario     | `src/lib/commercial/commercial-retention.service.ts:1-53`, `src/lib/server/scheduled-jobs.ts:32-89`, `src/worker.ts:62-76` | Patrón ya en producción de purga por lotes mediante cron de Cloudflare Workers (`wrangler.jsonc:44`, `wrangler.jsonc:195`).                                    |
| Retiro de consentimiento    | `src/lib/commercial/consent-withdrawal.service.ts:34-68`                                                                   | Patrón de localización por `phone_e164` reutilizable para solicitudes ARCO de borrado o exportación.                                                           |
| Transporte a Meta Graph     | `src/lib/meta/graph-client.ts:4-29`                                                                                        | Base HTTP hacia `graph.facebook.com` (`v26.0`) con timeouts y errores sin fuga de secretos (referencia para crear el cliente de escritura de WhatsApp).        |
| Secretos en Workers         | `scripts/ops/cloudflare-worker-secrets.ts:25-65`                                                                           | Lista blanca de secretos para Preview y Producción con `wrangler secret bulk`.                                                                                 |
| Aviso de privacidad         | `src/pages/privacidad.astro:31-76`, `src/pages/privacidad.astro:112-120`                                                   | Página legal existente que solo requiere agregar el apartado de mensajería WhatsApp Cloud API.                                                                 |

**Lo que no existe hoy y sí hay que añadir:** un mecanismo de aviso inmediato al celular cuando
llega un mensaje nuevo. Hoy `celebra-me` solo genera alertas de cuotas en logs
(`src/lib/platform/server/collector/quota-alerts.ts`) y correos puntuales; no hay notificaciones
push móviles. En v1 basta un aviso ligero (correo o notificación web al entrar al panel) para no
inflar el alcance.

---

## 4. Qué se construye en cada parte y esfuerzo estimado (v1)

La v1 cubre **recibir mensajes, ver conversaciones, empatarlas con `Ventas` y responder texto libre
dentro de la ventana de 24 horas**.

| Parte                                     | Qué se construye                                                                                                                                                                                                                                                                                                                                                                                                        | Esfuerzo estimado      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 1. Base de datos y retención              | Migración SQL en Supabase con tablas `whatsapp_conversations`, `whatsapp_messages` y registro de deduplicación (`wamid` único + estados), chat identificado por el `user_id` de Meta, vínculo opcional a `customers`/`leads` por `phone_e164`, políticas RLS cerradas (solo `service_role`/super-admin) y rutina de purga automática conectada a `scheduled-jobs.ts`.                                                   | 1 a 1.5 días           |
| 2. Receptor de avisos (webhook)           | Ruta `src/pages/api/webhooks/whatsapp.ts`: `GET` para handshake (`hub.verify_token` y `hub.challenge`) y `POST` que valida firma `X-Hub-Signature-256` sobre el cuerpo crudo, responde `200 OK` rápido, descarta duplicados por `wamid`, procesa estados (`sent`, `delivered`, `read`, `failed`) y tolera entregas en desorden.                                                                                         | 1 a 1.5 días           |
| 3. Cliente de envío y adjuntos            | Módulo server-only para enviar respuestas por Cloud API (verificando que la ventana de 24 h siga abierta), guardar el mensaje saliente, registrar fallos de entrega y descargar adjuntos entrantes (imágenes/audios que Meta borra a los 7 días) a almacenamiento privado cuando haga falta.                                                                                                                            | 1 a 1.5 días           |
| 4. Bandeja en el panel                    | Interfaz admin-only en el panel (junto a `Ventas` o como sección en el menú lateral): lista de chats por último mensaje, contador de no leídos, aviso de tiempo restante de la ventana de 24 h, hilo de mensajes, caja de respuesta y enlace directo a la ficha de cliente o creación rápida de lead/pedido. Endpoints bajo `/api/dashboard/whatsapp/*` con `requireAdminStrongSession` y `requireAdminMutationAccess`. | 2 a 3 días             |
| 5. Avisos, privacidad, secretos y pruebas | Aviso ligero de mensaje nuevo (correo o alerta en panel), actualización de `src/pages/privacidad.astro`, alta de secretos en `scripts/ops/cloudflare-worker-secrets.ts`, pruebas unitarias/integración del webhook y envío, y prueba de extremo a extremo con el número de prueba en Preview antes de conectar un chip real.                                                                                            | 1 a 1.5 días           |
| **Total v1**                              | **Bandeja operativa para leer y contestar desde el panel**                                                                                                                                                                                                                                                                                                                                                              | **6 a 9 días-persona** |

**Fuera de v1 (opcional si después hace falta):**

- Envío de plantillas aprobadas para reactivar conversaciones fuera de la ventana de 24 horas.
- Asistente automático en el número nuevo: el Meta Business Agent para la API (de pago, si
  Celebra-me califica) o uno propio.
- Grabación/envío de notas de voz o envío masivo de archivos desde la bandeja.
- Múltiples asesores con asignación de conversaciones.

---

## 5. Costo mensual estimado (tarifa vigente de México)

### Tarifas de Meta para México (+52)

Consultadas el **28 de diciembre de 2026**. Desde julio de 2025 Meta cobra **por mensaje entregado**
(no por conversación de 24 h) y desde el **1 de octubre de 2026** comenzó a cobrar también los
mensajes de servicio y las plantillas de utilidad dentro de la ventana de 24 horas, manteniendo una
cuota mensual gratuita por número:

| Concepto                                                                   | Tarifa oficial (USD)         | Referencia en MXN | Regla vigente                                                                                               |
| -------------------------------------------------------------------------- | ---------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Mensajes entrantes del cliente                                             | $0.0000                      | $0.00 MXN         | Siempre gratis.                                                                                             |
| Mensajes de servicio (respuestas libres en ventana de 24 h)                | $0.0085 después de 1,000/mes | ~$0.1565 MXN      | Primeros **1,000 mensajes de servicio al mes gratis por número** (no acumulables).                          |
| Plantillas de utilidad (avisos de pedido/entrega)                          | $0.0085                      | ~$0.1565 MXN      | Se cobran por mensaje entregado (incluso dentro de la ventana de 24 h desde oct 2026).                      |
| Plantillas de autenticación (OTP)                                          | $0.0085                      | ~$0.1565 MXN      | No aplica a la operación comercial de Celebra-me.                                                           |
| Plantillas de marketing (promociones o reactivación fuera de 24 h)         | $0.0397                      | ~$0.7298 MXN      | Requieren aprobación previa de Meta y permiso del cliente.                                                  |
| Puntos de entrada gratuitos (anuncios Click-to-WhatsApp / botón de Página) | $0.0000, hasta 7 días        | $0.00 MXN         | Si se contesta dentro de 24 h, se abre una ventana gratuita de hasta 7 días. No cubre al asistente de Meta. |

> **Nota sobre facturación y método de pago:** Meta permite facturar en USD o MXN (se fija al crear
> la cuenta de WhatsApp Business) mediante tarjeta de crédito Visa o Mastercard (no acepta PayPal ni
> American Express). Queda **sin comprobar** si Meta exige registrar la tarjeta desde el primer día
> al dar de alta un número propio (como indicó su soporte automático) o solo al superar los 1,000
> mensajes gratuitos del mes (como dice la página de precios).

### Ejemplos mensuales en pesos mexicanos (MXN)

Se suman el costo de Meta y el mantenimiento mínimo de un chip prepago en México (~$100 a $150 MXN
al mes para conservar activa la línea). Infraestructura adicional en Cloudflare y Supabase: **$0
MXN** dentro de los planes actuales de Celebra-me.

| Escenario mensual                                     | Mensajes enviados por Celebra-me                                                                                  | Pago estimado a Meta                   | Chip prepago   | Total mensual estimado   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------- | ------------------------ |
| **Bajo (arranque / operación actual)**                | 80 chats × 6 respuestas = 480 mensajes de servicio (sin plantillas fuera de 24 h)                                 | **$0 MXN** (caben en los 1,000 gratis) | ~$100–$150 MXN | **~$100 a $150 MXN/mes** |
| **Medio (crecimiento orgánico)**                      | 250 chats × 6 respuestas = 1,500 mensajes de servicio (500 excedentes × $0.1565) + 50 utilidad + 30 marketing     | ~$78 + $8 + $22 = **~$108 MXN**        | ~$100–$150 MXN | **~$210 a $260 MXN/mes** |
| **Medio (con 40 % desde anuncios Click-to-WhatsApp)** | 600 respuestas en ventana gratis de anuncios + 900 orgánicas (caben en 1,000 gratis) + 50 utilidad + 30 marketing | ~$0 + $8 + $22 = **~$30 MXN**          | ~$100–$150 MXN | **~$130 a $180 MXN/mes** |

---

## 6. Qué se pierde al no usar el número desde la app del celular

Un número registrado en Cloud API **no puede abrirse ni usarse en la app WhatsApp ni en WhatsApp
Business del celular** (tampoco en WhatsApp Web). Al operarlo solo desde la bandeja propia se
pierde:

1. **El Meta Business Agent en ese número:** el asistente configurado en
   `docs/operations/whatsapp-agent.md` no se traslada solo. En el número actual se conserva si no se
   migra; en el número nuevo no habrá respuestas automáticas 24/7 ni seguimiento a las 3 horas hasta
   activar el asistente de Meta para la API (de pago, elegibilidad sin comprobar) o construir uno
   propio.
2. **Notificaciones push nativas y respuesta inmediata desde el bolsillo:** para leer o contestar
   hay que entrar al panel web de Celebra-me (que exige sesión de administrador con MFA o
   dispositivo confiable) y depender del aviso ligero que se implemente.
3. **Funciones nativas de la app:** llamadas de voz y video, estados de WhatsApp, catálogo de
   productos dentro de la app, etiquetas nativas, respuestas rápidas de la app y envío rápido de
   notas de voz.
4. **Libertad para retomar chats después de 24 horas:** en la app se puede escribir a un cliente
   días después sin restricciones; en la API, si pasaron más de 24 horas desde el último mensaje del
   cliente, Meta bloquea el texto libre y exige una plantilla aprobada y de pago.
5. **Simplicidad de un solo número:** mientras el número actual siga en la app, habrá dos números
   activos (el personal/actual y el de la API) y habrá que cuidar que el chip nuevo no pierda línea
   por falta de recarga.

---

## 7. Requisitos de seguridad, operación y privacidad

Antes de conectar un número real (y antes de guardar el primer mensaje de un cliente), deben quedar
resueltos todos estos puntos (combinando `docs/WHATSAPP-CLOUD-API.md` y la arquitectura de
Celebra-me):

1. **Firma criptográfica del aviso (`X-Hub-Signature-256`):** el endpoint
   `POST /api/webhooks/whatsapp` debe leer los bytes crudos del cuerpo antes de parsear JSON,
   calcular HMAC-SHA256 con el App Secret de Meta y comparar en tiempo constante
   (`timingSafeEqual`). Cualquier petición sin firma válida se rechaza con `401`/`403`.
2. **Dirección fija con HTTPS válido:** usar `https://www.celebra-me.com/api/webhooks/whatsapp` en
   Producción (TLS gestionado por Cloudflare). Nunca usar túneles temporales fuera de pruebas
   locales.
3. **Respuesta rápida, idempotencia y desorden:** responder `200 OK` lo antes posible (Meta
   reintenta hasta 7 días ante fallos o timeouts), deduplicar mensajes entrantes por `wamid` con
   restricción única en Supabase y estados por `(wamid, status)`, ordenar el hilo por marca de
   tiempo del mensaje y contemplar avisos de hasta 3 MB.
4. **Suscripción por cuenta y alta del número propio:**
   - El chip debe ser propio, con lada válida, capaz de recibir SMS o llamada de verificación, sin
     cuenta activa en WhatsApp ni suspensión previa.
   - Registrarlo por API (`POST /<PHONE_NUMBER_ID>/register`) con un **PIN de 6 dígitos**
     (verificación en dos pasos obligatoria; límite de 10 intentos cada 72 h) que guarda únicamente
     Paco.
   - Comprobar explícitamente que la app esté suscrita a la cuenta de WhatsApp
     (`GET /<WABA_ID>/subscribed_apps`) además del campo `messages`.
5. **Credenciales y control de acceso:**
   - Usar un **Usuario del Sistema (System User)** exclusivo para WhatsApp con permisos mínimos
     (revocar un usuario del sistema anula todas sus claves). Si la clave tiene caducidad de 60
     días, registrar recordatorio de renovación.
   - Guardar App Secret, Verify Token, Access Token y Phone Number ID únicamente en secretos de
     Cloudflare Workers (`scripts/ops/cloudflare-worker-secrets.ts`), nunca en código, commits ni
     documentos.
   - Proteger los endpoints de lectura y envío de la bandeja con `requireAdminStrongSession` y
     `requireAdminMutationAccess` (`src/lib/server/authorization.ts`), rate limits y políticas RLS
     cerradas en Supabase.
6. **Conservación (retención) de chats y derechos ARCO:**
   - **Propuesta de retención:** conservar mensajes de prospectos sin pedido durante **12 meses**
     desde el último mensaje y borrarlos automáticamente mediante el cron diario
     (`src/lib/server/scheduled-jobs.ts`); en clientes con pedido, conservar los mensajes **12
     meses** (o hasta concluir la relación comercial más 2 años si se decide alinear con la sección
     8 de `src/pages/privacidad.astro`, manteniendo siempre el registro de pedidos separado).
   - **Adjuntos:** Meta borra los archivos entrantes a los 7 días; si se descargan a R2 privado,
     aplicarles la misma purga automática.
   - **Derechos ARCO:** habilitar el borrado o exportación de chats por `user_id` de Meta y por
     `phone_e164`, siguiendo el patrón de `src/lib/commercial/consent-withdrawal.service.ts`.
   - **Clientes con nombre de usuario:** Meta puede omitir el teléfono (`wa_id` y `from`) si el
     cliente usa nombre de usuario y su número no está disponible. Cada chat se guarda por el
     `user_id` que llega en todos los avisos, y el teléfono queda como dato opcional; sin teléfono,
     el cliente se enlaza a mano. El `user_id` cambia si la persona cambia de número.
7. **Cambio obligatorio en el aviso de privacidad (`src/pages/privacidad.astro`):**
   - Actualizarlo **antes** de recibir mensajes reales para informar: qué datos de WhatsApp se
     reciben y almacenan (número, nombre de perfil, mensajes y archivos enviados), para qué se usan
     (atención comercial y seguimiento de pedidos), cuánto tiempo se conservan, qué proveedores los
     procesan (Meta Platforms, Inc. como canal de mensajería, Cloudflare y Supabase para alojamiento
     y almacenamiento) y cómo ejercer derechos ARCO.
   - **Regla de IA (si se agrega en el futuro):** revisar la sección 4.7 de los Términos de Meta
     para WhatsApp Business Platform; no se permite usar chats de WhatsApp para entrenar modelos de
     IA de terceros.

---

## 8. Fuentes de Meta (consultadas el 28 de diciembre de 2026)

- [Precios de WhatsApp Business Platform (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- [Precios de la plataforma (WhatsApp Business)](https://business.whatsapp.com/products/platform-pricing)
- [Meta Business Agent para la API: requisitos (Meta)](https://developers.facebook.com/documentation/meta-business-agent/overview)
- [Identificador `user_id` y nombres de usuario (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids)
- [Números de teléfono y estados (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers)
- [Registro de un número propio (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration)
- [Webhooks: reglas generales (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)
  y
  [cómo crear el receptor (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)
- [Suscripción por cuenta (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/manage-webhooks)
  y
  [archivos recibidos (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media)
- [Claves de acceso y Usuarios del Sistema (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens)
- [Coexistencia (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)
- [Términos de la plataforma WhatsApp Business (Meta)](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform)

---

## 9. Decisión que le toca a Paco

Con estos costos (~$100 a $260 MXN/mes entre chip y Meta), el esfuerzo de 6 a 9 días-persona y el
hecho de que la v1 no trae asistente automático ni llamadas/notificaciones nativas en la app,
**¿cómo quieres proceder con el WhatsApp de Celebra-me?**

1. **Construir la bandeja mínima en `Ventas` con un número aparte (Recomendada si ya quieres separar
   el número y centralizar chats en el panel):** se aprueba el alcance v1, compras un chip dedicado
   (manteniendo tu número actual en la app con su asistente), se actualiza `/privacidad` y se
   construye por fases antes de conectar el chip real.
2. **No construir por ahora y seguir con la app WhatsApp Business:** cero trabajo de desarrollo y
   cero costos adicionales; se conserva el Meta Business Agent 24/7 y se reevalúa cuando el volumen
   de chats o un segundo asesor justifique la bandeja.
3. **Evaluar un proveedor intermediario (BSP / Tech Provider):** pagar una renta mensual a cambio de
   no construir la bandeja ni perder la app móvil (o habilitar coexistencia con el mismo número).

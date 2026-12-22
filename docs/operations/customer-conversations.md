# Customer Conversations

How the WhatsApp, Messenger and Instagram chats of Celebra-me become CRM data without connecting the
WhatsApp API, paying a provider or storing a message. The WhatsApp assistant itself is documented in
[`whatsapp-agent.md`](whatsapp-agent.md).

## 1. What is stored, and what never is

One row per lead and channel in `lead_conversations`; registering the same chat again updates it.

| Stored                                                        | Never stored or sent to the server |
| ------------------------------------------------------------- | ---------------------------------- |
| First and last message (when), and who wrote last             | Text of the messages               |
| Last message of the customer (when)                           | Audios, photos, videos, documents  |
| Handoff to a person and first answer after it (when)          | Names and phones of guests         |
| Topics, from a closed list, and the day the chat was captured | The exported `.txt` or `.zip` file |

- The export is read in the browser (`src/lib/commercial/chats/`). The API
  (`POST /api/dashboard/commercial/lead-conversations`) uses a strict schema: a body with any other
  field is refused, and the table has no free-text column.
- Only administrators can save or read a summary, with the same checks as every route under
  `/api/dashboard/commercial`.
- Registering a chat does not change the marketing consent and sends nothing to Meta.
- Retention: the commercial relationship plus two years, like the contact data. See
  [Retention](../domains/tracking/commercial-attribution.md#retention).
- No AI reads the chats. Meta's terms for the API forbid training AI with its data and do not make
  clear whether chats may be sent to an outside AI, so the rules are fixed.

## 2. How a chat is read

- **Files:** `.txt` and `.zip` from Android and iPhone, 12 or 24 hours, day/month dates. A file that
  is not understood is refused as a whole and nothing is saved.
- **Who is Celebra-me:** the sender who said «te paso con un asesor» is proposed; the owner can
  change it. The first message of the business after that sentence counts as the owner's answer,
  because the assistant stops answering there. With several handoffs, the last one counts.
- **Topics:** rules in `chat-topics.ts`, only over what the customer wrote: price, style or colors,
  demos, a demo that does not open, delivery time, audio, referral, event in 7 days or less, and
  events without a demo of their own (baby shower, first communion).
- **Whose chat it is:** first the `CM-` folio written in the chat, then the phone, then a choice by
  hand. The ad code never links a chat; it only fills in the origin of a new lead.
- **Lead channel:** `leads.channel` only knows `contact_form`, `whatsapp` and `manual`, so leads
  from Messenger and Instagram are created as `manual`.
- Everything can be corrected before it is saved. Messenger and Instagram give no file: the same
  form is filled in by hand.

## 3. Registrar un chat (pasos de Paco, el dueño)

1. En el celular, abra el chat en WhatsApp Business: ⋮ (Android) o el nombre del contacto (iPhone) >
   **Exportar chat** > **Sin archivos**. Guarde el archivo.
2. En el panel, abra **Ventas > Herramientas > Registrar un chat** y elija el archivo.
3. Revise quién es Celebra-me, las fechas, los temas y la ficha. Corrija lo que haga falta.
4. Toque **Guardar chat**. El resumen queda en el panel de ese cliente, en «Chats».
5. Borre del celular el archivo exportado: trae la conversación completa.

## 4. Meta Business Suite (pasos de Paco, el dueño)

### Respuesta instantánea en Messenger e Instagram

El asistente solo contesta WhatsApp, pero los anuncios también llevan a Messenger e Instagram.

1. Abra Meta Business Suite > **Bandeja de entrada** > **Automatizaciones** > **Respuesta
   instantánea**.
2. Marque solo **Messenger** e **Instagram**. No conecte el número de WhatsApp a esa bandeja (vea la
   sección 5).
3. Pegue este texto y guarde:

   ```text
   ¡Hola! Gracias por escribir a Celebra-me. La Invitación Completa cuesta $999 MXN, sin anticipo, y se entrega en 2 a 3 días hábiles. Para ver una demo de tu evento, escríbenos por WhatsApp:
   https://www.celebra-me.com/api/whatsapp?text=Hola%2C%20vengo%20de%20Messenger
   Si prefieres seguir por aquí, dinos qué celebras y la fecha.
   ```

4. Desde otra cuenta, mande un mensaje de prueba a la página y otro al Instagram. Cada uno debe
   recibir el texto y el enlace debe abrir WhatsApp.

> **El precio vence el 31 de enero de 2027.** Ese día cambie el texto por el precio vigente en
> [`promo-campaign.data.ts`](../../src/data/promo-campaign.data.ts), el mismo que muestra
> <https://www.celebra-me.com>.

### Público para volver a anunciar

1. En Meta, abra **Públicos** > **Crear público** > **Público personalizado** > **Página de
   Facebook** y elija «Personas que enviaron un mensaje a tu página».
2. En el panel, abra **Ventas > Herramientas > Archivo de clientes para Meta**, descargue el archivo
   y súbalo como público de lista de clientes.
3. En el conjunto de anuncios, incluya el primer público y **excluya** el segundo, para no anunciar
   a quien ya compró.

## 5. Future connection to the WhatsApp API (board task T558)

Paused until 2027-01-15. Checked on 2026-12-22; check again before connecting.

- Connecting the number means deleting the assistant, even when it is turned off (respond.io,
  360dialog and Dualhook say so).
- It brings up to 180 days of history, once, and it has to be requested in the first 24 hours.
- Do not connect the number to the Meta Business Suite inbox: that also blocks the connection.
- 360dialog costs US$59 a month per number. Going direct with Meta has no monthly fee, but it needs
  business verification and app review.
- Meta gives 1,000 free service messages a month per number.
- Paco (the owner) chose to go direct with Meta on 2026-11-05; the comparison of 2026-12-17
  recommends 360dialog. The decision is Paco's.

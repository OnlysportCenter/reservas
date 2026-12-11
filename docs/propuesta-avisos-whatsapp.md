# Propuesta: avisos por WhatsApp al anular una clase

_Propuesta, nada implementado. 11-dic-2026. Estado: pendiente de que Rafa decida._

**Objetivo:** si Rafa no puede dar clase, desde el panel de admin pulsa «Anular clases y avisar», marca las horas (p. ej. 19:30, 20:30 y 21:30) y a los socios apuntados les llega un WhatsApp desde el número del centro (el de WhatsApp Business que ya usa).

**Resumen:**
- Se puede usar **el mismo número** con la app y con la API a la vez (se llama *coexistencia*). En España está disponible.
- Hace falta un **proveedor tecnológico** (Meta no ofrece un alta directa para esto). Kapso tiene un plan gratis.
- Cuesta **0,0166 € por mensaje** (más IVA si aplica): unos **2 € al mes** con dos anulaciones.
- El cuello de botella no es la técnica: **solo 4 de 171 socios activos tienen el móvil en la app**. Lo primero es pedirles el móvil y su permiso.
- Lo que se pierde en el móvil: **las listas de difusión** (pasan a solo lectura) y los mensajes temporales. Hay que abrir la app al menos cada 13 o 14 días.

Leyenda de fuentes: **[V]** comprobado hoy en la fuente oficial · **[SV]** fuente secundaria o sin verificar · **[M]** de memoria.

---

## 1. Coexistencia: el mismo número en la app y en la API

**¿Se puede?** Sí. Meta permite conectar a la Cloud API un número que ya se usa en la app WhatsApp Business. Los chats 1 a 1 se ven en los dos sitios, y lo que se manda desde la app sigue siendo gratis. [V] (Meta, «Onboard WhatsApp Business app users», 11-dic-2026)

**España:** la coexistencia se amplió el 23-oct-2025 al Espacio Económico Europeo, la UE y el Reino Unido. España no sale nombrada, pero es UE. [V] (changelog de la WhatsApp Business Platform, 11-dic-2026)

**Requisitos:**
- App WhatsApp Business 2.24.17 o superior. [V] (Meta)
- Que el alta la haga un **Solution Partner o un Tech Provider** con el flujo *Embedded Signup*: el centro escanea un QR desde la app. [V] (Meta)
- La cuenta de la app tiene que llevar al menos 7 días activa (se recomiendan 30). El número no puede estar conectado a la bandeja de Meta Business Suite ni a Business AI, y no puede tener activados los «mensajes de marketing». [SV] (documentación de 360dialog, 11-dic-2026)
- Hay 24 horas para sincronizar los contactos y el historial (últimos 180 días, sin grupos). [V] (Meta)

**Lo que se pierde o cambia en el móvil del centro:**
- **Listas de difusión:** se desactivan y las que ya hay quedan en solo lectura. [V] (Meta)
- Mensajes temporales, «ver una vez» y ubicación en tiempo real en los chats 1 a 1. [V] (Meta)
- Los grupos no se sincronizan con la API (en el móvil siguen funcionando). [V] (Meta)
- **Dispositivos vinculados:** se desvinculan al conectar. Se pueden volver a vincular los compatibles, pero **WhatsApp para Windows** y WearOS no lo son. [V] (Meta)
- Hay que **abrir la app** con frecuencia: Meta desconecta si el móvil principal pasa unos 14 días inactivo [V]. 360dialog dice que hay que abrirla al menos cada 13 días [SV]. **No desinstalar la app**: se desconecta. [SV] (360dialog)
- El horario y la respuesta automática de la app no figuran entre lo que se pierde. No lo he podido confirmar en la documentación oficial: probarlo tras el alta. [SV]
- Velocidad: 20 mensajes por segundo, de sobra. [V] (Meta)
- Kapso avisa de que la coexistencia es «menos estable» que un número dedicado a la API. [SV] (docs de Kapso)

> **Pregunta para Rafa:** ¿usas ahora listas de difusión en el WhatsApp del centro o WhatsApp en un PC con Windows? Si es así, dejarían de funcionar como hasta ahora.

**¿Directo con Meta o con un proveedor?**
- La documentación oficial pide ser Solution Partner o Tech Provider para el alta en coexistencia [V]. Para hacerse Tech Provider uno mismo hace falta verificar la empresa, pasar la revisión de la app y la verificación de acceso de Meta [M]: es mucho papeleo para un solo número. En los foros de desarrolladores de Meta hay hilos preguntando si una empresa puede darse de alta a sí misma, sin respuesta clara. [SV]
- **Recomendación: Kapso, plan Free.** Cuesta 0 $ al mes, incluye 2.000 mensajes al mes y 1 número. Las tarifas de Meta van aparte, a precio de coste o pagadas directamente a Meta. [V] (kapso.com/pricing, 11-dic-2026) La coexistencia con la app aparece en sus guías. [SV] (docs de Kapso)
- **Otras opciones:** 360dialog admite la coexistencia, pero exige una cuenta y un plan de pago (precio no comprobado) [SV]. Twilio: no he comprobado si la admite.

## 2. Precio en España

- **Una plantilla de utilidad (utility) a España cuesta 0,0166 €.** Una de marketing, 0,0585 €. Es la tarifa en EUR vigente desde el 1-oct-2026, y la del 1-ene-2027 tiene el mismo precio. [V] (hojas de tarifas de Meta descargadas de developers.facebook.com/docs/whatsapp/pricing el 11-dic-2026; 0,02 $ en USD)
- **¿Utility o marketing?** Utility es lo que no tiene intención promocional y es concreto del usuario o importante para él [V] (guía de categorías de plantillas de Meta). Un aviso de «tu clase queda anulada» encaja, aunque la guía no pone ejemplos de reservas: lo decide Meta al revisar la plantilla. **Si la plantilla lleva algo promocional, Meta la pasa a marketing**, con un día de aviso si ya estaba aprobada. [V]
- **¿Mensajes gratis?** Para este uso, no:
  - Desde el 1-oct-2026, las plantillas de utilidad se cobran también dentro de la ventana de 24 horas. [V] (Meta, pricing)
  - Los 1.000 mensajes gratis al mes por número son de *servicio*, es decir, respuestas libres a quien te ha escrito. No cubren plantillas. [V]
  - Lo que se manda a mano desde la app sigue siendo gratis. [V]
- Los tramos por volumen empiezan en 100.000 mensajes, así que no afectan. [V]
- **Mes típico:** una o dos anulaciones de 3 grupos, unos 60 mensajes cada una.
  - 60 × 0,0166 = **1,00 €** por anulación.
  - 120 × 0,0166 = **1,99 €** al mes, más IVA si Meta lo aplica (no comprobado; depende de si factura con NIF intracomunitario).
  - Kapso Free: 0 €.
  - **Total: unos 2 € al mes.** Y solo se cobra lo entregado. [V]

## 3. Requisitos legales y de Meta

- **Cuenta de Meta Business (portfolio):** es posible que ya exista por Instagram. Hay que añadir un método de pago en WhatsApp Manager. [V] (Meta: desde el 30-sep-2026 hace falta método de pago)
- **Verificación de la empresa: no es obligatoria para empezar.** Un portfolio nuevo puede escribir a 250 personas distintas cada 24 horas, y con verificar sube a 2.000 [V] (Meta, messaging limits). Con 60 por anulación basta con 250. Verificar ayuda, pero puede hacerse después: pide los datos fiscales y un documento con el nombre y la dirección [M].
- **Nombre visible:** en coexistencia no se revisa automáticamente. 360dialog menciona Meta Verified si se quiere la revisión. [SV]
- **Plantilla:** hay que enviarla a aprobación. Suele tardar de minutos a 24 horas [M]. Propuesta de texto, sin nada promocional:
  > Hola {{1}}, la clase de {{2}} del {{3}} a las {{4}} queda anulada. Motivo: {{5}}. Te hemos devuelto la clase en la app. Onlysport Center.
- **Consentimiento según la política de WhatsApp:** solo se puede escribir a quien te ha dado su número y te ha dado permiso para recibir mensajes. Cómo conseguir ese permiso lo decide la empresa. Hay que respetar cualquier petición de baja, venga por WhatsApp o por otra vía. [V] (Política de WhatsApp Business, actualizada el 23-sep-2026)
- **RGPD** [M, conviene que lo revise la gestoría o quien lleve la protección de datos]:
  - Una casilla **aparte y sin marcar**: «Quiero recibir avisos del centro por WhatsApp (anulaciones y cambios de clase)».
  - Guardar la fecha, la hora y la versión del texto aceptado.
  - Poder darse de baja desde la app y también respondiendo «BAJA».
  - Añadir a la cláusula informativa que el aviso pasa por WhatsApp (Meta) y por el proveedor (Kapso) como encargados del tratamiento, con transferencia fuera de la UE si aplica.
  - Usar el canal solo para avisos de servicio: nada de promociones, o la plantilla pasaría a marketing y haría falta otro consentimiento.

## 4. Diseño en la app

### 4.1 Móvil y permiso del socio
- **Base de datos:**
  - En `members` hay que añadir:
    - `whatsapp_optin boolean default false`
    - `whatsapp_optin_at timestamptz`
    - `whatsapp_optin_text text` (la versión del texto aceptado)
    - `whatsapp_optout_at timestamptz`
  - `phone` ya existe: guardarlo normalizado (+34XXXXXXXXX) y validarlo (9 cifras, empieza por 6 o 7).
- **En el perfil del socio:** campo «Móvil» y la casilla de WhatsApp, sin marcar.
- **A los que ya están** (167 de 171 no tienen móvil):
  - Al entrar en la app, una tarjeta que se puede cerrar: «¿Quieres que te avisemos por WhatsApp si se anula tu clase? Deja tu móvil». Botones «Sí, avisadme» y «Ahora no».
  - Si pulsan «Ahora no», vuelve a salir a los 30 días, como mucho dos veces.
  - En el panel, un contador: «X de 171 con WhatsApp activado».
- **Altas nuevas:** el móvil y la casilla, en el formulario de alta.
- **Baja:** desmarcar la casilla en el perfil. Si el socio responde «BAJA» al WhatsApp, el webhook lo apunta en `whatsapp_optout_at` (fase 2b).

### 4.2 Botón de admin «Anular clases y avisar»
- **Dónde:** en Agenda, sobre el día. Hoy ya existe `cancelSession()` (`js/store.js`), que cancela una sesión, devuelve la clase y avisa en la app y por correo.
- **Lo nuevo:**
  1. Elegir **varias sesiones del día** con casillas (19:30, 20:30, 21:30).
  2. Escribir el motivo (opcional; por defecto, «indisposición del entrenador»).
  3. Elegir los canales: WhatsApp, aviso en la app, correo (y push cuando exista). Vienen todos marcados.
  4. Confirmar con un resumen: «Se anulan 3 clases. Se avisará a 57 socios: 40 por WhatsApp, 17 por correo y en la app». Se avisa también a los de la lista de espera.
- **Lado servidor:** pasarlo a una función RPC `cancel_sessions(ids[], reason, channels)` con `security definer`, que solo puede usar el admin. En una sola transacción:
  - marca las sesiones como canceladas y devuelve las clases;
  - crea los avisos en la app;
  - mete los mensajes en las colas de correo y de WhatsApp.
- **Deshacer:** `restoreSession()` ya existe. Si se reactiva, se manda «al final la clase sí se hace» por los mismos canales (con una segunda plantilla de utilidad).

### 4.3 Envío, token y registro
- **El token nunca va en el front.** La clave de API de Kapso (o el token de Meta) va en los *Secrets* de Supabase Edge Functions. Es el mismo patrón que la función actual `enviar-correos`.
- **Nueva tabla `whatsapp_messages`** (cola y registro), con estos campos:
  - `id`, `user_id`, `to_phone`, `template`, `params jsonb`, `session_ids`;
  - `created_at`, `sent_at`, `provider_msg_id`;
  - `status` (queued, sent, delivered, read, failed) y `error`;
  - `fallback_done boolean`.
  - RLS: solo el admin la lee. Se borra a los 3 meses, como los correos.
- **Edge Function `enviar-whatsapp`:**
  - Se lanza justo después de la RPC (llamada desde el panel con el JWT del admin, que la función comprueba) y también por el cron de cada minuto como red de seguridad.
  - Toma los mensajes en cola y llama a la API de plantillas.
  - Guarda `provider_msg_id` o el error.
- **Edge Function `webhook-whatsapp`:**
  - Recibe los estados (entregado, leído, fallido) y las respuestas «BAJA».
  - Comprueba la firma del webhook.
- **Alternativa automática:** el socio sin móvil o sin permiso recibe correo y aviso en la app (y push cuando exista). Si el WhatsApp sale como `failed`, se mete en la cola un correo y se marca `fallback_done`.
- **En el panel:** «Envíos de WhatsApp», con la lista por anulación (entregado, leído, fallido, a quién se le mandó correo). Sigue la línea de la bandeja de correos que ya hay.

## 5. Alternativas, en breve

| Opción | Coste | Pega principal |
|---|---|---|
| **Push web de la app** | 0 € | En iPhone solo funciona si el socio **añade la app a la pantalla de inicio** (iOS 16.4 o superior) y acepta el permiso pulsando un botón [V] (WebKit). Mucha gente no la instala. En Android va bien. |
| **Lista de difusión manual** | 0 € | A mano y con la plantilla copiada. Solo llega a quien tiene **guardado el número del centro** en sus contactos [M]. Límite de unas 256 personas por lista [M]. **Con coexistencia, deja de estar disponible.** |
| **WhatsApp API (coexistencia)** | ~2 €/mes | Requiere el alta con un proveedor, el móvil y el permiso de cada socio, y perder las listas de difusión. |

Mi recomendación: **WhatsApp API como canal principal y el push web como complemento gratuito** para los que instalen la app. El correo y el aviso en la app quedan como base para todos.

## 6. Plan por fases

**Fase 1: recoger móviles y anular varias clases a la vez** (programador, 1,5 o 2 días). Sirve aunque no se haga WhatsApp.
- Campos de móvil y permiso, la tarjeta al entrar y el contador en el panel.
- La RPC `cancel_sessions` y el botón «Anular clases y avisar» (de momento, aviso en la app y correo).
- Cuando la app arranque en enero, que **Rafa lo pida en clase**: «actualizad el móvil en la app».

**Fase 2: WhatsApp** (programador, 2 o 3 días, cuando haya al menos un 40-50 % con permiso).
- 2a: tabla `whatsapp_messages`, Edge Function `enviar-whatsapp`, plantillas y pantalla de envíos.
- 2b: webhook de estados y de «BAJA», y el correo de respaldo cuando un WhatsApp falla.
- Prueba con 2 o 3 socios de confianza antes de usarlo de verdad.

**Fase 3 (opcional): push web** (programador, 1 o 2 días). El `sw.js` ya existe: faltan la suscripción, las claves VAPID en los secrets y el envío desde una Edge Function.

**Lo que tiene que hacer Rafa** (unas 1 o 2 horas repartidas, más las esperas de Meta):
1. Decidir si le compensa perder las listas de difusión y WhatsApp en Windows (ver la pregunta del apartado 1).
2. Comprobar o crear el portfolio de Meta Business (business.facebook.com) con su cuenta, y añadir un método de pago en WhatsApp Manager. Recordatorio: Jarvis no paga nada.
3. Crear la cuenta Free de Kapso y conectar el número con «WhatsApp Business App»: inicio de sesión con Facebook y QR desde el móvil del centro. Unos 30 minutos, con el programador al lado.
4. Revisar el texto de la plantilla y del consentimiento (y pasar la cláusula RGPD a la gestoría o a quien lleve la protección de datos).
5. Opcional, más adelante: verificar la empresa en Meta Business para pasar de 250 a 2.000 destinatarios al día.
6. Seguir abriendo la app de WhatsApp Business al menos cada 13 días, y no desinstalarla.

**Lo que hace el programador:** las fases 1 a 3, las migraciones SQL (en un archivo nuevo, como `6-whatsapp.sql`, que Rafa ejecuta en Supabase), las Edge Functions, el registro de envíos y la prueba con socios de confianza. **No se toca la base de datos real ni se despliega sin el visto bueno de Rafa.**

**Plazo total orientativo:** 1 o 2 semanas de calendario si Rafa hace el alta enseguida. El código, unos 4 o 5 días de trabajo. Lo lento será recoger los móviles de los socios.

---

## Fuentes (consultadas el 11-dic-2026)
- Meta, Onboard WhatsApp Business app users (coexistencia): https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users
- Meta, changelog de la WhatsApp Business Platform (coexistencia en EEE, UE y Reino Unido el 23-oct-2025): https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog/
- Meta, Pricing y hojas de tarifas (EUR, vigentes desde el 1-oct-2026, y las del 1-ene-2027): https://developers.facebook.com/docs/whatsapp/pricing
- Meta, categorías de plantillas: https://developers.facebook.com/docs/whatsapp/updates-to-pricing/new-template-guidelines
- Meta, límites de mensajes: https://developers.facebook.com/docs/whatsapp/messaging-limits
- Política de WhatsApp Business (actualizada el 23-sep-2026): https://whatsappbusiness.com/es-la/policy/
- 360dialog, coexistencia [SV]: https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence
- Kapso, precios: https://kapso.com/pricing · coexistencia [SV]: https://docs.kapso.ai/docs/how-to/whatsapp/coexistence-troubleshooting
- WebKit, Web Push en iOS 16.4: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Datos del centro: BD de reservas (solo lectura), 11-dic-2026. 171 socios activos (clientes sin fichas comodín), 4 con móvil y 163 con correo válido.

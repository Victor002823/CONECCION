# Bridge de Integración: Evolution API y Chatwoot

Este proyecto proporciona un middleware seguro en Node.js que conecta de forma bidireccional **Evolution API** (WhatsApp) con **Chatwoot** (Plataforma de soporte y chat en vivo). Facilita que los mensajes recibidos en WhatsApp aparezcan automáticamente en Chatwoot, y que las respuestas redactadas por los agentes en Chatwoot se envíen de vuelta a WhatsApp.

---

## 🏗️ Arquitectura de Integración

El middleware actúa como intermediario para procesar, validar, securizar y deduplicar las comunicaciones entre ambas plataformas:

```
┌─────────────────┐       (Webhook)       ┌────────────────┐       (API REST)       ┌───────────┐
│                 ├──────────────────────►│                ├───────────────────────►│           │
│  Evolution API  │                       │   Middleware   │                        │ Chatwoot  │
│   (WhatsApp)    │◄──────────────────────┤   (Node.js)    │◄───────────────────────┤           │
│                 │       (API REST)      └────────────────┘       (Webhook)        └───────────┘
└─────────────────┘                                                                 
```

---

## ⚙️ 1. Configuración en Evolution API

Para que Evolution API envíe los mensajes recibidos a nuestro middleware, debes configurar los Webhooks dentro de tu instancia de Evolution.

### Eventos Requeridos
Debes suscribirte al menos al siguiente evento:
*   `MESSAGES_UPSERT`: Gatillado cuando entra un nuevo mensaje o cuando se envía un mensaje desde el dispositivo.

### Configuración del Webhook en Evolution API
Puedes configurar el webhook enviando una petición `POST` al endpoint de configuración de Evolution API o a través de su panel gráfico.

*   **URL del Webhook (Estándar):** `http://<tu-servidor-middleware>:3050/webhooks/evolution`
*   **URL del Webhook (Con Cifrado de Extremo a Extremo):** `http://<tu-servidor-middleware>:3050/webhooks/evolution/encrypted`
*   **Método:** `POST`
*   **Headers de Autenticación:**
    *   Debes enviar la cabecera `apikey` con el valor idéntico al configurado en `WEBHOOK_SECRET_EVOLUTION` de tu archivo `.env`.
*   **Ajuste de Base64:** Si deseas transferir archivos multimedia como imágenes/videos, se recomienda configurar `base64: false` para que la API envíe URLs directas y optimizar el rendimiento.

---

## 💬 2. Configuración en Chatwoot

Para recibir respuestas de los agentes en Chatwoot y reenviarlas a WhatsApp, debes registrar un Webhook en la configuración de la bandeja de entrada o de tu cuenta.

### Pasos en Chatwoot:
1.  Ve a **Ajustes** ➡️ **Integraciones** ➡️ **Webhooks**.
2.  Haz clic en **Añadir nuevo Webhook**.
3.  Configura los siguientes campos:
    *   **URL del webhook:** `http://<tu-servidor-middleware>:3050/webhooks/chatwoot?token=<tu_token_chatwoot>` (sustituye con el valor de tu `WEBHOOK_SECRET_CHATWOOT`).
    *   **Eventos:** Selecciona únicamente `message_created`.
4.  Guarda el Webhook.

### Filtros en el Middleware:
El middleware filtrará automáticamente las peticiones de Chatwoot para procesar únicamente aquellas que cumplan con:
1.  `event === 'message_created'`
2.  `message_type === 'outgoing'` (respuestas del agente)
3.  `private === false` (ignora notas privadas internas del agente)

---

## 🔒 3. Seguridad y Cifrado de Extremo a Extremo (E2EE)

El middleware cuenta con dos capas principales de seguridad:

### Capa A: Autenticación e Integridad (Firmas HMAC-SHA256)
*   Tanto para Evolution API como para Chatwoot, el servidor calcula el hash de la carga útil recibida (raw body) utilizando el secreto precompartido correspondiente.
*   Si la firma calculada no coincide de manera exacta y en tiempo seguro (evitando ataques de sincronización mediante `crypto.timingSafeEqual`) con la firma en los headers (`X-Evolution-Signature` / `X-Chatwoot-Signature`), la petición es rechazada con un código `401 Unauthorized`.

### Capa B: Cifrado Simétrico AES-256-GCM
En entornos de alta seguridad donde la información no debe viajar expuesta, puedes transmitir payloads cifrados al endpoint `/webhooks/evolution/encrypted`.
*   **Esquema de Cifrado:** El emisor cifra el JSON de Evolution utilizando la clave de 32 bytes (`ENCRYPTION_KEY`) con el algoritmo de cifrado autenticado **AES-256-GCM**.
*   **Formato del Payload Cifrado:**
    ```json
    {
      "encryptedData": "iv_en_hexadecimal:auth_tag_en_hexadecimal:ciphertext_en_hexadecimal"
    }
    ```
*   **Acción del Middleware:** Al recibir esta estructura, el servidor descifra el contenido en memoria usando la clave secreta y el vector de inicialización (`iv`), valida el tag de autenticación para asegurar que los datos no hayan sido modificados, y procesa la petición de forma estándar.

---

## 🔁 4. Mecanismo de Deduplicación (Prevención de bucles)

Cuando el agente responde desde Chatwoot, el middleware envía el mensaje a WhatsApp a través de Evolution API. Inmediatamente después, WhatsApp procesa el mensaje y genera un evento de confirmación de envío (`fromMe: true`) que regresa al webhook del middleware.

Para evitar que el mensaje se reenvíe infinitamente a Chatwoot duplicándolo en la pantalla:
1.  Al enviar el mensaje por Evolution API, extraemos el identificador único (`messageId`) devuelto en la respuesta HTTP.
2.  Almacenamos temporalmente este `messageId` en un **Cache TTL** en memoria por 5 minutos.
3.  Cuando llega el evento `messages.upsert` de Evolution API:
    *   Si el mensaje tiene `fromMe: true` y el `messageId` **está** en el caché, se elimina del caché y se ignora silenciosamente.
    *   Si tiene `fromMe: true` pero el `messageId` **no está** en el caché, significa que el usuario envió el mensaje directamente desde el teléfono físico (no desde Chatwoot). En este caso, **sí** se sincroniza a Chatwoot como un mensaje saliente del agente.

---

## 📝 5. Variables de Entorno (`.env`)

```ini
# Puerto en el que corre el middleware
PORT=3050

# URL y Clave Global de Evolution API
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=tu_apikey_global_de_evolution
EVOLUTION_INSTANCE_NAME=nombre_de_tu_instancia

# Credenciales de Chatwoot
CHATWOOT_API_URL=https://app.chatwoot.com
CHATWOOT_API_KEY=tu_token_de_acceso_de_agente
CHATWOOT_ACCOUNT_ID=1
CHATWOOT_INBOX_ID=1

# Tokens de seguridad para validar llamadas entrantes (HMAC/Bearer)
WEBHOOK_SECRET_EVOLUTION=mi_secreto_para_evolution
WEBHOOK_SECRET_CHATWOOT=mi_secreto_para_chatwoot

# Clave hexadecimal de 32 bytes (64 caracteres) para el cifrado AES-256-GCM
ENCRYPTION_KEY=603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4
```

---

## 🚀 Endpoints de la API del Middleware

| Método | Endpoint | Descripción | Seguridad Requerida |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Chequeo de estado y salud de la aplicación | Ninguna |
| `POST` | `/webhooks/evolution` | Recibe mensajes en texto plano de Evolution API | ApiKey o Firma HMAC |
| `POST` | `/webhooks/evolution/encrypted` | Recibe payloads cifrados AES-GCM de Evolution API | ApiKey o Firma HMAC |
| `POST` | `/webhooks/chatwoot` | Recibe respuestas de los agentes de Chatwoot | Token query o Firma HMAC |

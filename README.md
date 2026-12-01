# KickLink para Minecraft

Aplicación Next.js y plugin Paper para vincular una cuenta de Kick y enviar mensajes desde Minecraft. El backend usa Supabase con una clave exclusivamente de servidor; los tokens OAuth se cifran con AES-256-GCM antes de guardarse.

## Requisitos

- Node.js 20.9 o posterior
- Proyecto Supabase
- Aplicación registrada en Kick con OAuth habilitado y una URI de callback HTTPS en producción
- Plugin Paper 1.21.11 configurado con el mismo `API_SECRET_KEY`

## Configuración

1. Ejecuta `supabase/schema.sql` en el SQL Editor de tu proyecto Supabase.
2. Copia `.env.example` a `.env.local` y completa todos los valores.
3. En Kick, registra `KICK_REDIRECT_URI` exactamente como la URL de callback del proyecto.
4. Genera secretos independientes. `TOKEN_ENCRYPTION_KEY` debe ser Base64 de exactamente 32 bytes; `SESSION_SECRET` y `API_SECRET_KEY` deben ser valores aleatorios robustos. No uses las claves de ejemplo.
5. Instala y ejecuta:

   ```sh
   npm install
   npm run dev
   ```

En Vercel, configura las mismas variables como Environment Variables y usa `https://tu-dominio/api/auth/kick/callback` como callback registrado y `KICK_REDIRECT_URI`.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Origen de la web; por ejemplo `https://kicklink.example.com` |
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave privada de servidor; nunca exponer en el cliente |
| `API_SECRET_KEY` | Secreto Bearer compartido únicamente con el plugin |
| `KICK_CLIENT_ID` | Client ID OAuth de Kick |
| `KICK_CLIENT_SECRET` | Client secret OAuth de Kick |
| `KICK_REDIRECT_URI` | URL de `/api/auth/kick/callback` registrada en Kick |
| `KICK_BROADCASTER_USER_ID` | ID del canal al que se envían los mensajes |
| `TOKEN_ENCRYPTION_KEY` | Clave Base64 de 32 bytes para AES-256-GCM |
| `SESSION_SECRET` | Secreto aleatorio de al menos 32 bytes para firmar la sesión web |

Para generar material criptográfico con Node.js:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Usa una salida independiente para cada clave. No añadas `.env.local` al repositorio.

## API para el plugin

Todas las llamadas del plugin requieren `Authorization: Bearer <API_SECRET_KEY>`.

- `POST /api/mc/request-code` — cuerpo `{ "mcUuid": "...", "mcUsername": "..." }`. Devuelve `{ "code": "ABC234", "expiresIn": 600 }`.
- `POST /api/mc/plugin-status` — consulta autenticada `{ "mcUuid": "..." }` para notificar en el juego cuando se complete la vinculación.
- `POST /api/kick/send` — cuerpo `{ "mcUuid": "...", "message": "Hola chat" }`. Acepta hasta 400 caracteres, no permite saltos de línea y limita cada jugador a un mensaje cada 3 segundos.

El plugin debe mostrar un enlace a `NEXT_PUBLIC_APP_URL/?code=<code>` junto con el código. Nunca envíes `API_SECRET_KEY` al cliente web ni lo incluyas en logs del servidor de Minecraft.

El plugin Paper está en [`minecraft-plugin/`](./minecraft-plugin/). Compílalo desde esa carpeta con `mvn package`, instala `target/ChatKickMC-Paper.jar` en `plugins/` y configura el secreto en `plugins/ChatKickMC/config.yml`. El plugin usa `/kicklink link` y `/kicklink chat <mensaje>` para evitar colisionar con el comando administrativo `/kick` de Minecraft.

Para dirigir los mensajes al canal Kick `diffrent`, configura `KICK_BROADCASTER_USER_ID=2922676` en las variables Production de Vercel y redepliega. El streamer no necesita vincular su cuenta: cada jugador autoriza su propia cuenta Kick, y el backend envía sus mensajes al ID de broadcaster configurado.

## OAuth, sesiones y tokens

El inicio genera un `code_verifier` y un `code_challenge` S256; `state`, verifier y código de Minecraft se guardan en una cookie HttpOnly, Secure en producción y de corta duración. El callback valida el estado, intercambia el código con Kick y consume el código de vinculación una sola vez, de forma transaccional. La cookie de sesión posterior contiene el UUID y una expiración firmados con HMAC-SHA-256; es HttpOnly y dura 30 días.

Los access y refresh tokens se cifran por separado con AES-256-GCM (IV aleatorio de 96 bits y etiqueta de autenticación de 128 bits). Cuando el access token va a caducar en menos de 60 segundos, `/api/kick/send` renueva los tokens y persiste el nuevo par cifrado antes de enviar el chat. Si Kick revoca el refresh token, el endpoint devuelve `401` y el jugador debe volver a vincular la cuenta.

Desvincular intenta revocar access y refresh token con `POST https://id.kick.com/oauth/revoke` y elimina la cuenta, los códigos de vinculación del jugador y su límite de envío. La eliminación local se completa aunque Kick no confirme la revocación; en ese caso la interfaz lo indica para que el jugador pueda revisar el acceso en Kick. La clave Supabase `service_role` solo se utiliza en rutas del servidor; RLS está habilitado y no hay políticas de acceso público.

## Consideraciones de producción

- Los códigos usan caracteres legibles, duran 10 minutos y solo pueden consumirse una vez.
- Configura HTTPS y conserva las cookies Secure activas en Vercel.
- Protege y rota los secretos; cambiar `TOKEN_ENCRYPTION_KEY` requiere volver a cifrar tokens antes del cambio o pedir a los jugadores que vuelvan a vincularse.
- Revisa los permisos y las reglas de la API de Kick para tu aplicación y canal.
- El límite por jugador se aplica atómicamente en Supabase para evitar envíos concurrentes.

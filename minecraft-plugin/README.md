# ChatKickMC para Paper

Plugin para Paper 1.21.11. Genera enlaces de vinculación por jugador y envía mensajes a través de la API de ChatKickMC. Requiere Java 21 o posterior en el servidor.

## Compilar

Desde esta carpeta:

```powershell
mvn package
```

El JAR queda en `target/ChatKickMC-Paper.jar`. Cópialo a la carpeta `plugins` del servidor Paper y reinicia el servidor.

## Configurar

1. Inicia el servidor una vez para que cree `plugins/ChatKickMC/config.yml`.
2. En `api-secret-key`, pon el mismo `API_SECRET_KEY` de Production en Vercel. No lo compartas con jugadores ni lo incluyas en el JAR.
3. Confirma que `api-base-url` sea `https://chatkickmc.vercel.app`.
4. Reinicia Paper.

El plugin no contiene ni necesita el `KICK_CLIENT_SECRET`; todo OAuth se realiza en la web.

## Comandos

- `/kicklink link` (alias `/klink link`): genera el código y muestra un enlace clicable.
- `/kicklink chat <mensaje>`: envía el mensaje al canal configurado en la API.
- `/kchat <mensaje>` (alias `/kc`): atajo directo para enviar un mensaje.

Minecraft completa `/kicklink` con `link` y `chat`; el contenido de los mensajes no se autocompleta. Si ya vinculaste tu cuenta, `/kicklink link` te confirma el usuario de Kick sin generar otro código.
Al enviar correctamente un mensaje, el plugin confirma en Minecraft el usuario de Kick y el texto enviado.

Después de autorizar Kick en el navegador, el plugin comprueba el estado durante un máximo de 10 minutos y avisa en el juego cuando la cuenta queda vinculada.

Los permisos `chatkickmc.link` y `chatkickmc.chat` son verdaderos por defecto; un administrador puede restringirlos con su plugin de permisos.

## Streamer destinatario

El destinatario se configura en Vercel, no en el plugin. Para el canal Kick `diffrent`, el `user_id` público es `2922676`; establece `KICK_BROADCASTER_USER_ID=2922676` en Production y redepliega. Cada jugador vincula su propia cuenta de Kick para enviar mensajes a ese canal. Si Kick rechaza un mensaje, el plugin ahora muestra el código HTTP y el detalle de error devuelto por Kick para facilitar el diagnóstico.

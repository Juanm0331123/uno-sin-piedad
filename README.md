# Sin Piedad

**Autor:** Juan Miguel León Gómez

El juego de cartas más bravo, en vivo y para jugar en familia o con el equipo de trabajo: castigos que se apilan, ruleta de color, manos que cambian de dueño y nocaut con 25 cartas. Cada persona juega desde su celular o su computador, y la pelea se transmite en la pantalla del **host**. Nadie instala nada.

![Un +10 encima de un +6 en la pantalla del host](docs/pelea.webp)

- Las reglas oficiales de *UNO Show 'Em No Mercy*, con sus 168 cartas, dibujadas de cero para este juego.
- Un ring en 3D en vivo: cartas con volumen, guantes, público y luces que cambian con el color en juego.
- De 2 a 12 personas en el ring y hasta 60 entre jugadores y tribuna. Si falta gente, se suman peleadores de la casa.
- Quien cae por nocaut pasa a la tribuna: ve cada jugada en vivo y manda emojis, frases, sillas y chanclas.
- Narrador, salsa brava y efectos propios.
- Inscripción opcional: la bolsa se calcula sola y es para quien gane el cinturón.
- Sin cuentas, sin anuncios y sin paquetes de npm por instalar. En la red de la casa funciona aunque no haya internet.

## Empezar

1. Instala [Node.js](https://nodejs.org/es/download) 20 o superior en el computador que hará de host.
2. Descarga el proyecto:

   ```bash
   git clone https://github.com/Juanm0331123/uno-sin-piedad.git
   cd uno-sin-piedad
   ```

   Sin Git: botón **Code**, **Download ZIP**, y descomprime la carpeta.
3. Enciéndelo:

   | Sistema | Cómo |
   |---|---|
   | Windows | Doble clic en `iniciar.bat` |
   | Mac | `npm start` |
   | Linux | `./iniciar.sh` o `npm start` |

Se abre `http://localhost:2416/host`, la pantalla del host. El host también puede jugar en otra ventana, con `http://localhost:2416`.

Falta un paso: **abrir la ruta para que los demás entren**.

## Abrir la ruta para los demás

Recién encendido, el juego puede estar visible solo para tu computador, porque el cortafuegos suele bloquear a los demás equipos. Quien haga de host, o el agente que le ayude, debe abrir el puerto **2416** según desde dónde vayan a jugar.

### Opción 1: todos en la misma red

Es la recomendada: todos conectados al mismo Wi-Fi o al mismo router que el host.

**Windows.** La primera vez aparece un aviso del cortafuegos: marca **Redes privadas** y permite el acceso. Si no apareció, abre PowerShell como administrador:

```powershell
New-NetFirewallRule -DisplayName "Sin Piedad" -Direction Inbound -Protocol TCP -LocalPort 2416 -Action Allow -Profile Private -RemoteAddress LocalSubnet
```

**Mac.** Si pregunta si `node` puede aceptar conexiones entrantes, elige **Permitir**.

**Linux.** Cambia `192.168.1.0/24` por tu red:

```bash
sudo ufw allow proto tcp from 192.168.1.0/24 to any port 2416    # Ubuntu, Debian y otros con ufw
sudo firewall-cmd --add-port=2416/tcp                            # Fedora y otros con firewalld, hasta reiniciar
```

Después, cada persona escanea el QR de la pantalla del host o escribe la dirección que aparece debajo, por ejemplo `http://192.168.1.10:2416`. Si el computador está en varias redes, la pantalla muestra una dirección por cada una.

### Opción 2: por internet

Sirve cuando alguien está en otra casa. Hace falta una dirección pública que llegue a tu computador, y lo más sencillo es un túnel. Con [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) solo el host instala algo:

1. Instala [Tailscale](https://tailscale.com/download) e inicia sesión.
2. Abre el túnel. La primera vez muestra un enlace para activar Funnel:

   ```bash
   tailscale funnel 2416
   ```

3. Copia la dirección que entrega, parecida a `https://mi-pc.mi-red.ts.net`, y enciende el juego con ella para que salga en el QR:

   ```bash
   UNO_URL=https://mi-pc.mi-red.ts.net npm start            # Mac y Linux
   ```

   ```powershell
   $env:UNO_URL="https://mi-pc.mi-red.ts.net"; npm start    # Windows, en PowerShell
   ```

También se puede redirigir el puerto TCP 2416 desde el router hacia el computador del host. Esa conexión va sin cifrar, y algunos proveedores de internet no la permiten.

Los túneles rápidos de Cloudflare (`trycloudflare.com`) no sirven aquí: [no admiten la conexión en vivo](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) (SSE) que usa el juego.

### Seguridad

- La pantalla del host solo funciona en el computador del host, también si hay un túnel.
- Cualquiera que tenga el enlace puede entrar a jugar. Compártelo solo con tu grupo.
- No configures el túnel para que cambie el encabezado `Host` a `localhost`.
- Abre el puerto solo a tu red, no a todo internet, si van a jugar en la misma casa.

### Cerrar la ruta al terminar

```powershell
Remove-NetFirewallRule -DisplayName "Sin Piedad"         # Windows
```

```bash
sudo ufw delete allow proto tcp from 192.168.1.0/24 to any port 2416
sudo firewall-cmd --remove-port=2416/tcp
tailscale funnel reset
```

### Si alguien no puede entrar

| Qué pasa | Qué revisar |
|---|---|
| Abre en el host, pero en ningún otro equipo | El cortafuegos del host. En Windows, que la red esté como **Privada** y que no haya una regla que bloquee **Node.js** porque se canceló el aviso. |
| Unos entran y otros no | Que todos estén en la misma red. Las redes de invitados suelen aislar los equipos. |
| El host tiene varias direcciones | Probar la otra. Cada una llega a una red distinta. |
| Equipos en redes distintas de una oficina | El router debe permitir el paso entre ellas. Si no, comparte un Wi-Fi desde el computador del host. |
| «Ya hay alguien que se llama…» | En la pantalla del host, tocar ese nombre y elegir **Liberar su puesto**. |

### Lista para quien lo configura, persona o agente

1. `node --version` muestra 20 o superior.
2. `npm test` termina sin fallas.
3. `npm start` imprime la dirección del host y las de los jugadores.
4. `http://localhost:2416/` responde 200 en el computador del host.
5. El cortafuegos permite TCP 2416 solo desde la red que va a jugar.
6. Otro equipo abre la dirección de los jugadores. Probarlo desde el mismo host no basta.
7. Abrirlo a internet necesita el permiso del dueño del computador.
8. La carpeta `datos/` tiene los nombres de quienes juegan: no se publica.

## Cómo se juega

1. Cada persona entra y escribe su nombre. Quien solo quiera ver toca **Prefiero solo mirar**.
2. El host escoge si es una sola mano o a puntos, y el tiempo por turno. Si quieren bolsa, escribe la **inscripción** y marca quién pagó.
3. El host presiona **Que suene la campana**.
4. En tu turno se iluminan las cartas que sirven: toca una y sale al ring. Si no tienes con qué, toca **Tomar**.
5. ¿No sabes qué hace una carta? Pasa el mouse por encima, o déjala presionada en el celular. También funciona con la última que jugaron.
6. Cuando te quede una sola, toca **¡Uno!** antes de que te pillen.

<p align="center"><img src="docs/celular.webp" alt="Tu turno, un castigo acumulado, la rueda de colores y la tribuna en el celular" width="860"></p>

En la pantalla del host, haz clic una vez al abrirla o recargarla: los navegadores no dejan sonar nada antes del primer clic.

![El cinturón y la tabla final](docs/cinturon.webp)

Las reglas completas, el valor de las cartas y lo que dura una mano están en [REGLAS.md](REGLAS.md). En el celular, el botón **Cartas** explica qué hace cada una.

La velada se guarda en `datos/velada.json`: si el computador se reinicia, sigue donde iba, incluso a mitad de una mano. **Reiniciar todo** borra personas, pagos y cinturones.

## Si se ve lento

El juego se acomoda solo: si el ring en 3D va lento, baja el detalle, y si el equipo no tiene aceleración de video lo cambia por una imagen del mismo ring. La partida no se interrumpe y las reglas son iguales.

Si un computador bueno muestra la imagen en vez del 3D, activa la **aceleración por hardware** en los ajustes del navegador y recarga la página.

Si el equipo tiene activada la opción de **reducir movimiento**, las cartas aparecen en su sitio sin volar y sin sacudir la pantalla.

## Ajustes

| Variable | Para qué | Si no se pone |
|---|---|---|
| `UNO_URL` | Dirección pública que se muestra en el QR | Solo las direcciones de la red local |
| `UNO_PUERTO` | Puerto del servidor | `2416` |
| `UNO_DATOS` | Carpeta de la velada, con `npm start` | `datos/` |

En Linux con systemd, `./iniciar.sh` deja el juego encendido como servicio:

```bash
systemctl --user stop uno-sin-piedad       # apagar
journalctl --user -u uno-sin-piedad -f     # ver los mensajes del servidor
```

Si tu computador necesita pasos propios de red, ponlos en `red.local.sh`: `iniciar.sh` lo ejecuta y Git lo ignora.

## Archivos

| Archivo | Contenido |
|---|---|
| `mesa.js` | Reglas: turnos, castigos, ruleta, cambios de mano, nocaut y los peleadores de la casa |
| `velada.js` | Personas, pagos, puntos, una mano tras otra y la tribuna |
| `servidor.js`, `red.js` | Servidor, conexión en vivo y direcciones de red |
| `publico/cartas.js`, `publico/ritmo.js` | El mazo y lo que dura cada animación: los comparten el servidor y las pantallas |
| `publico/pelea.js` | Lo que pasa en el ring: cada jugada, golpe y letrero |
| `publico/ring/hondo.js` | El ring en 3D: cámara, cartas en el aire y ajuste de detalle |
| `publico/ring/arena.js`, `guantes.js`, `naipes.js`, `cartel.js` | Lona, luces y público; guantes; cartas; letras y cinturón |
| `publico/ring/plano.js`, `publico/camara.js` | El mismo ring en imagen, para equipos sin aceleración de video |
| `publico/guia.js` | El letrero que explica cada carta |
| `publico/mano.js`, `publico/chispas.js` | Tus cartas; chispas, humo, fuego y papelillo |
| `publico/host.*`, `publico/jugador.*` | Pantallas del host y de cada persona |
| `publico/sonido.js`, `publico/voz/` | Efectos y música generados en el navegador; voz del narrador |
| `publico/cartas/` | Dibujos de las cartas |
| `herramientas/tres.js` | Piezas de three.js que lleva `publico/ring/tres.js` |
| `pruebas/` | Pruebas de las reglas, la velada, el servidor y la red |

El servidor decide todo: baraja, revisa cada jugada y lleva el tiempo. Cada pantalla recibe solo sus propias cartas; de los demás, apenas cuántas tienen.

## Licencias

El código tiene licencia [MIT](LICENSE). Lo que viene de otros autores conserva la suya:

- Motor 3D `publico/ring/tres.js`: [three.js](https://threejs.org), solo con las piezas que se usan: MIT.
- Emojis animados de `publico/emojis/`: [Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/), de Google: CC BY 4.0. Se achicaron para el juego.
- Objetos de `publico/objetos/`: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), de Microsoft: MIT, incluida en la carpeta.
- Tipografía Archivo, de Omnibus-Type: SIL Open Font License 1.1, incluida en `publico/fuentes/`.
- Generador de QR (`qr.mjs`) de Kazuhiko Arase: MIT.
- Voz del narrador sintetizada con Chatterbox Multilingual, de Resemble AI: MIT.
- Timbre y acento a partir de [Crowdsourced high-quality Colombian Spanish speech data set](https://www.openslr.org/72/) (OpenSLR 72), de Google: CC BY-SA 4.0. Las grabaciones de `publico/voz/` se comparten con esa misma licencia.

Las cartas, el ring, el cinturón y la música son propios de este juego.

UNO y *UNO Show 'Em No Mercy* son marcas de Mattel. Este es un proyecto personal y gratuito, sin relación con Mattel ni con su aval; no usa sus dibujos ni su logo.

## Autor

Juan Miguel León Gómez

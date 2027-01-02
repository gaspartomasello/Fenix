# Arquitectura

Fenix es un monorepo de npm workspaces con cinco paquetes. Las dependencias siempre apuntan
**hacia adentro**: las reglas del juego no conocen la red, el dibujo ni la base de datos.

```
                    ┌──────────────────────────┐
                    │      @fenix/shared       │  dominio puro + protocolo
                    └──────────────────────────┘
                      ▲          ▲          ▲
        ┌─────────────┴──┐  ┌────┴───────┐  ┌┴─────────────┐
        │ @fenix/content │  │ @fenix/art │  │              │
        │ mapas Tiled    │  │ pixel art  │  │              │
        └────────────────┘  └────────────┘  │              │
                ▲                  ▲        │              │
        ┌───────┴────────┐  ┌──────┴────────┴─┐            │
        │ @fenix/server  │◄─┤ @fenix/client   │ (solo el modo solo usa el servidor embebido)
        └────────────────┘  └─────────────────┘
```

Las reglas de capas están en `eslint.config.js` (`no-restricted-imports`): si un módulo importa
una capa que no debe, el lint falla.

## @fenix/shared

Código que cliente y servidor deben compartir exactamente. No tiene dependencias externas.

| Módulo                              | Contenido                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `domain/geometry`                   | `Position`, `Direction` (numeración del juego), pasos y distancias                                       |
| `domain/world`                      | `Terrain`, `TileMap`                                                                                     |
| `domain/rules`                      | Movimiento (`canStep`, tiempos de paso), chat (límites, limpieza)                                        |
| `domain/character`                  | Apariencia y validación de nombres                                                                       |
| `domain/items`                      | Catálogo de objetos, lugares del equipo, alcance y límites de mochila                                    |
| `domain/combat`, `domain/creatures` | Vitales, armas, armaduras, golpe y daño; catálogo de criaturas y botín                                   |
| `domain/skills`, `domain/magic`     | Habilidades (suben rápido al principio y de a 0,1 cerca de 100, con tope total) y hechizos con reactivos |
| `domain/economy`                    | Comerciantes y precios, recursos por objeto fijo, recetas de herrería                                    |
| `protocol`                          | Mensajes cliente↔servidor tipados y su codec con validación                                              |

Que `canStep` sea compartido es clave: el cliente predice con la **misma regla** que valida el
servidor, por eso las correcciones son raras.

## @fenix/art

Pixel art generado por código sobre un buffer RGBA (`PixelImage`), sin DOM: terreno con bordes
mezclados, personajes en 8 direcciones y objetos fijos, todo a resolución de pantalla (sin
agrandar). Lo usan el cliente (convertido a texturas)
y la herramienta que exporta los tilesets de Tiled.

Personajes y criaturas usan el motor de volumen (`volume.ts`): cada uno es un modelo 3D muy simple
(esferas, elipsoides, extremidades y planos) armado sobre un esqueleto animado (`humanoidRig`).
`Camera` lo gira según la dirección y lo inclina como la vista isométrica; `VolumeCanvas` lo pinta
pixel a pixel con profundidad, luz en cinco tonos (`ramp`), detalles pegados a la superficie
(`decal`: ojos, boca) y contornos. Los materiales son funciones que deciden el color de cada pixel
según su posición y normal en el modelo (cinturón, malla, pelo, pelaje). Las ocho direcciones salen
del mismo modelo, sin espejar, así el arma queda siempre en la mano derecha. Los personajes se
dibujan con el doble de detalle que el resto del arte y se muestran sin escalar (`CHARACTER_SCALE`).

El esqueleto de las personas está en `humanoid-rig.ts`: cada cuadro (`CharacterFrame`) es una pose
de piernas, brazos, giro de hombros, inclinación y peso; así se arman la caminata, la carrera, los
golpes de cada arma (`attackStyleFor`), el hechizo y los gestos de reposo. La cabeza
(`humanoid-head.ts`) es un cráneo ovalado con mandíbula, mentón y arco de las cejas, con los
peinados como máscaras sobre una cáscara de pelo. En el cliente, `Entity` guarda la acción en curso
(golpe o hechizo, según los mensajes del servidor) y si corre; `rendering/animation.ts` decide el
cuadro de cada momento y programa los gestos de reposo (`Fidgets`) para que lleguen cada tanto y
no se repitan seguidos.

La capa es una tela curva que cuelga de los hombros: en cada fila se aleja de la espalda lo
necesario para que las piernas no la atraviesen y vuela hacia atrás según `Rig.sway`. Los objetos
(`item-art.ts`) también son modelos de volumen, vistos desde arriba, en dos tamaños: en el suelo
y como ícono. La ventana de personaje (`PaperdollView`) detecta qué objeto hay bajo el puntero
comparando el dibujo con y sin cada pieza puesta. La usan la ventana propia (`EquipmentWindow`,
con casilleros que se pueden arrastrar y botones) y la de mirar a otros (`PaperdollViewer`,
que abre `WorldPaperdolls` con doble clic sobre una persona).

El mundo usa otra proyección del mismo motor (`WorldProjection`), la del juego: el suelo se ve como el
rombo de 44×44 del tile, sin achatarse, y la altura sube derecho en la pantalla. Así los objetos
fijos (`static-art.ts`: árboles, rocas, paredes, cercas, barriles, cajas, pozo, faroles, santuario,
forja, yunque) calzan con las baldosas y se iluminan igual que los personajes. El terreno
(`terrain-art.ts`) se pinta pixel a pixel con ruido periódico: se repite exacto en cada tile, así
los vecinos empalman sin costura; las variantes cambian el centro del tile y comparten los bordes.

Los árboles (`tree-art.ts`) crecen por ramificación, como en la naturaleza: un tronco (con raíces
que asoman) se abre en ramas madre y cada una se divide en hijas más finas, repartidas alrededor
de la madre con el ángulo áureo y con el grosor que manda la regla de Leonardo (la sección de la
madre es la suma de las de sus hijas). Las ramas se tuercen al azar y tiran hacia la luz o se
caen por su peso. Las hojas brotan en las ramitas de la punta, en matas chicas de borde recortado,
y se iluminan como una sola copa (más oscura adentro). Cada especie tiene su plan: roble (copa
ancha), pino (tronco único con pisos de ramas), ceibo (bajo, retorcido, con flores rojas), gomero
(troncos fundidos, aletones, ramas horizontales y raíces aéreas), sauce llorón (cortinas que
cuelgan), álamo (columna) y árbol seco (ramas quebradas). Todo con semilla: mismo árbol cada vez.

## @fenix/content

Datos del mundo editables con Tiled: el pueblo (`maps/`) y los tilesets generados (`tilesets/`).
Exporta los archivos como `unknown`; el servidor los valida al cargarlos. Ver
[MAPAS.md](MAPAS.md).

## @fenix/server

Servidor **autoritativo**: decide todo. El cliente solo envía intenciones.

```
infrastructure ──► application ──► domain
 (ws, http,        (casos de uso,   (Player, World:
  config, mapa)     puertos)          reglas puras)
```

- **domain/**: `Player` (movimiento con control de cadencia anti-speedhack), `World` (agregado
  raíz: mapa + jugadores + objetos, consultas por rango de visión), `WorldClock` (hora del
  mundo) e `Items` (reglas de objetos: alcance de 2 tiles, apilado, límite de mochila, un objeto
  por lugar del cuerpo, comer, beber, equipar). Sin dependencias de Node ni de red.
- **application/**: el núcleo (`kernel/`), una carpeta por funcionalidad (`features/<nombre>/`)
  con sus casos de uso y su módulo (`<nombre>.module.ts`), la fachada `GameApplication` y
  `game.ts`, la lista de módulos. Habla con el exterior solo mediante **puertos** (`Clock`,
  `IdGenerator`, `RandomSource`, `Notifier`, almacenes), lo que permite testear sin red. Ver
  «Módulos del servidor» más abajo.
- **infrastructure/**: adaptadores concretos.
  - `network/`: `GameSocketServer` (WebSocket, rate limit, heartbeat) y `SessionRegistry`
    (implementa `Notifier`).
  - `http/`: sirve el cliente compilado y `/health`.
  - `content/`: cargador de mapas de Tiled (valida y traduce), generador del continente
    (`procedural-map.ts`), caminos (`roads.ts`), lugares y criaturas por territorio
    (`places.ts`) y `buildWorld`, que junta todo con la mazmorra.
  - `system/`: reloj, ids, PRNG.
- **main.ts**: raíz de composición del servidor en red (HTTP + WebSocket).
- **embedded.ts**: segunda raíz de composición, sin red ni dependencias de Node, para correr el
  servidor dentro del navegador (modo solo). Es el único punto que el cliente puede importar
  (`@fenix/server/embedded`).

`ClientSession` concentra el ciclo de vida de un cliente (ingreso, mensajes, salida) y lo usan
los dos transportes, así el comportamiento es idéntico en red y en modo solo.

## @fenix/client

```
app (orquestación)
 ├── core       estado del juego y reglas del cliente (sin DOM ni Pixi)
 ├── network    adaptadores del puerto ServerGateway: WebSocket o servidor embebido
 ├── input      teclado/mouse → intenciones de movimiento
 ├── rendering  Pixi: proyección isométrica, terreno, personajes, cámara
 ├── assets     arte procedural (canvas puro, sin Pixi)
 └── ui         interfaz HTML: login, chat, barra de estado
```

- **core/** es el corazón: `ClientGame` aplica mensajes del servidor y acciones del jugador sobre
  `Entity`. `MovementPredictor` hace la predicción local. No importa Pixi, DOM ni red (lo
  verifica el lint), así que se testea en Node.
- **rendering/** solo **lee** el estado del core y lo dibuja. `TextureCache` es el único punto
  donde el arte generado (`assets/`) se convierte en texturas de Pixi.
- **ui/** usa DOM nativo, separado del canvas. Los componentes reciben callbacks; no conocen la red.
  Las ventanas (mochila, equipo) se arrastran y se cierran con la cruz o con clic derecho, como en
  Fénix; `DragController` implementa arrastrar y soltar con eventos de puntero, así funciona igual con
  mouse y con el dedo. Al empezar a arrastrar, el objeto se levanta (`DragSource.lift` lo esconde
  de la mochila, del personaje o del suelo) y vuelve a verse si se suelta donde no va o el servidor
  no lo acepta.
- **network/** elige el transporte al compilar: `WebSocketGateway` (online) o `EmbeddedGateway`
  (modo solo, `vite --mode solo`). Es la única capa que puede importar el servidor embebido; en
  el build online ese código ni siquiera se incluye.
- **app/GameSession** conecta todo y corre el loop: input → core → render.

## Flujo de un paso

```
Cliente                                   Servidor
───────                                   ────────
input: flecha → intención
ClientGame.requestStep
  MovementPredictor: canStep ✓
  mueve la entidad al instante  ──move{dir,mode,seq}──►  MovePlayer
                                                          Player.tryMove (cadencia + canStep)
                               ◄──moveAck{seq,pos}──      ✓ confirma al jugador
                                                          └─mobileMoved──► resto de jugadores
                               ◄──moveRejected{pos}──     ✗ corrige (el cliente vuelve atrás)
```

Los demás jugadores se interpolan entre tiles durante la duración del paso (400 ms caminando,
200 ms corriendo).

### Objetos

El cliente nunca mueve un objeto por su cuenta: envía `moveItem` (arrastrar y soltar) o
`useItem` (doble clic) y el servidor valida y responde. `ItemNotifications` reparte los cambios:
los del suelo a quienes los ven (`groundItems`), la mochila y el equipo a su dueño (`inventory`)
y lo que alguien tiene puesto a quienes lo ven (`playerEquipment`), que lo dibujan sobre el
personaje. Si algo no se puede, el jugador recibe el motivo en el chat.

### Combate

Jugadores y criaturas son **mobiles** (`Mobile`): tienen un `Combatant` con vida, maná, energía,
objetivo y turno de golpe. El cliente solo elige objetivo (`attack`); el golpe lo da el servidor en
`GameLoop.tick`, que la infraestructura llama cada 100 ms y que también:

- hace actuar a las criaturas (`creature-ai.ts`): buscan al jugador vivo más cercano dentro de su
  rango, lo persiguen y atacan; no entran a las zonas protegidas (los pueblos son seguros; las
  mazmorras no) y vuelven a su lugar si se alejan demasiado. Las que huyen se alejan con poca
  vida y las que lanzan hechizos guardan distancia;
- usa las habilidades de cada criatura (`abilities` en el catálogo, `creature-magic.ts`): veneno al
  morder, hechizos (y curarse), aliento de fuego, regeneración y resistencia mágica. Las que
  lanzan hechizos tienen inteligencia (`intelligence` en el catálogo: más fuertes, más maná),
  gastan el maná del hechizo, lo recuperan de a poco y, si reciben un golpe mientras conjuran,
  pierden la concentración y el hechizo falla;
- resuelve golpes con `resolveAttack` (acierto por destreza, daño del arma, la armadura absorbe);
- cada cuánto pega un jugador lo decide `swingDelayMs` (`shared/combat/swing-speed.ts`), como en
  Sphere: `15000 ÷ ((destreza + 100) × velocidad del arma)`. El `swingMs` de cada arma es lo que
  tarda con 40 de destreza (un personaje nuevo); con 100 pega un 30 % más rápido, y nunca más de
  un golpe por segundo. Como en OSI, cansado pega más lento: la destreza cuenta en proporción a la
  energía que le queda. Las criaturas pegan al ritmo de su catálogo;
  el arco dispara desde lejos y gasta una flecha por tiro;
- regenera vitales, guarda el botín dentro del cuerpo de las criaturas muertas y las hace
  reaparecer a los 30 s de que el cuerpo se deshaga;
- resucita a los fantasmas que llegan a 2 tiles del santuario.

`MobileNotifications` avisa vitales al dueño, vida y golpes (`swing`) a quienes ven al mobile.

### Cuerpos

El botín de una criatura es otra ubicación de los objetos (`corpse`): queda dentro de su cuerpo,
que es la misma criatura muerta. `Corpses` (capa de aplicación) recuerda qué cuerpo tiene abierto
cada jugador: `openCorpse` lo abre si está a 2 tiles, `lootAll` pasa todo a la mochila y cada
cambio (incluido arrastrar un objeto con `moveItem`) reenvía `corpse` a quienes lo miran. Con
botín dura 2 minutos; vacío (o ya revisado), 20 s. Al deshacerse se envía `corpseClosed` y lo
que quedaba se pierde.

El dibujo del cuerpo (`corpse-art.ts`) no es otro modelo: es el de la criatura viva en la pose
`dead`, girado entero antes de proyectarlo. `PosedProjection` envuelve la cámara de siempre con
una rotación y un corrimiento (y su inversa para la luz y las normales), así cada criatura nueva
tiene su cuerpo sin dibujar nada aparte: alcanza con decir cómo cae en `POSES` (de espaldas, de
costado, panza arriba o desplomada) y la altura de su centro. Lo que queda bajo el suelo no se
pinta (`VolumeCanvas` acepta un filtro de puntos). Los dibujos de criaturas reciben el lienzo por
una fábrica (`CanvasFactory`) para que el cuerpo use uno más ancho y bajo. Los espíritus
invocados (vórtice y elementales de aire, fuego y agua) no dejan cuerpo: se desvanecen. En el
cliente, al morir delante de uno se ven dos cuadros de la caída y el cuerpo queda en el piso,
debajo de lo que está parado.

### Habilidades y magia

Cada jugador tiene un `SkillSet` (valores en décimas). Al pelear, practica el arma y Tácticas (y
Anatomía con cada golpe que entra, y Parada si lo atacan con escudo); al regenerar maná,
Meditación; al lanzar, Magia. El acierto usa la fórmula del juego con las habilidades de ambos. El
daño del golpe se multiplica por Tácticas (60 %–100 %) y por Anatomía (hasta +50 %).
Del lado del mago, Evaluar inteligencia multiplica el daño de los hechizos (hasta +50 %, no las
curas ni el maná) y se practica con cada hechizo de daño que sale.

Los hechizos (`spell-catalog.ts`) van en ocho círculos: cada círculo fija maná, Magia
mínima y tiempo de lanzamiento, y cada hechizo dice a quién va (`self`, `beneficial`, `harmful` o
`location`) y qué hace (`SpellEffect`: daño, curación, atributos, cura, veneno, parálisis,
teletransporte, comida, drenar maná, protección, visión nocturna, daño en área, resurrección o
invocación).

Los **viajes** usan runas: un `Item` de tipo `rune` puede tener `mark` (lugar y nombre de la zona),
que viaja en los snapshots y se guarda con el personaje. Los hechizos de objetivo `rune` (Marcar,
Recordar, Portal) reciben `runeId`: Marcar graba el lugar (no en la mazmorra), Recordar devuelve
`moveTo` y Portal devuelve `gate`. `Gates` (aplicación) pone dos objetos fijos `moongate` en el
suelo (todos los ven con los objetos del suelo), los une, los cierra a los 30 s, y `MovePlayer`
manda al otro lado a quien pisa uno, igual que la entrada de la mazmorra. Lo `fixed` no se puede
mover.

El **sigilo** (`Stealth`, capa de aplicación; reglas en `skills/stealth.ts`): `Player.hidden`
guarda los pasos que le quedan (Sigilo) y, con Invisibilidad, cuándo se acaba. A uno escondido no
lo ve nadie: `MobileNotifications.watchers` devuelve solo a él mismo, `MovePlayer` no avisa sus
pasos, `World.isHidden` lo saca de lo que ven los demás al entrar o moverse, y las criaturas no lo
eligen ni lo siguen. Al esconderse, los demás reciben `mobileDisappeared`; al descubrirse,
`mobileAppeared`; y él, `hiddenChanged`. Lo descubren: atacar, lanzar, hablar en voz alta, recibir
un golpe o un hechizo de daño, correr o pasarse de pasos. `useSkill` usa Esconderse o Mirar.

Algunos hechizos **caen más tarde** (`delayMs`): la Explosión gasta el maná al lanzarla y estalla
2,5 s después. `resolveCast` devuelve `delayed` en vez de aplicar el daño, el ciclo del
juego lo guarda y `landDelayedSpell` lo aplica al vencer (con la tirada de Resistencia en ese
momento; cae aunque el objetivo se haya alejado, no si murió o se fue). Mientras tanto se puede
lanzar otro: la Columna de fuego tarda 2,25 s, así que lanzada enseguida cae junto con la
Explosión, si el jugador tiene buena mano.

Las **invocaciones** son `Creature` con dueño (`ownerId`) y vencimiento (`expiresAt`): atacan al
objetivo de su dueño o a quien lo ataque, si no lo siguen (pueden entrar al pueblo), lo que matan
cuenta para él, no reaparecen y se van cuando vencen, mueren o su dueño se desconecta. Hay como
mucho dos por jugador.

Los **atributos** (fuerza, destreza e inteligencia) se entrenan según el diseño del juego: cada uso de una
habilidad (`SkillSet` avisa a `Player`) puede subir uno de los suyos (`SKILL_STATS`), no muy
seguido, hasta 100 cada uno y 225 entre los tres. Se guardan con el personaje y cambian los
máximos de vida, maná y energía.

Lanzar (`castSpell`) valida libro (o pergamino), Magia mínima, maná, reactivos y objetivo, y gasta
todo de entrada (`startCast`); atacar con un hechizo a un inocente es un crimen, igual que con un
arma. El `GameLoop` resuelve el hechizo al terminar su tiempo (`resolveCast`): tirada de éxito
según Magia, Resistencia mágica del objetivo (reduce a la mitad daño o duración) y efecto. Un golpe
recibido mientras se lanza corta el hechizo, salvo con Protección. Los efectos visuales los dibuja
`EffectsLayer` en el cliente a partir de `spellEffect`.

Los **efectos que duran** viven en el `Combatant`: atributos subidos o bajados (que recalculan los
máximos de vida, maná y energía), Protección, veneno (quita vida cada 2 s y no deja regenerar),
parálisis (se corta con un golpe) y visión nocturna. El `GameLoop` los hace vencer y aplica el
veneno; el dueño recibe la lista con `effects`, que el cliente muestra en la barra de efectos.

Vendas (`domain/healing/bandage.ts`, mensaje `useOn`) y pociones (`domain/items/consumables.ts`)
siguen las mismas reglas del juego: la venda tarda según la destreza, cura según Primeros auxilios y
Anatomía y, con 60 en ambas, puede sacar el veneno. Al terminar de vendar (salga bien o no), el
combate avisa `bandageUsed` y `features/washing` deja una venda ensangrentada en la mochila. Con
doble clic a dos tiles o menos del agua (mar, río, orilla, aljibe, fuente o bebedero de caballos)
se lavan todas y vuelven a ser vendas.

### Economía

Los personajes del pueblo son `Npc` (mobiles que no pelean ni se mueven), cargados desde objetos
de clase `npc` en Tiled. Las reglas de `domain/economy/economy.ts` validan distancia, oro,
herramientas, habilidad y materiales: recolectar de árboles y rocas (cada lugar se agota y se
recupera con `ResourceSpots`) o pescar en el agua, fundir junto a la forja, fabricar, comprar y
vender. Cada oficio (`crafting.ts`) tiene su herramienta, recetas por grupo con materiales y
habilidad mínima, y a veces un lugar (la herrería pide yunque y forja; cocinar, el fuego); los
pergaminos de Inscripción gastan además los reactivos y el maná del hechizo. Si sale mal se pierde
la mitad del material.
El banco es otra ubicación de los objetos (`bank`), que solo se puede tocar cerca de la banquera.
`EconomyActions` publica los cambios y las prácticas de habilidad.

### Social

`World` guarda los grupos (`Parties`, por id de jugador: se disuelven al desconectarse) y los
gremios (`Guilds`, por nombre de personaje: la membresía sobrevive a salir del juego). Cada
`Player` tiene su `Reputation` (fama, karma, muertes de inocentes y marca de criminal); la regla
de reputación (`notorietyOf`) está en `@fenix/shared`. `SocialActions` atiende los comandos
(`social`), `SendChat` reparte por canal y `SocialNotifications` envía el estado social propio
(`social`) y los cambios de nombre visibles (`mobileStatus`). `pvpRefusal` decide si un jugador
puede atacar a otro: nunca dentro de un pueblo ni a alguien del propio grupo o gremio. Atacar a
un inocente marca como criminal por dos minutos y baja el karma; matarlo suma una muerte (con más
de dos, o sea tres, se es asesino), y cada muerte se olvida a la media hora. Robar y fisgonear con
éxito también bajan el karma.

**El seguro** (como en Sphere): cada jugador entra con el seguro puesto (`Player.safety`, no se
guarda). Con el seguro puesto, el servidor rechaza atacar o tirarle un hechizo dañino a un inocente
(`safetyRefusal` en el núcleo). El cliente, antes de pedirlo, muestra un cartel de advertencia: si
se acepta, se saca el seguro (`setSafety`) y sigue el ataque; si se cancela, queda puesto. También
se pone y se saca con `/seguro`. Elegir a alguien de blanco no es un crimen: lo es **lastimarlo**
(golpe que entra, flecha o hechizo dañino), y ahí recién se llama a `commitAggression`.

El nombre de cada persona (uno mismo también) se pinta según su reputación: azul inocente, gris
criminal, rojo asesino y **amarillo invulnerable**. `Combatant.invulnerable` hace que nada le haga
daño (como un administrador del juego) y `Player.notoriety` lo muestra como `invulnerable`; los
personajes de prueba lo activan y desactivan con `/invul` (`toggleInvulnerable`).

Los botones del juego (Mochila, Personaje, Hechizos, Habilidades, Social, Guerra, Mapa) van en la
barra de arriba (`StatusBar.dock`), ajustados a la palabra.

En el cliente, `parseChatInput` (en `core`) traduce los comandos del chat y `SocialWindow` muestra
todo con botones.

### Modo guerra y defensa propia

El modo guerra lo decide el servidor (`Player.warMode`, módulo `WarMode`): el cliente lo pide con
`setWarMode` y todos los que lo ven reciben `warModeChanged` (el personaje se dibuja en guardia:
cuadros `guard` y `guard-0..7` del esqueleto, rodillas flexionadas y brazos arriba; corriendo
vuelve a la carrera normal). Atacar pone en guerra; pasar a paz deja de atacar. Defensa propia
para todos los jugadores: si alguien (criatura o persona) le pega a un jugador que no está
peleando, pasa solo a guerra (`auto`) y le devuelve los golpes; al matar a su objetivo sigue con
el más cercano de los que lo siguen atacando. Contra personas valen las reglas de `pvpRefusal`, y
devolver el golpe no es delito. El modo guerra no se guarda: se entra al juego en paz.

Las subidas de habilidad y de atributo llegan como `system` con `tone` (`skill` o `stat`) y el
chat las pinta en celeste y en verde.

### Un mundo grande

- **Índice espacial** (`SpatialIndex`, en `domain`): `World` sabe quién está en cada celda de 16 ×
  16; jugadores y criaturas avisan al moverse (`moved`). `mobilesNear` y `anyPlayerNear` miran
  solo las celdas cercanas, en vez de recorrer todo el mundo.
- **Criaturas que duermen**: lejos de todo jugador (`AWAKE_RANGE`) una criatura no piensa ni
  camina; las invocaciones y monturas siempre siguen a su dueño.
- **Mapa compacto** (`encodeMap` / `decodeMap`, en `@fenix/shared`): el mapa del mensaje de
  bienvenida viaja como bytes en base64 (uno por tile de terreno, cinco por objeto fijo).
- **Caminos**: el A\* busca primero en una ventana alrededor de los extremos.
- **Lomas** (`TileMapData.heights`): cada tile tiene una altura en escalones (un byte, viaja en
  el mapa compacto). Solo se ve: todo se camina igual. En el cliente, `Ground` (en `rendering`)
  sube cada cosa según la altura interpolada entre las esquinas del tile; `TerrainLayer` dibuja
  las laderas como mallas de dos triángulos y las sombrea según la pendiente; el clic busca el
  tile mirando las lomas (`Ground.pick`).
- **Objetos grandes**: `StaticDefinition.footprint` (el faro ocupa 2 × 2 tiles y bloquea los
  cuatro) y un lienzo propio en el arte (`staticFrame`).
- **Cambio de mundo**: `World.mapId` (tamaño y semilla) se guarda con el personaje; si el mundo
  cambió, el personaje aparece en la capital en vez de en su lugar viejo.

### Vida en las ciudades

`use-cases/town-life.ts`: los vecinos (`townsfolk`, con aspectos distintos según el nombre)
pasean cerca de su casa con pausas, y los guardias (`guard`) patrullan su puesto. Solo se mueven
si hay algún jugador cerca. Un guardia que ve a un criminal, un asesino o una fiera dentro de la
zona protegida le grita "¡Alto ahí!" y a los 2,5 s aparece a su lado y lo ajusticia (no toca las
criaturas creadas por un administrador). Con los que no comercian se charla: al hacer clic dicen
una frase de `NPC_CHATTER`. `city-builder` los pone: vecinos por las avenidas y guardias en las
puertas y la plaza (no en el refugio de los bandidos).

### Administrador del juego

`use-cases/game-master.ts` (mensaje `gm`, con el comando adentro). Son administradores los
nombres de `ADMINS` y los personajes de prueba (`TEST_CHARACTERS`; en el modo solo, Gaspar); el
servidor lo revisa en cada comando. Desde el chat: `/crear criatura [n]` (salvajes, marcadas
`temporary`: al morir no reaparecen), `/invocar criatura [n]` (lo siguen y pelean para él),
`/criaturas`, `/objeto nombre [n]`, `/montura tipo`, `/matar` (al blanco), `/curar` y
`/resucitar` (por nombre, al blanco o a uno mismo), `/traer nombre`, `/irjunto nombre`,
`/limpiar [radio]` (saca las criaturas creadas cerca) y `/anuncio texto`. Los nombres se buscan
sin mayúsculas ni tildes: igual, que empiece así o que lo contenga.

`/objetos` pide al servidor la ventana de todos los objetos (`gm` `catalog`; si es administrador,
responde `gmCatalog` y el cliente abre `ItemCatalogWindow`): agrupados, con buscador y cantidad,
un clic los crea en la mochila. `/eliminar` pone el `DragController` en modo «elegí un objeto»:
el próximo toque sobre un ícono propio (mochila, bolsa o equipo) manda `gm` `delete`; el
servidor solo borra lo que está entre las cosas del administrador (una bolsa, con su contenido).

### Recipientes

según el diseño del juego, hay cosas que guardan cosas: bolsas, saquitos y cajas que se llevan en la
mochila (`capacity` en el catálogo) y muebles del mundo (cofres, barriles, toneles,
cajones, bibliotecas y estantes; ver `STATIC_CONTAINERS`). Un objeto puede estar
`{ type: 'container', containerId }`: el id de una bolsa o `static:x:y` para un mueble.
`Containers` (caso de uso) abre con doble clic si se está a dos pasos o menos (o si la
bolsa es propia), llena los muebles la primera vez y los repone a la media hora de quedar
vacíos, reenvía el contenido cuando cambia y cierra la ventana de quien se aleja. Las
bolsas se guardan con todo lo de adentro (`SavedItem.contents`) y no se puede meter una
bolsa dentro de sí misma.

### Libros

Un `book` guarda su texto en `Item.book` (`BookText`: título, autor y hasta 16 hojas de
320 letras; ver `shared/domain/items/books.ts`). Con doble clic el servidor manda `book`
con el texto y si se puede escribir; el cliente lo muestra en `BookWindow` como dos hojas de
pergamino con letra antigua (IM Fell English y UnifrakturMaguntia, licencia OFL, empaquetadas
con `@fontsource`). Se escribe hoja por hoja (`writeBook`, para no pasar el límite de 1 KB de
un mensaje); el primero que escribe queda como autor. Las bibliotecas traen libros ya escritos
(`LORE_BOOKS`, con `sealed`) que se leen pero no se cambian. La maga vende libros en blanco.

### Misiones

Los vecinos (`townsfolk`) dan misiones: al hacerles clic el cliente manda
`talkNpc` y `Quests` (caso de uso) decide qué contestar. Si el vecino necesita algo, le
manda al jugador un `questOffer`; si ya se la habían aceptado, recuerda lo que falta o
paga si está lista; y si le traen una carta, la recibe. Hay tres tipos (ver
`shared/domain/quests/quests.ts`): **cazar** criaturas (cuentan las que mata el jugador, por
`GameLoop.onCreatureKilled`), **traer** materiales (se descuentan de la mochila al entregar)
y **llevar una carta** (`letter`, se lee como un libro) a un vecino de otro pueblo. Lo que
pide cada vecino sale de su nombre (siempre lo mismo hasta terminarla) y cambia después de
cada misión cumplida; después descansa un rato. Paga en oro según lo pedido, a veces suma un
objeto, y da fama y karma. Se llevan hasta cinco a la vez (`Player.quests`, se guardan con el
personaje) y se ven en el diario de misiones (tecla J).

### Objetos y comercios

El catálogo suma comidas y bebidas (pan, queso, jamón, zanahoria, pastel de carne, vino,
cerveza), armas (espada larga, cimitarra, hacha de guerra, alabarda, garrote, bastón de
combate), escudos (rodela, escudo de metal), capucha de malla y cota de anillas, luz
(`light` en el catálogo: antorcha y farol, que alumbran alrededor de quien los lleva en la
mano izquierda; el cliente suma esas luces al mapa de luz), instrumentos (`music`: al tocarlos,
lo escuchan los que están cerca) y gemas que dejan las criaturas fuertes. Marta la proveedora
(`provisioner`) atiende un almacén en los pueblos medianos y grandes: vende comida, luz,
bolsas e instrumentos, y compra gemas. La ventana de la tienda muestra el daño, la defensa o
cuánto alimenta cada objeto, separa los estantes (armas, armaduras, comida, otros) en las
tiendas grandes, calcula el total al comprar varios y tiene «Vender todo».

### Hablar con los vecinos y leyendas

- **Conversación** (`server/application/npc-talk.ts`): lo que un jugador dice en voz alta lo
  escucha el vecino más cercano (o el que nombre) y contesta según lo que se le pregunta:
  saludo, nombre, oficio, el pueblo, dónde queda un lugar con nombre (rumbo y distancia),
  rumores, comprar, despedida. Cada vecino tiene su carácter (cálido, seco, misterioso o
  charlatán, según su nombre), que cambia cómo dice las cosas, y se acuerda de con quién habló.
  Las respuestas salen como un mensaje de chat del vecino. Es un motor de palabras clave: no
  usa ningún servicio externo.
- **Leyendas** (`shared/domain/quests/legends.ts`, `server/application/legends.ts`): misiones
  largas que nadie ofrece de frente. Un vecino cuenta un rumor (si le preguntás por rumores) y
  queda en el diario; la persona indicada (el escriba, el joyero, la curandera, el herrero)
  cuenta más solo si le preguntás por la palabra justa; en el lugar indicado aparece el jefe con
  nombre propio y su escolta cuando llega alguien que lo busca; al vencerlo se lleva la
  reliquia, y al devolverla recibe oro y un **pergamino de maestría** (+5 en Magia, Tácticas,
  Primeros auxilios o Forzar cerraduras). El avance se guarda con el personaje y se ve en el
  diario de misiones (J), sin decir más que la pista.

### El oficio del ladrón

- **Habilidades nuevas** (grupo «Ladrón»): Forzar cerraduras, Fisgonear y Robar. Las reglas
  (probabilidades, dificultad de cada cerradura) están en `shared/domain/skills/thievery.ts`;
  el caso de uso, en `server/application/thievery.ts`.
- **Cofres con llave**: la dificultad sale del lugar (`lockDifficulty`), así que siempre es la
  misma. En las ruinas, casas abandonadas y mazmorras casi todos están cerrados y son
  difíciles; en los pueblos, uno de cada tres. Fuera de todo lugar con nombre no hay cerraduras.
  Lo guardado con llave trae oro y, a veces, gemas. Con una ganzúa (`pickLock`, se elige el
  cofre) se tira Forzar cerraduras contra la dificultad; al fallar, a veces se rompe la ganzúa.
  El cofre abierto se vuelve a cerrar cuando se repone.
- **Fisgonear** y **Robar** se usan sobre la persona de al lado (un jugador o un vecino; a los
  guardias no): `useSkill` lleva `targetId` y el cliente deja elegir también a los vecinos. A
  un jugador se le roba algo de la mochila (nunca el equipo inicial); a un vecino, sus monedas o
  algo de su oficio. Fisgonear antes o estar escondido ayuda. Si te pescan quedás como criminal
  (los guardias se encargan) y la víctima queda atenta un rato.

### Equipo completo y ventana de personaje

- **Lugares del equipo** (`EQUIPMENT_SLOTS`): además de cabeza, capa, torso, manos, piernas
  y pies, ahora hay cuello (golas), brazos (mangas y brazales) y manos (guantes y guanteletes),
  según el diseño del juego. Cada material tiene sus piezas: cuero, tachonado, anillas, malla, hueso y placas;
  el juego completo de placas suma bastante más que el peto solo. El herrero vende las de
  metal, el tabernero las de cuero; la herrería y la sastrería las fabrican. Los guardias
  llevan el juego completo.
- **Cómo se ven puestas** (`character-art.ts`): `STUFF` dice de qué es cada pieza y
  `armorSurface` la pinta (láminas, hileras de anillas, costuras, tachas, bandas de hueso). El
  peto de placas ya no pone mangas de metal: los brazos los cubren los brazales (con codera y
  hombrera). Las grebas de placas tienen escarcelas y rodilleras; la gola se apila sobre el
  cuello.
- **Ventana de personaje** (`paperdoll-art.ts`): el mismo modelo 3D, de frente y casi sin
  inclinación, en la pose `display` (brazos separados) y dibujado a
  `PAPERDOLL_DETAIL` veces la resolución del sprite (no el sprite agrandado). El lienzo tiene
  `detail`: con más de 1 las calcomanías crecen, las manos tienen dedos y pulgar (cerradas si
  empuñan algo) y las telas caen sin escalones. Para agarrar una prenda del dibujo se comparan
  dibujos chicos de la misma pose, con y sin la prenda.
- **Acabado de la ventana de personaje**: el sombreado es continuo (`withSmoothShading`: `tone`
  mezcla los tonos de la rampa en vez de saltar de uno a otro). Con `detail > 1` el motor además
  usa la normal del tubo en las extremidades (sin anillos), junta las esferas de las piezas
  finas, achata la normal de las telas hechas de discos y del torso
  (`ellipsoid(..., flatten)`) y no marca el borde entre partes de una misma pieza. La cara tiene
  ojos con iris, pupila y brillo, párpados, cejas y boca con volumen (`drawFace`), y el pelo,
  mechones finos con el nacimiento ondulado. `drawPaperdoll` guarda los últimos 32 dibujos por
  aspecto y equipo: el primero tarda unos 45 ms y repetirlo (o las siluetas para agarrar
  prendas), casi nada.
- **Pies**: un jugador sin calzado anda descalzo (`barefoot`; con dedos de cerca), y las
  sandalias dejan ver el pie con la suela y las tiras. Los personajes nuevos empiezan con
  zapatos (`startingClothes`). Cada casillero vacío de la ventana muestra, apagado, el dibujo de
  lo que va ahí (`SLOT_HINTS`).

### Rastrear

- **Habilidad Rastrear** (`tracking`, grupo Sigilo; reglas en `shared/domain/skills/tracking.ts`):
  se usa desde la ventana de habilidades, la barra de atajos o `/rastrear`. Se elige qué buscar
  (animales, monstruos, personas o vecinos) y el servidor (`application/tracking.ts`) devuelve
  los rastros a la redonda (`tracking`): nombre, dirección (norte, noreste…) y distancia, del más
  cercano al más lejano. El alcance va de 12 a 37 tiles según la habilidad, notar cada rastro
  depende de la habilidad y la distancia, y a un jugador escondido le suma su Esconderse.
- **Seguir un rastro** (`followTrack`): solo uno de los que encontró. Durante 90 s el servidor
  manda cada segundo dónde está (`trackPoint`) y el cliente muestra una flecha alrededor del
  personaje con el nombre y los pasos (`TrackingArrow`). Se pierde si se aleja demasiado, muere
  o se esconde.

### Interfaz despejada, panel de estado y peso

- **Barra de atajos abajo de todo** y el aviso de elegir objetivo (`TargetingBanner`) siempre
  por encima de ella; en el celular el aviso va arriba. Mientras se elige, el puntero es una
  mira (`is-targeting` en la página), el aviso tiene un botón «Cancelar» y en el celular
  aparece uno grande junto al joystick. Cancelar es lo mismo que Escape.
- **Panel de estado** (`StatusWindow`, doble clic o doble toque sobre las barras de vida):
  atributos, vida, maná y energía, defensa de lo puesto (`armorOf`), el arma con su daño y
  velocidad (`weaponOf`), el peso y el oro de la mochila.
- **Peso y carga** (`shared/domain/items/weight.ts`): cada objeto pesa unas piedras
  (`itemWeight`) y se puede llevar `40 + 3,5 × Fuerza` (`maxWeight`). Con más peso
  no se corre y cada paso gasta energía; con más de 40 piedras de más (o sin energía) no se
  puede caminar (`encumbrance`). El servidor calcula lo que lleva cada uno (`Items.weightOf`,
  mochila con las bolsas y lo puesto) en cada aviso de inventario, que ahora trae `weight`;
  `MovePlayer` y el cliente aplican la misma regla. Los personajes de prueba no tienen límite
  (`unburdened`).

### Samurái, legionario, templario, mangual y escudos grandes

- **Juegos nuevos** (catálogo, `ARMOR_RATING`, `METAL_ARMOR`, herrería y herrero): cada uno
  protege casi lo mismo que el juego completo de placas (42) y es de metal.
  - **Samurái**, placas laqueadas en rojo: yelmo (cabeza), máscara (cuello: cubre de la nariz
    al mentón y la garganta), coraza con faldón (torso), hombreras (brazos), faldar (piernas:
    paneles sobre los muslos) y canilleras (pies: tablillas sobre la caña).
  - **Legionario**: yelmo con penacho y carrilleras, coraza de bandas con la túnica roja
    debajo, brazales de bandas y grebas con el faldón de tiras de cuero.
  - **Templario**: yelmo de techo plano con mirilla y cruz, loriga de malla con la sobreveste
    blanca y la cruz roja (y su faldón hasta la rodilla), mangas, manoplas y calzas de malla.
- **Escudos**: el legionario (rectangular, curvo, con umbo y alas doradas) y el templario
  (de plancha, blanco con la cruz). Todos los escudos, salvo la rodela, son ahora grandes, como
  los de justa: cubren del pecho a la rodilla y miran casi al frente.
- **Mangual** (`flail`, maza): mango con zunchos y tres cadenas con bolas de púas que caen (o
  vuelan con el golpe). **Katana** nueva: hoja curva con el filo templado claro, guarda de
  hierro con borde dorado y mango envuelto en rombos.
- **Arte**: íconos en `item-art.ts` (`katana`, `flail`, `lamellar`, `kabuto`…); yelmos y
  máscara en `humanoid-head.ts` (`drawKabuto`, `drawGalea`, `drawGreatHelm`, `drawMempo`);
  el resto en `character-art.ts` (`lacquer`, `crossPattee`, `drawKatana`).
- Lista de todos los objetos: `docs/OBJETOS.md` (se regenera desde el catálogo).

### Pueblos vivos

- **Puertas del lado que se ve**: en la vista isométrica las paredes del norte y del oeste
  quedan tapadas por la casa, así que las puertas van siempre en la pared del sur o del este
  (`building` en `city-builder.ts`), la que mira a la plaza si afuera hay paso. La barraca del
  castillo también abre al este. Si igual algo tapa al personaje, se vuelve translúcido.
- **Más oficios** (`NPC_ROLES`): alquimista, curandera, arquero, panadera, carnicero,
  pescador, joyero, escriba y granjero, cada uno con su tienda (`VENDORS`), su aspecto
  (`npc.ts`), su ropa de trabajo y su local amueblado (`furnishShop`). Cada pueblo abre los
  oficios por orden de importancia mientras haya casas; la capital los tiene todos. En la
  plaza pide un mendigo (`beggar`).
- **Casa abandonada**: en los pueblos medianos y grandes, la casa más alejada de la plaza
  quedó sin techo, con telarañas, escombros, huesos y un agujero en la pared.
- **Afuera** (`places.ts`): granjas (`farmstead`: casa, corral con animales, surcos, pozo y
  fardos) donde viven el granjero, que vende lo que da la tierra, y su familia; y lugares que
  despiertan la curiosidad: la Casa del Ermitaño (cabaña abandonada en el bosque), la Granja
  Quemada (ruinas con necrófagos) y la Capilla Olvidada (con esqueletos y un mago esquelético).
  Las casas de los lugares se arman con `cabin`, que puede dejar paredes caídas. Los lugares
  pueden tener vecinos (`Site.npc`).

### Armas de guerra y ventanas de recipientes

- **Armas nuevas**: hacha doble, hacha de batalla, hacha a dos manos, gran hacha de batalla,
  hacha de asta, horquilla de guerra, lanza corta, pico de guerra, alfanje, espada vikinga,
  ballesta y ballesta pesada (en `combat/weapons.ts`). Las ballestas usan **virotes** (`ammo`)
  en vez de flechas; sin munición el servidor avisa cuál falta (`missingAmmo`). Escudos de
  cometa y heráldico, y el **peto de placas de mujer** (`womenOnly` en el catálogo): el
  servidor (`wearRefusal` en `Items`) no deja que lo vista un hombre. El herrero los vende y
  compra; la herrería y la carpintería de arcos tienen sus recetas.
- **Arte**: íconos en `item-art.ts` (con `haft` para los mangos y `crossbow`) y en la mano en
  `character-art.ts` (`HEAVY_AXES`, asta, horquilla, pico, ballesta, escudos con punta). La
  ballesta ataca con el gesto de disparo; la horquilla y la lanza corta, con estocada.
- **Ventanas de recipientes**: `art/container-art.ts` dibuja la mochila de cuero con solapa y
  hebillas, la bolsa fruncida con cordón y el cofre abierto con fieltro verde. Cada arte dice
  dónde va el hueco interior (`interior`); en el cliente, `ui/container-skin.ts` pone el
  dibujo de fondo y ubica ahí el área de objetos. La mochila, el banco y los recipientes
  (bolsa, cofre, caja) lo usan; el resto sigue con el marco común.

### Bajo tierra: criptas y alcantarilla

Los cementerios son más grandes y tienen más no-muertos. Frente a la puerta de cada
cripta hay una bajada (`Descent`, la arma `city-builder`) que lleva a una cripta
subterránea: un pasillo de baldosas oscuras con nichos (sarcófago y un muerto que se
levanta en cada uno) y una sala al fondo con el señor de la cripta (un liche en la capital) y
un cofre. La capital tiene además una reja de alcantarilla en una calle del suroeste: abajo
hay canales de agua sucia con veredas y puentes, nidos de ratas, una guarida de orcos con un
cofre y unas ruinas viejas. Lo generan `generateCrypt` y `generateSewer` (`underground.ts`);
`world-builder` los pone uno debajo del otro al este de la cueva, cada uno con su región
oscura (`dungeon: true`), sus criaturas y dos teletransportes (bajar y volver por la escalera).

**Bajo la capital** hay además **catacumbas** (`generateCatacombs`): túneles de adoquines que
serpentean entre muros de piedra con musgo, osarios con montones de calaveras y no-muertos y
una cámara al fondo con un cofre. Se unen por **pasadizos** (`Passage`): una pared agrietada
(`cracked-wall`, parece pared pero se pasa) en la alcantarilla y otra en la cripta del
cementerio llevan a las catacumbas, y en algunas casas una **baldosa floja**
(`loose-flagstone`, una bajada `secret`) baja a ellas; desde abajo, una escalera de mano sube
de vuelta a la casa. `undercityLinks` (`world-builder`) arma esos teletransportes. La
alcantarilla tiene la estética del juego (arte propio): veredas de adoquines (`Cobblestone`),
canales de agua verde y turbia que se cruzan a pie (`SewerWater`), muros de bloques con musgo
(`sewer-wall`), baba y agujeros que despiden gases.

### Pisos altos y línea de visión

Algunos edificios tienen pisos altos: la posada (un piso con cuartos), la torre
del mago (dos pisos con escalera de caracol: biblioteca y observatorio) y algunas casas (escalera
de madera o de mano). `city-builder` pone la escalera en el rincón del cuarto más lejos de la
puerta y anota la subida (`Ascent`); `generateFloors` (`upper-floors.ts`) arma cada piso del
mismo tamaño que la planta baja, con sus paredes, ventanas y muebles, la bajada (`stair-hole`)
justo arriba de la escalera de abajo y, si sigue, otra escalera en la punta más lejana.
`world-builder` pone los pisos en columnas a la derecha de todo (para caminar y chocar son
lugares aparte), cada uno con su región (`floor: 1, 2…`, con luz de día y protegida como el
pueblo), los teletransportes de subir y bajar y un **ancla** (`anchor`): cuánto se corre para
quedar encima de su edificio. `TileMap.displayOf` da la posición a la vista (encima del
edificio, a su altura) y `rawOf` la inversa. Tipos de escalera: de madera, de piedra, de
caracol, de mano, la bajada y la trampilla.

**Pisos a la vista**: arriba de todo cada edificio tiene una **azotea** (techo
plano con almenas de piedra o baranda de tablas; se sube por una escalera de mano y una
trampilla) y las casas de una planta tienen su techo (sin acceso). En el cliente, `Ground`
proyecta todo con `displayOf`: los pisos altos se dibujan encima de su edificio, subidos lo
que mide una pared (`FLOOR_PX`) y por delante de su planta baja (`LEVEL_DEPTH`); el suelo de
cada piso lo dibuja `FloorLayer` en la capa ordenada. Desde la calle se ven las fachadas y
las azoteas; al entrar a un edificio se esconden sus pisos de arriba (`floorsAbove`), y desde
un piso alto se ve la ciudad alrededor. En el servidor, los índices de cercanía cuentan a
cada uno donde se ve (`World.seen`): la gente del balcón y la de la calle se ven y se oyen.
Los subsuelos (criptas, alcantarilla, mazmorra) no tienen ancla: siguen aparte y oscuros.

En la capital hay casas de piedra y de **arenisca** mezcladas (bloques claros con moldura y
ventanas en arco, piso de baldosas de arenisca).

La **línea de visión** (`hasLineOfSight`, `shared/domain/rules/line-of-sight.ts`) recorre la
recta entre dos tiles: la tapan las paredes y sus ventanas, las puertas cerradas, las rejas,
murallas, empalizadas, torres, la roca y las montañas (`blocksSight`); los árboles, las cercas
bajas y los muebles no. Tampoco se ve entre niveles distintos (`TileMap.levelAt`). Se usa en:

- hechizos: a alguien de otro piso no se le puede apuntar; si al terminar de conjurar algo
  tapa al objetivo, el hechizo falla (y el maná y los reactivos se pierden);
- golpes y flechas: no atraviesan paredes ni rejas;
- criaturas: sin ver al objetivo no le tiran hechizos ni fuego (se acercan), y si se esconde
  detrás de una pared mientras conjuran, el hechizo se pierde.

### Humanos hostiles y puertos

Además de las bestias, hay gente que ataca: **bárbaros** (en un campamento con empalizada
en la nieve), **piratas** y **corsarios** (en una cala de la costa, con su barco pirata
amarrado) y **bandoleros** (en una guarida del bosque, cerca de los caminos). Son criaturas
del catálogo con cuerpo de persona: `human-foe-art` los dibuja con el mismo rig que a los
jugadores, con su ropa y sus armas. Puerto Ceniza y Puerto Brasa tienen un muelle en la
costa más cercana (`harbor` en `places.ts`): un tablado que entra al mar con postes y un
barco mercante amarrado (estático de 3 × 3 tiles sobre el agua). Los lugares con `near`
ahora sí se ubican cerca de su pueblo (antes el pueblo tomaba el nombre de su cementerio).

### Vestimenta y tinturas

Hay ropa de tela y cuero para cada parte del cuerpo: camisas, camisa fina, jubón, vestido,
pollera, pantalón corto, sombreros (de paja, con pluma, tricornio), pañuelo, sandalias,
zapatos, botas altas y capa de piel. Las vende Rosa la sastra (`tailor`), que también vende
tinturas y la tina. Lo que es `dyeable` se tiñe: con la tina en la mochila, cada teñida gasta
una tintura y cambia `Item.hue` (uno de los 15 colores de `DYE_HUES`). El color viaja en los
íconos (`ItemSnapshot.hue`), en lo que ven los demás (`MobileSnapshot.hues` y
`playerEquipment.hues`, por lugar del cuerpo) y se guarda con el personaje;
`drawCharacterFrame` lo recibe y lo usa en lugar del color de catálogo. La armadura de hueso
(yelmo de calavera, pechera y perneras) no es de metal: deja meditar y lanzar hechizos. La
dejan esqueletos, magos esqueléticos y liches, y la maga vende el yelmo.

### Muros, campos, hechizos de área y trampas

Los hechizos de campo (`field`) apuntan a un lugar caminable y levantan una línea de
`FIELD_LENGTH` (5) casillas perpendicular a la dirección del lanzador: muro de piedra, campo de
fuego, campo venenoso, campo paralizante y campo de energía. Cada casilla es un objeto fijo en el
suelo (`field-*`) que vence según `FIELDS`. El caso de uso `Fields` los levanta y, cada segundo,
golpea a quien esté parado encima: el fuego quema, el veneno envenena y el paralizante inmoviliza
un rato. Los de piedra y energía son barrera: `TileMap.setBarrier` bloquea la casilla en el
servidor y el cliente hace lo mismo al ver el objeto (`FIELDS[...].barrier`), así la predicción de
movimiento coincide. Los de área (`area-cure`, `area-protection`, `burst`, `burst-curse`) afectan
al objetivo y a todo lo que tenga alrededor: curar y proteger a varios, cadena de rayos, lluvia de
meteoritos y maldición en masa. «Trampa mágica» se lanza sobre un cofre o barril del mundo: quien
lo abra recibe una explosión (`TRAP_DAMAGE`); «Desactivar trampa» la quita.

### Búsqueda de tesoros

Algunas criaturas (orcos, bandoleros, piratas, corsarios, trolls, liches, dragones… ver
`TREASURE_MAP_DROPS`) pueden dejar en el cuerpo un mapa del tesoro de nivel 1 a 4. Al dejarlo,
`chartTreasure` elige un lugar de tierra firme fuera de los pueblos y las mazmorras y lo guarda en
`Item.treasure` (se persiste con el personaje). El caso de uso `TreasureHunt` responde al doble
clic con `treasureMap`: el cliente dibuja ese trozo del mundo en pergamino, con la cruz y una pista
respecto del pueblo o lugar más cercano (`treasureHint`). Con el mapa encima, se cava con una pala
(`dig`) a menos de `DIG_RANGE` tiles de la cruz: hace falta minería según el nivel y cada palada
tiene una probabilidad (`digChance`). Al acertar, el mapa se gasta, aparece un cofre del tesoro fijo
en el suelo con oro, gemas y algún objeto (`TREASURE_LEVELS`), y salen sus guardianes (criaturas
temporales, que no reaparecen). El cofre se deshace solo después de `TREASURE_CHEST_MS`. La pala la
venden el herrero y Marta; Marta también compra mapas. Los administradores ven las coordenadas de la
marca al leer el mapa.

### Barcos tripulados

Los barcos siguen el modelo del juego (se revisó el código de un servidor de referencia para las reglas): se compran como
maqueta a Bruno el armador (`shipwright`), se botan con doble clic en el agua más cercana y los
navegan varios personajes juntos. Hay balandra (5 × 3, sin cañones) y galeón (7 × 3, un cañón
por banda); ver `SHIPS`.

- **Permisos** (`ShipSecurity`): el dueño es siempre capitán. Los niveles son pasajero (sube),
  tripulante (gobierna, dispara, repara), oficial (abre la bodega) y capitán (permisos, nombre,
  guardar). Se dan con nombre o a cualquiera, al grupo o al gremio del dueño; «sin permiso» con
  nombre deja afuera aunque sea del grupo (`shipLevel`). Para subir caminando a una cubierta ajena
  hace falta permiso (`MovePlayer.refusal`).
- **Timón**: cualquier tripulante a bordo da órdenes en voz alta como al timonel del juego («adelante»,
  «despacio atrás», «un paso a babor», «virar a estribor», «dar la vuelta», «alto»;
  `parseShipOrder`) o con la ventana del barco. El caso de uso `Ships` mueve el barco tile por tile
  (más lento «despacio») y lleva todo lo que hay encima: gente, criaturas y objetos. Solo entra en
  agua libre, sin muelles, rocas ni otros barcos.
- **Cubierta**: `TileMap.setDeck` vuelve caminables los tiles de agua que ocupa un barco, en el
  servidor y en el cliente (que conoce los barcos por `ships` y `shipMoved`), así la predicción de
  movimiento coincide.
- **Cañones, casco y bodega**: cada disparo gasta una bala (de la mochila o de la bodega), sale
  derecho por esa banda hasta `CANNON_RANGE` y daña el primer barco o a la gente que encuentra.
  Con el casco en cero, el barco se hunde y los de a bordo nadan hasta la costa. Reparar gasta
  tablas y tela. La bodega es un recipiente fijo en la popa, solo para oficiales.
- **Guardar**: el capitán, cerca de la costa, sin nadie más a bordo y con la bodega vacía, lo
  guarda en su maqueta (con nombre, casco y permisos). Mientras está en el agua, el guardado del
  personaje incluye la maqueta en el banco (por si el servidor se reinicia); al volver a entrar, si
  el barco sigue en el agua, la copia se descarta (`Ships.afterJoin`). Lo que haya en la bodega
  no sobrevive a un reinicio.
- El dibujo del barco se arma con la proa hacia +x y se gira con `RotatedProjection`: la luz
  queda fija en el mundo para las cuatro direcciones.

### Persistencia

Un personaje se guarda como datos planos (`SavedCharacter`, en `domain/persistence`):
apariencia, posición, vitales, habilidades, reputación, gremio y sus objetos (mochila, equipo y
banco). `parseSavedCharacter` valida lo leído y descarta lo dañado. La aplicación solo conoce
dos puertos: `CharacterStore` (dónde se guarda) y `PasswordHasher`. `CharacterPersistence`
verifica la contraseña al entrar, guarda al registrarse, cada 30 segundos y al salir.

Implementaciones: `JsonFileCharacterStore` (servidor, escritura atómica y agrupada),
`KeyValueCharacterStore` (modo solo, sobre `localStorage`) y `ScryptPasswordHasher`. El modo
solo no pide contraseña: el servidor embebido se compone sin hasher.

### Cuentas y creación de personajes

Se entra con una **cuenta** (nombre y contraseña) que guarda hasta cinco personajes
(`ACCOUNT_CHARACTERS`). El puerto `AccountStore` guarda `AccountRecord` (nombre, hash y lista de
personajes): `JsonFileAccountStore` (`cuentas.json`) en el servidor y `KeyValueAccountStore`
(`fenix.cuentas`) en el modo solo. El caso de uso `Accounts` entra o crea la cuenta, arma la
lista (`account`), crea, juega y borra personajes; `ClientSession` pasa de "sin cuenta" a
"en la cuenta" y de ahí al mundo (mensajes `login`, `createCharacter`, `play`,
`deleteCharacter`; el viejo `join` sigue andando para las pruebas). Un personaje de antes de las
cuentas pasa a la cuenta de su mismo nombre la primera vez que se entra con su contraseña. La
cuenta de un personaje de prueba ya lo trae.

La creación es según el diseño del juego (`shared/domain/character/creation.ts`): 120 puntos de atributos (de
10 a 80 cada uno) y cuatro habilidades, dos en 60 y dos en 50. El equipo sale de `startingKit`:
lo de todos (100 vendas, comida, pociones, antorcha) más lo de cada habilidad (armas y armadura
para combate, libro y 150 de cada reactivo para Magia, herramientas y materiales para los
oficios…); además, 2000 monedas en el banco. Las armas, la armadura y el escudo se ponen solos.
Empieza vestido con `startingClothes`: camisa del color elegido y pantalón (las mujeres,
pollera), objetos de verdad que se pueden sacar. Un jugador sin nada en el torso o en las
piernas muestra **ropa interior** pero apta para todo público (`bareTorso` y
`underpants` en `character-art.ts`): un short largo de lino y, las mujeres, una musculosa. Los
vecinos del pueblo siempre andan vestidos. Hay más peinados (rapado, con entradas, en punta,
cresta, moño alto, a los hombros, largo ondulado, trenza al costado, dos rodetes) y barbas
(chivita, barba larga).

Todo ese equipo es **de equipo inicial** (`Item.newbie`, se guarda y se muestra en el nombre):
no se puede tirar al suelo, ni guardar fuera de las cosas propias (mochila, equipo, banco y sus
bolsas), ni vender; tampoco se mezcla en una pila con lo comprado, así no se "contagia".

### Fauna

La fauna está en `@fenix/shared` (`fauna-catalog.ts`): cada animal tiene su carácter. Las
**presas** tienen rango de agresión 0 y huyen siempre (`fleeAt: 1`), los **mansos** tienen
rango 0 (solo devuelven los golpes) y las **fieras** atacan a quien se acerca. No hizo falta
cambiar la IA: con esos valores alcanza. En `@fenix/art`, `fauna-art.ts` dibuja cada animal:
los de pezuñas con el esqueleto de las monturas (sin montura), los de zarpas con un cuadrúpedo
con medidas, orejas, cola y pelaje propios (rosetas del jaguar y del leopardo), y los demás con
modelos propios (pájaros, serpientes, escorpiones, cocodrilos, rana, morsa, gorila). El hombre
lagarto, que anda en dos patas, está con los monstruos. `places.ts` reparte la fauna por bioma.
Cada animal tiene su lienzo y su escala (`faunaLayout`), así no todos miden lo mismo: los
grandes sobresalen del tile. Las monturas también: `mountLayout(kind)` da el lienzo de cada una
(el elefante usa uno mucho más grande que el del caballo) y el cliente lo usa para anclar el
dibujo, el nombre, la vida y el tamaño de la sombra.

### Monturas

`MOUNTS` (shared) lista las monturas; cada una es también una `CreatureKind`. Comprada en la
caballeriza (`buyMount`), queda en el mundo como `Creature` con dueño y sin vencimiento
(`isPet`): sigue al dueño y viaja con él en los teletransportes. Suelta pelea como una invocación
(`updateSummonTarget`): ataca al objetivo de su dueño y a quien lo ataque a él o a ella. Las
criaturas salvajes la eligen como presa igual que a un jugador, y atacar la montura de otro jugador
sigue las reglas del combate entre jugadores contra su dueño (el pueblo la protege y es un crimen
si el dueño es inocente). Al dueño se le avisa cuando la atacan y cuando la matan; el cuerpo queda
20 s y después puede comprar otra. `releasePet` (`/liberar`) la deja ir, montada o suelta. `MountActions` la monta
(`mount`: la criatura sale del mundo y `Player.mount` guarda la especie), la baja (`dismount`, o al
morir) y avisa con `mountChanged`. Montado, `moveDuration(mode, true)` da los tiempos del juego (200 ms
al paso, 100 ms al galope) en el servidor y en la predicción del cliente, y correr no gasta
energía. La montura se guarda con el personaje (montada o suelta).

En el arte, `mount-art.ts` arma el animal en el mismo lienzo con profundidad que el jinete, así se
tapan bien entre sí: cuadrúpedos con patas en cadena (antebrazo o pierna, caña, cuartilla y casco)
y andares por fase de cada pata, y el lagarto bípedo. `humanoidRig` recibe el asiento (`Seat`) y
sienta al jinete con la pose de montar.

### Continente

`procedural-map.ts` genera el continente (320×320 por defecto, `MAP_SIZE`) con campos de ruido:

- **Elevación**: decide el mar y las costas (baja hacia los bordes) y sube alrededor de cada
  pueblo para que quede en tierra firme. Un ruido "de crestas" marca las **cordilleras**
  (objetos `mountain` que bloquean), con un arco abierto hacia la capital alrededor de Roca Alta.
- **Latitud y humedad**: nieve al norte, desierto al sur, pantano alrededor de Junco Verde y en
  los bajos húmedos; bosques y praderas en el resto. Al pie de las montañas, una franja
  pedregosa. Cada bioma tiene su vegetación (pino nevado, cactus, juncos, sauces…).
- **Ríos**: bajan desde el pie de la montaña siempre hacia lo más bajo hasta el mar (o terminan
  en una laguna).

Las cordilleras solo aparecen en algunas regiones y se les quitan los cordones de un tile (parecen
cercos): quedan macizos, y el resto del continente es abierto, con bosques ralos.

Encima se estampan las ciudades (`TownPlan`: plano, lugar y clima) y se trazan
**caminos** entre ellos con A* (`roads.ts`): cada terreno tiene su costo (el agua y la montaña,
mucho) y doblar también cuesta, así salen tramos largos y rectos que cruzan los ríos por lo más
angosto con **puentes** de tablones. Son de tres tiles de ancho, con banquinas sin árboles, y van
**empedrados** cerca de los pueblos (las calles de los pueblos también). A la salida de cada
pueblo, un **cartel** (`TileMap.signs`) dice adónde lleva el camino. Cada lugar con nombre y la
boca de la cueva tienen un **sendero** de tierra hasta el camino más cercano.

`places.ts` ubica los **lugares con nombre** según su bioma y su distancia a la capital
(campamento orco, torre en ruinas, cementerio, faro, refugio en la nieve, ruinas del desierto,
paso de montaña) y la boca de la cueva al pie de una cordillera. Son zonas con `wild: true`: se
ve el nombre pero no protegen. Las criaturas sueltas salen de una densidad por bioma
(`BIOME_CREATURES`) y cada lugar tiene sus habitantes; los alrededores de los pueblos quedan
tranquilos. Con un mapa chico (menos de 200) queda solo la capital.

`city-builder.ts` arma cada **ciudad** como un plano (`MapRegion`, el mismo que sale de un
mapa de Tiled) sobre un lienzo de tiles: avenidas en cruz con la plaza, muralla con puertas al
medio de cada lado (donde llegan los caminos), cuadras partidas por calles con una casa cada una
(`Plan.enclose` pone las paredes en el borde de atrás de los tiles, como en los mapas de Tiled),
los negocios con su gente cerca de la plaza, el castillo en la capital y, afuera, caballeriza,
huertas y cementerio. Un `Style` por región elige paredes, pisos, calles, muralla y faroles. Las
criaturas del cementerio salen en `MapRegion.lairs`; `procedural-map.ts` las corre al lugar del
pueblo y `places.ts` las suma a las del continente. Cada zona protegida es lo de adentro de la
muralla; el cementerio y el refugio de los bandidos son `wild` (no protegen). Los objetos de 2 × 2
(torre, cripta, fuente) ocupan todos sus tiles. `furnishShop` y `furnishHome` amueblan cada casa
sin tapar el paso de la puerta al centro; las bibliotecas y estantes se cuelgan de la pared con
`Plan.onWall` (otro objeto en el mismo tile que la pared). El río de la capital marca en
`MapRegion.rivers` por dónde entra y sale, y `procedural-map.ts` lo sigue afuera.

**Puertas:** `DOORS` (shared) une cada puerta cerrada con su dibujo abierto. El estado es lo
único del mapa que cambia: `TileMap.setDoorOpen` y `isWalkable` (una puerta abierta no bloquea).
El servidor (`use-cases/doors.ts`) abre o cierra con `useDoor` si el jugador está al lado y avisa
a todos con `door`; quien entra recibe las abiertas en `welcome.openDoors`. El cliente actualiza
su mapa (la predicción de movimiento usa el mismo) y `StaticLayer.refreshDoor` cambia el dibujo.
Las **puertas dobles** son dos hojas (`*-l` en la menor coordenada y `*-r` en la siguiente) con la
bisagra en el marco de afuera y sin jamba en el medio: `doorPartner` encuentra la otra hoja y
`Doors.use` abre y cierra las dos juntas (`Plan.doubleDoor` las pone; la caballeriza, el salón del
trono y los pasillos de la mazmorra las usan).

**Nada tapa el paso:** `Plan.repair` revisa al final de cada ciudad que desde la plaza se llegue
caminando (con las puertas abiertas) a todo el suelo libre y que cada puerta tenga paso de los dos
lados: saca el mueble que cierra un rincón, abre una puerta en una pared de casa que deja un cuarto
cerrado y tapa los huecos chicos encerrados. La muralla sigue un contorno con las esquinas cortadas
en diagonal (distintas en cada ciudad), la plaza es redonda y las cuadras cambian de tamaño en cada
barrio. Las pruebas de `city-builder.test.ts` y `dungeon-map.test.ts` lo verifican en varias semillas.

**Asientos:** `SEATS` (shared) dice qué objetos son asiento y hacia dónde miran; `TileMap.seatAt`
lo responde por tile. Sentarse es solo visual: el cliente dibuja el cuadro `sit` (pose propia
de silla en `humanoid-rig`) cuando la persona está quieta, a pie y en paz sobre un asiento.

El **minimapa** (`ui/minimap.ts`) dibuja el mapa una vez a un pixel por tile y lo muestra girado
como la vista isométrica, centrado en el jugador, con la gente cerca y los nombres de los
lugares; se abre y se cierra con el botón Mapa o la tecla M y recuerda si quedó abierto.

El cliente arma el terreno por bloques de 16×16 recién cuando entran en pantalla, y el servidor
comprime los mensajes de la conexión (el mapa viaja al entrar).

### Mazmorra

`world-builder.ts` arma un solo mapa: el continente a la izquierda, roca maciza en el medio y la
mazmorra (`dungeon-map.ts`) a la derecha. La mazmorra son cavernas de forma irregular (una elipse
con el borde ondulado y lóbulos, suavizada) en serpentina, unidas por pasillos de dos tiles que
serpentean entre puntos al azar; la roca que toca el suelo se vuelve `cave-wall`. Las puertas
dobles van en el primer tramo recto del pasillo al salir de cada caverna (de huesos en la guarida),
y los braseros y estalagmitas solo se ponen si no cierran ningún paso ni tapan una puerta. Se entra y se sale por
**teletransportes** del mapa (`TileMap.teleporters`): `MovePlayer`, después de un paso, mira si el
tile lleva a otro lado y llama a `teleport`. El cliente no predice pasos desde un teletransporte.
La zona de la mazmorra tiene `dungeon: true`: no es protegida (`safeZoneAt`) y el cliente la dibuja
oscura a cualquier hora. Las criaturas de cada sala salen de `LAIR_LEVELS` según la profundidad;
la última es la guarida del dragón. El dragón rojo es grande (lienzo propio en `dragon-art.ts`,
casi tres veces una persona); el dragón joven es el chico, en el fondo y en las Tierras de Ceniza.

### Montañas

Las montañas son según el diseño del juego: terreno de roca (`Terrain.Mountain`) que sube en laderas, más alto
cuanto más adentro del macizo (`mountains.ts`, al final de `populateContinent`). La marca
`mountain` sigue en cada tile (bloquea y se pica con el pico) pero no se dibuja
(`INVISIBLE_STATICS`); encima van riscos sueltos de tres formas (`crag`, `crag-spire`,
`crag-ledge`). Los macizos grandes tienen una **mina**: un socavón de dos tiles que entra hasta una
galería, con su nombre de región. Y ningún rincón de tierra firme queda encerrado (por montañas,
árboles o un farol delante de una puerta): se le abre el paso más corto, nunca a través de paredes.
En el campo, un ruido de **claros** deja zonas lisas, sin plantas ni piedras, para poder construir.

### Rango de visión

Cada jugador solo recibe lo que pasa a 18 tiles o menos : al moverse, el servidor
calcula quién entra y quién sale de su rango y envía `mobileAppeared` / `mobileDisappeared` en
ambos sentidos. El chat en voz alta también se oye solo dentro de ese rango (el de grupo y el de
gremio llega a sus miembros estén donde estén).

## Render

- **Terreno** (`TerrainLayer`): rombos de 44×44 (el tamaño de tile del juego) dibujados a
  resolución completa, con bordes mezclados según los vecinos, en bloques de 16×16 que se
  ocultan fuera de cámara. El color de cada terreno y variante se calcula una sola vez por
  pixel (`colorField` en `terrain-art.ts`) y cada combinación de vecinos lo reutiliza: así un
  tile nuevo cuesta décimas de milisegundo en vez de casi diez. El terreno es un grupo de
  dibujo propio de Pixi (`isRenderGroup`), así no se rearma su lista de dibujo cada vez que
  un personaje se mueve.
- **Sin tirones al caminar**: los bloques de terreno y de objetos que están cerca de la
  pantalla (`PREPARE_MARGIN`) se preparan de antemano, de a uno por cuadro: primero se dibujan
  sus texturas con `TextureCache.pump` (y se suben a la placa de video ahí mismo) y después se
  arma el bloque oculto. Los objetos que salen de pantalla se ocultan y recién se destruyen
  lejos (`DISCARD_MARGIN`), así ir y volver no rearma nada.
- **Objetos y personajes** comparten una capa ordenada por profundidad (`x + y`), así se puede
  pasar por detrás de un árbol o una pared. `StaticLayer` solo crea sprites de los bloques
  cercanos y vuelve translúcido lo que tapa al personaje.
- **Día y noche** (`Lighting`): un mapa de luz a media resolución que multiplica todo lo que
  se ve. Se arma cada cuadro con el color de ambiente según la hora (oscuro y azulado de noche)
  y los halos cálidos de los faroles, la forja, el santuario y el propio jugador, sumados. Así
  la luz ilumina el terreno, las paredes, las criaturas y los personajes que toca en vez de
  taparlos. Los hechizos y las flechas van por encima (brillan de noche). Con Visión nocturna
  no hay oscuridad: se ve como de día. En una mazmorra es de noche siempre, con un ambiente más
  oscuro y sin azul de luna; los braseros iluminan las salas.
- Personajes: modelos de volumen en 8 direcciones, con caminata, carrera y acciones. Caminar y
  correr tienen 8 cuadros por ciclo (las poses clave se interpolan). Se dibujan pixel a pixel
  (`ART_DETAIL` = 1) y se muestran sin suavizar; se probó el doble de detalle con sombreado
  continuo y se veía peor. El cliente dibuja de antemano el ciclo hacia donde mira cada uno (`TextureCache.pump`), unos
  milisegundos por cuadro, así moverse no da tirones.

## Interfaz: atajos y celular

- **Barra de atajos**: el modelo está en `core/hotbar.ts` (casilleros con un objeto por tipo o un
  hechizo, lo guardado en el navegador, contar y buscar en la mochila) y la vista en
  `ui/hotbar-bar.ts`. `GameSession.setUpHotbar` decide qué hace cada casillero: los objetos se
  buscan en la mochila al usarlos (las vendas y los hechizos de ayuda van a uno mismo). El
  servidor no sabe nada de la barra: recibe los mismos pedidos que con doble clic o el libro.
- **Modo táctil** (`html.touch-ui`, cuando la pantalla es táctil sin mouse o con `?tactil`):
  `input/joystick.ts` da una intención de movimiento con prioridad sobre el resto en
  `InputController` (que además acerca o aleja con dos dedos); `ui/touch-hud.ts` pone el botón
  de atacar, el menú y el aviso de girar el celular. El botón de atacar usa `nextAutoTarget`
  (`core/targeting.ts`): la criatura salvaje viva más cercana, sin personas ni criaturas con
  dueño. El diseño de la pantalla es solo CSS. El diseño de juego está en `docs/CELULAR.md`.

## Hechizos del juego completos y campos con partículas (etapa 65)

- **Los 64 hechizos**: se sumaron los que faltaban, cada uno en su círculo según el diseño del juego. En el
  primero, Armadura reactiva. En el tercero, Cerradura mágica, Telequinesis y Abrir cerradura.
  En el quinto, Espíritu de espadas, Disipar campo, Incógnito, Reflejo mágico e Invocar criatura.
  En el sexto, Disipar. En el séptimo, Disipar en grupo y Transformación. Las reglas están en
  `@fenix/shared` (`spell-catalog.ts`: `SUMMONED_BEASTS`, `POLYMORPH_FORMS`, `dispelChance`,
  `reactiveArmorPool`, `unlockReach`) y la resolución en `server/domain/magic/spellcasting.ts`.
- **Armadura reactiva** (`combat.ts`): en los golpes cuerpo a cuerpo se queda con la mitad del
  daño y se lo devuelve a quien pega, hasta gastar su reserva. **Reflejo mágico**: el próximo
  hechizo dañino contra uno solo vuelve contra quien lo lanzó (los de área, no).
- **Incógnito y Transformación** cambian lo que ven los demás, no al jugador. `Player.disguise`
  guarda el nombre y la cara falsos (el que habla en voz alta aparece con el nombre falso) y
  `Player.form` el cuerpo de animal o criatura (sin el equipo a la vista). El servidor manda
  `mobileLook` para volver a dibujarlo y lo deshace solo cuando se termina el efecto o al morir.
  Transformado en caballo, corre como montado (`moveDuration` con `mounted`), y el botón de
  atacar no elige a una persona transformada (`MobileSnapshot.polymorphed`). La forma se elige
  en `ui/polymorph-picker.ts`.
- **Disipar** solo afecta a criaturas invocadas (`ownerId` y `expiresAt`), con
  probabilidad según la Magia; **Disipar en grupo**, a las ajenas alrededor de un lugar.
  **Disipar campo** deshace un tile de un muro o campo (`Fields.dispel`).
- **Cerraduras y Telequinesis** usan los casos de uso que ya existían: `Containers.magicLock`,
  `magicUnlock` y `springTrap`, y `Doors.use` con más alcance.
- **Campos con partículas** (`client/rendering/field-layer.ts`): el fuego y el veneno son
  lenguas de llama que suben, se achican y cambian de color, con chispas, humo, brasas y luz de
  noche. El veneno es el mismo fuego en verde. El muro de piedra es un tramo de pared recto a lo
  largo de la hilera (`drawFieldWall` en `@fenix/art`), que sale de mirar los tiles vecinos.
  Las partículas no se guardan: cada una sale de una semilla y del tiempo (`rendering/particles.ts`).
  La bola de fuego, la columna de fuego y la explosión usan las mismas partículas
  (`effects-layer.ts`).
- **Textos sobre los techos**: el nombre, la vida, lo que dice cada uno y los números de daño
  van en `CharacterView.labels`, otra capa por encima de todo el mundo, así ningún techo los tapa.

## Bolsas, tina con panel de colores y resbalar contra paredes (etapa 66)

- **Guardar en bolsas**: soltar un objeto sobre una bolsa (un ícono con `data-bag` en la mochila
  o en otro recipiente) lo guarda adentro (`drag-controller.ts`, que ilumina la bolsa
  al pasar por encima). El servidor ya aceptaba `container` sin lugar: busca el primer casillero
  libre.
- **Lo de las bolsas cuenta**: `Items.countInBackpack` y `consumeFromBackpack` miran también
  adentro de las bolsas de la mochila (`Items.carried`), así los reactivos en su bolsa sirven
  para los hechizos. Los personajes nuevos y los de prueba traen los reactivos en una bolsa
  (`domain/items/reagent-bag.ts`).
- **Tina de tintura**: el panel (`ui/dye-window.ts`) tiene 18 tonos con 7 matices cada uno, más
  los grises (`DYE_FAMILIES` en `@fenix/shared`). Primero se le elige el color a la tina
  (`tintTub`: el agua toma ese color y se guarda en el objeto). Después se tiñe del color de la
  tina (`dye`, que gasta una tintura). Las bolsas también se tiñen.
- **Personaje de prueba sin oro**: `Player.testKit` guarda qué versión del kit de prueba ya se le
  aplicó. La versión 2 le saca una sola vez el oro que tenía; lo que gane después lo conserva.
- **Resbalar contra las paredes** (`slideDirection` en `@fenix/shared`): un paso en
  diagonal de la grilla que choca prueba las dos direcciones vecinas y sigue por la libre (hacia
  donde tira el mouse o el joystick, `MovementIntent.lean`). De frente contra algo se frena. Lo
  resuelve el cliente al predecir el paso y manda la dirección final; el servidor la valida igual
  que siempre.
- **Chequeo rápido**: `npm run check:fast` corre formato, tipos y solo las pruebas de los módulos
  que cambiaron (Vitest sigue los imports). La batería completa la corre la integración continua.
  Cambiar un catálogo compartido (objetos, mensajes) igual dispara casi todas, porque todo lo usa.

## Orden del código: imports por módulo (etapa 67)

- **Nadie importa `@fenix/shared` entero.** Cada archivo trae solo el módulo que usa:
  `@fenix/shared/items/item-catalog`, `@fenix/shared/magic/spell-catalog`,
  `@fenix/shared/protocol/messages`, etc. (`exports` del `package.json` de shared). La regla
  está en `eslint.config.js` (`WHOLE_SHARED`).
- **Por qué:** Vitest decide qué pruebas correr siguiendo los imports. Con el barril entero,
  tocar cualquier archivo compartido disparaba 54 de los 73 archivos de pruebas. Con imports por
  módulo, tocar los colores del tinte dispara 36, y tocar el arte, 3.
- **El nudo de `GameApplication`** se desató en la etapa 68 (ver «Módulos del servidor»).

## Módulos del servidor (etapa 68)

Hasta la etapa 67, `GameApplication` armaba todos los casos de uso juntos, los cosía con unas
veinte funciones cruzadas (`useItem.openBook = …`, `loop.onCreatureKilled = …`) y repartía los
pedidos en un `switch` gigante. Cada funcionalidad nueva tocaba por dentro esa clase y casi
siempre alguna otra (el bucle del juego, los recipientes, las puertas), y 32 archivos de pruebas
dependían de todo junto. Ahora cada funcionalidad es un **módulo** que se enchufa solo:

```
                 game.ts  (la única lista de módulos: createGame)
                    │
        ┌───────────┴─────────────┐
        ▼                         ▼
 GameApplication            features/<nombre>/<nombre>.module.ts   × 22
 (sesión + reparto)          │  arma sus casos de uso y los registra
        │                    ▼
        └──────────►   kernel/  GameKernel
                       ├─ world, relojes, ids, azar, avisos (items, mobiles, social)
                       ├─ events    EventBus<GameEvents>     «pasó algo»
                       ├─ services  ServiceRegistry          «necesito que alguien haga…»
                       ├─ guards    move / container         «esto no se puede»
                       ├─ itemUses  doble clic por objeto
                       └─ skills    habilidades con botón
```

- **Un módulo** (`ModuleFactory = (kernel) => GameModule`) declara qué pedidos atiende
  (`handles`), y si quiere actuar en cada vuelta (`tick`), al entrar un jugador (`joined`) o al
  irse (`leaving`, antes de guardarlo; `left`, después). Al armarse registra en el núcleo lo que
  da y lo que escucha.
- **Eventos** (`kernel/game-events.ts`): quien provoca algo lo avisa, sin saber quién escucha.
  Ejemplos: el combate avisa `creatureKilled` y las misiones cuentan la presa; el chat avisa
  `spoke` y lo escuchan el timonel, los vecinos y el sigilo (que descubre al escondido).
- **Servicios** (`kernel/services.ts`): interfaces chicas que da un módulo y usan otros
  (`movement.teleport`, `combat.hurt/slay/dismiss`, `containers.openFor`, `banking`…). Se piden
  con `lazy` (se buscan al usarse; si falta el módulo, error claro) u `optional` (sin el módulo
  no pasa nada: nadie se esconde, no hay portales, no hay cuerpos, no hay monturas).
- **Reglas** (`kernel/guards.ts`): un módulo suma motivos para negar algo (los barcos no dejan
  subir a uno ajeno ni abrir su bodega) sin que el movimiento o los recipientes lo conozcan.
- **Usos de objetos** (`kernel/item-uses.ts`): el doble clic sobre un libro lo atiende el
  módulo de libros, sobre un mapa el de tesoros, sobre una bolsa el de recipientes.
- **`GameApplication`** atiende la sesión (cuentas, entrar, guardar, salir) y reparte cada pedido
  al módulo que lo declaró; si dos módulos declaran el mismo pedido, el armado falla.
- **El orden de `ALL_MODULES`** es el de cada vuelta del mundo, el de los ganchos y el de los
  avisos. Importa en dos lugares, comentados en `game.ts`: el sigilo va justo después del
  combate (quien deja de estar invisible se ve antes de que lo rastreen) y los barcos antes que
  las leyendas (al hablar, el timonel obedece antes de que conteste un vecino).

**Reglas** (regla `fenix/module-boundaries` en `eslint.config.js`; resuelve la ruta real de
cada import, a cualquier profundidad y con cualquier extensión):

1. Una funcionalidad no importa a otra (`features/a` no ve `features/b`).
2. Una funcionalidad no conoce el armado (`game.ts`, `game-application.ts`).
3. El núcleo no conoce a ninguna funcionalidad.
4. `GameApplication` solo conoce la sesión; los módulos se los pasa `game.ts`.
5. Ningún otro archivo de la aplicación (puertos, etc.) importa módulos: solo `game.ts`.

**Sumar una funcionalidad:** crear `features/<nombre>/` con sus casos de uso y su
`<nombre>.module.ts`, agregarlo a `ALL_MODULES`, y si otro módulo tiene que enterarse de algo,
sumar un evento o un servicio al núcleo (una línea en su interfaz), nunca un import cruzado.

**Pruebas:** cada prueba arma el juego solo con los módulos que usa
(`gameWith([movementModule, combatModule, …])`, en `test-support/game.ts`), así Vitest corre
solo las pruebas de lo que cambió. `game.test.ts` comprueba el armado completo: que cada pedido
del protocolo tenga un módulo que lo atienda y que los servicios pedidos existan.

**Medido con `vitest related`** (archivos de pruebas que corren al tocar un archivo):

| Archivo tocado                    | Antes (etapa 67) | Ahora |
| --------------------------------- | ---------------- | ----- |
| libros, tinturas, barcos, sigilo… | 33               | 4     |
| recipientes                       | 33               | 7     |
| movimiento                        | 33               | 13    |
| bucle de combate                  | 33               | 19    |
| núcleo o `GameApplication`        | 33               | 34–35 |

Las 4 fijas son las del módulo, el armado completo (`game.test.ts`) y las dos de integración
(servidor en red y modo solo). Tocar el núcleo corre todo, como corresponde.

## Efectos de hechizos y veneno a la vista (etapa 70)

- **Un efecto propio por hechizo.** Antes muchos hechizos compartían destellos, anillos o
  hundimientos genéricos. Ahora cada uno de los 64 tiene su receta en
  `client/src/rendering/spell-fx/recipes.ts`: una lista de capas que se dibujan juntas, cada
  una en su parte del tiempo (un proyectil viaja y después estalla).
  - `painters.ts`: los trazos con que se arman (proyectiles, partículas, auras que suben o
    caen, dibujos en el piso, cúpulas y cristales, espirales, rayos, fuego, explosión,
    meteoritos, portales, remolinos, polvo, novas, ondas). Todo procedural, sin guardar
    estado: cada partícula sale de una semilla y del tiempo.
  - El **relámpago** cae largo desde el cielo, quebrado, con ramas, parpadeo y chispas.
  - La **explosión** es de partículas: fogonazo, onda en el piso, bola de fuego, bolas de
    llama que se abren, brasas que vuelan y humo.
  - Los refuerzos suben (cruces de curación, diamantes de agilidad, estrellas de bendición) y
    las maldiciones caen (gotas violetas, anillos); las protecciones envuelven (cúpula de
    facetas, espejo, púas, cristales de hielo).
  - `recipes.test.ts` exige que los 64 tengan efecto, que ninguno sea igual a otro y que todos
    se dibujen de principio a fin.
- **Veneno a la vista.** `MobileSnapshot` y `mobileHealth` llevan `poisoned`; el
  servidor lo avisa al envenenarse, al curarse y cuando se pasa. La barra de vida sobre la
  cabeza y la del panel se ven verde veneno.

## Opciones, barra de información y atajos de teclado (etapa 71)

Un panel de opciones como el de un asistente del juego (tecla **P** o botón **Opciones**; en el
celular, en el menú). Todo vive en el navegador (`fenix.opciones`); los atajos mandan los mismos
pedidos que la barra de atajos y los botones, y el servidor decide como siempre.

- **`client/src/core/options.ts`** (lógica pura, con pruebas): qué puede mostrar la barra de
  información y cómo se calcula cada dato (`infoChips`), las combinaciones de teclas
  (`comboOf`: «F1», «Shift+Q», «Ctrl+Alt+3», «Num 7»), los atajos y cómo se guardan y validan.
  Caminar (WASD, flechas), Enter y Escape no se pueden pisar sin modificador.
- **Barra de información** (`ui/info-bar.ts`): una línea en la barra superior con los ocho
  reactivos (ícono y cantidad), oro, peso, vendas, pociones, flechas, vida, maná o energía, en
  el orden elegido; lo que se acaba se pone rojo. Cuenta lo de adentro de las bolsas: el
  inventario trae `carried` (totales por clase de objeto, calculados por el servidor).
- **Ventana de opciones** (`ui/options-window.ts`): pestañas _Barra de información_ (marcar y
  ordenar), _General_ (nombres, números de daño, mapa chico, barra de atajos) y _Atajos de
  teclado_ (elegir tecla, elegir qué hace: comando, hechizo por círculo, objeto o habilidad).
- **`app/options-ui.ts`** junta todo: guarda, aplica y atiende los atajos antes que las teclas
  del juego (como un asistente).
- **Celular**: la barra va en dos líneas angostas arriba y se desliza de costado; la pestaña de
  atajos explica que ahí los atajos son la barra de abajo y los cuatro alrededor de Atacar.

## Casas de los jugadores (etapa 72)

Casas prefabricadas según el diseño del juego: se compra la escritura a **Octavio el arquitecto** (en la capital y
en los pueblos medianos), se usa en el campo y la casa aparece entera, con sus cofres. Las
compras de 2000 monedas o más se pueden pagar con el oro del banco.

- **Planos** (`shared/domain/housing/houses.ts`): nueve casas de distintos tamaños y estilos
  (tablas, troncos, piedra, piedra negra, arenisca): casilla de tablas, cabaña de troncos, casa
  chica de piedra, casa de arenisca con patio, casas de dos plantas, torre de piedra negra,
  torreón y fortaleza. Cada plano dice el piso de adentro, cuántos pisos altos, si tiene patio o
  dos cuartos, la puerta (sola, doble o de hierro), los cofres y el precio.
- **El plano armado** (`layout.ts`): paredes, ventanas, puertas, patio cercado, escalera, cofres,
  cartel y cada piso alto con su propia grilla (como los pisos de los pueblos), con la azotea o el
  techo arriba de todo. Siempre el mismo para cada clase de casa.
- **En el mapa** (`structure.ts`): `houseStructure` arma la casa como una construcción del mapa
  (`MapStructure`: objetos fijos, pisos, zonas y teletransportes de las escaleras). Los pisos altos
  van en **lugares apartados** (`World.houseSlots`): la roca vacía de debajo de la mazmorra y de lo
  que hay bajo los pueblos, así el mapa no crece. `placementProblem` dice si se puede levantar:
  tierra firme de campo (no caminos, agua ni pisos de pueblo), fuera de pueblos y lugares con
  nombre, sin árboles ni rocas debajo, sin pegarse a otra casa y sin mucha pendiente.
- **`TileMap.addStructure` / `removeStructure`**: el mapa acepta construcciones mientras se juega.
  Se cuentan aparte de lo del mapa original (terreno, tiles que tapan el paso o la vista, puertas,
  asientos, zonas, pisos altos anclados y teletransportes), y al sacarla todo vuelve a ser como
  antes. Las zonas construidas van antes que las del mapa en `regionAt`. El servidor y el cliente
  arman lo mismo con `houseStructure`, así la predicción de movimiento coincide.
- **Servidor** (`features/housing`): levantar (escritura en la mochila, una casa por personaje,
  cerca, el lugar libre de gente y de cosas), la ventana de la casa, echar a las visitas, demoler
  (con los cofres vacíos: vuelve la escritura) y los permisos. Se enchufa con las reglas del núcleo:
  `guards.door` (las puertas de una casa privada solo las abren los amigos; desde adentro, siempre),
  `guards.move` (los echados no entran), `guards.take` (lo que hay adentro es de los amigos) y
  `guards.container` (los cofres y bolsas de adentro, también).
- **Muebles** (`features/furniture`, reglas en `shared/housing/furniture.ts`): los muebles que
  fabrica un carpintero (objetos con `furniture`) se ponen con doble clic en un lugar libre del piso
  de adentro de la casa (`placeFurniture`), a dos tiles o menos, sin tapar puertas: quedan como
  piezas de la casa (`HouseSite.furniture`, ocupan su tile, no se roban y se guardan con la casa).
  El dueño o un copropietario los gira o los vuelve a guardar en la mochila (`furnitureAction`).
  Entran doce por cada cofre que trae la casa. La casa los da al módulo con el servicio `houses`.
- **Permisos**: dueño, copropietarios (todo menos demoler y nombrar copropietarios), amigos (abren
  puertas y cofres, levantan lo de adentro), visitas y echados. Pública: cualquiera abre las
  puertas, menos los echados.
- **Guardado**: las casas y lo que tienen adentro (el piso y los cofres) se guardan aparte de los
  personajes (`HouseStore`: `casas.json` en el servidor, el navegador en el modo solo), cada minuto
  y al apagar (`GameModule.saveAll`). Si el mundo cambió, la casa vuelve a su dueño como escritura
  en el banco.
- **Cliente**: `ClientGame` arma las casas en su mapa (`houses`, `houseChanged`, `houseRemoved`);
  el dibujo suma un bloque de objetos por casa (`StaticLayer.addStructure`), vuelve a armar el
  terreno que cambió (`TerrainLayer.invalidate`) y los pisos altos (`FloorLayer.sync`). Al usar la
  escritura, `WorldHouses` muestra la casa en el suelo (verde si se puede, roja si no) siguiendo el
  puntero; con el dedo, el primer toque la muestra y el segundo la levanta. Doble clic en el cartel
  abre la ventana de la casa (`HouseWindow`).
- **Para más adelante**: el deterioro de las casas abandonadas y no dejar marcar runas adentro de
  una casa ajena.

## Casa a medida (etapa 73)

Como el diseñador de casas del juego: el arquitecto vende **lotes** vacíos (escrituras como las de las
casas) y, adentro, una ventana de diseño deja poner las piezas planta por planta.

- **Lotes** (`houses.ts`, `lot: true`): chico 6×6 (2 plantas, 2 cofres, 2000 monedas), mediano 9×9
  (2 plantas, 3 cofres, 5000), grande 12×12 (3 plantas, 4 cofres, 10000) y muy grande 15×15
  (3 plantas, 5 cofres, 18000). La medida es el interior: el lote ocupa dos tiles más por lado.
- **Diseño** (`shared/domain/housing/design.ts`): una grilla por planta del tamaño del lote, con
  dos letras por tile (piso y pieza), así entra en un mensaje chico. Pisos (madera, laja, baldosas,
  arenisca, barro, mármol), paredes y ventanas de cada estilo, puertas de madera o de hierro,
  escaleras y cofres. Las paredes, ventanas y puertas toman su orientación de las vecinas
  (esquina, columna, a lo largo de x o de y). El techo va solo, arriba de lo último construido
  (de tablas o azotea de piedra).
- **Reglas** (`designProblem`): lo de arriba se apoya en un piso o una pared de abajo; a cada
  planta se sube por una escalera (una por planta), con piso libre arriba y al lado; los cofres
  tienen piso, no se pasan de los del lote y se llega a ellos (y a las escaleras) caminando desde
  afuera. La entrada y el cartel quedan afuera, del lado de la calle, así nunca se tapan.
- **El plano** (`customLayout`): el mismo `HouseLayout` que el de las casas hechas, con los pisos
  altos en sus lugares apartados (un lote los reserva todos desde el principio). `siteLayout` elige
  el plano de la clase o el del diseño; `houseStructure` y el resto no cambian.
- **Costos** (`designCost`): cada pieza cuesta oro o materiales (tablas, troncos, bloques de
  piedra, lingotes de hierro). Al **confirmar** se paga lo nuevo con oro (de la mochila y, si no
  alcanza, del banco) o con materiales (de la mochila y de los cofres de la casa); lo que se saca
  devuelve la mitad de sus materiales (nunca oro: así no se gana nada armando y desarmando). Al
  demoler, vuelven la escritura del lote y la mitad de los materiales de la obra.
- **Servidor** (`Housing.design`, `BuildingPayment`): solo el dueño, cerca o adentro; el diseño
  tiene que ser de ese lote y construible; no puede haber cosas tiradas donde cambia la casa ni
  cosas en un cofre que se saca. Quien está parado donde cambia algo sale afuera; los cofres que
  siguen quedan con lo suyo. El diseño se guarda con la casa (`SavedHouse.design`).
- **Cliente** (`HouseDesignWindow`): el lote visto desde arriba, planta por planta; se elige una
  pieza y se pinta (arrastrando también), con atajos para rodear de paredes y poner piso en todo.
  Muestra lo que cuesta en oro y en materiales (con lo que hay en la mochila), lo que vuelve y por
  qué todavía no se puede construir. Nada cambia en el mundo hasta pagar.
- **Materiales**: el arquitecto vende bloques de piedra (nuevo), tablas, troncos y lingotes; el
  carpintero y el leñador, tablas y troncos.

## Ventanas que se corren (etapa 74)

según el diseño del juego, cada ventana (`GameWindow`) se arrastra desde cualquier lugar que no tenga su propio
toque (no solo desde la barra): los objetos, los botones y la grilla de diseño siguen siendo
suyos, y desde el cuerpo recién arrastra cuando el dedo se mueve unos píxeles. Se puede correr
fuera de la pantalla dejando 48 px asomados para volver a agarrarla. Tocarla la trae adelante; su
atajo (B, C, el botón Mochila…) la trae adelante y entera si estaba tapada o corrida, y si ya
estaba así, la cierra.

## Continente de la selva (etapa 76)

Al oeste del continente de Puerto Ceniza, cruzando el mar, hay un segundo continente de selva y
ruinas antiguas (unos 800 × 1200 tiles de tierra en el mapa de 1400 × 2000).

- **Forma**: `generateIslandMap({ shape: 'jungle' })` usa `JungleShape`: varios lóbulos con la
  costa recortada, un espinazo de sierras de norte a sur con pasos y macizos sueltos. Hace calor en
  todas partes: selva cerrada, manglares (pantano) en lo bajo y húmedo, y claros de sabana.
- **Armado**: `buildWorld` genera la franja de la selva aparte (`withJungleWest`), corre todo el
  continente principal hacia el este y une los dos en un mismo mapa antes de sumar la mazmorra, lo
  de abajo de los pueblos y los pisos altos (así el pueblo de la selva también tiene cripta y pisos).
  Solo en mapas grandes y alargados (desde 1000 de ancho) o con `jungle: true`; las pruebas chicas
  no lo arman. Cambió la forma del mundo: `WORLD_VERSION` 9.
- **Puerto Esmeralda**: pueblo de estilo `jungle` (troncos, empalizada, empedrado de una ciudad
  antigua, palmeras y braseros), con su muelle. No se llega caminando: hay que ir en barco o con
  runas.
- **Lugares** (`populateContinent(…, 'jungle')`): Pirámide del Jaguar (gradas con altura), Ciudad
  Perdida, Templo Hundido, Altar de las Serpientes, Terrazas de los Monos, Tumbas del Rey Olvidado y
  el Campamento de los Exploradores. Los senderos forman una red: cada uno va al pueblo o al lugar
  ya unido más cercano. La fauna es la de la selva (jaguares, panteras, gorilas, pitones,
  cocodrilos, hombres lagarto).

## Ruinas y tribus de la selva (etapa 77)

El continente de la selva toma un aire mesoamericano, con arte propio (procedural, sin copiar
ningún monumento real):

- **Objetos nuevos** (`statics.ts` + `static-art.ts`): cabeza colosal de piedra (con casco y
  orejeras, medio tapada por plantas), estela tallada, cabeza de serpiente emplumada, aro del juego
  de pelota, tótem pintado y choza de paja. Las caras miran a la cámara (`toCamera`).
- **Lugares**: la Pirámide del Jaguar suma estelas y cabezas de serpiente al pie de la escalinata;
  nuevos: Aldea de los Hombres Jaguar (empalizada, chozas, tótems), Corral de los Jinetes, Cabezas
  Colosales, Juego de Pelota (cancha entre dos taludes con sus aros) y Plaza de las Estelas.
  Además hay cabezas y estelas sueltas entre los árboles.
- **Tribus** (humanos hostiles, `human-foe-art.ts`): guerrero tribal (lanza y escudo), jinete
  tribal montado en un lagarto corredor (usa el lienzo de la montura; muerto, queda tirado sin
  ella) y chamán tribal (lanza hechizos y se cura). Todos llevan la **máscara tribal**, un objeto
  nuevo de cabeza (madera pintada con penacho de plumas) que pueden soltar al morir. También
  andan sueltos por la selva.

## Botín de los humanos, más oro y habilidades más rápidas (etapa 78)

- **Los humanos dejan lo que llevan**: cada humano hostil (bárbaros, piratas, corsarios,
  bandoleros, guerreros, jinetes y chamanes tribales) tiene su `outfit` en el catálogo de
  criaturas: lo que lleva puesto y en las manos. El dibujo sale de ahí (`human-foe-art.ts`) y, al
  morir, todo eso queda entero en el cuerpo (máscaras tribales incluidas, que se pueden poner).
- **Bolsa de reactivos**: los que hacen magia (el chamán tribal, el mago esquelético) tienen una
  `bag` en el catálogo; al morir dejan una bolsa con sus reactivos adentro (`CorpseDrop.contents`).
  Al desaparecer el cuerpo, se borra también lo de adentro de sus bolsas.
- **Oro**: todo el oro del botín sale un 30 % más (`GOLD_BONUS`, en `rollLoot`).
- **Habilidades**: hasta 50 se sube con cada uso (`FAST_GAIN_UNTIL`), de a 1,0 hasta 25 y de a 0,7
  hasta 50; de ahí en más, como antes.

## Altamar, carteles de comercio y luces de adentro (etapa 79)

- **Altamar**, sede imperial y puerto del sur del continente de la selva (estilo `imperial` de
  `city-builder.ts`): piedra y arenisca, calles de lajas, plaza de mármol con estatuas del
  emperador, estandartes en las puertas, faroles cada 5 tiles, palacio y todos los oficios.
  `buildHarbor` arma el puerto al sur de la muralla: muelle de piedra, muelles de madera con barcos
  amarrados, un puente hasta el **barrio flotante** (plataforma de tablones con mercado, estatua y
  los galpones del pescador y el astillero) y otro puente hasta el islote del faro. La región
  "Puerto de Altamar" es tan segura como la ciudad. En el continente, `TownPlan.harbor` abre un
  canal desde el agua del borde sur de la ciudad hasta el mar abierto. `WORLD_VERSION` 10.
- **Carteles de comercio** según el diseño del juego (`shop-sign-<ícono>-x|y`): una tabla colgada de un brazo de
  hierro junto a la puerta, perpendicular a la pared, con el ícono del oficio (yunque, serrucho,
  estrella, monedas, jarra, corazón, bolsa, tijera, arco, frasco, pan, jamón, gema, pluma, pez,
  ancla, casa, herradura, hacha). `Plan.shopSign` la cuelga en el primer tramo liso de pared.
- **Luces de adentro**: faroles de mano colgados y antorchas en las paredes (`wall-lantern-*`,
  `wall-torch-*`), mesitas con velas, y el farol de la calle rediseñado (zócalo de piedra, poste con
  anillos y volutas, farol de seis vidrios).
- **Interiores**: las casas suman ropero, mesita de velas junto a la cama, macetas, tapices y un
  farol; los comercios, su luz y una mesita con velas o una maceta en un rincón.

## Calabozo de hielo y criaturas de la nieve (etapa 80)

- **Calabozo de Hielo** (`ice-dungeon.ts`): se entra por una boca en la nieve del norte del
  continente principal (`iceEntrance`, que busca `populateContinent`). Cavernas de nieve y hielo
  unidas por túneles que serpentean (un árbol más tres atajos), un lago helado, un río subterráneo
  en diagonal con puentes donde lo cruzan los túneles y cristales de hielo que alumbran. Dos
  escaleras de piedra bajan a las **salas especiales**: el Trono de la Escarcha (liche de escarcha
  con magos y elementales) y el Santuario del Dragón de Hielo (cámara en cruz con el dragón).
  Diseño propio, inspirado en el calabozo de hielo del juego. Van como lugares bajo tierra en la
  columna de las criptas; `iceLinks` arma las escaleras.
- **Bestiario de la nieve**: yeti, troll de las nieves, araña de hielo, elemental de hielo, liche
  de escarcha y dragón de hielo toman el cuerpo de otra criatura teñido de hielo o de nieve
  (`ice-art.ts`: `FROST_VARIANTS` y `frosted`); el mago de escarcha es un humano con su ropa (la
  deja al morir, con su bolsa de reactivos). Yetis, trolls y magos andan también por la nieve.
- Objetos nuevos: `ice-wall` (pared de hielo con carámbanos) y `ice-crystal` (alumbra).

## Tumba de los Reyes (etapa 81)

- **Tumba de los Reyes** (`kings-tomb.ts`): se baja por una escalinata entre ruinas de arenisca en
  el desierto del continente principal (`tombEntrance`, con `findEntrance(bioma)`, la misma búsqueda
  que la boca del calabozo de hielo). Pasillo angosto que dobla hasta el vestíbulo, el gran salón
  con seis nichos de cada lado (sarcófago y un muerto en cada uno), la cripta del **rey de la
  tumba** al fondo con su trono y su guardia, y un corredor al este hasta una cámara en cruz con un
  liche, espectros y cofres. Muros de arenisca tallada (`tomb-wall`). Diseño propio, inspirado en
  la del juego.
- Criaturas nuevas: **momia** (cuerpo de zombi teñido de vendas viejas) y **rey de la tumba**
  (liche teñido de oro), con las paletas `linen` y `gold` de `ice-art.ts`.
- Los calabozos de afuera se arman igual en `world-builder.ts` (`specials` y `dungeonLinks`).

## El mundo del modo solo se guarda en el navegador (etapa 82)

- Generar el mundo es lo lento. `planWorld` lo deja como **plano** (`WorldBlueprint`: el mapa, la
  gente, los objetos y las criaturas con su casa) y `worldFromBlueprint` arma el mundo vivo desde ahí;
  `createWorld` hace las dos cosas.
- En el modo solo, `EmbeddedGateway` busca el plano en IndexedDB (`platform/world-cache.ts`). Si no
  está, lo genera una vez (con el aviso "Creando el mundo por primera vez…"), lo empaqueta
  (`blueprint-codec.ts`: terreno, alturas y objetos fijos en arreglos de números) y lo guarda. La
  clave lleva el id del mundo y la marca de la compilación (`__FENIX_BUILD__`): una versión nueva
  del juego genera el suyo. Si el navegador no deja guardar, anda igual (tarda como antes).
- Medido en Chromium: la primera entrada ~17 s; las siguientes ~4 s hasta estar en el juego.

## El cuerpo de los jugadores y el saqueo (etapa 83)

- Al morir un jugador, el combate avisa `playerDied` y el módulo de cuerpos deja en el suelo un
  objeto `player-corpse` (con `corpse`: nombre, dueño y si era inocente). `Items.strip` le pasa todo
  lo que llevaba encima y en la mochila, menos el equipo inicial, que sigue con el fantasma.
- Se abre con doble clic (la misma ventana que los cuerpos de las criaturas) y se revisa **de a un
  objeto**: el mensaje `corpse` lleva `noTakeAll` y la ventana esconde "Tomar todo"; el servidor
  también lo rechaza.
- Sacar algo del cuerpo de un inocente (que no sea el propio) vuelve criminal a quien lo hace.
- A los 7 minutos el cuerpo se vuelve un montón de huesos (`player-bones`) con lo que quedaba
  adentro; a los otros 7 se deshace con todo.

## El celular mejor repartido y la línea estética de las ventanas (etapa 84)

- Con el dedo, la pantalla se reparte en franjas: a la izquierda una columna (`.touch-column`) con
  la vida, los efectos y el chat; arriba al centro solo el lugar y la hora (la barra separa nombre, lugar, hora y compañía en partes); arriba a la
  derecha tres medallones con ícono (mochila, mapa y menú). Cambiar y soltar objetivo van a la
  izquierda de Atacar, y los atajos del arco quedan más separados para no pisarse.
- Los reactivos (lo elegido en Opciones) van en una barra larga arriba, entre la vida y los
  medallones; se arrastra desde su agarre a cualquier lugar (`ui/draggable.ts`, la misma pieza que
  mueve el minimapa). En Opciones se apaga sin olvidar lo elegido (`infoBar`) y se vuelve a su lugar.
- Puntos cardinales: el aro del minimapa lleva N, E, S y O en la diagonal que les toca (el minimapa
  está girado como la vista: el norte arriba a la derecha); el mapa del mundo, con el norte arriba,
  ocupa casi toda la pantalla (marco fino, sin barra de título) y lleva una rosa de los vientos de
  bronce, chica, sobre el mapa: en la esquina que tiene más mar (mirando el terreno), sin tapar
  tierra ni nombres.
- En la computadora, los reactivos también van en su propia barra, debajo de la de arriba, y se
  arrastran igual; lo que va debajo (la vida, el minimapa) baja lo que ella ocupe mientras está en
  su lugar.
- Al girar el celular dentro de un marco (la app de Claude), el aviso de cambio de tamaño puede
  llegar antes de tiempo o no llegar, y el juego quedaba con el tamaño de antes (agrandado). El
  dibujador vigila el tamaño real de su contenedor (`ResizeObserver`) y se vuelve a medir solo.
- Las ventanas con forma propia (el ataúd, la mochila de cuero, la bolsa…) no llevan marco: la
  ventana es el dibujo, justa a su contorno. Arriba, una franja invisible para arrastrarla y el
  medallón de cerrar en la esquina; el ataúd lleva sobre el pie una plaquita con el nombre y
  "Tomar todo".
- El joystick está despegado del borde (más cómodo hacia abajo y a la izquierda).
- El minimapa es redondo y se arrastra a cualquier lugar (también en la computadora); el lugar se
  guarda en fracciones de la pantalla (`fenix.minimapa.lugar`), así sirve al girar el celular.
- El menú tiene título y medallón para cerrar, y botones justos a la palabra.
- Línea estética común (regla del repo): paneles de cuero con marco de bronce, remaches en las
  esquinas (`--rivet`), barra de título con costura dorada, cerrar como medallón, botones dorados
  con bisel. La ventana de personaje pasó de piedra gris a nogal y bronce y se achica en pantallas
  bajas.

## El teclado del celular (etapa 85)

- En el celular, las pantallas de antes del mundo no ponen el cursor solas en el campo del nombre:
  eso abría el teclado apenas se entraba y agrandaba la página.
- Tocar cualquier cosa que no sea un campo de texto cierra el teclado (`dismissKeyboardOnTapOutside`):
  el juego se queda con los toques de la pantalla y el navegador ya no lo cerraba solo.
- Al cerrarse el teclado y al entrar al mundo, la página vuelve a su escala justa (`resetScale`).
- Si un campo desaparece con el cursor adentro (al pasar del ingreso a la lista de personajes),
  iOS deja el teclado abierto sin campo y no hay forma de cerrarlo. Por eso, antes de cambiar de
  pantalla o entrar al mundo se saca el cursor (`blurField`), y si igual quedó uno huérfano, el
  próximo toque afuera entra y sale de un campo de paso (`forceHideKeyboard`), que lo cierra.

## El ritmo de las criaturas (etapa 86)

- Reglas en `@fenix/shared/creatures/creature-pace`, aplicadas por el ciclo del servidor:
  - Cada criatura camina a su manera: sobre el paso de su especie (`moveMs`) suma hasta un 12 % más
    rápido o más lento, fijo para cada individuo (sale de su id). Dos lobos no van iguales.
  - Las que pelean cuerpo a cuerpo persiguen un 20 % más despacio (`MELEE_CHASE_PACE`); las
    invocaciones y monturas siguen a su dueño a su paso de siempre.
  - Las que hacen magia esperan un 35 % menos entre hechizo y hechizo (`SPELL_COOLDOWN_FACTOR`).

## Ventanas de las casas y galería de ventanas (etapa 89)

- **Galería de ventanas** (solo en desarrollo): `npm run dev -w @fenix/client` y abrir
  `/ventanas.html` (`?ventana=casa`, `?tactil` para ver la versión del celular). Muestra cada
  ventana con datos de ejemplo (`src/dev/window-gallery.ts`), sin jugar hasta abrirla. Al mejorar
  una ventana se suma ahí, para revisarla en la computadora y en el celular acostado.
- **La casa**, como su cartel: una placa con qué casa es y de quién, un sello de lacre (rojo si es
  privada, verde si es pública), la barra de los cofres y dos solapas: **Casa** (diseñar, nombre,
  pública o privada, echar a las visitas, demoler en rojo brasa) y **Gente** (copropietarios,
  amigos y echados como fichas con ✕ y un medallón + para sumar; en el celular, en tres columnas).
- **Diseñar la casa**: el plano en papel viejo a la izquierda y la paleta a la derecha (plantas,
  pisos, paredes, puertas, sacar, atajos y el costo abajo, con "Pagar" dorado). En el celular los
  pisos son solo su color y todo entra sin desplazar.
- Los campos de texto y las listas de todas las ventanas son de cuero hundido con filo de bronce.

## Cuántos mover de una pila (etapa 90)

- `moveItem` lleva una cantidad opcional (`amount`). Si es menor que la pila, `Items.split` separa
  esa parte en el mismo lugar y se mueve solo ella; si no se puede mover, `Items.rejoin` la vuelve
  a juntar. Lo que está en el suelo se mueve entero.
- En el cliente, soltar una pila de más de uno (desde la mochila, el banco, un recipiente o un
  cuerpo) abre `AmountPicker`: "Todo", "Mitad", "Uno" o un número con el teclado numérico (en la
  computadora también con las teclas, Enter y Escape). El doble clic sigue llevando la pila entera.
- Contra duplicar: una cantidad que no es un entero positivo hace inválido el mensaje (codec) y el
  servidor no mueve nada ("Esa cantidad no sirve."); una parte de algo que no se separa (lo del
  suelo) tampoco ("Eso se mueve entero."). En el panel, 0 es cancelar. `stack-split.test.ts`
  prueba cantidades raras (0, negativas, decimales, NaN, infinitas, enormes) contra todos los
  destinos y orígenes, y que el oro total del mundo no cambie nunca.

## Pantalla completa en el celular (etapa 91)

- `ui/fullscreen.ts`: con el celular acostado, el juego pide pantalla completa (sin pestañas ni
  barra de la dirección). Los navegadores solo la dan con un toque: al girar se intenta y, si no
  la dan, se pone con el próximo toque (el de "Jugar" o cualquiera en el juego). Si el jugador sale
  de pantalla completa, se respeta hasta que vuelva a girar (o use "Pantalla completa" del menú).
- El iPhone no tiene pantalla completa para páginas: la primera vez se muestra un aviso para
  agregarlo a la pantalla de inicio, donde se abre como aplicación, sin barras.

## Fenix como aplicación en el celular (etapa 92)

- La página publicada lleva lo que la hace aplicación al agregarla a la pantalla de inicio:
  `manifest.webmanifest` (pantalla completa, acostada, con ícono) y las etiquetas de Apple
  (`apple-mobile-web-app-capable`, `apple-touch-icon`). Sin esto, el iPhone guardaba un acceso
  directo común que se abría en el navegador, con sus barras.
- Los íconos (`public/icons/`): un ave fénix de fuego con las alas abiertas (imagen hecha con IA
  para el juego), achicada al 84 % para que no la recorten y con un resplandor (bloom) de brasa.
- `scripts/inline-solo.mjs` arma la página completa (doctype, head y body) y GitHub Pages publica
  al lado el manifiesto y los íconos.
- Lo ya agregado antes de esto hay que borrarlo y volver a agregarlo (desde Safari) para que el
  iPhone lo tome como aplicación.

## Apilar objetos y el cartelito de cantidad (etapa 102)

- Soltar una pila sobre otra del mismo tipo (mismo color, mismo equipo inicial) las suma, como en
  Fénix: en la mochila, en el banco y en bolsas o muebles. Lo decide el servidor (`Items.stackUnder`)
  según dónde cae el centro del ícono soltado; no cambia el protocolo.
- El panel de cantidad es un cartelito chico: el objeto y su pila, una barra deslizable (con − y +
  para afinar), el número, "Todo" y "Aceptar". En la computadora se escribe el número y Enter acepta.

## Leyendas con pasos y vecinos que conversan (etapa 103)

- Una leyenda (`shared/quests/legends.ts`) es una lista de pasos: `ask` (preguntarle a un oficio
  por alguna palabra), `visit` (llegar a un lugar y encontrar un rastro), `meet` (aparece alguien
  escondido y hay que hablarle), `slay` (vencer al jefe, que deja la reliquia) y `return`
  (devolverla a un oficio o a la persona encontrada). El avance del jugador es el número del paso
  que le toca; terminada cuando llega a la cantidad de pasos (las cuatro primeras conservan los
  números de antes, así los personajes guardados siguen donde estaban).
- Cada paso deja anotada la pista del siguiente. El servidor (`lore/legends.ts`) le suma hacia
  dónde queda el lugar desde el pueblo más cercano (`lore/directions.ts`) y manda en el mensaje
  `legends` el lugar a marcar (`place`), que el mapa del mundo dibuja con una cruz roja.
- La charla (`lore/npc-talk.ts`) suma historias propias y temas de taberna (`lore/npc-lore.ts`),
  enojo por insultos (hasta que se pide perdón), simpatía por elogios y miedo a los asesinos.
- Guía completa de las leyendas: `docs/MISIONES.md`.

## Gente de paz, el Refugio sin ley y el gremio de asesinos (etapa 104)

- Criaturas humanas **inocentes** (`innocent` en el catálogo: viajero, buhonera, peregrino,
  cazadora): no atacan, se defienden y huyen; el cliente pinta su nombre de azul. Se reparten por
  los caminos fuera de los pueblos (`roadTravelers` en `places.ts`).
- `commitAggression` (núcleo) acepta cualquier objetivo: lastimar a un inocente, jugador o
  criatura, deja criminal. Lo llaman el golpe que entra, el hechizo dañino y los golpes de área.
  Matar a una criatura inocente cuenta como una muerte de inocente.
- **Diálogos de los módulos** (`kernel/npc-dialogue.ts`): un módulo suma lo que le hace decir a un
  vecino; la charla de siempre (`lore`) los consulta antes de contestar.
- **`Player.standing`**: cómo está el jugador con gremios y facciones (la clave la elige cada
  módulo), guardado con el personaje.
- **Gremio de asesinos** (`features/assassins`, datos en `shared/guilds/assassins.ts`): la jefa,
  disfrazada de mendiga en el Refugio de los Bandidos, da encargos de matar a una víctima con
  nombre en un lugar del campo; paga según el rango (encargos cumplidos en `standing`).
- Las direcciones ("queda hacia el este de…") pasaron a `shared/world/compass.ts`.

## Mercenarios con paga, lealtad y codicia (etapa 105)

- Datos en `shared/guilds/mercenaries.ts` (capitanes, mercenarios con sueldo, codicia y lealtad
  inicial); oficio nuevo `mercenary` para los capitanes; clases nuevas de criatura (espadachín,
  hachero, maga de batalla).
- `features/mercenaries`: los capitanes se ubican al lado de la taberna de su pueblo y contratan
  por diálogo (`kernel.dialogue`). Contratado, el mercenario es una criatura del jugador sin
  vencimiento (la sigue y pelea como una invocación). Cobra solo cada 10 minutos; si no cobra,
  avisa y después se va o se da vuelta; si el patrón carga mucho oro y es codicioso y poco leal,
  avisa sin querer y puede traicionar (se cambia por una criatura suelta que ataca al patrón).
- La lealtad se guarda en `Player.standing` (`merc:<nombre>`; -1 = traidor).

## La mochila en la ventana de equipo y fisgonear (etapa 106)

- `PaperdollView` lleva, si se le pasa, una **mochila al costado** (un medallón de bronce con la
  bolsa, abajo a la derecha de la figura). En la ventana propia abre la mochila; en la de otro
  (jugador o vecino) usa **Fisgonear** sobre él.
- Al fisgonear con éxito, el servidor manda `snooped` con lo que lleva (lo mismo que se puede
  robar). El cliente lo muestra en `SnoopWindow`: tocar un objeto manda `stealItem` y se intenta
  robar **justo eso**, con la misma chance y las mismas consecuencias que Robar.

## El cuerpo del jugador según el diseño del juego (etapa 112)

- Al morir, lo que llevaba puesto pasa al cuerpo recordando su lugar (`worn` en la ubicación
  `corpse`). El cuerpo guarda la apariencia y la dirección (`corpse.look`) y el suelo lo manda en
  `corpseLook`; el cliente lo dibuja con `drawPlayerCorpse` (la persona tirada de espaldas con su
  equipo). Al sacarle algo, se recalcula y se vuelve a mandar: deja de verse puesto.
- En el propio cuerpo, "Tomar todo" recupera todo y se vuelve a poner lo que estaba puesto (si el
  lugar está libre). De fantasma no se puede: hay que resucitar (santuario o sanador del pueblo).
- De fantasma no hay oscuridad (como con visión nocturna).

## Portales lunares (etapa 116)

- Al planear el mundo, `placeMoongates` (contenido) pone un portal (`moongate`, objeto fijo del
  suelo) en un claro de las afueras de cada ciudad de `MOONGATE_TOWNS`.
- El movimiento avisa `stepped` (núcleo) en cada paso que no teletransporta. El módulo
  `moongates` reconoce los portales del mundo al arrancar y, al pisar uno, manda `moongateMenu`;
  `moongateTravel` lleva al lado del portal elegido (no encima, para no reabrir el menú).

## Convenciones

- TypeScript estricto en todo el repo; `import type` para tipos.
- Tests junto al código (`*.test.ts`), con Vitest.
- Cada etapa entra por Pull Request con `npm run check` en verde.
- Código e identificadores en inglés; comentarios, textos de UI y documentación en español.

## Red de caminos con encrucijadas (etapa 121)

Además de los caminos entre pueblos, `road-network.ts` arma una **red de caminos de campo** en cada
continente: une los lugares, las bocas de las mazmorras y **encrucijadas** repartidas por las
tierras vacías (una cada ~110 tiles, lejos de pueblos y lugares). Los puntos se unen como un grafo
de vecinos relativos, así quedan cruces de tres y cuatro ramas sin atajos que se pisen; cada tramo
se traza con A* (con algo de ruido para que serpentee) y se suaviza con `curvePath`.

- El suelo de los caminos es **`Terrain.Path`** (tierra oscura con piedras pequeñas e irregulares):
  se distingue del suelo natural en el juego y en el mapa, incluso donde atraviesa nieve o arena.
  Los caminos entre pueblos también lo usan (cerca de los pueblos siguen empedrados).
- Las encrucijadas de tres ramas o más tienen **nombre** («Cruce del Lobo», «Encrucijada de las
  Ánimas»; en la selva, nombres propios de allá) y son una zona chica con nombre en el mapa.
- Cada encrucijada tiene un **cartel** con un renglón por rama: el rumbo y el primer lugar con
  nombre al que lleva («Al norte: Paso del Cuervo»). Donde un camino nuevo sale de uno viejo, un
  cartel marca el **desvío**. El cartel se lee al pasar el puntero o al tocarlo.
- Los lugares del camino antiguo del imperio siguen con su sendero empedrado; los demás lugares
  que quedaron en la red ya no necesitan sendero propio.

## Carpas, empalizadas y campamentos de camino (etapa 122)

- **Carpas en las que se entra**: paredes de lona (`canvas-wall-*`, con una franja a rayas arriba)
  armadas con la misma regla que las casas de los lugares (`cabin` en `places.ts`, ahora con
  opciones de piso, puerta y portón). `tentAt` arma una carpa de dos por dos tiles con la entrada
  abierta al sur y un catre o un cofre adentro. Todos los campamentos (orcos, bárbaros, piratas,
  bandoleros, exploradores, el refugio helado) usan estas carpas en vez de la carpa decorativa, y en
  el Refugio de los Bandidos cada lote es una carpa grande.
- **Empalizadas con portón**: `stockade` levanta un cuadrado de troncos afilados con un portón de
  tres al sur (orcos, bárbaros, salteadores).
- **Campamentos de camino**: al costado de los caminos de la red, mirando al camino y unidos por un
  sendero corto, aparecen campamentos de leñadores (con leñador que comercia), tramperos (arquero),
  postas de caravanas (proveedor), peregrinos (sanadora) y, de vez en cuando, salteadores detrás de
  una empalizada. Son zonas `hidden`: tienen nombre al pasar, pero **no figuran en el mapa**; se
  descubren recorriendo el mundo.

## Granjas, caseríos y rarezas para descubrir (etapa 123)

`SCATTERED` (en `places.ts`) reparte por el campo lugares sueltos que **no figuran en el mapa**
(zonas `hidden`): se descubren recorriendo el mundo, y un sendero corto los une al camino más
cercano (`connect`, una búsqueda a lo ancho de hasta 90 pasos).

- **Granjas** sin marcar (chacras, tambos, quintas), cada una con su granjero y su familia.
- **Caseríos** de cuatro casas de troncos o tablas alrededor de una placita con aljibe: una es la
  fonda (con fondero), y vive un granjero y algunos vecinos.
- **Rarezas**: el Anillo de las Hadas (hongos en ronda), el Círculo de los Druidas (menhires y una
  druida que cura), oasis con mercader en el desierto, campos de batalla viejos con esqueletos,
  nidos de arañas, la Torre del Mago Chiflado (casa de piedra con un mago), el Árbol del Ahorcado
  (con un espectro) y la Laguna de los Ahogados (con zombis).
- Las **posadas de camino** se suman a los campamentos de camino: una casa grande con camas,
  mesas, posadero y palenque.

Las criaturas que quedaban donde después se plantan las piedras de un portal lunar se descartan.

## Caminos en diagonal, menos detalle, carteles y minimapa grande (etapa 125)

- **Caminos en cualquier dirección**: después del A* (que traza en escuadra), `straighten`
  (`roads.ts`) salta de cada punto al más lejano al que se llega en línea recta sin pisar agua honda
  ni montaña, y `curvePath` suaviza: los caminos van en diagonal y en curva, no solo en líneas
  ortogonales. Vale para los caminos entre pueblos, la red del campo y los senderos.
- **Menos detalle**: los detalles chicos del suelo (flores, hongos, yuyos, helechos, piedritas,
  arbustos) son un 30 % menos (`SMALL_DETAILS`). La red de caminos guarda lo que cuesta cada tile y
  no lo recalcula: el mundo se arma en ~22 s en vez de ~26 s.
- **Carteles**: arte nuevo (poste con capuchón, dos tablas en flecha con letras talladas, clavos y
  piedras al pie). Al pasar el puntero dice que es un cartel; con **doble clic** (o dos toques) se abre
  la tabla del cartel (`SignWindow`): un renglón por rama con una flecha girada como la pantalla
  (el norte, arriba a la derecha) y adónde lleva. `readSign` (`core/signs.ts`) separa los renglones.
- **Minimapa**: un toque sigue cambiando el acercamiento; **dos toques seguidos** (o doble clic)
  agrandan o achican el círculo. Se recuerda el tamaño.

## El mundo del modo solo, ya armado (etapa 128)

Generar el mundo en el navegador tarda ~25 s en una computadora y bastante más en un celular. Ahora
se genera **al compilar** (`npm run build:solo` corre `scripts/world-solo.ts`) y se publica al lado
de la página como `mundo.bin`: un binario chico (`world-file.ts`, ~1,2 MB con gzip) con el terreno,
las alturas como diferencia con el vecino y los objetos fijos ordenados por posición. Al entrar, el
cliente lo baja (`platform/world-download.ts`, descomprime con `DecompressionStream`) y, si su
clave coincide con la del mundo del juego, lo usa: entrar tarda unos segundos. Si no está (la
página abierta como archivo suelto, sin conexión), se genera como antes y se guarda en el navegador.

## Bosques más tupidos, con paso entre los árboles (etapa 129)

Después de ralear la selva y el bosque (etapa 118) y los detalles chicos (etapa 125) quedaban unos
75.000 árboles en el mundo; ahora hay unos 91.000 (un 20 % más), en los mismos bosques y selvas.
La regla nueva: **un árbol nunca queda pegado a otro**, ni de costado ni en diagonal
(`spaceTrees` en `procedural-map.ts`), así siempre se puede pasar entre ellos. Como esa regla
descarta parte de los árboles que salen, la densidad de bosque y selva sube (`FOREST_TREES`,
`JUNGLE_TREES`) para llegar a la cantidad pedida. Los árboles que plantan los pueblos y los
lugares en sus plazas siguen a su gusto.

## El libro de hechizos en la mano y armas a la vista (etapa 131)

- **El libro de hechizos no se cae nunca al morir** (`KEPT_ON_DEATH` en `items.ts`), sea o no del
  equipo inicial; si estaba en una bolsa, sale a la mochila y la bolsa va al cuerpo.
- **Se equipa en la mano izquierda** (`slot: 'leftHand'`, como el escudo o la antorcha) y se ve en la
  ventana de personaje y en el mundo (`drawHeldBook`): tapas de cuero rojo, esquinas y cierre de oro y
  una runa en la tapa. Con el libro en la mano también se lanzan hechizos; el doble clic lo sigue
  abriendo.
- **Armas a la vista en la ventana de personaje**: en esa pose el arma colgaba hacia la cámara y casi
  no se veía (la katana, el puñal). Ahora el antebrazo va adelante y el arma en alto, en diagonal
  hacia afuera (`DISPLAY_ARMED_ARM`, `DISPLAY_WEAPON` en `humanoid-rig.ts`).

**Etapa 132**: en la ventana de personaje, las armas de asta (alabarda, bardiche, lanzas, horquilla,
bastón) y las hachas largas de dos manos se muestran **paradas al costado**, del suelo hasta arriba
de la cabeza (`POLEARMS` y `rig.display` en `character-art.ts`); las hojas de hacha se
ven de frente. Las demás armas siguen en alto, en diagonal.

## El mapa se descubre al recorrerlo (etapa 133)

Los nombres del mapa del mundo y del minimapa (`core/map-labels.ts`) se separan en cuatro
categorías: **Ciudades**, **Mazmorras** (en su boca, la de los portales de la superficie que llevan
adentro), **Encrucijadas** y **Lugares** (campamentos, ruinas, granjas y el resto de las zonas
salvajes). Las ciudades se conocen desde el principio; lo demás aparece recién al pasar a menos de
14 tiles (`DISCOVER_RANGE`). Lo descubierto se guarda en el navegador por personaje
(`app/map-memory.ts`). En **Opciones → General → Nombres en el mapa** se muestra u oculta cada
categoría (las encrucijadas, ocultas de entrada: son muchas).

## Recompensas, cabezas y buscados (etapa 152)

`features/bounties` (reglas en `shared/social/bounties.ts`). Cada pueblo con guardia tiene un
**capitán** (rol `captain`) y un **tablón** (objeto fijo `bounty-board`) al lado de un guardia.

- **Precio** (etapa 153): lo paga el asesino, para que dejarse matar por un amigo no dé ganancia. Cada
  inocente muerto (jugador o gente de paz) es una multa de 500 (`MURDER_FINE`) que pasa de su banco
  a `BountyRecord.pledged`. Lo que no alcance queda en `debt` y se descuenta cuando deposita; ni el
  tiempo ni el cobro de la cabeza borran esa deuda. El pueblo no pone oro. Las víctimas de los encargos
  del gremio (`Creature.contracted`) no llevan multa. La víctima puede sumar oro de su banco al morir
  (`bountyOffer` → `pledgeBounty`, dos minutos para decidir).
- **Cabeza**: al abrir un cuerpo (evento `corpseOpened`), si se puede, el servidor avisa con
  `corpseHead` y la ventana muestra el botón. Hace falta un cuchillo, una espada o un hacha. La de un
  inocente es un crimen, no se paga y el seguro la impide.
- **Cobro**: se entrega al capitán. Las muertes del asesino vuelven a cero (si no está conectado, al
  entrar) y la cuenta pasa de ronda (`BountyRecord.round`): una cabeza cortada antes ya no vale.
- **Pudrición**: a los siete días del juego queda la calavera. Se guarda cuánto falta (`rotLeft`) y no
  una hora, porque el reloj del juego arranca de cero en cada inicio; solo corre con el mundo andando.
- **Bandidos buscados** (`wanted-bandits.ts`): cuatro a la vez, con nombre, precio y compinches, en
  lugares con nombre o en encrucijadas cercanas a uno. En un campamento habitado usan su gente. Al
  deshacerse el cuerpo, a los cinco minutos aparece otro.
- Las cuentas se guardan con `BountyStore` (`recompensas.json`; en el modo solo, en el navegador).
- El combate emite `playerSlain`; el módulo no toca por dentro ni el combate ni los cuerpos.

## Paredes completas y más altas (etapa 154)

- **Altura**: una pared de casa mide 58 px (`WALL_HEIGHT` en `static-art.ts`; antes 48) y las puertas,
  ventanas, escaleras y carteles acompañan. Un piso alto sube `FLOOR_PX` (60, en `ground.ts`): si
  cambia la altura de las paredes, cambia también ese número. La muralla mide 76 y la torre, 122.
- **Lo colgado no reemplaza a la pared**: los mapas se arman con un objeto por tile, y los faroles,
  estantes y carteles comparten el tile con su pared. `HungStatics` los guarda aparte al armar el mundo.
- **Esquinas de cercas y rejas**: `fence-corner`, `fence-post`, `iron-fence-corner` e `iron-fence-post`.
  Un cerco va con `Plan.enclose` o `railing` (lugares), nunca a mano: así no falta ni sobra un tramo.
- **Mapa por la red**: cada objeto fijo viaja con el tipo en dos bytes (`map-codec.ts`). Con uno solo, los
  tipos después del 256 (varios carteles de comercio) se dibujaban como otra cosa.

## Azoteas de adoquín (etapa 155)

Los techos de piedra (ciudades y casas de jugadores) usan `Terrain.RoofCobble`: los adoquines de las
calles, en hileras trabadas. Las juntas son siempre las mismas y el tono de cada piedra cambia con la
variante del tile (`varies: 'whole'` en `terrain-art.ts`), así no se ve un dibujo repetido. La piedra
que cruza al tile vecino es igual en todas las variantes: por eso empalman.

## Paredes finas (etapa 156)

- **La pared cierra un borde, no el tile**: las paredes, ventanas, puertas, murallas, empalizadas, cercas y
  rejas (`-x`, `-y`, `-corner`, `-post`) se dibujan en el borde de atrás de su tile y bloquean solo ese borde
  (`wallEdges` en `statics.ts`). El tile se pisa: uno puede pararse pegado a la pared de los dos lados.
- **Quién pregunta qué**: `TileMap.isWalkable` dice si se puede estar en un tile; para pasar de uno a otro
  va siempre `canStep` (o `wallBetween` entre dos tiles vecinos), y para ver o pegar, `hasLineOfSight`.
  Mirar solo `isWalkable` al mover a alguien lo haría atravesar paredes.
- Los árboles, las torres, los muebles y las paredes de cuevas y criptas siguen ocupando su tile entero.
- En una casa, la última fila y la última columna quedan del lado de la calle (`indoorsAt`).
- **Laja** (`Terrain.Flagstone`): losas grandes y chicas que cambian de corte y de tono por variante.

## El mundo reacciona a los asesinos (etapa 157)

Las reglas están en `shared/social/dread.ts`, así la tienda muestra el mismo precio que cobra el
servidor.

- **Vecinos** (`features/dread`): los que caminan escapan de un asesino a la vista a 7 tiles o menos y
  gritan la primera vez. No se alejan más de 4 tiles de su paseo habitual ni atraviesan paredes. Los
  guardias y el mendigo no se escapan; los comerciantes no dejan su puesto.
- **Comerciantes y caballeriza** (`tradeTerms`): en un pueblo con guardias no atienden asesinos; en el
  campo les cobran el doble y les pagan la mitad. A un criminal le cobran un cuarto más.
- **Guardias**: ven a un asesino a 18 tiles (`MURDERER_SIGHT`); a un criminal, a 14.
- **Aspecto**: penumbra rojiza a los pies del asesino y un punto rojo más grande en el minimapa.
- En un **pueblo sin ley** (`town` y `wild`, como el Refugio de los Bandidos) nada de esto corre. A un
  invulnerable se lo trata como a cualquiera.

## Magia como en Sphere (etapa 158)

- **Un hechizo que no sale no cuesta nada**: `startCast` aparta maná, reactivos o pergamino
  (`PendingCast.cost`) y `refundCast` los devuelve si falla, si lo corta un golpe o si el objetivo ya
  no está a la vista.
- **Las criaturas no pierden el hechizo** al recibir golpes; los jugadores sí, salvo con Protección.
- **La armadura frena algo de la magia** (`magicAbsorb`): con 40 de defensa, unos 2 o 3 puntos por
  hechizo. Vale para jugadores y criaturas; el aliento de fuego y los campos no pasan por ahí.

## Techos de madera y casas con vida (etapa 159)

- **Tablones** (`Terrain.Wood`): con `varies: 'whole'`, como los adoquines. La tabla que cruza al tile
  vecino es igual en todas las variantes y algunas se cortan en el medio, con otro tono.
- **Tejuelas** (`Terrain.RoofShake`): el otro techo de las casas de madera de las ciudades; `roofOf`
  elige uno por casa. Las casas de los jugadores siguen con tablas o piedra.
- **Cosas de casa** (`homeComforts` en `city-builder.ts`): cada familia tiene lo suyo (cuna, rueca,
  banco de trabajo, toneles…), más vajilla, cuadros y alfombra. Sortea con una semilla propia, para no
  mover el resto de la ciudad, y no pone nada que corte el paso (`staysOpen`).

## Tienda, banco y personaje nuevo (etapa 160)

- **Monedas** (`ui/coins.ts`): todo precio se dibuja con `coins()`; la tienda, la caballeriza, el banco y
  la creación lo comparten.
- **Tienda y caballeriza** (`.shop-window`): cada renglón es una tabla del mostrador; al subir la cantidad
  con − y + el precio muestra el total, y en rojo lo que no alcanza.
- **Banco**: la chapa sobre el cofre dice qué es y cuánto oro hay suelto guardado.
- **Personaje nuevo** (`creation-screen.ts`): el título y los botones quedan fijos y se desplaza solo el
  medio, así en el celular acostado siempre se puede aceptar o volver.

## El servidor en línea: seguridad y carga (etapa 161)

- **Entrar** (`LoginGuard`): cinco contraseñas mal en una cuenta hacen esperar 30 segundos, y cada error
  más, el doble (hasta 15 minutos). Se cuenta por dirección y cuenta juntas, así nadie deja afuera al
  dueño fallando a propósito. También hay tope de intentos y de cuentas nuevas por dirección.
- **Contraseñas** (`PasswordHasher.background`): en línea se calculan en otro hilo; antes, cada una
  congelaba el mundo. Las nuevas piden 8 caracteres y no pueden ser de las más comunes; las de antes
  siguen valiendo.
- **Sin cuenta no se entra**: el mensaje `join` solo vale donde no hay contraseñas (modo solo, pruebas).
- **Administradores**: nadie puede crear un personaje con un nombre de `ADMINS`.
- **Un error no apaga el juego** (`GameApplication.contain`): si un módulo falla, se anota y el resto sigue.
  En las pruebas y en el modo solo el error se ve, como siempre.
- **Conexiones**: hasta 12 por dirección, 20 minutos sin entrar al mundo, y se corta a quien inunda de
  mensajes o no recibe lo que se le manda. La dirección sale de `clientAddress`; detrás de Caddy hace
  falta `TRUST_PROXY=1`.
- **El mapa se baja aparte** (`MapFile`, `/mundo/<marca>.json`): se comprime una sola vez al arrancar y el
  navegador lo guarda. La bienvenida lleva solo la dirección (`MapLink`) y `WebSocketGateway` lo resuelve
  antes de avisarle al juego. Los mensajes ya no se comprimen uno por uno.
- **Prueba de carga**: `npm run carga -w @fenix/server -- 100 30` contra un servidor propio y de prueba. Con
  100 jugadores caminando juntos (el tope del mundo): entrar, 0,15 s; cada paso, 1 ms la mitad y 13 ms el
  99 %. Antes, con 50, entrar tardaba 13 s y un paso, casi 5 s.

# Ideas para programar más adelante

Diseños conversados y aprobados en principio, todavía sin programar. Antes de empezar uno,
confirmar con el autor las decisiones marcadas como **pendiente**. Cada idea entra como módulo
nuevo (ver «Módulos del servidor» en `docs/ARQUITECTURA.md`).

## Combate y lanzado de hechizos como en Sphere

**Decisión del autor**: el combate y el lanzado de hechizos tienen que sentirse como en
**SphereServer 0.55i / 0.56b**. Vale para todo lo que se
programe de combate y magia de acá en adelante.

Sphere de fábrica (`sphere.ini` y `CCharFight.cpp` de Source-X, revisados en la etapa 158) comparado
con Fenix:

| Rasgo                                             | Sphere de fábrica                                              | Fenix                           |
| ------------------------------------------------- | -------------------------------------------------------------- | ------------------------------- |
| Orden de lanzado                                  | Primero el objetivo, después la demora                         | Igual                           |
| Moverse mientras se lanza                         | Permitido                                                      | Igual                           |
| Criaturas que pierden el hechizo al recibir golpe | No (`NPCCanFizzleOnHit=0`)                                     | Igual (etapa 158)               |
| Hechizo que falla o se corta                      | No gasta maná ni reactivos (`ManaLoss…` y `ReagentLoss…` en 0) | Igual (etapa 158)               |
| Daño mágico y armadura                            | La armadura frena, a medias                                    | Igual (etapa 158)               |
| Velocidad del golpe                               | Según la destreza y el arma                                    | Igual, y cansado pega más lento |
| Paralizado                                        | No puede pegar (hay una opción para permitirlo)                | Igual                           |
| Daño que corta el hechizo de un jugador           | Con una probabilidad por hechizo, que está en los guiones      | Siempre, salvo con Protección   |
| Atacar a un asesino                               | No es delito                                                   | Igual                           |
| Arma envenenada                                   | Cargas de veneno según la habilidad                            | No hay armas envenenadas        |

Quedan como ideas, si el autor las pide: el lanzado previo (`MAGICF_PRECAST`, primero el hechizo y
después el objetivo) y las armas envenenadas.

## Caza de recompensas y cabezas

Hecho en la etapa 152 (ver `docs/ARQUITECTURA.md`, «Recompensas, cabezas y buscados»). Ideas que
quedaron afuera: que la cabeza entregada quede colgada en el pueblo como trofeo, y que la recompensa
crezca más rápido con cada víctima.

## Estética según el rol

Ver `docs/ARTE.md` («Dos estéticas en tensión»). Ideas concretas, en orden sugerido:

1. **El karma tiñe el entorno**: la penumbra alrededor de los asesinos ya está (etapa 157); falta la
   luz cálida alrededor de quien tiene buen karma (usa la luz de noche que ya existe).
2. **Temibles de verdad**: el asesino ya se distingue en el minimapa (etapa 157); faltan un sonido al
   acercarse y una notoriedad que cueste limpiar.
3. **Vestimenta por camino**: juegos oscuros (como la armadura de hueso) frente a ropa de
   aventurero y de oficio; paletas de tintura propias de cada estética.
4. **El mundo reacciona**: hecho en la etapa 157 (ver `docs/ARQUITECTURA.md`).
5. **Lugares de cada lado**: pueblos cálidos como refugio; la ciudad de bandidos y la región
   volcánica como territorio de los oscuros.

## Sprites propios

Sprites hechos a mano o con IA (a partir de descripciones propias; ver `CLAUDE.md`, «Referencias
sí, copia no») que reemplazan al arte procedural objeto por objeto:

- **Orden sugerido**: íconos de objetos → ventana de personaje (cuerpo base fijo y cada prenda
  en capas que calzan sobre él) → ropa sobre el personaje en el mundo (lo más difícil: 8
  direcciones × ~20 cuadros coherentes; por ahora queda procedural).
- **Etapa preparatoria**: carpeta de assets con nombre igual al identificador del objeto, el
  cliente usa el sprite si existe y si no el procedural, atlas al compilar, guía de tamaños,
  fondo y pose para pedirle a la IA.
- Prendas teñibles en gris neutro.
- Sonidos: el autor tiene foley propio en WAV → convertir a OGG en `assets/sonidos/`.

## Casa a medida: lo que falta (sigue a la etapa 73)

- Guardar diseños para volver a ellos, y que los demás vean el borrador mientras se diseña.
- Puertas dobles, escaleras de caracol, balcones y más piezas de decoración (columnas, arcos).
- Oficio de cantero: sacar piedra con el pico y tallar bloques (hoy solo se compran).

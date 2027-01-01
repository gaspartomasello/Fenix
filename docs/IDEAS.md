# Ideas para programar más adelante

Diseños conversados y aprobados en principio, todavía sin programar. Antes de empezar uno,
confirmar con el autor las decisiones marcadas como **pendiente**. Cada idea entra como módulo
nuevo (ver «Módulos del servidor» en `docs/ARQUITECTURA.md`).

## Combate y lanzado de hechizos como en Sphere

**Decisión del autor**: el combate y el lanzado de hechizos tienen que sentirse como en
**SphereServer 0.55i / 0.56b**. Vale para todo lo que se
programe de combate y magia de acá en adelante.

Qué dice la configuración de Sphere (`sphere.ini` de Source-X, cuyos valores por defecto son
«compatibles con 0.55i»), comparado con Fenix hoy:

| Rasgo                                             | Sphere 0.55i por defecto                                                                                                       | Fenix hoy                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Orden de lanzado                                  | Sin `MAGICF_PRECAST`: primero el objetivo, después la demora                                                                   | Igual                                         |
| Lanzado previo (`MAGICF_PRECAST`)                 | Opcional: lanzar primero y elegir el objetivo después                                                                          | No existe                                     |
| Moverse mientras se lanza                         | Permitido (`MAGICF_FREEZEONCAST` apagado)                                                                                      | Permitido                                     |
| Tiempo para elegir objetivo                       | Sin límite (`SpellTimeout=0`)                                                                                                  | No aplica (se elige antes)                    |
| Criaturas que pierden el hechizo al recibir golpe | No (`NPCCanFizzleOnHit=0`)                                                                                                     | Sí                                            |
| Velocidad del golpe                               | Fórmula propia de Sphere 0.55 (`CombatSpeedEra=0`, `SpeedScaleFactor=15000`): depende de la velocidad del arma y de la energía | Tiempo fijo por arma (`swingMs`), sin energía |
| Daño mágico y armadura                            | El daño mágico respeta la armadura salvo `MAGICF_IGNOREAR`                                                                     | A revisar                                     |
| Atacar a un asesino                               | No vuelve criminal (`COMBAT_ATTACK_NOAGGREIVED`, comportamiento viejo de Sphere)                                               | A revisar                                     |
| Paralizado                                        | Opción vieja: se puede seguir pegando (`COMBAT_PARALYZE_CANSWING`)                                                             | No se puede                                   |
| Veneno al golpear                                 | Estilo 0.55i (salvo `COMBAT_NOPOISONHIT`)                                                                                      | A revisar                                     |

Fórmula de golpe citada para esa configuración: demora en segundos =
15000 ÷ ((energía + 100) × velocidad del arma). Verificarla contra el código de Sphere antes
de programarla.

**Pendiente**, confirmar con el autor:

- ¿Lanzado previo activado (como en muchos servidores Sphere de combate entre jugadores) o el
  orden por defecto (primero el objetivo)?
- ¿Las criaturas pierden el hechizo al recibir golpes, o no (como Sphere por defecto)?
- ¿Velocidad de golpe con la fórmula de Sphere (más energía, más rápido)?
- ¿Recibir daño corta el hechizo de un jugador? ¿Con qué probabilidad?

## Caza de recompensas y cabezas

Hecho en la etapa 152 (ver `docs/ARQUITECTURA.md`, «Recompensas, cabezas y buscados»). Ideas que
quedaron afuera: que la cabeza entregada quede colgada en el pueblo como trofeo, y que la recompensa
crezca más rápido con cada víctima.

## Estética según el rol

Ver `docs/ARTE.md` («Dos estéticas en tensión»). Ideas concretas, en orden sugerido:

1. **El karma tiñe el entorno**: penumbra alrededor de los asesinos, luz cálida alrededor de
   quien tiene buen karma (usa la luz de noche que ya existe).
2. **Temibles de verdad**: el nombre rojo se ve desde más lejos, aura o sonido al acercarse,
   notoriedad que cuesta limpiar.
3. **Vestimenta por camino**: juegos oscuros (como la armadura de hueso) frente a ropa de
   aventurero y de oficio; paletas de tintura propias de cada estética.
4. **El mundo reacciona**: los vecinos se apartan o se esconden ante un asesino, los
   comerciantes le cobran más o no le venden, los guardias lo persiguen de lejos.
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

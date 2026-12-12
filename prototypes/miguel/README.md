# Prototipo de Miguel: la llamada de 20 minutos

Prototipo aislado en la rama `claude/project-thread-3hv5d8`. No toca `main` ni el resto del repo: todo vive en `prototypes/miguel/`, y los datos generados en `data/proto-miguel/` (fuera de git).

## El flujo de la demo

1. **Busco** (`/`): elegimos a Inma (R034) o a Daniela (R054), del kit sintético de la organización.
2. **Rutas** (`/persona/[id]`): por dónde salieron otros que hicieron ese salto. Agregados de Nova Recruiter guardados en caché, sin nombres (búsquedas 3562 y 3612).
3. **Guías**: primero las personas apuntadas en el local en `/guia` (REAL), con sus huecos y su tope mensual. Después, personas del kit que ya salieron del área de la protagonista (SINTÉTICO, huecos inventados): 15 de 200 salieron de «Finanzas y seguros» y 4 de 200 de «Salud». Cada guía enseña su primer hueco común antes de elegir.
4. **Brief para los dos** (`/persona/[id]/pedir`): Claude escribe lo que tienen en común y propone una pregunta. Ella la edita y confirma que la envía.
5. **Intro con doble sí**: con un guía real, la petición le llega primero en privado («Sí, os presento» / «Ahora no»). Ella solo ve a quien dice que sí; un «no» pasa al siguiente guía sin que ella lo vea. Los guías del kit aceptan solos (simulado).
6. **Reserva automática**: el primer hueco de 20 minutos que está dentro de los huecos del guía y de los de ella, con 12 horas de antelación como mínimo y sin pasar el tope del guía. Se guarda el mismo brief que ella vio. El recibo trae «Añadir al calendario».
7. **"Me ayudó"** (`/llamada/[id]`): Claude propone un mensaje de gracias y un siguiente paso que ella edita, y ella se ofrece como guía para la siguiente persona con lo que puso en la encuesta (P22).
8. **Cadena** (`/cadena`): quién ayudó a quién, con cada cifra como «k de N».

Cada dato en pantalla lleva su etiqueta: REAL, SINTÉTICO, INVENTADO, CACHÉ · NOVA RECRUITER, CLAUDE, CLAUDE · GUARDADO o PLANTILLA. Inicio y protagonista muestran cifras de la encuesta contadas en vivo con su base (por ejemplo «39 de 200 quieren cambiar de sector»).

## Arrancar

```bash
cd prototypes/miguel
npm install
npm run kit          # descomprime el kit en ../../data/
ant auth login       # o ANTHROPIC_API_KEY en prototypes/miguel/.env.local
npm run dev          # http://localhost:3000
```

Sin credenciales de Claude la app funciona igual: el brief sale de una plantilla y lleva la etiqueta PLANTILLA. Claude tiene 20 s y un reintento; si no llega, plantilla.

### En la red del local (para que la gente se apunte desde el móvil)

```bash
echo "ADMIN_TOKEN=<un código largo que solo sepa quien presenta>" >> .env.local
npm run dev -- -H 0.0.0.0      # los demás entran en http://<ip-del-portátil>:3000/guia
```

`/admin` necesita `ADMIN_TOKEN`: lo pide una vez y lo recuerda en ese navegador. Sin `ADMIN_TOKEN`, `/admin` está apagado. «Borrarme» solo funciona desde el móvil con el que el guía se apuntó.

### /admin

- **Borrar solo las llamadas**: antes de cada ensayo. Conserva a los guías apuntados y les devuelve sus huecos.
- **Precalentar briefs**: genera y guarda con Claude el brief de cada protagonista × ruta × guía ofrecido. Hacerlo una vez, cuando ya se hayan apuntado los guías.
- **Añadir dos guías de prueba (sintéticas)**.
- **Gasto de Claude**: estimado con el uso de cada respuesta (Opus 5.5: 4 USD por millón de tokens de entrada, 20 de salida). A 95 de 100 USD la app deja de llamar a Claude y usa la plantilla. El tope se cambia con `CLAUDE_SPEND_LIMIT_USD`. El límite real lo pone el límite de gasto del espacio de trabajo en la Console.
- **Borrar todo**: también a los guías reales; pide escribir BORRAR.

## Comprobaciones

```bash
npm test         # huecos y tope, recuentos del kit y reglas del producto (vitest; necesita npm run kit)
npm run typecheck
npm run build
```

## Módulos

Un módulo por fuente; las páginas solo llaman a `lib/flow.ts`.

| Módulo | Fuente |
|---|---|
| `lib/kit.ts` | Kit de la organización (`data/kit_hackathon_networking/json`): personas, cifras con base y quién salió de un área |
| `lib/recruiter.ts` | `fixtures/routes.json`, agregados de Nova Recruiter |
| `lib/claude.ts` | Claude (`claude-opus-5-5`): brief (effort `medium`) y mensaje de seguimiento (effort `low`), con caché en disco y plantilla de respaldo |
| `lib/admin.ts` | Quién puede usar `/admin` |
| `lib/store.ts` | JSON en `data/proto-miguel/store.json` |
| `lib/slots.ts` | Reglas puras de huecos, con tests |
| `lib/flow.ts` | Reglas del producto |

Cómo se midió cada cifra: `EVAL.md`.

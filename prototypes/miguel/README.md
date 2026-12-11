# Prototipo de Miguel: la llamada de 20 minutos

Prototipo aislado en la rama `claude/project-thread-3hv5d8`. No toca `main` ni el resto del repo: todo vive en `prototypes/miguel/`, y los datos generados en `data/proto-miguel/` (fuera de git).

## El flujo de la demo

1. **Busco** (`/`): elegimos a Inma (R034) o a Daniela (R054), del kit sintético de la organización.
2. **Rutas** (`/persona/[id]`): por dónde salieron otros que hicieron ese salto. Agregados de Nova Recruiter guardados en caché, sin nombres (búsquedas 3562 y 3612).
3. **Guías reales**: personas apuntadas en el local en `/guia`, con sus huecos y su tope mensual.
4. **Brief para los dos** (`/persona/[id]/pedir`): Claude escribe lo que tienen en común y propone una pregunta. Ella la edita y confirma que la envía.
5. **Reserva automática**: el primer hueco de 20 minutos que está dentro de los huecos del guía y de los de ella, sin pasar el tope del guía.
6. **"Me ayudó"** (`/llamada/[id]`): ella se ofrece como guía para la siguiente persona.
7. **Cadena** (`/cadena`): quién ayudó a quién, con cada cifra como «k de N».

Cada dato en pantalla lleva su etiqueta: REAL, SINTÉTICO, CACHÉ · NOVA RECRUITER, CLAUDE o PLANTILLA.

## Arrancar

```bash
cd prototypes/miguel
npm install
npm run kit          # descomprime el kit en ../../data/
ant auth login       # o ANTHROPIC_API_KEY en prototypes/miguel/.env.local
npm run dev          # http://localhost:3000
```

Sin credenciales de Claude la app funciona igual: el brief sale de una plantilla y lleva la etiqueta PLANTILLA.

Para probar antes de que se apunte nadie: `/admin` → «Añadir dos guías de prueba (sintéticas)». El mismo sitio borra guías y llamadas antes de la demo.

## Comprobaciones

```bash
npm test         # reglas de huecos y tope (vitest)
npm run typecheck
npm run build
```

## Módulos

Un módulo por fuente; las páginas solo llaman a `lib/flow.ts`.

| Módulo | Fuente |
|---|---|
| `lib/kit.ts` | Kit de la organización (`data/kit_hackathon_networking/json`) |
| `lib/recruiter.ts` | `fixtures/routes.json`, agregados de Nova Recruiter |
| `lib/claude.ts` | Claude (`claude-opus-5-5`, effort `medium`), con caché en disco y plantilla de respaldo |
| `lib/store.ts` | JSON en `data/proto-miguel/store.json` |
| `lib/slots.ts` | Reglas puras de huecos, con tests |
| `lib/flow.ts` | Reglas del producto |

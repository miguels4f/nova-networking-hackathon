# Cómo se midió cada cifra

Cada cifra que sale en pantalla o en el pitch, con su base y su origen.

## Encuesta del kit (sintética, de la organización)

Contadas en vivo por `lib/kit.ts` sobre `respuestas.json` (200 personas) y `historial_laboral.json` (788 etapas). Fijadas en `tests/kit.test.ts` contra `resources/kit_hackathon_networking.zip`.

| Cifra | Cómo |
|---|---|
| 39 de 200 quieren cambiar de sector | `p10_objetivos` incluye «Cambiar de sector» |
| 62 de 200 buscan mentor o mentora | `p10_objetivos` incluye «Encontrar mentor/a» |
| 100 de 200 puntúan su red con 1 o 2 sobre 5 | `p14_satisfaccion_red` vale 1 o 2 |
| 15 de 200 salieron de «Finanzas y seguros» | tienen una etapa pasada en el área y ninguna actual en ella (`actual` vale «Sí», con tilde) |
| 4 de 200 salieron de «Salud» | igual |

De esas 15, una es Daniela (R054), la otra protagonista: por eso a Inma se le ofrecen 14. Se enseñan las 5 cuyo salto más se parece al suyo (palabras clave de `fixtures/heroes.json` en su último puesto en el área y en el actual).

## Rutas (Nova Recruiter, en caché)

`fixtures/routes.json`. Búsquedas 3562 (sanidad a healthtech o medtech, 500+ perfiles, tope de la API) y 3612 (banca a asistencia de dirección u operaciones, 288 perfiles). En cada una, los 25 primeros resultados clasificados a mano por su puesto actual el viernes 11 de diciembre. Solo se guardan los agregados: sin nombres ni empresas.

## La cadena

`/cadena`. Base: llamadas guardadas en este portátil durante el evento. Antes de la demo se usa «Borrar solo las llamadas» en `/admin`, así que los ensayos no cuentan.

## Claude

Pendiente de medir en el Mac con credenciales: tiempo de un brief real, `stop_reason` y si la salida estructurada llega bien. Modelo `claude-opus-5-5`, effort `medium` para el brief y `low` para el seguimiento, `max_tokens` 16000, 20 s de espera y un reintento.

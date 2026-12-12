# Decisiones de este prototipo

Las 8 decisiones del grill-me de Miguel (viernes noche) y cómo quedan en el código.

| # | Decisión | En el prototipo |
|---|---|---|
| 1 | Centro de la demo: llamada de 20 min reservada sola | `book()` en `lib/flow.ts` reserva el primer hueco común; no hay mensajes de ida y vuelta |
| 2 | Guías con huecos propios y tope mensual | `/guia` con rejilla de huecos (nada marcado por defecto), tope de 1 a 3 y consentimiento sin marcar |
| 3 | Claude escribe el brief para los dos + seguimiento | `lib/claude.ts`: brief antes de la llamada y, tras «me ayudó», gracias y siguiente paso que ella edita |
| 4 | Rutas de Recruiter en caché; guía real del local | `fixtures/routes.json` (sin nombres) y guías `kind: "real"`, que van siempre primero; detrás, personas del kit que ya salieron de su área (`kind: "kit"`) |
| 5 | Protagonista: quien pase la puerta de datos | Las dos están montadas: Daniela (3562) e Inma (3612) |
| 6 | Paga Nova como piloto; después outplacement | Fuera del código: va en el pitch |
| 7 | Claude propone la pregunta; ella la edita | Hay que confirmar «La he revisado y la envío yo»; el recibo dice si la editó |
| 8 | Final: cadena con gente real, k de N | `/cadena` con tres cifras y su base |

## Límites que conviene saber

- Máximo de 3 llamadas pendientes por persona que busca. Antelación mínima de 12 horas.
- Intro con doble sí (idea de Boardy): a un guía real se le pregunta primero en privado en su agenda (`/guia/[id]`). Si dice «ahora no», la petición pasa sola al siguiente guía con hueco y ella no ve ningún «no»; ese guía no se le vuelve a ofrecer. Los guías del kit dicen que sí solos (simulado, y la pantalla lo dice).
- Ella nunca puede reservar consigo misma después de ofrecerse como guía.
- La reserva guarda el brief que ella vio; no vuelve a llamar a Claude.
- Al guía de Claude solo le llega su salto, no su nombre.
- La hora usa la zona `Europe/Madrid` (los scripts fijan `TZ`).
- Los guías que se ofrecen tras «me ayudó» son personas del kit, así que salen como SINTÉTICO. Los REAL son solo quienes se apuntan en `/guia`. Los guías del kit tienen huecos inventados (los de la protagonista menos uno) y no se guardan: su id es `kit-R170`.
- Las búsquedas de Recruiter tardan más de 60 s, así que la demo nunca las llama en vivo.
- Si Claude rechaza la petición o falla, se usa la plantilla y la pantalla lo dice.

# Claude × Nova Hackathon: contexto e ideas

_Documento de trabajo del equipo, actualizado el viernes 11 de diciembre de 2026. Recoge todo lo hablado hasta ahora. **No hay nada decidido**: es un mapa de ideas, datos y dudas para decidir juntos._

---

## 1. El hackathon

- **Evento:** Claude Community × Nova Hackathon «Reinventing Networking». Nova House, Madrid, del viernes 11 al domingo 13 de diciembre. Entrega y demos el domingo a las 15:30. La evaluación (MVP 50 %, negocio 25 %, pitch 25 %) está en `docs/BRIEF.md`.
- **El reto:** *«Reinventar el networking para la era de la IA. La IA está cambiando cómo trabajamos, pero el networking sigue funcionando a base de charla trivial y suerte. ¿Cómo deberían conocerse, conectar y construir relaciones profesionales con sentido las personas cuando la IA forma parte de todo lo que hacemos? Elegid vuestro enfoque y entregad un prototipo funcional el domingo.»*
- **Nova:** red profesional en la que los miembros entran por selección según su mérito. Tiene más de 25.000 miembros en más de 80 países y no se limita al sector tecnológico.
  - **Negocio B2C:** membresía de 79 €. Sus páginas no aclaran si es un pago único o anual.
  - **Producto Gravity:** un encuentro 1:1 semanal.
  - **Directorio:** limitado a 5 mensajes al mes.
  - **Negocio B2B:** Nova Recruiter, un buscador de talento con agentes de IA sobre más de 800 millones de perfiles.
  - **Su indicador principal:** «el número y el valor de las conexiones que construye cada miembro».
- **Lo que nos han dado:**
  - El kit de datos (`kit_hackathon_networking/`): una encuesta simulada a 200 personas en España, con su historial laboral, las empresas y quién conoce a quién.
  - Acceso al MCP de Nova Recruiter, en un entorno de pruebas con perfiles anonimizados.
- **Sin publicar todavía:** criterios de evaluación y premios.

---

## 2. Lo que Javier tiene preparado (en local, no está en este repo)

Estas rutas son de la carpeta de trabajo de Javier. `analysis/04-nova-recruiter-mcp.md` contiene perfiles de Nova Recruiter, así que no se sube. La base de conocimiento y el agente se pueden subir si el equipo quiere.

| Qué | Dónde | Para qué sirve |
|---|---|---|
| Base de conocimiento sobre networking en la era de la IA (~31.000 palabras, con fuentes) | `knowledge/` | Investigación académica, dolores reales, productos que lo intentaron, consejos de expertos, cambios que trae la IA y Nova |
| Agente **networking-expert** | `.claude/agents/networking-expert.md` | Responde preguntas, critica ideas, genera ideas, hace de jurado escéptico y verifica las cifras del pitch |
| Análisis cuantitativo del kit | `analysis/cuantitativo.py` → `analysis/00-cuantitativo.md` | Las cifras de la encuesta y de la red de contactos |
| Análisis de las respuestas abiertas (3 bloques) | `analysis/01-…`, `02-…` y `03-…` | Dolores, necesidades, IA y los dos lados del mercado, con los ids de cada caso |
| Resumen del análisis | `analysis/RESUMEN.md` | Lo más importante en una página |
| Exploración del MCP de Nova Recruiter | `analysis/04-nova-recruiter-mcp.md` | Qué permite hacer y qué caminos de carrera reales encontramos |

---

## 3. Lo que dicen los datos del kit

Ojo: las respuestas son **simuladas por Nova**. Sirven para descubrir problemas, no para validar. Cualquier cifra del pitch tiene que ir con su base («46 de 200»).

**Qué funciona y qué se busca**
- Lo que más funcionó fue que **un tercero les presentara a alguien** (23 casos) y los **antiguos compañeros** (10). Los eventos grandes y mandar el CV en frío fallaron.
- **72 de 200** quieren conocer a alguien que **ya hizo su mismo salto**, y 73 de 200 a alguien de dentro de la empresa o que contrata.
- **108 de 193** piden a la herramienta un puente concreto con alguien.

**Qué hace que alguien conteste a un desconocido**

| Motivo | Personas (de 200) |
|---|---|
| «Estás donde yo estuve» | 46 |
| Ser del mismo gremio | 37 |
| Un mensaje corto | 35 |
| Una pregunta concreta | 34 |
| Que te presente alguien | 33 |

**Las barreras**
- **Pudor:** 39 de 200 sienten vergüenza al pedir. Le pasa a 14 de los 32 júniors y a ninguno de los 10 C-level.
- **Edad:** 25 de las 58 personas de 45 años o más la ven como barrera.
- **Discreción:** a 11-12 personas les preocupa que se sepa que buscan cambio.
- **«Todo va por conocidos»:** 69 de 200.
- **Empezar de cero en otro lugar:** 33 de 200.
- **Turnos y horarios:** 15 casos, ninguno del sector tecnológico.

**La IA**
- 27 personas probaron a que la IA escribiera por ellas y lo descartaron porque «no era yo». En cambio, aceptan que la IA prepare: investigar (15) y ensayar entrevistas (13).
- El cuello de botella es **atreverse, no redactar**. Hay mensajes perfectos generados con IA que nunca se envían.
- Sorpresa: el ruido de mensajes escritos con IA casi no sale como queja principal (3 de 200), aunque 91 de 200 reciben a menudo mensajes que lo parecen. Cuando dicen «parece IA», suelen querer decir «no me has leído».

**La red de contactos**
- 191 personas nombran empresas en las que les gustaría trabajar. 77 tienen a alguien de la muestra dentro, pero solo 13 lo tienen como contacto directo y solo 2 se atreverían a pedirle ayuda. Otros 25 llegarían en dos saltos.
- **125 de 200** no tienen a nadie a quien se atreverían a pedir ayuda.
- Hay 57 parejas de antiguos compañeros sin relación registrada.

**El mercado**
- Quien más puede ayudar está saturado: las 34 personas que reciben 21 o más mensajes al mes concentran 22 de las 32 que contratan. Mientras, 107 personas reciben 5 mensajes o menos.
- **Pago:** 100 de 200 no pagarían por una herramienta así, y 19 solo si la paga su empresa.

**Probables artefactos de la simulación (no usar como prueba):** 200 de 200 se ofrecen como mentores, y ninguna de las 200 respuestas sobre a quién quieren conocer es vaga.

---

## 4. Lo que permite el MCP de Nova Recruiter

- **Búsqueda por trayectoria:** se puede pedir «antes era X» y «ahora es Y». Un agente traduce el lenguaje natural a filtros. Cada búsqueda devolvió más de 500 perfiles en España.
- **Cada perfil trae** la trayectoria completa con fechas, el Talent Score (`novaPercentage`), si es miembro de Nova (`isNova`), su disponibilidad, un salario estimado y el canal «Nova First» para mandar mensajes.
- **Limitación:** en ninguna búsqueda apareció un solo perfil con `isNova=true`. Puede ser cosa del entorno de pruebas. Hay que preguntárselo a Nova.
- **Lo que no hemos usado:** no hemos lanzado campañas, ni enviado mensajes, ni revelado contactos. La cuenta conserva 300 créditos.
- **Búsquedas guardadas en la cuenta:** #3555 (auditoría → CFO), #3556 (enfermería → health-tech) y #3559 (enfermería → informática clínica).

**Caminos reales encontrados**
- **De auditoría a CFO:** entre 5 y 13 años en auditoría. La mitad salta directamente y la otra mitad pasa por un puesto intermedio («Finance Manager» o «Control & Reporting»).
- **De enfermería a tecnología sanitaria:** el puesto intermedio se llama **«Clinical Application Specialist»**, en empresas como Philips, GE HealthCare o Mindray. Es un nombre que casi nadie conoce dentro de un hospital.
  - Los 3 perfiles que revisamos venían de UCI, reanimación o quirófano. Uno dio el salto tras unos 3 años encadenando contratos.
  - Otra persona se presentó destacando que gestionaba los equipos de la unidad y formaba a sus compañeras.
  - Son perfiles reales anonimizados de Nova Recruiter, por eso no se nombran aquí (normas del repo).

---

## 5. Ideas que hemos explorado (en orden cronológico)

| Idea | En qué consistía | Qué pasó con ella |
|---|---|---|
| Agentes que negocian entre sí | Cada persona tiene un agente; los agentes deciden en privado si merece la pena presentaros y solo os avisan si los dos dicen sí | Gustó, pero salió la duda: «solo sirve para gente de tecnología». Respuesta: el agente se crea a partir de una conversación de voz de 3 minutos. Al final se vio como poco revolucionaria |
| «Pregúntale a una persona» | Dentro de tu IA de siempre, cuando la IA no sabe algo, te conecta con alguien que lo ha vivido | Descartada: «vaga y aburrida» |
| Trabajar juntos en lugar de charla trivial | Una micro-colaboración de 20 minutos en vez de un café | Descartada junto con la anterior |
| Minute 20 / Rival inteligente / DJ de la sala / Sin perfiles, solo problemas / Equipos en lugar de contactos | Ideas centradas en un momento concreto | Ninguna convenció |
| Agente investigador (YouTube y artículos) | Llegar al hackathon con un agente que ya haya estudiado networking | Se convirtió en el **networking-expert** y la base de conocimiento |
| Ideas salidas del análisis del kit | Puente a dos saltos, registro de derivaciones entre autónomos, grupos pequeños con anfitrión IA, guardián de la bandeja de entrada, copiloto que prepara pero no escribe | Los tres análisis del kit, hechos por separado, llegaron a la misma: **el puente de trayectoria** |
| **Rumbo / rutas por trayectoria** | Dices a dónde quieres ir, ves el camino real que siguieron otros y te presentan a quien ya lo hizo | Validada con el MCP. El jurado simulado la vio «prometedora con arreglos». Preocupó que otros equipos llegaran a algo parecido |
| Historias de redes sociales (Reddit, X) | Añadir relatos de gente que hizo el mismo cambio | Válido como **complemento** marcado como «no verificado». En español apenas hay historias así |
| **La cortina (networking a ciegas)** | El primer contacto va sin nombre, foto ni edad; Nova verifica que eres real y que tu trayectoria es cierta | Es la apuesta contraintuitiva: todos los equipos añaden información y nosotros la quitamos |
| **La cadena** | Pides ayuda a quien va por delante y te comprometes a ayudar a quien viene detrás | Cubre la parte de «construir relaciones» que le faltaba al resto |
| **Coach bot con scraping y Grok** (propuesta del equipo) | Un coach centrado en Nova que también busca en la web y en redes sociales | Encaja si tiene un enfoque claro: aconsejar con trayectorias reales, preparar sin escribir y acabar en una persona. Ver los riesgos en la sección 8 |

---

## 6. Propuesta actual (sin cerrar): un coach con tres momentos

**La tesis:**
> «En la era de la IA, cualquier mensaje se puede fabricar. Lo único que no se puede fabricar es lo que has vivido. Conectamos a las personas por lo que han hecho, no por a quién conocen: la IA encuentra el camino y prepara la conversación; la conversación la tienen las personas.»

El ejemplo es **Daniela P. (R054)**, enfermera de quirófano en Valencia que encadena contratos y quiere trabajar en informática clínica.

1. **La ruta: «¿por dónde voy?».** Daniela dice a dónde quiere llegar. El coach busca en Nova a enfermeras que hicieron ese salto y le enseña el camino real: el nombre del puesto (Clinical Application Specialist), cuánto tardaron y qué les sirvió. Le propone a 3 personas que ya lo hicieron.
2. **La cortina: «me atrevo a preguntar».** El coach le ayuda a preparar una pregunta concreta y la envía sin nombre, foto ni edad, solo con su trayectoria verificada. Si las dos personas quieren, se levanta la cortina y se conocen.
   - *Debate abierto:* ¿no es mejor para la guía (la que recibe la pregunta) saber quién le escribe? Lo que necesita para decidir si contesta (que es una persona real, por qué le escriben a ella, que la pregunta es concreta, qué tienen en común) se puede enseñar sin el nombre. Aun así, la propuesta es que **la cortina sea opcional**: va a ciegas por defecto, pero se puede enseñar el nombre, la otra persona puede aceptar solo preguntas con nombre y, si hay un contacto en común, se hace una presentación con nombres.
   - *Pendiente:* comprobarlo con una entrevista simulada a R148.
3. **La cadena: «yo también ayudo».** Al pedir ayuda, Daniela se compromete a contestar de vez en cuando una pregunta de alguien que viene detrás. Ella ya ofrece ayuda en «moverse por las bolsas de enfermería en Valencia». Cuando consiga su salto, se convierte en guía de esa ruta. Cada ayuda que sirve queda registrada, y el coach propone seguimientos («¿le cuentas a tu guía cómo te fue?»).

**Cómo responde al reto**

| El reto pide | Cómo lo responde |
|---|---|
| Acabar con la charla trivial | Se empieza por una pregunta concreta |
| Acabar con la suerte | El camino y la persona salen de datos, no de a quién conoces |
| La era de la IA | La IA lee trayectorias y prepara, la persona escribe; Nova verifica que al otro lado hay alguien real |
| Construir relaciones | La cadena y el seguimiento |

**Para la demo:** la historia de Daniela de principio a fin, con dos pantallas clave (detectar en qué va ella por delante y el dibujo de la cadena).

---

## 7. Modelo de negocio (opciones)

**El principio:** el usuario no paga (lo dicen los datos y lo que se ve en el mercado). **Paga quien gana algo cuando una persona completa su cambio.**

1. **Nova, el primer cliente.** No es «venderle un bot», sino darle dos palancas:
   - más valor de la membresía (Gravity con destino, más motivos para quedarse);
   - un módulo nuevo para Nova Recruiter, con cifras agregadas y consentidas de quién quiere dar cada salto y un primer contacto a ciegas.
2. **Universidades (la opción preferida por el equipo).**
   - Sus servicios de empleo y de antiguos alumnos tienen presupuesto.
   - El mercado existe: PeopleGrove dice trabajar con más de 650 universidades.
   - Nuestra diferencia: la ruta sale de los 800M de perfiles, incluidos antiguos alumnos que nunca se registraron, y tenemos la cortina.
   - Posible piloto en Comillas ICAI (sin acordar).
   - Descartados los colegios: los alumnos son menores, y el contacto 1:1 con adultos es una línea roja.
3. **Recolocación (outplacement).** En España, una empresa que hace un despido colectivo de más de 50 trabajadores está obligada a pagar un plan de recolocación de al menos 6 meses, con especial atención a los trabajadores de más edad (art. 51.10 del Estatuto de los Trabajadores y RD 1483/2012; conviene revisar el texto vigente en el BOE). Es un presupuesto obligatorio por ley.

**Cómo se usan los datos de Nova: no se comparten.** La universidad nunca recibe los perfiles. El estudiante pregunta, Nova busca dentro de sus servidores y un filtro solo deja pasar:
- **rutas en cifras agregadas,** solo cuando hay suficientes casos;
- **guías que han aceptado** que los estudiantes les escriban;
- **un contacto con doble aceptación** a través de Nova.

La universidad recibe un informe de resultados («300 estudiantes lo usaron, 120 conversaciones»). La comparación que usamos: es como Google Maps, que te da la ruta pero no el mapa.

**Cómo se cobra:** una cuota base más un pago por cada conversación que las dos partes confirman como útil. Prácticamente nadie cobra hoy por resultados de networking.

**Los guías no cobran dinero.** Se les reconoce con Nova Points (que ya existen), con la cadena y, si quieren, con visibilidad ante los recruiters («ha guiado a 5 enfermeras»).

**Para el pitch:** presentarlo como **«una nueva línea de negocio para Nova; os hemos construido el prototipo y el filtro que protege vuestros datos»**, no como «vamos a revender vuestros datos».

---

## 8. Riesgos y dudas abiertas

- **Permisos del MCP:** el acceso es para el hackathon. Usarlo después en un producto propio requiere un acuerdo con Nova.
- **Miembros de Nova:** no aparece ningún `isNova` en las búsquedas, así que los guías serían hoy desconocidos contactados en frío. Habría que priorizar a quien acaba de dar el salto y limitar las peticiones.
- **Privacidad del dato de aspiración** (a dónde quiere ir cada miembro): privado por defecto, con cifras agregadas y un mínimo de casos, y el miembro decide empresa por empresa si se le puede ver.
- **Anonimato:** en nichos pequeños, la trayectoria puede delatar a la persona; la IA tiene que difuminarla. Además, sin identidad se pierden la presentación por alguien de confianza y el pasado compartido.
- **Muestras pequeñas** (3-6 trayectorias por ruta): enseñar casos, no medias, y montar una pequeña evaluación.
- **Datos simulados:** contrastar las cifras con las entrevistas simuladas o con personas reales.
- **Scraping y Grok:**
  - El RGPD y las condiciones de LinkedIn, Reddit y X prohíben el scraping. Mejor búsqueda web sobre páginas públicas, resumir y enlazar.
  - Grok tiene la ventaja de acceder a X en tiempo real, pero hay que comprobar el coste y las condiciones de la API de xAI.
  - Recomendación: **Claude como cerebro** (tenemos créditos y el evento es de la comunidad de Claude), con herramientas para Nova, la web y, opcionalmente, X.
- **Que parezca orientación profesional en vez de networking:** la cadena y el seguimiento son lo que lo convierte en networking.
- **Que el negocio tape el problema:** las universidades van en una sola diapositiva; la historia se cuenta con los datos del kit.

---

## 9. Preguntas para Nova esta noche

1. ¿Podemos usar el MCP en directo en la demo del domingo?
2. ¿Los perfiles del entorno de pruebas son reales anonimizados? ¿Por qué no aparece ningún miembro (`isNova`)?
3. ¿Sus condiciones permiten usar estos datos para algo que no sea reclutamiento, aunque sea en cifras agregadas?
4. ¿Se puede llamar a su MCP desde una app nuestra o solo desde Claude?
5. ¿Les interesaría una línea de negocio para universidades?

---

## 10. Siguientes pasos posibles

- [ ] Decidir en equipo: los tres momentos (ruta + cortina + cadena), la cortina opcional y la universidad como mercado.
- [ ] Hacer las preguntas a Nova (sección 9).
- [ ] Entrevistas simuladas para comprobar la cortina (R148, R054, R033) con el prompt del kit.
- [ ] Pasar la propuesta final por el modo JUEZ del networking-expert.
- [ ] Decidir el formato de la demo: una app web o dentro de Claude con el conector de Nova.
- [ ] Preparar en caché las rutas de la demo (Daniela: enfermería → informática clínica) por si el MCP falla en directo.
- [ ] Guion del pitch: problema → tesis → demo con Daniela → por qué solo Nova puede hacerlo → quién paga.

---

## Fuentes clave

- Base de conocimiento con todas sus fuentes: `knowledge/` (empezar por `00-synthesis.md`).
- Goldin & Rouse (2000), audiciones a ciegas: https://nber.org/papers/w5903
- Real Decreto 1483/2012 (recolocación): https://www.boe.es/eli/es/rd/2012/10/29/1483
- PeopleGrove (mentoría con antiguos alumnos para universidades): https://www.businesswire.com/news/home/20251216671056/en

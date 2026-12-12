# La idea final (sábado 12 de diciembre)

## En 30 segundos

Un agente que te conecta con quien ya hizo el camino que tú quieres hacer, desde tu misma carrera o desde tu mismo trabajo, y que se encarga él de pedirle la charla.

- «Soy Pepito, estudio iMAT y quiero trabajar como FDE.»
- «Soy Paquita, soy enfermera y quiero pasarme a la industria de la salud.»

El agente te entrevista por voz, te enseña los caminos reales de gente que salió de donde estás tú y eliges con quién quieres hablar. **El agente le escribe a esa persona en tu nombre, como hace Boardy, y tú solo te enteras si ha aceptado.** Nunca ves un rechazo. Después te mete en la comunidad de tu destino, que el agente mantiene viva, para que la relación no se quede en una llamada.

## El problema

1. **No sabes tu camino.** No sabes cómo se llama el puesto, qué va antes ni quién lo ha hecho.
2. **No te atreves.** Escribir a un desconocido da pudor y casi nadie contesta.
3. **Crear la conexión tiene fricción**, y si llegas a hablar, se queda en una sola llamada.

Lo que dicen los datos:

- 125 de 200 no tienen a nadie a quien se atreverían a pedir ayuda (kit).
- 72 de 200 quieren conocer a alguien que ya hizo su mismo salto (kit).
- El motivo número 1 para contestar a un desconocido es «estás donde yo estuve»: 46 de 200 (kit).
- La red de antiguos alumnos la usan 35 de 200, pero solo 8 dicen que es su canal más útil. Los antiguos compañeros de trabajo lo son para 63 (kit).
- En Nova hay 74 alumni de Comillas trabajando hoy en España como FDE o AI/ML Engineer, y al menos 2 son de iMAT (búsqueda #3639 del MCP). Ningún estudiante de primero lo sabe.

El kit es la encuesta sintética de 200 personas que nos dio Nova: son datos simulados.

## Cómo funciona

1. **Entrada.** Dices quién eres y adónde quieres llegar.
2. **Entrevista.** El agente te hace unas preguntas, por voz o por texto, para entender tu contexto.
3. **Caminos.** Te enseña los caminos reales de gente que salió de donde estás tú, con datos de Nova y de los alumni de tu universidad: cuál fue su puesto puente, cuántos años tardaron y en qué empresas están. Tú descartas los que no te convencen.
4. **Conexiones.** Eliges con quién quieres hablar. Tú no escribes nada: el agente redacta el mensaje con lo que salió de la entrevista y el camino que elegiste, y le escribe por email:
   - se presenta como agente;
   - explica por qué le escribe y qué tenéis en común;
   - cuenta quién eres y adónde quieres llegar, por ejemplo: «Pepito estudia iMAT aquí y quiere trabajar como FDE. ¿Le contarías un poco tu experiencia?».

   Si acepta, os pone en contacto y se reserva la llamada. Si no, tú no te enteras y el agente te propone a otra persona. Hay dos casos:
   - **Mentor nuevo:** la primera vez recibe un mail y hace un onboarding corto. Si los datos que ya tenemos de él bastan para emparejarle, solo los confirma. Si falta algo, agenda un momento y el agente le llama para completarlo.
   - **Mentor ya apuntado:** las siguientes solicitudes le llegan directamente para aceptarlas o rechazarlas.
5. **Después.** El agente vuelve en los momentos que importan:
   - te prepara la llamada;
   - recoge lo que aprendiste y actualiza tu ruta;
   - te da un motivo para una segunda charla, como un mini reto real que te propone el mentor.

## Cómo elegimos al mentor

La información sale de tres sitios.

**1. Antes del contacto: datos de Nova y de la entrevista**

| Señal | De dónde sale | Por qué importa |
|---|---|---|
| Empezó donde estás tú y hoy está donde quieres llegar | Trayectoria con fechas (`profile_details`) y estudios | Es la base: «estás donde yo estuve» es el motivo número 1 para contestar a un desconocido (46 de 200, kit) |
| Misma universidad y carrera | Estudios en Nova | Es la identidad compartida más fuerte |
| Hizo el salto hace poco (1 a 3 años) | Fecha de inicio del puesto | Aún recuerda cómo lo hizo y suele estar menos saturado |
| Pasó por el puesto puente que has elegido | Trayectoria cruzada con el camino que elegiste | Puede contarte justo el paso que te toca |
| Encaja con lo que contaste en la entrevista | Claude lee las descripciones de sus puestos y lo que dijiste en la entrevista | Es lo que un filtro no puede hacer |
| No está saturado | Cuántas solicitudes le hemos mandado nosotros | En el kit, los 34 que reciben más de 20 mensajes al mes acumulan 22 de los 32 que contratan, y se protegen |

`isOpenToOpportunities` dice si alguien busca trabajo, no si quiere ayudar: no sirve como señal.

**2. Cuando se apunta: lo que dice el mentor.** El onboarding de la primera vez hace tres preguntas: en qué puede ayudar, cuántas charlas al mes acepta y a quién prefiere ayudar. Si en nuestras bases de datos le falta algo para emparejarle (puesto actual, fechas, estudios o ciudad), el mentor agenda un momento y el agente le llama para completarlo junto con esas tres preguntas.

**3. Después de la reunión: lo que aprendemos.** Si acepta las solicitudes, la valoración de los dos lados y, sobre todo, **si hubo una segunda charla**. Con el tiempo, el orden de los mentores aprende de eso, siempre con tope por mentor.

**Cómo se ordena:**
1. Filtro duro con Nova: mismo origen y mismo destino, en España o en tu idioma.
2. Claude ordena los 10 primeros y da los motivos. **Cada motivo cita un dato del perfil**, por ejemplo: «Empezó en iMAT como tú, lleva un año como FDE y pasó por prácticas en consultoría, el puesto puente que elegiste». Los motivos que no citan un dato se eliminan. Esos motivos son también el brief para el buscador y el «por qué te escribimos a ti» del email al mentor.
3. Se saltan los mentores que ya han llegado a su tope.

Para comprobar que el orden es bueno: el equipo ordena a mano los mentores de 20 buscadores y se compara con el orden del agente («coincide en k de 20»). Cuando haya usuarios, la medida real es el porcentaje de charlas que llegan a una segunda.

## El diagrama del MVP

![Diagrama del MVP dibujado por el equipo](img/diagrama-mvp.jpg)

Lo mismo, pasado a limpio:

```mermaid
flowchart LR
  subgraph BUS["Buscador (agente de voz)"]
    direction LR
    S[Start] --> I[Entrevista] --> D[Descarte] --> R[Request + brief] --> E[Espera]
  end
  subgraph MEN["Mentor (alumni o comunidad de Nova)"]
    direction LR
    O[Onboarding] --> A{Aceptar o rechazar}
  end
  R -->|"1.ª vez: el agente escribe por mail y onboarding"| O
  R -->|"2.ª vez: automático"| A
  A -->|acepta| REU[Reunión]
  E --> REU
  REU --> FB[Feedback del buscador]
  REU --> FM[Feedback del mentor]
  FB -.-> C[Se mantiene el contacto: comunidad]
  FM -.-> C
  C -.-> U[Ideas de engagement para la universidad]
```

Cómo se lee:

- **Dos carriles.** Arriba está el buscador, que habla con un agente de voz. Abajo está el mentor, que sale de los alumni de la universidad o de la comunidad de Nova.
- **Hasta el descarte, el buscador trabaja solo con el agente.** Con «Request + brief» empieza la puesta en contacto: el agente escribe al mentor en nombre del buscador.
- **El mentor solo pasa por el onboarding una vez.** La primera vez, el agente le escribe por mail y el mentor hace un onboarding corto. A partir de la segunda, la solicitud le llega directamente para aceptarla o rechazarla.
- **Mientras, el buscador espera.** Si el mentor acepta, hay reunión y después los dos dan feedback. Si rechaza, el buscador no se entera.
- **La comunidad** (líneas discontinuas): en la foto quedó fuera del MVP, pero entra desde el principio, porque es lo que responde a por qué vuelve la gente. Mantiene el contacto y da ideas de engagement para la universidad.

## Las comunidades: por qué vuelves

Entras en la comunidad de tu destino, por ejemplo «FDEs de Comillas»: estudiantes que quieren llegar y alumni que ya están.

Un foro de alumni muere porque depende de que alguien publique. **Esta comunidad la alimentan los datos y el agente:**

- **Resumen semanal con novedades reales.** Qué alumni han entrado en el puesto (detectado en Nova) y quién responde preguntas esta semana.
- **Preguntas agrupadas.** El mentor contesta una vez y la respuesta sirve a todos.
- **Emparejamiento entre estudiantes** que van hacia el mismo destino.
- **Encuentros pequeños**, de 6 a 8 personas por trimestre.
- **Cambio de lado.** Cuando consigues el puesto, pasas a ser mentor de los que vienen detrás. Esa es la cadena.

## Por qué es distinto

- **Frente a los foros de alumni:** allí tienes que saber qué buscar, los perfiles están anticuados y solo aparece quien se apuntó. Aquí el agente parte de tu objetivo y los datos están al día.
- **Frente a LinkedIn:** allí escribes tú, en frío, y te comes el silencio. Aquí el agente pide la charla por ti a quien hizo tu camino, y solo te enteras de los síes.
- **Frente a Boardy y Series** (agentes que presentan a gente): conectan dentro de su propia red, con gente que se apuntó. Nosotros encontramos a quien hizo tu camino con trayectorias reales de Nova y con los alumni de tu universidad, aunque todavía no estén en la plataforma. Y paga la universidad, mientras que Boardy no tenía ingresos en febrero de 2025.
- **El agente no se hace pasar por ti.** Se presenta como agente y cuenta quién eres con lo que dijiste en la entrevista. A la gente le molesta un mensaje de IA que finge ser de una persona (91 de 200 reciben a menudo mensajes que parecen escritos con IA, según el kit). Un agente que dice lo que es resulta otra cosa: así funciona Boardy.

## Por qué ahora

- **Tecnología:** un agente que habla por voz y lee trayectorias reales a través del MCP de Nova no era posible hace dos años.
- **Pérdida de confianza:** escribir se ha vuelto gratis y todo suena igual. LinkedIn recibe unas 11.000 candidaturas por minuto, y en el kit 91 de 200 reciben a menudo mensajes que parecen escritos con IA. Lo escaso ya no es llegar a alguien, sino que confíe en ti.
- **El trabajo se consigue por contactos:** en el kit, 69 de 200 dicen que todo va por conocidos.

## Quién paga y cuánto cuesta

| | |
|---|---|
| **Cliente principal** | Universidades. Les importa la empleabilidad de sus graduados y tienen una red de alumni que hoy no saben activar. Precio por alumno y año, pendiente de validar |
| **Socio de datos** | Nova, a través del MCP de Recruiter de pago. Ramon nos dijo que lo pensemos fuera de Nova y que usemos su MCP |
| **Más adelante** | Outplacement y empresas (cobro por contratación) |
| **Mercado** | De 20 a 35 años |
| **Costes** | MCP de Nova (cada contacto revelado cuesta un crédito), envío de emails, servidores e IA |

## Las notas del equipo

![Notas del equipo: métricas, flujo, mercado, quién paga, costes, problema y por qué ahora](img/notas-equipo.jpg)

Lo que dice la foto, y dónde está en este documento:

- **Métricas útiles:** conexiones; reuniones, con valoraciones y encuestas; charlas que llegan a una segunda (parte 5).
- **Flujo:** Start → Entrevista → Guía (descarte) → Búsqueda de conexiones (requests con brief) (ver «Cómo funciona»).
- **Propuesta de valor:** conexiones con personas del mismo camino profesional y eliminar el contacto en frío.
- **Mercado:** de 20 a 35 años. **Quién paga:** universidades, outplacement y Nova. **Costes:** MCP de Nova, servidores e IA.
- **Problema:** no sabes tu camino y no te atreves; la conexión tiene fricción.
- **Por qué ahora:** la tecnología y la pérdida de confianza (ver «Por qué ahora»).

## Objetivo de cada parte

Cada parte puede construirse por separado. Para cada una: qué tiene que conseguir, qué tiene que hacer y qué no puede hacer nunca.

**1. Entrada y entrevista**
- **Objetivo:** entender en pocos minutos quién eres y adónde quieres ir, sin formularios.
- **Debe:**
  - aceptar las dos entradas: un puesto («quiero trabajar como X») o un sector («quiero cambiarme a Y»);
  - permitir responder por voz o por texto;
  - terminar en un perfil claro: origen (carrera y universidad, o trabajo actual), destino y limitaciones como la ciudad o el tiempo disponible.
- **No debe:** preguntar más de lo necesario.

**2. Caminos**
- **Objetivo:** que veas caminos reales de gente que salió de donde estás tú y entiendas cómo llegaron.
- **Debe:**
  - enseñar cuánta gente lo hizo, el puesto puente, los años que tardaron y en qué empresas están;
  - usar datos de Nova y de los alumni de tu universidad;
  - permitir descartar los caminos que no te convencen y elegir con quién quieres hablar;
  - ordenar los mentores con motivos que citan un dato de su perfil (ver «Cómo elegimos al mentor»).
- **No debe:** inventarse caminos ni motivos que no salgan de los datos.

**3. Conexiones**
- **Objetivo:** que hables con la persona adecuada sin tener que atreverte a escribirle en frío.
- **Debe:**
  - redactar el mensaje con lo que salió de la entrevista y el camino elegido, sin pedirte que escribas nada;
  - escribir al mentor por email presentándose como agente y explicando qué tenéis en común;
  - la primera vez, llevar al mentor a un onboarding corto (si faltan datos suyos, el agente le llama en el momento que él agende); a partir de la segunda, enviarle la solicitud directamente;
  - avisarte solo cuando alguien acepta y reservar la llamada;
  - si alguien rechaza, proponerte a otra persona;
  - aplicar límites de solicitudes por buscador y por mentor.
- **No debe:** hacerse pasar por ti, enseñarte los rechazos ni volver a escribir a quien ha pedido no recibir más solicitudes.

**4. Después y comunidades**
- **Objetivo:** que la relación no se quede en una llamada y que vuelvas.
- **Debe:**
  - prepararte la llamada;
  - recoger lo que aprendiste y actualizar tu ruta;
  - darte un motivo para una segunda charla;
  - mantener la comunidad: resumen semanal, preguntas agrupadas, encuentros pequeños y el paso de estudiante a mentor.
- **No debe:** enviar recordatorios vacíos ni dar una novedad en el resumen que no salga de un dato real. La gente que no se ha apuntado aparece solo en cifras.

**5. Métricas**
- **Objetivo:** demostrar que se crean relaciones, no solo contactos.
- **Debe registrar:**
  - las solicitudes enviadas y aceptadas;
  - las reuniones, con valoración y encuesta de los dos lados;
  - **las charlas que llegan a una segunda**, que es la métrica importante;
  - los estudiantes que pasan a ser mentores.

## Reglas

- El agente escribe en nombre del buscador, pero siempre se presenta como agente y solo cuenta del buscador lo que salió de la entrevista, más su nombre y su foto de Google, que ve antes de enviar. Nunca se hace pasar por una persona.
- El agente solo llama por teléfono a un mentor en el momento que el mentor ha agendado.
- Doble aceptación: el buscador solo se entera de los que aceptan, y el mentor puede decir que no sin dar explicaciones.
- El primer mensaje a alguien que no está en la plataforma dice quiénes somos, de dónde hemos sacado su contacto y cómo dejar de recibir mensajes. El RGPD lo exige cuando es la plataforma quien escribe.
- Límite de solicitudes por buscador y por mentor, para no saturar a los mejores mentores.
- Ningún nombre real de perfiles de Nova en diapositivas ni en capturas.

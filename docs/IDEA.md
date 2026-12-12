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
4. **Conexiones.** Eliges con quién quieres hablar y le dejas al agente tu pregunta, con tus palabras. El agente le escribe por email:
   - se presenta como agente;
   - explica por qué le escribe y qué tenéis en común;
   - incluye tu pregunta tal cual la escribiste.

   Si acepta, os pone en contacto y se reserva la llamada. Si no, tú no te enteras y el agente te propone a otra persona. Hay dos casos:
   - **Mentor nuevo:** la primera vez recibe un mail y hace un onboarding corto.
   - **Mentor ya apuntado:** las siguientes solicitudes le llegan directamente para aceptarlas o rechazarlas.
5. **Después.** El agente vuelve en los momentos que importan:
   - te prepara la llamada;
   - recoge lo que aprendiste y actualiza tu ruta;
   - te da un motivo para una segunda charla, como un mini reto real que te propone el mentor.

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
- **Fuera del MVP queda el siguiente paso** (líneas discontinuas): mantener el contacto en la comunidad, con ideas de engagement para la universidad.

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
- **El agente no se hace pasar por ti.** Se presenta como agente y lleva tu pregunta con tus palabras. A la gente le molesta un mensaje de IA que finge ser de una persona (91 de 200 reciben a menudo mensajes que parecen escritos con IA, según el kit). Un agente que dice lo que es resulta otra cosa: así funciona Boardy.

## Quién paga y cuánto cuesta

| | |
|---|---|
| **Cliente principal** | Universidades. Les importa la empleabilidad de sus graduados y tienen una red de alumni que hoy no saben activar. Precio por alumno y año, pendiente de validar |
| **Socio de datos** | Nova, a través del MCP de Recruiter de pago. Ramon nos dijo que lo pensemos fuera de Nova y que usemos su MCP |
| **Más adelante** | Outplacement y empresas (cobro por contratación) |
| **Mercado** | De 20 a 35 años |
| **Costes** | MCP de Nova (cada contacto revelado cuesta un crédito), envío de emails, servidores e IA |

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
  - permitir descartar los caminos que no te convencen y elegir con quién quieres hablar.
- **No debe:** inventarse caminos que no salgan de los datos.

**3. Conexiones**
- **Objetivo:** que hables con la persona adecuada sin tener que atreverte a escribirle en frío.
- **Debe:**
  - recoger tu pregunta con tus palabras;
  - escribir al mentor por email presentándose como agente, explicando qué tenéis en común e incluyendo tu pregunta tal cual;
  - la primera vez, llevar al mentor a un onboarding corto; a partir de la segunda, enviarle la solicitud directamente;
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
- **No debe:** enviar recordatorios vacíos.

**5. Métricas**
- **Objetivo:** demostrar que se crean relaciones, no solo contactos.
- **Debe registrar:**
  - las solicitudes enviadas y aceptadas;
  - las reuniones, con valoración y encuesta de los dos lados;
  - **las charlas que llegan a una segunda**, que es la métrica importante;
  - los estudiantes que pasan a ser mentores.

## Reglas

- El agente escribe en nombre del buscador, pero siempre se presenta como agente y lleva la pregunta del buscador con sus palabras. Nunca se hace pasar por una persona.
- Doble aceptación: el buscador solo se entera de los que aceptan, y el mentor puede decir que no sin dar explicaciones.
- El primer mensaje a alguien que no está en la plataforma dice quiénes somos, de dónde hemos sacado su contacto y cómo dejar de recibir mensajes. El RGPD lo exige cuando es la plataforma quien escribe.
- Límite de solicitudes por buscador y por mentor, para no saturar a los mejores mentores.
- Ningún nombre real de perfiles de Nova en diapositivas ni en capturas.

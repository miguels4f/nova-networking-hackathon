# La idea final (sábado 12 de diciembre)

## En 30 segundos

Un agente que te conecta con quien ya hizo el camino que tú quieres hacer, desde tu misma carrera o desde tu mismo trabajo, y te ayuda a dar tú el primer paso.

- «Soy Pepito, estudio iMAT y quiero trabajar como FDE.»
- «Soy Paquita, soy enfermera y quiero pasarme a la industria de la salud.»

El agente te entrevista, te enseña los caminos reales de gente que salió de donde estás tú, te dice a quién escribir y te ayuda a que tu primer mensaje sea bueno. **El mensaje lo escribes y lo envías tú.** El agente nunca lo redacta, porque a un mensaje que parece hecho con IA nadie contesta. Después te mete en la comunidad de tu destino, que el agente mantiene viva, para que la relación no se quede en una llamada.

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
2. **Entrevista.** El agente te hace unas preguntas, por texto o por audio, para entender tu contexto.
3. **Caminos.** Te enseña los caminos reales de gente que salió de donde estás tú, con datos de Nova y de los alumni de tu universidad: cuál fue su puesto puente, cuántos años tardaron y en qué empresas están. Tú descartas los que no te convencen.
4. **Conexiones.** Te dice a quién escribir y te da los ingredientes: qué tenéis en común y qué pregunta concreta merece la pena hacer. **Tú escribes el mensaje con tus palabras.** El agente solo te da feedback: «demasiado general», «no dices qué compartís», «esto suena a plantilla». Nunca lo escribe por ti. Lo envías desde tu LinkedIn o tu email. Hay dos carriles:
   - **Guías que ya dijeron que sí** (alumni apuntados): la llamada se reserva sola.
   - **Personas con tu mismo camino**: les escribes tú, con límites para no saturar a nadie.
5. **Después.** El agente vuelve en los momentos que importan:
   - te pregunta si te contestaron y, si no, te propone a otra persona;
   - te prepara la llamada;
   - recoge lo que aprendiste y actualiza tu ruta;
   - te da un motivo para una segunda charla, como un mini reto real que te propone el guía.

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
  R -->|"1.ª vez: mail y onboarding"| O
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
- **Hasta el descarte, el buscador trabaja solo con el agente.** Con «Request + brief» empieza la puesta en contacto.
- **El mentor solo pasa por el onboarding una vez.** La primera vez que recibe una solicitud le llega por mail y hace un onboarding corto. A partir de la segunda, la solicitud le llega directamente para aceptarla o rechazarla.
- **Mientras, el buscador espera.** Si el mentor acepta, hay reunión, y después los dos dan feedback.
- **Fuera del MVP queda el siguiente paso** (líneas discontinuas): mantener el contacto en la comunidad, con ideas de engagement para la universidad.

## Las comunidades: por qué vuelves

Entras en la comunidad de tu destino, por ejemplo «FDEs de Comillas»: estudiantes que quieren llegar y alumni que ya están.

Un foro de alumni muere porque depende de que alguien publique. **Esta comunidad la alimentan los datos y el agente:**

- **Resumen semanal con novedades reales.** Qué alumni han entrado en el puesto (detectado en Nova) y quién responde preguntas esta semana.
- **Preguntas agrupadas.** El alumni contesta una vez y la respuesta sirve a todos.
- **Emparejamiento entre estudiantes** que van hacia el mismo destino.
- **Encuentros pequeños**, de 6 a 8 personas por trimestre.
- **Cambio de lado.** Cuando consigues el puesto, pasas a ser guía de los que vienen detrás. Esa es la cadena.

## Por qué es distinto

- **Frente a los foros de alumni:** allí tienes que saber qué buscar, los perfiles están anticuados y solo aparece quien se apuntó. Aquí el agente parte de tu objetivo y los datos están al día.
- **Frente a LinkedIn:** allí puedes escribir a cualquiera, pero en frío. Aquí escribes a quien hizo tu camino, con contexto, y cada vez más gente ya ha dicho que sí antes de que escribas.
- **La IA prepara, tú escribes.** En el kit, 27 personas probaron que la IA escribiera por ellas y lo dejaron, y 91 de 200 reciben a menudo mensajes que parecen escritos con IA. Un mensaje imperfecto pero tuyo vale más que uno perfecto que suena a máquina.

## Quién paga y cuánto cuesta

| | |
|---|---|
| **Cliente principal** | Universidades. Les importa la empleabilidad de sus graduados y tienen una red de alumni que hoy no saben activar. Precio por alumno y año, pendiente de validar |
| **Socio de datos** | Nova, a través del MCP de Recruiter de pago. Ramon nos dijo que lo pensemos fuera de Nova y que usemos su MCP |
| **Más adelante** | Outplacement y empresas (cobro por contratación) |
| **Mercado** | De 20 a 35 años |
| **Costes** | MCP de Nova (cada contacto revelado cuesta un crédito), servidores e IA |

## Objetivo de cada parte

Cada parte puede construirse por separado. Para cada una: qué tiene que conseguir, qué tiene que hacer y qué no puede hacer nunca.

**1. Entrada y entrevista**
- **Objetivo:** entender en pocos minutos quién eres y adónde quieres ir, sin formularios.
- **Debe:**
  - aceptar las dos entradas: un puesto («quiero trabajar como X») o un sector («quiero cambiarme a Y»);
  - permitir responder por texto o por voz;
  - terminar en un perfil claro: origen (carrera y universidad, o trabajo actual), destino y limitaciones como la ciudad o el tiempo disponible.
- **No debe:** preguntar más de lo necesario.

**2. Caminos**
- **Objetivo:** que veas caminos reales de gente que salió de donde estás tú y entiendas cómo llegaron.
- **Debe:**
  - enseñar cuánta gente lo hizo, el puesto puente, los años que tardaron y en qué empresas están;
  - usar datos de Nova y de los alumni de tu universidad;
  - permitir descartar los caminos que no te convencen.
- **No debe:** mostrar el nombre de nadie que no se haya apuntado.

**3. Conexiones**
- **Objetivo:** que te atrevas a escribir a la persona adecuada con un mensaje tuyo.
- **Debe:**
  - decirte a quién escribir, con los dos carriles (guías que ya aceptaron y personas con tu camino);
  - darte los ingredientes: qué tenéis en común y qué pregunta merece la pena;
  - darte feedback sobre lo que escribes;
  - aplicar límites de mensajes;
  - incluir un botón «Ya lo he enviado».
- **No debe:** escribir el mensaje por ti, darte un texto listo para copiar ni enviar nada en tu nombre.

**4. Después y comunidades**
- **Objetivo:** que la relación no se quede en una llamada y que vuelvas.
- **Debe:**
  - preguntarte si te contestaron;
  - prepararte la llamada;
  - recoger lo que aprendiste y actualizar tu ruta;
  - darte un motivo para una segunda charla;
  - mantener la comunidad: resumen semanal, preguntas agrupadas, encuentros pequeños y el paso de estudiante a guía.
- **No debe:** enviar recordatorios vacíos ni escribir agradecimientos por ti.

**5. Métricas**
- **Objetivo:** demostrar que se crean relaciones, no solo contactos.
- **Debe registrar:**
  - las conexiones hechas;
  - las reuniones, con valoración y encuesta;
  - **las charlas que llegan a una segunda**, que es la métrica importante;
  - los estudiantes que pasan a ser guías.

## Reglas

- El mensaje lo escribe y lo envía siempre la persona. El agente nunca devuelve un mensaje listo para copiar: da ingredientes y feedback. La plataforma no envía nada en nombre de nadie.
- Límite de mensajes por semana para cada usuario, y un aviso si alguien ya ha recibido muchos.
- La gente que no se ha apuntado aparece solo en cifras («2 alumni nuevos»), nunca con nombre.
- Ningún nombre real de perfiles de Nova en diapositivas ni en capturas.

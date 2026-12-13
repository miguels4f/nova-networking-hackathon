# Market size: TAM / SAM / SOM (Routes pitch, slide 4)

Research done Sun 13 Dec 2026 for slide 4 of `docs/PITCH.md`. Amounts are in EUR per year.
Buyers sized here: (A) universities and business schools, a licence per student per year;
(B) companies, through outplacement, pay per hire. Not sized: public employment services (SEPE) and
individuals (PITCH row 4 names them, but no price model exists for them yet).
Scope: Europe (EU-27) = TAM. Spain = SAM. SOM = what we can win in Spain in about 3 years.

**Rule:** every figure has a source. A figure with no public source is marked **ASSUMPTION** and has a range.
No vendor in this space publishes its prices, so **all prices below are assumptions**, with public
anchors next to them.

## 1. Input figures

| # | Input | Value | Source | Type |
|---|---|---|---|---|
| U1 | Students in Spanish universities, 2023-24 (grado + máster + doctorado) | 1,762,459 | Ministerio de Ciencia, Innovación y Universidades, *Datos y cifras del SUE 2023-2024*, news of Jan 2025: <https://www.ciencia.gob.es/Noticias/2025/enero/informe-universidades-espanolas.html> (figure quoted by EFE: <https://www.infobae.com/espana/agencias/2025/01/22/datos-y-cifras-de-la-universidad-176-millones-de-estudiantes-el-78-en-cursos-de-grado/>) | Official |
| U2 | Same, 2022-23: 1,722,247 (79% grado, 16% máster, 5% doctorado); graduates 2021-22: 351,794 | check value for U1 | Ministerio, *Datos y cifras del SUE 2024* (PDF copy): <https://inspecciongeneral.unizar.es/sites/inspecciongeneral/files/archivos/Innovacion_prospectiva/siiu_datoscifras2024.pdf>, p. 11 | Official |
| U3 | Universities in Spain with official degrees | 91 (50 public, 41 private), 2023-24 | Same as U1 | Official |
| U4 | Tertiary students in the EU, 2023 | 18.8 million | Eurostat, *Tertiary education statistics*: <https://ec.europa.eu/eurostat/statistics-explained/index.php/Tertiary_education_statistics> | Official |
| U5 | Business-school students not in official degrees (own masters, executive education) | no public total found | none | Not counted (upside) |
| P1 | Price per student per year | **€3 (range €2-5)** | Anchors below | **ASSUMPTION** |
| P1a | Anchor: Graduway (alumni mentoring platform), third-party estimate for a mid-sized university | $36,000-84,000 per year; entry plan from $5,000 per year | ITQlick: <https://www.itqlick.com/graduway/pricing>; Capterra: <https://www.capterra.com/p/134140/Graduway/> | Third-party estimate |
| P1b | Anchor: PeopleGrove | no public price; aggregator estimate $18,000-48,000 per year | TechImply: <https://www.techimply.com/profile/peoplegrove> | Third-party estimate |
| P1c | Anchor: The Open University (UK), alumni mentoring platform for its Business School, 3 years | £61,500 without VAT (about £20,500 per year), awarded to Aluminati, July 2025 | UK Find a Tender notice 037117-2025: <https://www.find-tender.service.gov.uk/Notice/037117-2025> (the page blocks automated reading: figure from the search index, check it before you quote it) | Public tender |
| C1 | Workers affected by collective dismissals (despidos colectivos) in Spain, 2024 | 37,372 (provisional) | Ministerio de Trabajo, *Estadística de Regulación de Empleo*, avance Jan-Dec 2024: <https://www.mites.gob.es/estadisticas/reg/reg24ene_dic/reg_1_12_2024.pdf> | Official |
| C2 | Legal duty: a collective dismissal of more than 50 workers must include an external outplacement plan of at least 6 months, by an authorised outplacement firm | law | Estatuto de los Trabajadores art. 51.10; RD 1483/2012 art. 9. Summary: <https://loentiendo.com/ere-plan-recolocacion-externa/> | Official (law) |
| C3 | Share of C1 workers in dismissals of more than 50 people | not published in the avance | none | **ASSUMPTION: we use 100% of C1 as the upper bound** |
| C4 | Mean gross annual salary in Spain, 2023 | €28,049.94 | INE, *Encuesta Anual de Estructura Salarial 2023*: <https://www.ine.es/dyngs/Prensa/EAES2023.htm> | Official |
| C5 | Recruitment agency fee in Spain, success model | 15-25% of the first gross annual salary (some sources say up to 33%) | Leonar: <https://www.leonar.app/es/blog/how-much-do-recruitment-agencies-charge/>; Factorial: <https://factorial.es/blog/headhunting-o-que-e/> | Vendor blogs |
| P2 | Our fee per worker placed through a mentor route (paid by the company or its outplacement firm) | **€1,500 (range €1,000-2,000)** | Below an agency fee: 15-25% x €28,050 = €4,200-7,000 (C4 x C5). We sell software, not a recruiter, so we price at about a third of that | **ASSUMPTION** |
| P3 | Share of workers in a plan who get placed and pay | **50% (range 30-70%)** | none | **ASSUMPTION** |
| C6 | Europe outplacement market, 2024 | about $1.4 billion (about €1.3 billion at €0.92 per $, an assumed rate) | Market-research summary (paid report, definitions differ between reports): <https://www.researchandmarkets.com/report/global-outplacement-market> | Low-trust estimate |
| C7 | Context: announced net job cuts in EU large restructurings (100+ jobs), 2024 | about 65,000 | European Commission, *Labour market and wage developments 2025*: <https://op.europa.eu/webpub/empl/lmwd-annual-review-report-2025/chapter1/labour-market-developments-in-the-eu.html> | Official (context only, not used in the sums) |

## 2. TAM: Europe

| Part | Formula | Central | Range |
|---|---|---|---|
| Universities | U4 x P1 = 18.8 M students x €3 | €56 M | €38-94 M |
| Companies (outplacement) | C6: Europe outplacement spend | €1.3 B | low trust: market-research reports differ |
| **TAM** | sum | **≈ €1.36 B per year** | about €1.3-1.4 B |

Most of the TAM is the outplacement spend. The university part is small because the price per student is low.

## 3. SAM: Spain

| Part | Formula | Central | Range |
|---|---|---|---|
| Universities | U1 x P1 = 1,762,459 x €3 | €5.3 M | €3.5-8.8 M (€2-5) |
| Companies (pay per hire) | C1 x P3 x P2 = 37,372 x 50% x €1,500 | €28.0 M | €11.2 M (30% x €1,000) to €52.3 M (70% x €2,000) |
| **SAM** | sum | **≈ €33 M per year** | about €15-61 M |

The company part is an upper bound: C3 is unknown, and only dismissals of more than 50 workers must
pay for outplacement. Business schools outside official degrees (U5) are not in the number.

## 4. SOM: Spain, about 3 years

| Part | Formula | Central | Range |
|---|---|---|---|
| Universities | 5 universities x 20,000 students x €3 (ASSUMPTION: 5 of 91 sign, 20,000 students each) | €0.30 M | 2 universities x 20,000 x €2 = €0.08 M to 10 x 20,000 x €5 = €1.0 M |
| Companies | 2% of C1 workers reach us (through 1-2 outplacement partners) x P3 x P2 = 747 x 50% x €1,500 | €0.56 M | 1% x 30% x €1,000 = €0.11 M to 5% x 70% x €2,000 = €2.6 M |
| **SOM** | sum | **≈ €0.9 M per year** | about €0.2-3.6 M |

The SOM inputs (number of universities, 2% reach) are all ASSUMPTIONS. They are not measured.

## 5. What is weak, and what to say in Q&A

- No price is validated (`docs/PITCH.md` row 4 says "Price: TBD"). P1 and P2 are assumptions with public anchors, not quotes.
- The Europe outplacement figure comes from a paid market report. Say "about one billion euros" and name it as an estimate.
- The Spanish university count (U1) and the dismissals count (C1) are official. They are the strongest numbers.
- Upside not counted: business schools' own masters (U5), SEPE and regional employment services, individuals who pay.

## 6. Box for the slide

```
TAM  ≈ €1.4 B/yr  Europe: 18.8 M students (Eurostat) + outplacement market (~$1.4 B, market report)
SAM  ≈ €33 M/yr   Spain: 1.76 M students (Ministerio) + 37,372 workers in collective dismissals (Min. Trabajo 2024)
SOM  ≈ €0.9 M/yr  5 Spanish universities + 2% of dismissed workers, in 3 years (our assumption)
```

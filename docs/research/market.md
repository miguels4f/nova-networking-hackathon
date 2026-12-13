# Market size: TAM / SAM / SOM (Routes pitch, slide 4)

Research done Sun 13 Dec 2026 for slide 4 of `docs/PITCH.md` (deck slide 5). Updated the same day: TAM is now worldwide, SOM inputs changed (section 4). Amounts are in EUR per year.
Buyers sized here: (A) universities and business schools, a licence per student per year;
(B) companies, through outplacement, pay per hire. Not sized: public employment services (SEPE) and
individuals (PITCH row 4 names them, but no price model exists for them yet).
Scope: the world = TAM (same two buyers). Spain = SAM. SOM = what we can win in Spain in about 3 years.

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
| U4w | Students in tertiary education worldwide, 2023 | 264 million (269 million in 2024) | UNESCO, *Higher education: figures at a glance* (2025): <https://unesdoc.unesco.org/ark:/48223/pf0000394112>; UIS brochure: <https://uis.unesco.org/sites/default/files/documents/f_unesco1015_brochure_web_en.pdf>. 2024 figure: <https://www.aacrao.org/edge/emergent-news/global-he-enrolment-reaches-269-million-as-student-mobility-triples/> | Official (UNESCO UIS) |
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
| C6w | World outplacement services market, 2024 | **$4.73 billion** (about €4.35 billion at €0.92 per $). Other reports: $2.1 billion (2023, Grand View Research), $3.2 billion (DataHorizzon), $5.25 billion (360iResearch) | Research and Markets (same publisher as C6), press release: <https://www.businesswire.com/news/home/20240221550744/en>; 360iResearch: <https://prnewswire.com/news-releases/outplacement-services-market-projected-to-reach-8-11-billion-by-2030---exclusive-report-by-360iresearch-302108218.html>; Grand View: <https://www.grandviewresearch.com/pipeline/outplacement-services-procurement-intelligence-report> | **Low-trust estimate**: paid reports, definitions differ, no official statistic exists |
| C7 | Context: announced net job cuts in EU large restructurings (100+ jobs), 2024 | about 65,000 | European Commission, *Labour market and wage developments 2025*: <https://op.europa.eu/webpub/empl/lmwd-annual-review-report-2025/chapter1/labour-market-developments-in-the-eu.html> | Official (context only, not used in the sums) |

## 2. TAM: the world

| Part | Formula | Central | Range |
|---|---|---|---|
| Universities | U4w x P1 = 264 M students x €3 | €0.79 B | €0.53-1.32 B (€2-5) |
| Companies (outplacement) | C6w: world outplacement spend | €4.35 B | €1.9 B (Grand View, 2023) to €4.8 B (360iResearch); low trust |
| **TAM** | sum | **≈ €5.1 B per year** | about €2.5-6.2 B |

Most of the TAM is the outplacement spend, and that part is the weakest number (paid reports). The university
part rests on an official count (UNESCO) and our assumed price. Europe alone, for reference (old TAM):
U4 x P1 = €56 M + C6 = €1.3 B, about €1.4 B.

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
| Universities | 10 universities x 20,000 students x €3 (ASSUMPTION: 10 of 91 sign, 20,000 students each) | €0.60 M | 5 x 20,000 x €2 = €0.20 M to 15 x 20,000 x €5 = €1.5 M |
| Companies | 2% of C1 workers reach us (through 1-2 outplacement partners) x P3 x P2 = 747 x 50% x €1,500 | €0.56 M | 1% x 30% x €1,000 = €0.11 M to 5% x 70% x €2,000 = €2.6 M |
| **SOM** | sum | **≈ €1.2 M per year** | about €0.3-4.1 M |

The SOM inputs (number of universities, 2% reach) are all ASSUMPTIONS. They are not measured.

**Change of 13 Dec (v7 deck):** the number of universities went from 5 to 10. Nothing else changed.
Why it is still reasonable: 10 is 11% of the 91 Spanish universities (U3) and about 200,000 students,
11% of U1. One university at 20,000 x €3 = €60,000 per year, which is inside the third-party range for
Graduway ($36,000-84,000, P1a). The old SOM was €0.9 M. The low end of the range is still below €1 M:
say so if asked.

## 5. What is weak, and what to say in Q&A

- No price is validated (`docs/PITCH.md` row 4 says "Price: TBD"). P1 and P2 are assumptions with public anchors, not quotes.
- The world outplacement figure comes from paid market reports ($2.1-5.25 B). Say "about four billion euros" and name it as an estimate.
- The world student count (U4w, UNESCO) is official.
- The Spanish university count (U1) and the dismissals count (C1) are official. They are the strongest numbers.
- Upside not counted: business schools' own masters (U5), SEPE and regional employment services, individuals who pay.

## 6. Box for the slide

```
TAM  ≈ €5.1 B/yr  World: 264 M students (UNESCO) + outplacement market (~$4.7 B, market report)
SAM  ≈ €33 M/yr   Spain: 1.76 M students (Ministerio) + 37,372 workers in collective dismissals (Min. Trabajo 2024)
SOM  ≈ €1.2 M/yr  10 Spanish universities + 2% of dismissed workers, in 3 years (our assumption)
```

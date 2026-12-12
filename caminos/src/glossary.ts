import { normalize } from "./text";

// Plain-Spanish explanations of the jobs and terms that appear in the routes. Used by the side
// guide when Claude is not available (no key, or the call failed), so the demo always answers
// "¿qué es un BDR?". General knowledge, not data about anyone.
const TERMS: { keys: string[]; text: string }[] = [
  { keys: ["bdr", "business development representative"], text: "BDR (Business Development Representative) es el primer puesto de ventas en muchas empresas de software: busca empresas que podrían ser clientes, contacta con ellas por email, LinkedIn o teléfono y consigue la primera reunión. Luego se la pasa a un Account executive, que es quien cierra la venta. Suele ser una puerta de entrada para gente que viene del trato comercial con clientes." },
  { keys: ["sdr", "sales development representative"], text: "SDR (Sales Development Representative) es casi lo mismo que BDR: cualifica a los posibles clientes que llegan o que se buscan y concierta reuniones para el equipo que cierra las ventas. Es un puesto de entrada en ventas de empresas tecnológicas." },
  { keys: ["account executive", "account manager"], text: "Account executive es quien cierra las ventas: hace las demos, negocia el precio y firma con el cliente. Normalmente recibe las reuniones que prepara un BDR o SDR y cobra una parte variable según lo que vende." },
  { keys: ["customer success"], text: "Customer success es quien acompaña a los clientes después de la venta: les ayuda a sacar partido al producto, resuelve problemas y busca que renueven. Pesa mucho el trato con personas y poco la presión de vender desde cero." },
  { keys: ["product owner"], text: "Product owner decide qué construye el equipo de desarrollo y en qué orden: habla con usuarios y negocio, escribe las necesidades y prioriza. No programa, pero trabaja todo el día con quienes programan." },
  { keys: ["product manager"], text: "Product manager es responsable de un producto digital: entiende qué necesitan los usuarios, decide qué se construye y mide si funciona. Combina negocio, tecnología y trato con personas." },
  { keys: ["kyc", "cumplimiento normativo"], text: "KYC (Know Your Customer, «conoce a tu cliente») es la verificación de la identidad de los clientes y del origen de su dinero que exige la ley a bancos y fintech para prevenir el blanqueo. Los analistas de KYC o cumplimiento normativo revisan documentación y operaciones sospechosas." },
  { keys: ["sre", "fiabilidad"], text: "SRE (Site Reliability Engineer) es un ingeniero de software que se encarga de que los sistemas estén siempre en marcha: automatiza, vigila y resuelve caídas." },
  { keys: ["platform engineer"], text: "Platform engineer construye las herramientas internas e infraestructura que usan los demás programadores para publicar su código de forma segura y rápida." },
  { keys: ["devops"], text: "DevOps es la práctica (y el puesto) de automatizar cómo se prueba y se publica el software, uniendo desarrollo y operaciones." },
  { keys: ["headhunter"], text: "Headhunter es quien busca candidatos para puestos concretos, normalmente directivos o muy especializados, por encargo de una empresa: identifica perfiles, los contacta y los acompaña en el proceso." },
  { keys: ["talent acquisition", "recruiter", "seleccion"], text: "Talent acquisition o recruiter es quien busca, entrevista y contrata a personas para una empresa. Mucho trato con gente, negociación y organización; quien viene de ventas suele encajar bien." },
  { keys: ["consultor sap", "sap"], text: "SAP es el programa de gestión que usan muchas grandes empresas para contabilidad, compras, logística, etc. Un consultor SAP de finanzas lo configura y lo adapta a cada empresa; quien viene de contabilidad o finanzas tiene ventaja." },
  { keys: ["cto"], text: "CTO (Chief Technology Officer) es la persona que dirige la tecnología de una empresa: el equipo de ingeniería, la arquitectura y las decisiones técnicas." },
  { keys: ["vp de ingenieria", "director de ingenieria", "engineering manager"], text: "Engineering manager o director de ingeniería dirige equipos de programadores: contrata, organiza el trabajo y hace crecer a las personas. Es un puesto de gestión de personas dentro de tecnología." },
  { keys: ["private equity"], text: "Private equity son fondos que compran empresas (o parte de ellas), las mejoran durante unos años y las venden. Los analistas hacen modelos financieros y estudian empresas." },
  { keys: ["m&a"], text: "M&A (Mergers and Acquisitions) son las compras y fusiones de empresas. Los equipos de M&A analizan, valoran y negocian esas operaciones." },
  { keys: ["clinical educator", "formadora clinica", "formador clinico"], text: "Clinical educator forma a profesionales sanitarios en el uso de un producto (un dispositivo médico, un software clínico). Suele ser alguien de enfermería o medicina que pasa a una empresa de tecnología sanitaria." },
  { keys: ["factoring"], text: "Factoring es un servicio financiero: una empresa vende sus facturas pendientes de cobro a un banco o financiera para cobrar antes. El comercial de factoring vende ese servicio a empresas." },
  { keys: ["banquero privado", "banca privada"], text: "Banca privada atiende a clientes con mucho patrimonio: les asesora sobre inversiones y les ofrece productos a medida. Es un trato comercial muy personal y de largo plazo." },
];

export function explainTerm(question: string): string | null {
  const q = ` ${normalize(question)} `;
  const hit = TERMS.find((t) => t.keys.some((k) => q.includes(` ${normalize(k)}`)));
  return hit ? hit.text : null;
}

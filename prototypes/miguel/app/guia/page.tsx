import { joinAsGuide } from "@/app/actions";
import { SlotGrid } from "@/components/SlotGrid";

type Props = { searchParams: Promise<{ error?: string; borrado?: string }> };

export default async function GuiaPage({ searchParams }: Props) {
  const { error, borrado } = await searchParams;
  return (
    <>
      <h1>Apúntate como guía</h1>
      <p className="muted">
        Para quien ya cambió de sector. Das 20 minutos a alguien que está donde tú estabas, solo en los huecos que marques y
        hasta tu tope. Nada de mensajes en frío: recibes un brief y una pregunta concreta.
      </p>
      {borrado && <p className="card">Te hemos borrado, junto con tus llamadas pendientes.</p>}
      {error && <p className="error">{error === "consent" ? "Falta marcar el consentimiento." : error}</p>}
      <form action={joinAsGuide}>
        <label className="field">
          <span>Tu nombre (solo el nombre de pila)</span>
          <input type="text" name="firstName" required />
        </label>
        <label className="field">
          <span>Tu salto, en una frase</span>
          <input type="text" name="jump" placeholder="De enfermera de quirófano a especialista clínica en una medtech" required />
        </label>
        <label className="field">
          <span>¿A quién puedes ayudar mejor?</span>
          <select name="tag" defaultValue="salud-digital">
            <option value="salud-digital">Sanidad a salud digital</option>
            <option value="asistencia-direccion">Banca a asistencia de dirección u operaciones</option>
            <option value="otro">Otro salto</option>
          </select>
        </label>
        <div className="field">
          <span>Huecos que aceptas</span>
          <SlotGrid />
        </div>
        <label className="field">
          <span>Máximo de llamadas al mes</span>
          <select name="cap" defaultValue="1">
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </select>
        </label>
        <label className="opt">
          <input type="checkbox" name="consent" />
          <span>
            Acepto que me reserven llamadas de 20 minutos solo en esos huecos, hasta ese tope y con 12 horas de antelación
            como mínimo, y que mi nombre de pila y mi salto se muestren en la demo. Mi salto (no mi nombre) se envía a Claude
            para escribir el brief. Todo se guarda solo en este portátil hasta el domingo, y puedo borrarme cuando quiera
            desde mi agenda.
          </span>
        </label>
        <button type="submit">Apuntarme</button>
      </form>
    </>
  );
}

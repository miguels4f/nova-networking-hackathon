// Shared types for the prototype. Days are 0 = Monday ... 6 = Sunday.

export type Window = { day: number; start: string; end: string };

export type Tag = "salud-digital" | "asistencia-direccion" | "otro";

export type Guide = {
  id: string;
  firstName: string;
  jump: string; // the jump they made, in their own words
  tag: Tag;
  windows: Window[];
  capPerMonth: number;
  consentAt: string; // ISO time of the explicit opt-in
  paused: boolean;
  // real = signed up at the venue; synthetic = test guide or a kit persona who paid it forward;
  // kit = a kit persona who already left the hero's area, with invented windows (never stored).
  kind: "real" | "synthetic" | "kit";
  parentRequestId?: string; // set when they joined after being helped
  kitId?: string; // kit guides only
};

export type Brief = {
  enComun: string[];
  paraElGuia: string;
  pregunta: string;
  porQue: string;
  source: "claude" | "cache" | "plantilla";
};

export type FollowUp = { gracias: string; siguientePaso: string; source: Brief["source"]; sent?: string };

// propuesta = the guide was asked privately and has not answered; buscando = everyone said "ahora no" so far.
// The seeker never sees a "no": a declined intro moves on to the next guide.
export type RequestStatus = "propuesta" | "buscando" | "reservada" | "ayudo" | "no-ayudo";

export type CallRequest = {
  id: string;
  heroId: string;
  routeId: string;
  guideId: string;
  brief: Brief;
  question: string; // what the seeker approved, after editing
  questionEdited: boolean;
  slotStart: string; // ISO
  durationMin: number;
  status: RequestStatus;
  createdAt: string;
  closedAt?: string;
  paidForwardGuideId?: string;
  formId?: string;
  declinedBy?: string[]; // guides who said "ahora no", never shown to her
  acceptedAt?: string; // one per rendered form, so a double submit books once
  followUp?: FollowUp;
};

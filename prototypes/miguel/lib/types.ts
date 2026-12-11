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
  kind: "real" | "synthetic"; // synthetic = a kit persona who paid it forward in the demo
  parentRequestId?: string; // set when they joined after being helped
};

export type Brief = {
  enComun: string[];
  paraElGuia: string;
  pregunta: string;
  porQue: string;
  source: "claude" | "cache" | "plantilla";
};

export type RequestStatus = "reservada" | "ayudo" | "no-ayudo";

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
};

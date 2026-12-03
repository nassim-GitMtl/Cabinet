export const PROVIDER_AGENDA_COLORS = {
  forest: "#17624a",
  ocean: "#1d4ed8",
  sky: "#0369a1",
  amber: "#a16207",
  rose: "#be123c",
  violet: "#6d28d9",
  teal: "#0f766e",
  slate: "#475569",
} as const;

export type ProviderAgendaColor = keyof typeof PROVIDER_AGENDA_COLORS;

export const PROVIDER_AGENDA_COLOR_KEYS = Object.keys(PROVIDER_AGENDA_COLORS) as ProviderAgendaColor[];

export function isProviderAgendaColor(value: string): value is ProviderAgendaColor {
  return value in PROVIDER_AGENDA_COLORS;
}

export function providerAgendaColor(value: string): string {
  return PROVIDER_AGENDA_COLORS[isProviderAgendaColor(value) ? value : "forest"];
}

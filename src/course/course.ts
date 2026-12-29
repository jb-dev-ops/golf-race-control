import osm from './trump-la.osm.json';
import card from './trump-la.card.json';
export type LonLat = [number, number];
export type Hole = { n: number; par: number; bearing: number; yards: number; line: LonLat[] };
export type Course = { name: string; place: string; lat: number; lon: number; tz: string; phone: string; nwsGrid: string; stations: string[]; holes: Hole[]; shapes: Record<string, LonLat[][]> };
export const course: Course = {
  name: 'Trump National Los Angeles', place: 'Rancho Palos Verdes', lat: 33.729, lon: -118.345, tz: 'America/Los_Angeles', phone: '310-870-9545',
  nwsGrid: 'LOX/149,31', stations: ['KTOA', 'KAVX', 'KLGB', 'KLAX'],
  holes: osm.holes.map((h, i) => ({ ...h, line: h.line as LonLat[], yards: card.yards[i] })),
  shapes: osm.shapes as unknown as Record<string, LonLat[][]>,
};

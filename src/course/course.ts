import osm from './trump-la.osm.json';
import card from './trump-la.card.json';
export type LonLat = [number, number];
export type Hole = { n: number; par: number; bearing: number; yards: number; line: LonLat[] };
export type Course = { name: string; place: string; lat: number; lon: number; tz: string; phone: string; nwsGrid: string; stations: string[]; gauges: { product: string; list: { id: string; name: string; where: string }[] }; holes: Hole[]; shapes: Record<string, LonLat[][]> };
export const course: Course = {
  name: 'Trump National Los Angeles', place: 'Rancho Palos Verdes', lat: 33.729, lon: -118.345, tz: 'America/Los_Angeles', phone: '310-870-9545',
  nwsGrid: 'LOX/149,31', stations: ['KTOA', 'KAVX', 'KLGB', 'KLAX'],
  gauges: { product: 'RR2/locations/LAX', list: [{ id: 'RLHC1', name: 'Rolling Hills', where: '2 mi north' }, { id: 'PVLC1', name: 'Point Vicente', where: '4 mi west' }] },
  holes: osm.holes.map((h, i) => ({ ...h, line: h.line as LonLat[], yards: card.yards[i] })),
  shapes: osm.shapes as unknown as Record<string, LonLat[][]>,
};

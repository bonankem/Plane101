import { getTerrainHeight, getWaterLevel, DEST_AIRPORT_POS, DEST_RUNWAY_LENGTH, RUNWAY_LENGTH } from '../src/sim/world';
for (const sc of ['city','alpine','canyon','island','arctic'] as const) {
  const w = getWaterLevel(sc);
  const row = (name: string, cx: number, cz: number, len: number) => {
    const hs = [-0.5,-0.25,0,0.25,0.5].map(k => getTerrainHeight(cx, cz + k*len, sc).toFixed(1));
    const edge = [30, 60, 120, 250].map(d => getTerrainHeight(cx + d, cz, sc).toFixed(1));
    console.log(sc, name, 'water', w, 'along', hs.join(' '), 'side', edge.join(' '));
  };
  row('main', 0, 0, RUNWAY_LENGTH);
  row('dest', DEST_AIRPORT_POS.x, DEST_AIRPORT_POS.z, DEST_RUNWAY_LENGTH);
}

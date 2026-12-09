import { SceneId, SceneSpec } from '../types/flight';

export const SCENE_LIST: SceneSpec[] = [
  {
    id: 'city',
    name: 'Metropolis Harbor',
    subtitle: 'Coastal Skyline & Suspension Bridge',
    description:
      'Fly between downtown glass skyscrapers, over waterfront piers, and under the bay suspension bridge with illuminated night skyline.',
    airportName: 'Harbor Intl (RWY 36)',
    destAirportName: 'Northbay Regional (RWY 36)',
  },
  {
    id: 'alpine',
    name: 'Alpine Valley',
    subtitle: 'Real Chamonix Terrain · Mont Blanc Massif',
    description:
      'Carve through high-altitude granite ridges, dense timberline forests, and a coastal mountain fjord.',
    airportName: 'Glacier Field (RWY 36)',
    destAirportName: 'Summit Airfield (RWY 36)',
  },
  {
    id: 'canyon',
    name: 'Red Rock Canyon',
    subtitle: 'Real Grand Canyon Terrain · South Rim',
    description:
      'Thread low-level canyon walls past towering desert buttes and a winding sandstone river gorge.',
    airportName: 'Mesa Strip (RWY 36)',
    destAirportName: 'Canyon Outpost (RWY 36)',
  },
  {
    id: 'island',
    name: 'Kauai Coast',
    subtitle: 'Real Hawaiian Terrain & Jungle Ridges',
    description:
      'Skim turquoise surf off Lihue, then climb over palm-covered jungle ridges built from real Kauai elevation data.',
    airportName: 'Lihue Field (RWY 36)',
    destAirportName: 'Hanalei Strip (RWY 36)',
  },
  {
    id: 'arctic',
    name: 'Svalbard Fjord',
    subtitle: 'Real Arctic Terrain & Drifting Ice',
    description:
      'Fly out of Longyearbyen past glaciers, ice-choked fjords and wind-scoured peaks drawn from real Svalbard elevation data.',
    airportName: 'Longyear Field (RWY 36)',
    destAirportName: 'Adventdalen Strip (RWY 36)',
  },
];

export const SCENE_BY_ID: Record<SceneId, SceneSpec> = SCENE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SceneId, SceneSpec>,
);

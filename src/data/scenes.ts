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
    subtitle: 'Snow Peaks & Pine Foothills',
    description:
      'Carve through high-altitude granite ridges, dense timberline forests, and a coastal mountain fjord.',
    airportName: 'Glacier Field (RWY 36)',
    destAirportName: 'Summit Airfield (RWY 36)',
  },
  {
    id: 'canyon',
    name: 'Red Rock Canyon',
    subtitle: 'Sandstone Mesas & Desert Gorge',
    description:
      'Thread low-level canyon walls past towering desert buttes and a winding sandstone river gorge.',
    airportName: 'Mesa Strip (RWY 36)',
    destAirportName: 'Canyon Outpost (RWY 36)',
  },
];

export const SCENE_BY_ID: Record<SceneId, SceneSpec> = SCENE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SceneId, SceneSpec>,
);

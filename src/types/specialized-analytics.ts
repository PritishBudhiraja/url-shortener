export type DailyClickBitmapResult = {
  date: string;
  activeSlots: number;
  bitmapKey: string;
};

export type UniqueVisitorsResult = {
  code: string;
  estimatedUniqueVisitors: number;
  hyperLogLogKey: string;
};

export type GeoNearbyEntry = {
  code: string;
  distanceKm: number;
  longitude: number;
  latitude: number;
};

export type GeoNearbyResult = {
  longitude: number;
  latitude: number;
  radiusKm: number;
  entries: GeoNearbyEntry[];
  count: number;
};

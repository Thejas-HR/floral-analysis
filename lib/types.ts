export type RegionHint = "left" | "center" | "right" | "top" | "bottom";

export type IdentifiedFlower = {
  tag: string;
  species: string;
  commonName: string;
  confidence: number;
  approximateCount?: number;
  regionHint?: RegionHint;
};

export type IdentifyPayload = {
  containsFlowers: boolean;
  flowers: IdentifiedFlower[];
  rejectMessage?: string;
};

export type IdentifyStats = {
  objects: number;
  species: number;
};

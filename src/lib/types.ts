export type ResidentSource = "self" | "owner" | "x" | "demo";

export type ResidentDTO = {
  handle: string;
  display: string;
  index: number;
  joinedAt: string;
  source: ResidentSource;
  /** X display name. Null for houses that have not signed in. */
  name: string | null;
  /** https image on pbs.twimg.com or abs.twimg.com, or null. */
  avatar: string | null;
  /**
   * Stable input to the building hash. Existing rows use the normalized handle.
   * Accounts created from an X user id use `x:<id>` so a rename does not rebuild the house.
   */
  seed: string;
};

export type CityAccount = {
  handle: string;
  display: string;
  name: string | null;
  avatar: string | null;
  index: number;
  admin: boolean;
};

export type Thresholds = {
  downtownMaxIndex: number;
  midtownMaxIndex: number;
};

export type ResidentsResponse = {
  residents: ResidentDTO[];
  total: number;
  maxIndex: number;
  limit: number;
  thresholds: Thresholds;
};

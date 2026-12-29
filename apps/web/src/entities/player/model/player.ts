export interface Player {
  id: string;
  displayName: string;
}

export type Profile = Player & { email: string };

export type ProfileUpdate = { displayName: string };

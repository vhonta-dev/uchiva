export interface Player {
  id: string;
  displayName: string;
}

export type Profile = Player;

export type ProfileUpdate = { displayName: string };

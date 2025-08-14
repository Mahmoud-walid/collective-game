export interface GameState {
  score: number;
  gameTime: number;
  gameOver: boolean;
  players: Map<string, RemotePlayer>;
}

export interface RemotePlayer {
  id: string;
  x: number;
  y: number;
  score: number;
  name: string;
}

export interface CollectibleData {
  id: string;
  x: number;
  y: number;
  collected: boolean;
  collectedBy?: string;
}

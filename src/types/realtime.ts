export type PlayerState = {
  x: number;
  y: number;
  score: number;
  name: string;
};

export type PlayersMap = Record<string, PlayerState>;

export type MoveMessage = {
  id: string;
  x: number;
  y: number;
};

export type ChatMessage = {
  id: string;
  msg: string;
};

export type RoomIds = {
  game: string;
  chat: string;
};

import Ably from "ably";
import type { RoomIds } from "../types/realtime";

export type AblyCtx = {
  clientId: string;
  connection: Ably.Realtime;
  gameChannel: Ably.RealtimeChannel;
  chatChannel: Ably.RealtimeChannel;
};

export async function setupAbly(
  rooms: RoomIds,
  clientIdSeed?: string
): Promise<AblyCtx> {
  const clientId =
    clientIdSeed && clientIdSeed.trim().length > 0
      ? clientIdSeed
      : `player_${Math.floor(Math.random() * 100000)}`;

  const connection = new Ably.Realtime({
    authUrl: `/.netlify/functions/ably-token-request?clientId=${encodeURIComponent(
      clientId
    )}`,
  });

  const gameChannel = connection.channels.get(rooms.game);
  const chatChannel = connection.channels.get(rooms.chat);

  return { clientId, connection, gameChannel, chatChannel };
}

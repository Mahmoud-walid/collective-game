import Ably from "ably";
import type { PlayerState, PlayersMap } from "../types/realtime";

export async function enterPresence(
  gameChannel: Ably.RealtimeChannel,
  clientId: string,
  state: PlayerState
): Promise<void> {
  await gameChannel.presence.enter(state);
}

export async function updatePresence(
  gameChannel: Ably.RealtimeChannel,
  state: PlayerState
): Promise<void> {
  await gameChannel.presence.update(state);
}

export function wirePresenceHandlers(
  gameChannel: Ably.RealtimeChannel,
  players: PlayersMap,
  onEnter: (id: string, state: PlayerState) => void,
  onUpdate: (id: string, state: PlayerState) => void,
  onLeave: (id: string) => void
): void {
  // Presence events: 'enter' | 'update' | 'leave'
  gameChannel.presence.subscribe("enter", (msg) => {
    const id = msg.clientId;
    const data = msg.data as PlayerState;
    players[id] = data;
    onEnter(id, data);
  });

  gameChannel.presence.subscribe("update", (msg) => {
    const id = msg.clientId;
    const data = msg.data as PlayerState;
    players[id] = data;
    onUpdate(id, data);
  });

  gameChannel.presence.subscribe("leave", (msg) => {
    const id = msg.clientId;
    delete players[id];
    onLeave(id);
  });
}

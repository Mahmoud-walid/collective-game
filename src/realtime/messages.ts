import Ably from "ably";
import type { MoveMessage, ChatMessage } from "../types/realtime";

export async function publishMove(
  gameChannel: Ably.RealtimeChannel,
  move: MoveMessage
): Promise<void> {
  await gameChannel.publish("player-move", move);
}

export async function subscribeMoves(
  gameChannel: Ably.RealtimeChannel,
  handler: (move: MoveMessage) => void
): Promise<void> {
  await gameChannel.subscribe("player-move", (msg) => {
    const data = msg.data as MoveMessage;
    handler(data);
  });
}

export async function publishChat(
  chatChannel: Ably.RealtimeChannel,
  message: ChatMessage
): Promise<void> {
  await chatChannel.publish("chat-message", message);
}

export async function subscribeChat(
  chatChannel: Ably.RealtimeChannel,
  handler: (message: ChatMessage) => void
): Promise<void> {
  await chatChannel.subscribe("chat-message", (msg) => {
    const data = msg.data as ChatMessage;
    handler(data);
  });
}

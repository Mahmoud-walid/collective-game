import * as Ably from "ably";
import Phaser from "phaser";

class GameNetwork {
  private ably: Ably.Realtime;
  private gameChannel: Ably.RealtimeChannel;
  public clientId: string;
  private onPlayerJoin: (id: string, data: any) => void;
  private onPlayerLeave: (id: string) => void;
  private onPlayerUpdate: (id: string, data: any) => void;

  constructor(callbacks: {
    onPlayerJoin: (id: string, data: any) => void;
    onPlayerLeave: (id: string) => void;
    onPlayerUpdate: (id: string, data: any) => void;
  }) {
    this.clientId = `player-${Math.random().toString(36).substr(2, 9)}`;
    this.onPlayerJoin = callbacks.onPlayerJoin;
    this.onPlayerLeave = callbacks.onPlayerLeave;
    this.onPlayerUpdate = callbacks.onPlayerUpdate;

    // Initialize Ably
    this.ably = new Ably.Realtime({
      key: "YOUR-ABLY-API-KEY", // قم بتغيير هذا بمفتاح API الخاص بك
      clientId: this.clientId,
    });

    this.gameChannel = this.ably.channels.get("game-room");
    this.setupNetworking();
  }

  private setupNetworking() {
    // إعداد الاتصال
    this.ably.connection.on("connected", () => {
      console.log("Connected to game server!", this.clientId);
      this.enterGame();
    });

    // مراقبة اللاعبين الآخرين
    this.gameChannel.presence.subscribe("enter", (member) => {
      if (member.clientId !== this.clientId) {
        this.onPlayerJoin(member.clientId, member.data);
      }
    });

    this.gameChannel.presence.subscribe("leave", (member) => {
      this.onPlayerLeave(member.clientId);
    });

    // مراقبة تحديثات اللاعبين
    this.gameChannel.subscribe("player-update", (msg) => {
      if (msg.clientId && msg.clientId !== this.clientId) {
        this.onPlayerUpdate(msg.clientId, msg.data);
      }
    });
  }

  private enterGame() {
    this.gameChannel.presence.enter({
      online: true,
      timestamp: Date.now(),
    });
  }

  public updatePlayer(data: any) {
    if (this.ably.connection.state === "connected") {
      this.gameChannel.publish("player-update", {
        ...data,
        timestamp: Date.now(),
      });
    }
  }

  public disconnect() {
    this.gameChannel.presence.leave();
    this.ably.close();
  }
}

export { GameNetwork };

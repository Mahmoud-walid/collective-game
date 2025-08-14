// scenes/GameScene.ts
import Phaser from "phaser";
import type {
  PlayersMap,
  PlayerState,
  MoveMessage,
  RoomIds,
} from "../types/realtime";
import { setupAbly } from "../realtime/setupAbly";
import {
  enterPresence,
  updatePresence,
  wirePresenceHandlers,
} from "../realtime/presence";
import {
  publishMove,
  subscribeMoves,
  publishChat,
  subscribeChat,
} from "../realtime/messages";

export class GameScene extends Phaser.Scene {
  private coins!: Phaser.Physics.Arcade.Group;
  private obstacles!: Phaser.Physics.Arcade.Group;
  private scoreText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private gameOver: boolean = false;
  private score: number = 0;
  private timeLeft: number = 60;
  private clientId!: string;
  private players: PlayersMap = {};
  private remoteSprites: Record<string, Phaser.GameObjects.Sprite> = {};
  private player!: Phaser.GameObjects.Sprite;
  private ably!: Awaited<ReturnType<typeof setupAbly>>;
  private lastPresenceUpdate = 0;
  private readonly presenceHz = 8; // ثروتل 8 مرات/ثانية

  constructor() {
    super("GameScene");
  }

  private resetGameState(): void {
    this.gameOver = false;
    this.score = 0;
    this.timeLeft = 60;
    this.scoreText?.setText("النقاط: 0");
    this.timerText?.setText("الوقت: 60");
  }

  preload(): void {
    this.load.image("player", "/assets/player.png");
    this.load.image("coin", "/assets/coin.png");
    this.load.image("obstacle", "/assets/obstacle.png");
    this.load.image("remote", "/assets/player.png"); // للاعبين الآخرين
  }

  async create(): Promise<void> {
    // إعادة تعيين حالة اللعبة
    this.resetGameState();

    // تحضير اللاعب المحلي
    this.player = this.add.sprite(400, 300, "player");
    this.player.setScale(0.5);
    this.physics.add.existing(this.player);
    (this.player.body as Phaser.Physics.Arcade.Body).setCollideWorldBounds(
      true
    );

    // إنشاء مجموعة العملات في مواقع متباعدة
    this.coins = this.physics.add.group({
      key: "coin",
      repeat: 4,
      setXY: { x: 100, y: 100, stepX: 200, stepY: 150 },
    });

    // تصغير حجم العملات وإضافة الفيزياء
    this.coins.children.iterate((child: Phaser.GameObjects.GameObject) => {
      const coin = child as Phaser.Physics.Arcade.Sprite;
      coin.setScale(0.3);
      return true;
    });

    // إنشاء مجموعة العوائق
    this.obstacles = this.physics.add.group({
      key: "obstacle",
      repeat: 7,
      setXY: { x: 200, y: 200, stepX: 150, stepY: 100 },
    });

    // تصغير حجم العوائق وإضافة الفيزياء
    this.obstacles.children.iterate((child: Phaser.GameObjects.GameObject) => {
      const obstacle = child as Phaser.Physics.Arcade.Sprite;
      obstacle.setScale(0.4);
      return true;
    });

    // إضافة النص للنقاط والمؤقت
    this.scoreText = this.add.text(16, 16, "النقاط: 0", {
      fontSize: "32px",
      color: "#fff",
      stroke: "#000",
      strokeThickness: 4,
    });

    this.timerText = this.add.text(16, 56, "الوقت: 60", {
      fontSize: "32px",
      color: "#fff",
      stroke: "#000",
      strokeThickness: 4,
    });

    // إضافة التصادم
    this.physics.add.overlap(
      this.player,
      this.coins,
      (player, coin) => {
        const coinSprite = coin as Phaser.Physics.Arcade.Sprite;
        coinSprite.destroy();
        this.score += 10;
        this.scoreText.setText("النقاط: " + this.score);

        // إعادة ظهور العملة في مكان عشوائي بعيد عن اللاعب
        let x, y;
        do {
          x = Phaser.Math.Between(100, 700);
          y = Phaser.Math.Between(100, 500);
        } while (
          Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < 200
        );

        const newCoin = this.coins.create(
          x,
          y,
          "coin"
        ) as Phaser.Physics.Arcade.Sprite;
        newCoin.setScale(0.3);
      },
      undefined,
      this
    );
    this.physics.add.overlap(
      this.player,
      this.obstacles,
      this.hitObstacle,
      undefined,
      this
    );

    // بدء المؤقت
    this.time.addEvent({
      delay: 1000,
      callback: this.updateTimer,
      callbackScope: this,
      loop: true,
    });

    // تهيئة Ably
    const rooms: RoomIds = { game: "game:room-1", chat: "chat:room-1" };
    this.ably = await setupAbly(rooms);
    this.clientId = this.ably.clientId;

    // دخول Presence
    const me: PlayerState = {
      x: this.player.x,
      y: this.player.y,
      score: 0,
      name: "Player",
    };
    await enterPresence(this.ably.gameChannel, this.clientId, me);

    // جلب الحاليين (اختياري) كي تُنشئهم قبل وصول أول event
    const current = await this.ably.gameChannel.presence.get();
    current.forEach((m) => {
      const id = m.clientId;
      const data = m.data as PlayerState;
      this.players[id] = data;
      if (id !== this.clientId) this.spawnRemote(id, data);
    });

    // وصل presence handlers
    wirePresenceHandlers(
      this.ably.gameChannel,
      this.players,
      (id, state) => {
        if (id !== this.clientId) this.spawnRemote(id, state);
      },
      (id, state) => {
        if (id !== this.clientId) this.updateRemote(id, state);
      },
      (id) => {
        this.removeRemote(id);
      }
    );

    // الاشتراك في رسائل الحركة
    await subscribeMoves(this.ably.gameChannel, (move: MoveMessage) => {
      if (move.id === this.clientId) return;
      const sprite = this.remoteSprites[move.id];
      if (sprite) {
        // smoothing بسيط
        this.tweens.add({
          targets: sprite,
          x: move.x,
          y: move.y,
          duration: 80,
        });
      }
    });

    // مثال: الشات
    await subscribeChat(this.ably.chatChannel, (m) => {
      // اعرض الم.message في UI
      // console.log(`[${m.id}] ${m.msg}`);
    });
  }

  update(time: number): void {
    if (this.gameOver) return;

    // حدث موضع اللاعب المحلي (مثلاً بالأسهم)
    const speed = 220 * (this.game.loop.delta / 1000);
    const body = this.player.body as Phaser.Physics.Arcade.Body;

    // تحديث السرعة بدلاً من الموضع مباشرة
    body.setVelocity(0);

    if (this.input.keyboard?.addKey("LEFT").isDown) body.setVelocityX(-speed);
    if (this.input.keyboard?.addKey("RIGHT").isDown) body.setVelocityX(speed);
    if (this.input.keyboard?.addKey("UP").isDown) body.setVelocityY(-speed);
    if (this.input.keyboard?.addKey("DOWN").isDown) body.setVelocityY(speed);

    // Presence update throttled
    const now = performance.now();
    const minDt = 1000 / this.presenceHz;
    if (now - this.lastPresenceUpdate >= minDt) {
      const myState: PlayerState = {
        x: this.player.x,
        y: this.player.y,
        score: 0,
        name: "Player",
      };
      updatePresence(this.ably.gameChannel, myState).catch(() => {
        /* ignore transient errors */
      });
      this.lastPresenceUpdate = now;
    }

    // Publish move messages (اختياري بجانب presence لنعومة أفضل)
    const moveMsg: MoveMessage = {
      id: this.clientId,
      x: this.player.x,
      y: this.player.y,
    };
    publishMove(this.ably.gameChannel, moveMsg).catch(() => {
      /* ignore transient errors */
    });
  }

  private spawnRemote(id: string, s: PlayerState): void {
    if (this.remoteSprites[id]) return;
    const sprite = this.add.sprite(s.x, s.y, "remote");
    this.remoteSprites[id] = sprite;
  }

  private updateRemote(id: string, s: PlayerState): void {
    const sprite = this.remoteSprites[id];
    if (!sprite) return;
    this.tweens.add({ targets: sprite, x: s.x, y: s.y, duration: 80 });
  }

  private removeRemote(id: string): void {
    const sprite = this.remoteSprites[id];
    if (!sprite) return;
    sprite.destroy();
    delete this.remoteSprites[id];
  }

  private hitObstacle(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.physics.pause();

    const gameOverText = this.add
      .text(
        400,
        300,
        "انتهت اللعبة!\nالنقاط: " + this.score + "\nاضغط مسافة للعب مرة أخرى",
        {
          fontSize: "48px",
          color: "#fff",
          stroke: "#000",
          strokeThickness: 4,
          align: "center",
        }
      )
      .setOrigin(0.5);

    this.input.keyboard?.addKey("SPACE").once("down", () => {
      this.scene.restart();
    });
  }

  private updateTimer(): void {
    if (this.gameOver) return;
    this.timeLeft--;
    this.timerText.setText("الوقت: " + this.timeLeft);

    if (this.timeLeft <= 0) {
      this.hitObstacle();
    }
  }
}

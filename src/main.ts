import Phaser from "phaser";
import { io, Socket } from "socket.io-client";

/**
 * واجهة لحالة اللعبة
 */
interface GameState {
  score: number;
  gameTime: number;
  gameOver: boolean;
}

interface RemotePlayer {
  id: string;
  x: number;
  y: number;
  score: number;
  name?: string;
}

let socket: Socket;
let remotePlayers: { [id: string]: Phaser.Physics.Arcade.Sprite } = {};
let remoteNames: { [id: string]: Phaser.GameObjects.Text } = {};
let playerName: string = "لاعب_" + Math.floor(Math.random() * 1000);

/**
 * فئة اللعبة الرئيسية - لعبة جمع العناصر
 */
class CollectingGame extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private items!: Phaser.Physics.Arcade.Group;
  private obstacles!: Phaser.Physics.Arcade.Group;
  private score: number = 0;
  private scoreText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private gameTime: number = 60;
  private gameTimer!: Phaser.Time.TimerEvent;
  private gameOver: boolean = false;
  private itemSpawnTimer!: Phaser.Time.TimerEvent;
  private obstacleSpawnTimer!: Phaser.Time.TimerEvent;

  constructor() {
    super({ key: "CollectingGame" });
  }

  /**
   * تحميل الموارد المطلوبة للعبة
   */
  preload(): void {
    this.createGraphics();
  }

  /**
   * إنشاء الرسوميات باستخدام الجرافيك API
   */
  private createGraphics(): void {
    // إنشاء اللاعب (مربع أزرق مع حواف مدورة)
    this.add
      .graphics()
      .fillStyle(0x4a90e2)
      .fillRoundedRect(0, 0, 40, 40, 8)
      .generateTexture("player", 40, 40);

    // إنشاء العنصر القابل للجمع (دائرة ذهبية)
    this.add
      .graphics()
      .fillStyle(0xffd700)
      .fillCircle(15, 15, 15)
      .lineStyle(3, 0xffa500)
      .strokeCircle(15, 15, 15)
      .generateTexture("item", 30, 30);

    // إنشاء العقبة (مربع أحمر)
    this.add
      .graphics()
      .fillStyle(0xff4757)
      .fillRoundedRect(0, 0, 35, 35, 5)
      .generateTexture("obstacle", 35, 35);

    // إنشاء خلفية متدرجة
    this.add
      .graphics()
      .fillGradientStyle(0x667eea, 0x667eea, 0x764ba2, 0x764ba2)
      .fillRect(0, 0, 800, 600)
      .setDepth(-1);
  }

  /**
   * إنشاء عناصر اللعبة وإعدادها
   */
  create(): void {
    // إضافة نمط للخلفية
    this.createBackground();

    // إعداد اللاعب
    this.player = this.physics.add
      .sprite(400, 300, "player")
      .setCollideWorldBounds(true)
      .setTint(0x4a90e2);

    // إعداد التحكم بالحركة
    this.cursors = this.input.keyboard!.createCursorKeys();

    // إعداد مجموعات الكائنات
    this.items = this.physics.add.group();
    this.obstacles = this.physics.add.group();

    // إضافة العناصر الأولية
    this.createInitialObstacles();
    this.spawnItems(5);

    // إعداد التصادمات والتفاعلات
    this.setupCollisions();

    // إعداد واجهة المستخدم
    this.setupUI();

    // بدء مؤقتات اللعبة
    this.startGameTimer();
    this.startSpawnTimers();

    // --- Socket.IO Integration ---
    socket = io("http://localhost:3000");

    // إرسال بيانات اللاعب عند الانضمام
    socket.emit("player-join", {
      x: this.player.x,
      y: this.player.y,
      score: this.score,
      name: playerName,
    });

    // استقبال تحديثات اللاعبين الآخرين
    socket.on("players-update", (players: { [id: string]: RemotePlayer }) => {
      Object.keys(players).forEach((id) => {
        if (id === socket.id) return;
        const data = players[id];
        if (!remotePlayers[id]) {
          // إنشاء لاعب جديد
          const rp = this.physics.add
            .sprite(data.x, data.y, "player")
            .setTint(0x00b894)
            .setAlpha(0.7);
          remotePlayers[id] = rp;

          // إضافة اسم اللاعب فوقه
          const nameText = this.add
            .text(data.x, data.y - 30, data.name || id, {
              fontSize: "16px",
              color: "#FFD700",
              fontFamily: "Arial",
              stroke: "#000",
              strokeThickness: 2,
            })
            .setOrigin(0.5);
          remoteNames[id] = nameText;
        } else {
          // تحديث موقع اللاعب واسم اللاعب
          remotePlayers[id].setPosition(data.x, data.y);
          if (remoteNames[id]) {
            remoteNames[id].setPosition(data.x, data.y - 30);
            remoteNames[id].setText(data.name || id);
          }
        }
      });

      // إزالة اللاعبين الذين خرجوا
      Object.keys(remotePlayers).forEach((id) => {
        if (!players[id]) {
          remotePlayers[id].destroy();
          remoteNames[id]?.destroy();
          delete remotePlayers[id];
          delete remoteNames[id];
        }
      });
    });

    // استقبال رسائل الشات
    socket.on("chat-message", (data: { id: string; msg: string }) => {
      const chatMessages = document.getElementById("chat-messages");
      if (chatMessages) {
        const msgDiv = document.createElement("div");
        msgDiv.textContent = `${data.id === socket.id ? "أنت" : data.id}: ${
          data.msg
        }`;
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }
    });

    // إعداد واجهة الشات
    this.setupChatUI();
  }

  // نافذة تغيير الاسم
  private setupNameUI(): void {
    let nameContainer = document.getElementById("name-container");
    if (!nameContainer) {
      nameContainer = document.createElement("div");
      nameContainer.id = "name-container";
      nameContainer.style.position = "absolute";
      nameContainer.style.left = "10px";
      nameContainer.style.top = "10px";
      nameContainer.style.background = "#222";
      nameContainer.style.borderRadius = "8px";
      nameContainer.style.padding = "10px";
      nameContainer.style.zIndex = "101";
      nameContainer.style.width = "180px";
      document.body.appendChild(nameContainer);

      const label = document.createElement("label");
      label.textContent = "اسمك:";
      label.style.color = "#fff";
      label.style.marginRight = "5px";
      nameContainer.appendChild(label);

      const nameInput = document.createElement("input");
      nameInput.id = "player-name-input";
      nameInput.type = "text";
      nameInput.value = playerName;
      nameInput.style.width = "100px";
      nameInput.style.borderRadius = "5px";
      nameInput.style.border = "none";
      nameInput.style.padding = "5px";
      nameInput.style.marginRight = "5px";
      nameContainer.appendChild(nameInput);

      const btn = document.createElement("button");
      btn.textContent = "تغيير";
      btn.style.borderRadius = "5px";
      btn.style.border = "none";
      btn.style.padding = "5px";
      btn.style.background = "#FFD700";
      btn.style.color = "#222";
      btn.style.cursor = "pointer";
      nameContainer.appendChild(btn);

      btn.onclick = () => {
        if (nameInput.value.trim()) {
          playerName = nameInput.value.trim();
          socket.emit("change-name", playerName);
        }
      };
    }

    // استقبال تحديث الاسم من السيرفر (اختياري)
    socket?.on("name-changed", (data: { id: string; name: string }) => {
      if (remoteNames[data.id]) {
        remoteNames[data.id].setText(data.name);
      }
    });
  }

  private setupChatUI(): void {
    // إنشاء عناصر الشات إذا لم تكن موجودة
    let chatContainer = document.getElementById("chat-container");
    if (!chatContainer) {
      chatContainer = document.createElement("div");
      chatContainer.id = "chat-container";
      chatContainer.style.position = "absolute";
      chatContainer.style.right = "10px";
      chatContainer.style.top = "10px";
      chatContainer.style.width = "250px";
      chatContainer.style.background = "#222";
      chatContainer.style.borderRadius = "8px";
      chatContainer.style.padding = "10px";
      chatContainer.style.zIndex = "100";
      document.body.appendChild(chatContainer);

      const chatMessages = document.createElement("div");
      chatMessages.id = "chat-messages";
      chatMessages.style.height = "300px";
      chatMessages.style.overflowY = "auto";
      chatMessages.style.background = "#222";
      chatMessages.style.color = "#fff";
      chatMessages.style.padding = "5px";
      chatMessages.style.marginBottom = "10px";
      chatMessages.style.borderRadius = "8px";
      chatContainer.appendChild(chatMessages);

      const chatInput = document.createElement("input");
      chatInput.id = "chat-input";
      chatInput.type = "text";
      chatInput.style.width = "100%";
      chatInput.style.marginTop = "5px";
      chatInput.style.borderRadius = "5px";
      chatInput.style.border = "none";
      chatInput.style.padding = "5px";
      chatInput.placeholder = "اكتب رسالة...";
      chatContainer.appendChild(chatInput);

      chatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && chatInput.value.trim()) {
          socket.emit("chat-message", chatInput.value);
          chatInput.value = "";
        }
      });
    }
  }

  /**
   * إنشاء خلفية اللعبة مع النجوم
   */
  private createBackground(): void {
    for (let i = 0; i < 50; i++) {
      const x = Phaser.Math.Between(0, 800);
      const y = Phaser.Math.Between(0, 600);
      const star = this.add.circle(x, y, 2, 0xffffff, 0.7);
      star.setDepth(-0.5);
    }
  }

  /**
   * إنشاء العقبات الثابتة الأولية
   */
  private createInitialObstacles(): void {
    const obstaclePositions = [
      { x: 150, y: 150 },
      { x: 650, y: 150 },
      { x: 150, y: 450 },
      { x: 650, y: 450 },
      { x: 400, y: 100 },
    ];

    obstaclePositions.forEach((pos) => {
      const obstacle = this.obstacles.create(
        pos.x,
        pos.y,
        "obstacle"
      ) as Phaser.Physics.Arcade.Sprite;
      obstacle.setImmovable(true);
    });
  }

  /**
   * إنشاء عناصر قابلة للجمع
   */
  private spawnItems(count: number): void {
    for (let i = 0; i < count; i++) {
      const position = this.findSafePosition();
      if (position) {
        const item = this.items.create(
          position.x,
          position.y,
          "item"
        ) as Phaser.Physics.Arcade.Sprite;
        this.addItemAnimation(item);
      }
    }
  }

  /**
   * إضافة تأثير الوميض للعناصر
   */
  private addItemAnimation(item: Phaser.Physics.Arcade.Sprite): void {
    this.tweens.add({
      targets: item,
      scaleX: 1.2,
      scaleY: 1.2,
      duration: 1000,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  /**
   * إنشاء عقبة عشوائية جديدة
   */
  private spawnRandomObstacle(): void {
    if (this.gameOver) return;

    const position = this.findSafePosition(100);
    if (position) {
      const obstacle = this.obstacles.create(
        position.x,
        position.y,
        "obstacle"
      ) as Phaser.Physics.Arcade.Sprite;
      obstacle.setImmovable(true);

      // تأثير ظهور
      obstacle.setScale(0);
      this.tweens.add({
        targets: obstacle,
        scaleX: 1,
        scaleY: 1,
        duration: 300,
        ease: "Back.easeOut",
      });
    }
  }

  /**
   * البحث عن موقع آمن لوضع كائن جديد
   */
  private findSafePosition(
    minDistance: number = 60
  ): { x: number; y: number } | null {
    for (let attempts = 0; attempts < 20; attempts++) {
      const x = Phaser.Math.Between(50, 750);
      const y = Phaser.Math.Between(50, 550);

      if (!this.isPositionOccupied(x, y, minDistance)) {
        return { x, y };
      }
    }
    return null;
  }

  /**
   * فحص ما إذا كان الموقع مشغولاً
   */
  private isPositionOccupied(
    x: number,
    y: number,
    minDistance: number = 60
  ): boolean {
    // فحص المسافة من اللاعب
    const distanceToPlayer = Phaser.Math.Distance.Between(
      x,
      y,
      this.player.x,
      this.player.y
    );
    if (distanceToPlayer < minDistance) return true;

    // فحص المسافة من العقبات
    const obstacles = this.obstacles.children
      .entries as Phaser.Physics.Arcade.Sprite[];
    return obstacles.some((obstacle) => {
      const distance = Phaser.Math.Distance.Between(
        x,
        y,
        obstacle.x,
        obstacle.y
      );
      return distance < minDistance;
    });
  }

  /**
   * إعداد التصادمات والتفاعلات
   */
  private setupCollisions(): void {
    this.physics.add.overlap(
      this.player,
      this.items,
      this.collectItem as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );

    this.physics.add.collider(
      this.player,
      this.obstacles,
      this.hitObstacle as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
  }

  /**
   * إعداد واجهة المستخدم
   */
  private setupUI(): void {
    this.scoreText = this.add.text(20, 20, "النقاط: 0", {
      fontSize: "24px",
      color: "#fff",
      fontFamily: "Arial",
      stroke: "#000",
      strokeThickness: 2,
    });

    this.timeText = this.add.text(20, 60, "الوقت: 60", {
      fontSize: "20px",
      color: "#fff",
      fontFamily: "Arial",
      stroke: "#000",
      strokeThickness: 2,
    });
  }

  /**
   * بدء مؤقت اللعبة الرئيسي
   */
  private startGameTimer(): void {
    this.gameTimer = this.time.addEvent({
      delay: 1000,
      callback: this.updateTimer,
      callbackScope: this,
      loop: true,
    });
  }

  /**
   * بدء مؤقتات إنتاج العناصر والعقبات
   */
  private startSpawnTimers(): void {
    // مؤقت إنتاج العناصر كل 3 ثوانِ
    this.itemSpawnTimer = this.time.addEvent({
      delay: 3000,
      callback: () => this.spawnItems(2),
      callbackScope: this,
      loop: true,
    });

    // مؤقت إنتاج العقبات كل 8 ثوانِ
    this.obstacleSpawnTimer = this.time.addEvent({
      delay: 8000,
      callback: this.spawnRandomObstacle,
      callbackScope: this,
      loop: true,
    });
  }

  /**
   * تحديث مؤقت اللعبة
   */
  private updateTimer(): void {
    if (this.gameOver) return;

    this.gameTime--;
    this.timeText.setText("الوقت: " + this.gameTime);

    if (this.gameTime <= 0) {
      this.endGame();
    }
  }

  /**
   * تحديث اللعبة في كل إطار
   */
  update(): void {
    if (this.gameOver) return;
    this.handlePlayerMovement();

    // إرسال موقع اللاعب واسم اللاعب للسيرفر كل فريم
    if (socket && this.player) {
      socket.emit("player-move", {
        x: this.player.x,
        y: this.player.y,
        score: this.score,
        name: playerName,
      });
    }
  }

  /**
   * التحكم في حركة اللاعب
   */
  private handlePlayerMovement(): void {
    const speed = 200;

    // الحركة الأفقية
    if (this.cursors.left.isDown) {
      this.player.setVelocityX(-speed);
    } else if (this.cursors.right.isDown) {
      this.player.setVelocityX(speed);
    } else {
      this.player.setVelocityX(0);
    }

    // الحركة العمودية
    if (this.cursors.up.isDown) {
      this.player.setVelocityY(-speed);
    } else if (this.cursors.down.isDown) {
      this.player.setVelocityY(speed);
    } else {
      this.player.setVelocityY(0);
    }
  }

  /**
   * دالة جمع العناصر
   */
  private collectItem(
    player: Phaser.Types.Physics.Arcade.GameObjectWithBody,
    item: Phaser.Types.Physics.Arcade.GameObjectWithBody
  ): void {
    const itemSprite = item as Phaser.Physics.Arcade.Sprite;

    // إخفاء العنصر مع تأثير
    this.tweens.add({
      targets: itemSprite,
      scaleX: 0,
      scaleY: 0,
      alpha: 0,
      duration: 200,
      ease: "Power2",
      onComplete: () => itemSprite.destroy(),
    });

    // تحديث النقاط
    this.score += 10;
    this.scoreText.setText("النقاط: " + this.score);

    // تأثيرات بصرية
    this.showPlayerFeedback(0x00ff00);
    this.createCollectEffect(itemSprite.x, itemSprite.y);
  }

  /**
   * إظهار تأثير تفاعل اللاعب
   */
  private showPlayerFeedback(color: number): void {
    this.player.setTint(color);
    this.time.delayedCall(100, () => {
      this.player.setTint(0x4a90e2);
    });
  }

  /**
   * إنشاء تأثير انفجار النجوم عند جمع العناصر
   */
  private createCollectEffect(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const particle = this.add.circle(x, y, 3, 0xffd700);
      const angle = (i * 45 * Math.PI) / 180;
      const distance = 50;

      this.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        duration: 400,
        ease: "Power2",
        onComplete: () => particle.destroy(),
      });
    }
  }

  /**
   * دالة الاصطدام بالعقبات
   */
  private hitObstacle(): void {
    if (this.gameOver) return;

    // تأثيرات بصرية
    this.showPlayerFeedback(0xff0000);
    this.cameras.main.shake(200, 0.01);

    // خصم نقاط
    this.score = Math.max(0, this.score - 20);
    this.scoreText.setText("النقاط: " + this.score);

    // إعادة موضع اللاعب
    this.time.delayedCall(200, () => {
      this.player.setPosition(400, 300);
      this.player.setTint(0x4a90e2);
    });
  }

  /**
   * إنهاء اللعبة وعرض شاشة النتيجة
   */
  private endGame(): void {
    this.gameOver = true;

    // إيقاف جميع المؤقتات
    this.stopAllTimers();

    // إيقاف حركة اللاعب
    this.player.setVelocity(0);

    // عرض شاشة النهاية
    this.showGameOverScreen();
  }

  /**
   * إيقاف جميع المؤقتات
   */
  private stopAllTimers(): void {
    if (this.gameTimer) this.gameTimer.remove();
    if (this.itemSpawnTimer) this.itemSpawnTimer.remove();
    if (this.obstacleSpawnTimer) this.obstacleSpawnTimer.remove();
  }

  /**
   * عرض شاشة انتهاء اللعبة
   */
  private showGameOverScreen(): void {
    // خلفية شفافة
    this.add.rectangle(400, 300, 800, 600, 0x000000, 0.8);

    // نص انتهاء اللعبة
    this.add
      .text(400, 250, "انتهت اللعبة!", {
        fontSize: "48px",
        color: "#fff",
        fontFamily: "Arial",
      })
      .setOrigin(0.5);

    // عرض النقاط النهائية
    this.add
      .text(400, 320, `النقاط النهائية: ${this.score}`, {
        fontSize: "32px",
        color: "#FFD700",
        fontFamily: "Arial",
      })
      .setOrigin(0.5);

    // نص إعادة اللعب
    const restartText = this.add
      .text(400, 380, "اضغط مسافة لإعادة اللعب", {
        fontSize: "24px",
        color: "#4A90E2",
        fontFamily: "Arial",
      })
      .setOrigin(0.5);

    // إعداد مفتاح إعادة اللعب
    this.setupRestartKey();

    // تأثير وميض لنص إعادة اللعب
    this.tweens.add({
      targets: restartText,
      alpha: 0.3,
      duration: 800,
      yoyo: true,
      repeat: -1,
    });
  }

  /**
   * إعداد مفتاح إعادة تشغيل اللعبة
   */
  private setupRestartKey(): void {
    const spaceKey = this.input.keyboard!.addKey(
      Phaser.Input.Keyboard.KeyCodes.SPACE
    );
    spaceKey.on("down", () => {
      this.scene.restart();
    });
  }

  /**
   * الحصول على حالة اللعبة الحالية
   */
  public getGameState(): GameState {
    return {
      score: this.score,
      gameTime: this.gameTime,
      gameOver: this.gameOver,
    };
  }
}

// إعداد اللعبة
const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  parent: "game-container",
  backgroundColor: "#667eea",
  physics: {
    default: "arcade",
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: CollectingGame,
};

// تهيئة اللعبة
const game = new Phaser.Game(gameConfig);

export default game;

import {
  createLobby, joinLobby, subscribeToPublicLobbies,
  subscribeToLobby, leaveLobby, deleteHostedLobby,
  expireSoloLobby, clearStalePlayerRoom, getCurrentPlayerId, startLobbyGame
} from "./lobbies.js";
import { playerReady } from "./firebase.js";

const createButton = document.querySelector("#create-lobby");
const refreshButton = document.querySelector("#refresh-lobbies");
const joinPrivateButton = document.querySelector("#join-private");
const dialog = document.querySelector("#lobby-dialog");
const form = dialog.querySelector("form");
const note = document.querySelector("#dialog-note");
const lobbyList = document.querySelector("#lobby-list");
const playerNameInput = document.querySelector("#player-name");
const privateCheckbox = document.querySelector("#private-lobby");

const activeRoom = document.querySelector("#active-room");
const heroSection = document.querySelector("#hero-section");
const gameScreen = document.querySelector("#game-screen");
const gameCanvas = document.querySelector("#game-canvas");
const gamePlayerCount = document.querySelector("#game-player-count");
const exitGameButton = document.querySelector("#exit-game");
const publicPanel = document.querySelector("#public-lobbies-panel");
const roomStatus = document.querySelector("#room-status");
const roomDescription = document.querySelector("#room-description");
const roomHost = document.querySelector("#room-host");
const roomCount = document.querySelector("#room-count");
const roomCodeWrap = document.querySelector("#room-code-wrap");
const roomCode = document.querySelector("#room-code");
const leaveRoomButton = document.querySelector("#leave-room");
const deleteRoomButton = document.querySelector("#delete-room");
const startGameButton = document.querySelector("#start-game");

let unsubscribeLobbies = null;
let unsubscribeRoom = null;
let activeLobbyId = null;
let leavingRoom = false;
let deletingRoom = false;
let soloExpiryTimer = null;
let gameFrame = null;
let gameLastFrame = 0;
let activeGameLobbyId = null;
let gameEscaped = false;
const movementKeys = { up: false, down: false, left: false, right: false };
const gamePlayer = { x: 64, y: 64, radius: 10, speed: 185 };
const gameWalls = [
  [150, 0, 18, 170], [150, 225, 18, 150], [150, 430, 18, 82],
  [300, 90, 18, 180], [300, 325, 18, 187],
  [450, 0, 18, 120], [450, 175, 18, 190], [450, 445, 18, 67],
  [600, 85, 18, 180], [600, 325, 18, 187],
  [0, 170, 95, 16], [205, 170, 95, 16], [355, 170, 95, 16], [505, 170, 95, 16], [655, 170, 145, 16],
  [75, 340, 93, 16], [225, 340, 93, 16], [375, 340, 93, 16], [525, 340, 93, 16], [675, 340, 45, 16]
];


function drawGameScene() {
  const ctx = gameCanvas.getContext("2d");
  const width = gameCanvas.width;
  const height = gameCanvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#050706";
  ctx.fillRect(0, 0, width, height);

  // Sol quadrillé discret, dans le style noir et blanc du jeu.
  ctx.strokeStyle = "rgba(190,205,194,0.055)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }
  for (let y = 0; y <= height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }

  // Murs dessinés en traits pâles.
  for (const [x, y, w, h] of gameWalls) {
    ctx.fillStyle = "#171c19";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#7e8981";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    ctx.strokeStyle = "rgba(220,230,222,0.18)";
    ctx.beginPath(); ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + w - 4, y + 4); ctx.stroke();
  }

  // Sortie : l'ouverture dans le mur mène à cette porte.
  ctx.fillStyle = gameEscaped ? "#dcefe1" : "#18221b";
  ctx.fillRect(744, 452, 34, 48);
  ctx.strokeStyle = gameEscaped ? "#f2fff4" : "#c5d3c8";
  ctx.lineWidth = 2;
  ctx.strokeRect(744, 452, 34, 48);
  ctx.beginPath();
  ctx.moveTo(750, 458);
  ctx.lineTo(750, 494);
  ctx.stroke();
  ctx.fillStyle = "#dce9df";
  ctx.font = "10px monospace";
  ctx.fillText(gameEscaped ? "SORTIE !" : "SORTIE", 738, 443);
  if (gameEscaped) {
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f0f5f0";
    ctx.font = "bold 30px monospace";
    ctx.fillText("VOUS ÊTES SORTI", width / 2, height / 2 - 8);
    ctx.font = "13px monospace";
    ctx.fillStyle = "#b9c8bd";
    ctx.fillText("Vous avez trouvé la sortie.", width / 2, height / 2 + 22);
    ctx.textAlign = "left";
  }

  // Joueur local.
  const glow = ctx.createRadialGradient(gamePlayer.x, gamePlayer.y, 2, gamePlayer.x, gamePlayer.y, 35);
  glow.addColorStop(0, "rgba(235,245,237,0.24)");
  glow.addColorStop(1, "rgba(235,245,237,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(gamePlayer.x, gamePlayer.y, 35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f0f3ef";
  ctx.beginPath(); ctx.arc(gamePlayer.x, gamePlayer.y, gamePlayer.radius, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#87938a";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function collidesWithWall(x, y) {
  const r = gamePlayer.radius;
  if (x - r < 0 || y - r < 0 || x + r > gameCanvas.width || y + r > gameCanvas.height) return true;
  return gameWalls.some(([wx, wy, ww, wh]) => {
    const closestX = Math.max(wx, Math.min(x, wx + ww));
    const closestY = Math.max(wy, Math.min(y, wy + wh));
    const dx = x - closestX;
    const dy = y - closestY;
    return dx * dx + dy * dy < r * r;
  });
}

function gameLoop(timestamp) {
  if (gameScreen.hidden) { gameFrame = null; return; }
  const delta = Math.min((timestamp - (gameLastFrame || timestamp)) / 1000, 0.04);
  gameLastFrame = timestamp;
  let dx = Number(movementKeys.right) - Number(movementKeys.left);
  let dy = Number(movementKeys.down) - Number(movementKeys.up);
  const length = Math.hypot(dx, dy) || 1;
  dx = dx / length * gamePlayer.speed * delta;
  dy = dy / length * gamePlayer.speed * delta;
  if (!gameEscaped) {
    if (!collidesWithWall(gamePlayer.x + dx, gamePlayer.y)) gamePlayer.x += dx;
    if (!collidesWithWall(gamePlayer.x, gamePlayer.y + dy)) gamePlayer.y += dy;

    // Détection de l'entrée dans la zone de sortie.
    const doorCenterX = 761;
    const doorCenterY = 476;
    if (Math.hypot(gamePlayer.x - doorCenterX, gamePlayer.y - doorCenterY) < 27) {
      gameEscaped = true;
      for (const key of Object.keys(movementKeys)) movementKeys[key] = false;
      const hint = document.querySelector("#game-hint");
      if (hint) hint.textContent = "Vous avez trouvé la sortie ! Vous avez gagné.";
    }
  }
  drawGameScene();
  gameFrame = window.requestAnimationFrame(gameLoop);
}

function showGameScreen(lobby) {
  activeGameLobbyId = lobby.id;
  heroSection.hidden = true;
  activeRoom.hidden = true;
  publicPanel.hidden = true;
  gameScreen.hidden = false;
  gamePlayerCount.textContent = `Joueurs dans le salon : ${lobby.playerCount || lobby.playerUids?.length || 1}/8`;
  if (gameFrame === null) {
    gameEscaped = false;
    gamePlayer.x = 64;
    gamePlayer.y = 64;
    const hint = document.querySelector("#game-hint");
    if (hint) hint.textContent = "Déplacement : ZQSD ou flèches directionnelles. Trouvez la sortie.";
    gameLastFrame = 0;
    gameFrame = window.requestAnimationFrame(gameLoop);
  } else {
    drawGameScene();
  }
}

function stopGameScreen() {
  gameScreen.hidden = true;
  if (gameFrame !== null) window.cancelAnimationFrame(gameFrame);
  gameFrame = null;
  gameLastFrame = 0;
  activeGameLobbyId = null;
  gameEscaped = false;
  for (const key of Object.keys(movementKeys)) movementKeys[key] = false;
  heroSection.hidden = false;
}

function setMovementKey(key, pressed) {
  const normalized = key.toLowerCase();
  if (normalized === "arrowup" || normalized === "z" || normalized === "w") movementKeys.up = pressed;
  if (normalized === "arrowdown" || normalized === "s") movementKeys.down = pressed;
  if (normalized === "arrowleft" || normalized === "q" || normalized === "a") movementKeys.left = pressed;
  if (normalized === "arrowright" || normalized === "d") movementKeys.right = pressed;
}

window.addEventListener("keydown", (event) => {
  if (gameScreen.hidden) return;
  if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(event.key)) event.preventDefault();
  setMovementKey(event.key, true);
});
window.addEventListener("keyup", (event) => setMovementKey(event.key, false));
window.addEventListener("blur", () => {
  for (const key of Object.keys(movementKeys)) movementKeys[key] = false;
});
document.querySelectorAll(".touch-controls [data-dir]").forEach((button) => {
  const direction = button.dataset.dir;
  const press = (event) => { event.preventDefault(); movementKeys[direction] = true; };
  const release = () => { movementKeys[direction] = false; };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("pointerleave", release);
});

function showMessage(message, isError = false) {
  note.textContent = message;
  note.style.color = isError ? "#ff9c9c" : "#aeb9b2";
}

function clearSoloTimer() {
  if (soloExpiryTimer !== null) {
    window.clearTimeout(soloExpiryTimer);
    soloExpiryTimer = null;
  }
}

function scheduleSoloExpiry(lobby) {
  clearSoloTimer();
  if (!lobby.expiresAt || lobby.status !== "waiting" ||
      !Array.isArray(lobby.playerUids) || lobby.playerUids.length !== 1) return;

  const expectedExpiry = lobby.expiresAt.toMillis();
  const delay = Math.max(0, expectedExpiry - Date.now());
  soloExpiryTimer = window.setTimeout(async () => {
    try {
      await expireSoloLobby(lobby.id, expectedExpiry);
    } catch (error) {
      console.error("Échec de suppression automatique du salon :", error);
    }
  }, Math.min(delay + 250, 2147483000));
}

async function showRoom(lobbyId, privateCode = null) {
  activeLobbyId = lobbyId;
  if (unsubscribeRoom) unsubscribeRoom();
  clearSoloTimer();

  activeRoom.hidden = false;
  publicPanel.hidden = true;
  createButton.disabled = true;
  roomCodeWrap.hidden = !privateCode;
  roomCode.textContent = privateCode || "";
  deleteRoomButton.hidden = true;
  leaveRoomButton.hidden = false;
  leaveRoomButton.disabled = false;
  leaveRoomButton.textContent = "Quitter le lobby";

  const currentUid = await getCurrentPlayerId();

  unsubscribeRoom = subscribeToLobby(lobbyId, (lobby) => {
    if (!lobby) {
      clearSoloTimer();
      roomDescription.textContent = "Ce lobby a été supprimé ou a expiré. Vous pouvez retourner aux salons.";
      leaveRoomButton.hidden = false;
      leaveRoomButton.disabled = false;
      leaveRoomButton.textContent = "Retour aux salons";
      deleteRoomButton.hidden = true;
      return;
    }

    const isHost = lobby.hostUid === currentUid;
    if (lobby.status === "in_progress") {
      showGameScreen(lobby);
      return;
    }
    stopGameScreen();
    roomHost.textContent = lobby.hostName || "Joueur";
    roomCount.textContent = `${lobby.playerCount || 1}/8`;
    roomStatus.textContent = lobby.status === "waiting" ? "EN ATTENTE" :
      lobby.status === "in_progress" ? "EN PARTIE" : "FERMÉ";
    roomDescription.textContent = lobby.status === "waiting"
      ? (isHost
        ? "Vous pouvez démarrer dès que 3 joueurs sont présents. Vous n'avez pas besoin d'attendre 8 joueurs."
        : "En attente du démarrage par l'hôte…")
      : lobby.status === "in_progress"
        ? "La partie a été démarrée par l'hôte."
        : "Ce lobby a été fermé par son hôte.";

    deleteRoomButton.hidden = !isHost;
    startGameButton.hidden = !(isHost && lobby.status === "waiting");
    startGameButton.disabled = (lobby.playerCount || 1) < 3;
    startGameButton.textContent = (lobby.playerCount || 1) < 3
      ? `Démarrer la partie (3 joueurs minimum)`
      : "Démarrer la partie";
    leaveRoomButton.hidden = isHost;
    if (lobby.status === "closed") {
      leaveRoomButton.hidden = false;
      leaveRoomButton.disabled = true;
      leaveRoomButton.textContent = "Lobby fermé";
      deleteRoomButton.hidden = !isHost;
      clearSoloTimer();
      return;
    }

    if (isHost) scheduleSoloExpiry(lobby);
    else clearSoloTimer();
  }, (error) => {
    console.error("Lobby listener:", error);
    roomDescription.textContent = "Impossible de suivre ce lobby.";
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideRoom() {
  clearSoloTimer();
  if (unsubscribeRoom) unsubscribeRoom();
  unsubscribeRoom = null;
  activeLobbyId = null;
  activeRoom.hidden = true;
  publicPanel.hidden = false;
  createButton.disabled = false;
}

function renderLobbies(lobbies) {
  lobbyList.replaceChildren();
  if (!lobbies.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const symbol = document.createElement("span");
    symbol.className = "empty-symbol";
    symbol.textContent = "⌁";
    const message = document.createElement("p");
    message.textContent = "Aucun salon public disponible.";
    const detail = document.createElement("small");
    detail.textContent = "Créez une partie ou revenez un peu plus tard.";
    empty.append(symbol, message, detail);
    lobbyList.append(empty);
    return;
  }

  for (const lobby of lobbies) {
    const card = document.createElement("article");
    card.className = "lobby-card";
    const info = document.createElement("div");
    info.className = "lobby-info";
    const name = document.createElement("strong");
    name.textContent = lobby.hostName || "Joueur";
    const meta = document.createElement("small");
    meta.textContent = "Salon public · En attente";
    info.append(name, meta);

    const count = document.createElement("span");
    count.className = "lobby-count";
    count.textContent = `${lobby.playerCount || 1}/8`;

    const join = document.createElement("button");
    join.className = "button button-secondary";
    join.type = "button";
    join.textContent = "Rejoindre";
    join.disabled = (lobby.playerCount || 1) >= 8;
    join.addEventListener("click", async () => {
      join.disabled = true;
      try {
        await joinLobby(lobby.id);
        await showRoom(lobby.id);
      } catch (error) {
        window.alert(error.message || "Impossible de rejoindre ce salon.");
      } finally {
        join.disabled = false;
      }
    });
    card.append(info, count, join);
    lobbyList.append(card);
  }
}

function showEmptyError(message) {
  lobbyList.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const p = document.createElement("p");
  p.textContent = message;
  empty.append(p);
  lobbyList.append(empty);
}

async function startLobbyListener() {
  try {
    await playerReady;
    await clearStalePlayerRoom();
  } catch (error) {
    console.error("Firebase anonymous sign-in failed:", error);
    showEmptyError("Connexion Firebase impossible. Vérifiez que l'authentification anonyme est activée.");
    return;
  }
  if (unsubscribeLobbies) unsubscribeLobbies();
  refreshButton.disabled = true;
  unsubscribeLobbies = subscribeToPublicLobbies(renderLobbies, (error) => {
    console.error("Firestore lobbies:", error);
    showEmptyError("Impossible de charger les salons. Vérifiez les règles Firestore.");
  });
  window.setTimeout(() => { refreshButton.disabled = false; }, 700);
}

createButton.addEventListener("click", () => {
  form.reset();
  showMessage("Choisissez un pseudo et le type de salon.");
  dialog.showModal();
});

refreshButton.addEventListener("click", startLobbyListener);

joinPrivateButton.addEventListener("click", async () => {
  const code = window.prompt("Saisissez le code du salon privé :");
  if (!code) return;
  try {
    const id = code.trim().toUpperCase();
    await joinLobby(id);
    await showRoom(id);
  } catch (error) {
    window.alert(error.message || "Impossible de rejoindre ce salon privé.");
  }
});

leaveRoomButton.addEventListener("click", async () => {
  if (!activeLobbyId || leavingRoom) return;
  leavingRoom = true;
  leaveRoomButton.disabled = true;
  try {
    await leaveLobby(activeLobbyId);
    stopGameScreen();
    hideRoom();
  } catch (error) {
    window.alert(error.message || "Impossible de quitter le lobby.");
  } finally {
    leavingRoom = false;
    leaveRoomButton.disabled = false;
  }
});

startGameButton.addEventListener("click", async () => {
  if (!activeLobbyId || startGameButton.disabled) return;
  startGameButton.disabled = true;
  try {
    await startLobbyGame(activeLobbyId);
  } catch (error) {
    window.alert(error.message || "Impossible de démarrer la partie.");
  } finally {
    startGameButton.disabled = false;
  }
});

deleteRoomButton.addEventListener("click", async () => {
  if (!activeLobbyId || deletingRoom) return;
  const confirmed = window.confirm("Supprimer définitivement votre salon ? Tous les joueurs en seront déconnectés.");
  if (!confirmed) return;

  deletingRoom = true;
  deleteRoomButton.disabled = true;
  try {
    await deleteHostedLobby(activeLobbyId);
    hideRoom();
  } catch (error) {
    window.alert(error.message || "Impossible de supprimer ce salon.");
  } finally {
    deletingRoom = false;
    deleteRoomButton.disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  if (event.submitter?.value !== "create") return;
  event.preventDefault();

  const playerName = playerNameInput.value.trim();
  if (!playerName) {
    showMessage("Veuillez saisir un pseudo.", true);
    return;
  }

  const submit = document.querySelector("#confirm-create");
  submit.disabled = true;
  showMessage("Création du salon…");

  try {
    const result = await createLobby({
      playerName,
      isPrivate: privateCheckbox.checked
    });
    dialog.close();
    await showRoom(result.id, result.accessCode);
    startLobbyListener();
  } catch (error) {
    console.error(error);
    showMessage(error.message || "Échec de création. Vérifiez les règles Firestore.", true);
  } finally {
    submit.disabled = false;
  }
});

startLobbyListener();
console.info("Chuchotements dans le Noir — initialisation Firebase.");

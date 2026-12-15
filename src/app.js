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

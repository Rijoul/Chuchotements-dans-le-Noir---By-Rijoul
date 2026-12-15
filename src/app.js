import {
  createLobby, joinLobby, subscribeToPublicLobbies,
  subscribeToLobby, leaveLobby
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

let unsubscribeLobbies = null;
let unsubscribeRoom = null;
let activeLobbyId = null;
let leavingRoom = false;

function showMessage(message, isError = false) {
  note.textContent = message;
  note.style.color = isError ? "#ff9c9c" : "#aeb9b2";
}

function showRoom(lobbyId, privateCode = null) {
  activeLobbyId = lobbyId;
  if (unsubscribeRoom) unsubscribeRoom();

  activeRoom.hidden = false;
  publicPanel.hidden = true;
  createButton.disabled = true;
  roomCodeWrap.hidden = !privateCode;
  roomCode.textContent = privateCode || "";

  unsubscribeRoom = subscribeToLobby(lobbyId, (lobby) => {
    if (!lobby) {
      roomDescription.textContent = "Ce lobby n'existe plus.";
      return;
    }
    roomHost.textContent = lobby.hostName || "Joueur";
    roomCount.textContent = `${lobby.playerCount || 1}/8`;
    roomStatus.textContent = lobby.status === "waiting" ? "EN ATTENTE" :
      lobby.status === "in_progress" ? "EN PARTIE" : "FERMÉ";
    roomDescription.textContent = lobby.status === "waiting"
      ? "Votre lobby est ouvert. Invitez vos amis et attendez les autres joueurs."
      : lobby.status === "in_progress"
        ? "La partie est en cours."
        : "Ce lobby a été fermé par son hôte.";
    if (lobby.status === "closed") {
      leaveRoomButton.disabled = true;
      leaveRoomButton.textContent = "Lobby fermé";
    }
  }, (error) => {
    console.error("Lobby listener:", error);
    roomDescription.textContent = "Impossible de suivre ce lobby.";
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideRoom() {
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
        showRoom(lobby.id);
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
    showRoom(id);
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
    leaveRoomButton.textContent = "Quitter le lobby";
  } catch (error) {
    window.alert(error.message || "Impossible de quitter le lobby.");
  } finally {
    leavingRoom = false;
    leaveRoomButton.disabled = false;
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
    showRoom(result.id, result.accessCode);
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

import { createLobby, joinLobby, subscribeToPublicLobbies } from "./lobbies.js";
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

function showMessage(message, isError = false) {
  note.textContent = message;
  note.style.color = isError ? "#ff9c9c" : "#aeb9b2";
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
        showMessage("Vous avez rejoint le salon. La salle de jeu sera ajoutée à l'étape suivante.");
        dialog.showModal();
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

let unsubscribe = null;
async function startLobbyListener() {
  try {
    await playerReady;
  } catch (error) {
    console.error("Firebase anonymous sign-in failed:", error);
    showEmptyError("Connexion Firebase impossible. Vérifiez que l'authentification anonyme est activée.");
    return;
  }
  if (unsubscribe) unsubscribe();
  refreshButton.disabled = true;
  unsubscribe = subscribeToPublicLobbies(renderLobbies, (error) => {
    console.error("Firestore lobbies:", error);
    showEmptyError("Impossible de charger les salons. Vérifiez la configuration et les règles Firestore.");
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
    await joinLobby(code.trim().toUpperCase());
    window.alert("Vous avez rejoint le salon privé. La salle de jeu sera ajoutée à l'étape suivante.");
  } catch (error) {
    window.alert(error.message || "Impossible de rejoindre ce salon privé.");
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

    if (result.accessCode) {
      showMessage(`Salon privé créé ! Gardez ce code et partagez-le uniquement avec vos invités : ${result.accessCode}`);
    } else {
      showMessage("Salon public créé ! Il apparaît maintenant dans la liste.");
    }
    startLobbyListener();
  } catch (error) {
    console.error(error);
    showMessage("Échec de création : " + (error.message || "vérifiez les règles Firestore."), true);
  } finally {
    submit.disabled = false;
  }
});

startLobbyListener();
console.info("Chuchotements dans le Noir — initialisation Firebase.");

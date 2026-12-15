const createButton = document.querySelector("#create-lobby");
const refreshButton = document.querySelector("#refresh-lobbies");
const dialog = document.querySelector("#lobby-dialog");
const form = dialog.querySelector("form");
const note = document.querySelector("#dialog-note");
const lobbyList = document.querySelector("#lobby-list");

createButton.addEventListener("click", () => {
  note.textContent = "La création des salons sera activée après la configuration de Firestore.";
  dialog.showModal();
});

refreshButton.addEventListener("click", () => {
  lobbyList.innerHTML = "";
  const state = document.createElement("div");
  state.className = "empty-state";
  const symbol = document.createElement("span");
  symbol.className = "empty-symbol";
  symbol.textContent = "⌁";
  const message = document.createElement("p");
  message.textContent = "La liste des salons sera disponible après la configuration de Firestore.";
  const detail = document.createElement("small");
  detail.textContent = "Aucun serveur de jeu n'est encore connecté.";
  state.append(symbol, message, detail);
  lobbyList.append(state);
});

form.addEventListener("submit", (event) => {
  if (event.submitter?.value !== "create") return;
  event.preventDefault();
  note.textContent = "Interface prête. La création réelle nécessite la configuration Firestore et du service de signalisation.";
});

console.info("Chuchotements dans le Noir — interface initialisée.");

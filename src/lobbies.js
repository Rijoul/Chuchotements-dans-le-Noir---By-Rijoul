import {
  addDoc, collection, doc, getDoc, onSnapshot, query,
  runTransaction, serverTimestamp, where, orderBy, limit, setDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { db } from "./firebase.js";

const lobbiesRef = collection(db, "lobbies");

function getPlayerId() {
  let id = sessionStorage.getItem("cdn-player-id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("cdn-player-id", id);
  }
  return id;
}

function makePrivateCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function createLobby({ playerName, isPrivate }) {
  const hostId = getPlayerId();
  const code = isPrivate ? makePrivateCode() : null;
  const lobby = {
    hostId,
    hostName: playerName.trim().slice(0, 20),
    visibility: isPrivate ? "private" : "public",
    status: "waiting",
    playerCount: 1,
    maxPlayers: 8,
    players: [hostId],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const result = isPrivate
    ? (await setDoc(doc(db, "lobbies", code), lobby), { id: code })
    : await addDoc(lobbiesRef, lobby);

  return { id: result.id, accessCode: code };
}

export function subscribeToPublicLobbies(onChange, onError) {
  const publicQuery = query(
    lobbiesRef,
    where("visibility", "==", "public"),
    orderBy("createdAt", "desc"),
    limit(30)
  );

  return onSnapshot(publicQuery, (snapshot) => {
    const lobbies = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter((lobby) => lobby.status === "waiting");
    onChange(lobbies);
  }, onError);
}

export async function joinLobby(lobbyId) {
  const playerId = getPlayerId();
  const lobbyRef = doc(db, "lobbies", lobbyId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(lobbyRef);
    if (!snapshot.exists()) throw new Error("Ce salon n'existe pas ou le code est incorrect.");

    const lobby = snapshot.data();
    const players = Array.isArray(lobby.players) ? lobby.players : [];

    if (players.includes(playerId)) return;
    if (lobby.status !== "waiting") throw new Error("Cette partie a déjà commencé.");
    if (players.length >= 8) throw new Error("Ce salon est complet.");

    transaction.update(lobbyRef, {
      players: [...players, playerId],
      playerCount: players.length + 1,
      updatedAt: serverTimestamp()
    });
  });
}

export async function getLobby(lobbyId) {
  const snapshot = await getDoc(doc(db, "lobbies", lobbyId));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export function getCurrentPlayerId() {
  return getPlayerId();
}

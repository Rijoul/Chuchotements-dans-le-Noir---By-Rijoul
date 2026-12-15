import {
  addDoc, collection, doc, getDoc, onSnapshot, query,
  runTransaction, serverTimestamp, where, orderBy, limit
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

export async function createLobby({ playerName, isPrivate }) {
  const hostId = getPlayerId();
  const accessCode = isPrivate
    ? Math.random().toString(36).slice(2, 8).toUpperCase()
    : null;

  const lobby = {
    hostId,
    hostName: playerName.trim().slice(0, 20),
    visibility: isPrivate ? "private" : "public",
    accessCode,
    status: "waiting",
    playerCount: 1,
    maxPlayers: 8,
    players: [hostId],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const result = await addDoc(lobbiesRef, lobby);
  return { id: result.id, accessCode };
}

export function subscribeToPublicLobbies(onChange, onError) {
  const publicQuery = query(
    lobbiesRef,
    where("visibility", "==", "public"),
    where("status", "==", "waiting"),
    orderBy("createdAt", "desc"),
    limit(30)
  );

  return onSnapshot(publicQuery, (snapshot) => {
    onChange(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, onError);
}

export async function joinLobby(lobbyId) {
  const playerId = getPlayerId();
  const lobbyRef = doc(db, "lobbies", lobbyId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(lobbyRef);
    if (!snapshot.exists()) throw new Error("Ce salon n'existe plus.");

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

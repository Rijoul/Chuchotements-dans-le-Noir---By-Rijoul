import {
  addDoc, collection, doc, getDoc, onSnapshot, query,
  runTransaction, serverTimestamp, where, limit, setDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { db, playerReady } from "./firebase.js";

const lobbiesRef = collection(db, "lobbies");

function makePrivateCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function createLobby({ playerName, isPrivate }) {
  const user = await playerReady;
  const code = isPrivate ? makePrivateCode() : null;

  const lobby = {
    hostUid: user.uid,
    hostName: playerName.trim().slice(0, 20),
    visibility: isPrivate ? "private" : "public",
    status: "waiting",
    playerCount: 1,
    maxPlayers: 8,
    playerUids: [user.uid],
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
    limit(50)
  );

  return onSnapshot(publicQuery, (snapshot) => {
    const lobbies = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter((lobby) => lobby.status === "waiting")
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    onChange(lobbies);
  }, onError);
}

export async function joinLobby(lobbyId) {
  const user = await playerReady;
  const lobbyRef = doc(db, "lobbies", lobbyId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(lobbyRef);
    if (!snapshot.exists()) throw new Error("Ce salon n'existe pas ou le code est incorrect.");

    const lobby = snapshot.data();
    const playerUids = Array.isArray(lobby.playerUids) ? lobby.playerUids : [];

    if (playerUids.includes(user.uid)) return;
    if (lobby.status !== "waiting") throw new Error("Cette partie a déjà commencé.");
    if (playerUids.length >= 8) throw new Error("Ce salon est complet.");

    const nextPlayers = [...playerUids, user.uid];
    transaction.update(lobbyRef, {
      playerUids: nextPlayers,
      playerCount: nextPlayers.length,
      updatedAt: serverTimestamp()
    });
  });
}

export async function getLobby(lobbyId) {
  await playerReady;
  const snapshot = await getDoc(doc(db, "lobbies", lobbyId));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getCurrentPlayerId() {
  const user = await playerReady;
  return user.uid;
}

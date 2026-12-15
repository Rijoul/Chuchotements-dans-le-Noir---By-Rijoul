import {
  addDoc, collection, doc, getDoc, onSnapshot, query,
  runTransaction, serverTimestamp, where, limit, setDoc,
  updateDoc, deleteField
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
  const lobbyRef = isPrivate ? doc(db, "lobbies", code) : doc(lobbiesRef);
  const lockRef = doc(db, "playerRooms", user.uid);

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

  await runTransaction(db, async (transaction) => {
    const lockSnapshot = await transaction.get(lockRef);
    if (lockSnapshot.exists()) {
      throw new Error("Vous êtes déjà l'hôte d'un salon. Quittez-le avant d'en créer un autre.");
    }
    transaction.set(lobbyRef, lobby);
    transaction.set(lockRef, {
      lobbyId: lobbyRef.id,
      createdAt: serverTimestamp()
    });
  });

  return { id: lobbyRef.id, accessCode: code };
}

export function subscribeToPublicLobbies(onChange, onError) {
  const publicQuery = query(lobbiesRef, where("visibility", "==", "public"), limit(50));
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
  const lockRef = doc(db, "playerRooms", user.uid);

  await runTransaction(db, async (transaction) => {
    const [snapshot, lockSnapshot] = await Promise.all([
      transaction.get(lobbyRef),
      transaction.get(lockRef)
    ]);
    if (!snapshot.exists()) throw new Error("Ce salon n'existe pas ou le code est incorrect.");
    if (lockSnapshot.exists()) {
      if (lockSnapshot.data().lobbyId === lobbyId) return;
      throw new Error("Vous êtes déjà dans un autre lobby. Quittez-le avant d'en rejoindre un nouveau.");
    }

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
    transaction.set(lockRef, {
      lobbyId,
      createdAt: serverTimestamp()
    });
  });
}

export function subscribeToLobby(lobbyId, onChange, onError) {
  return onSnapshot(doc(db, "lobbies", lobbyId), (snapshot) => {
    onChange(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null);
  }, onError);
}

export async function leaveLobby(lobbyId) {
  const user = await playerReady;
  const lobbyRef = doc(db, "lobbies", lobbyId);
  const lockRef = doc(db, "playerRooms", user.uid);

  await runTransaction(db, async (transaction) => {
    const [lobbySnapshot, lockSnapshot] = await Promise.all([
      transaction.get(lobbyRef),
      transaction.get(lockRef)
    ]);
    if (!lobbySnapshot.exists()) {
      if (lockSnapshot.exists() && lockSnapshot.data().lobbyId === lobbyId) transaction.delete(lockRef);
      return;
    }

    const lobby = lobbySnapshot.data();
    if (!lockSnapshot.exists() || lockSnapshot.data().lobbyId !== lobbyId) return;

    if (lobby.hostUid === user.uid) {
      transaction.update(lobbyRef, {
        status: "closed",
        updatedAt: serverTimestamp()
      });
    } else {
      const remaining = (lobby.playerUids || []).filter((uid) => uid !== user.uid);
      transaction.update(lobbyRef, {
        playerUids: remaining,
        playerCount: remaining.length,
        updatedAt: serverTimestamp()
      });
    }
    transaction.delete(lockRef);
  });
}

export async function getCurrentPlayerId() {
  const user = await playerReady;
  return user.uid;
}

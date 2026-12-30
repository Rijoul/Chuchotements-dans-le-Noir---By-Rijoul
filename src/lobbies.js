import {
  addDoc, collection, doc, getDoc, onSnapshot, query,
  runTransaction, serverTimestamp, where, limit, setDoc,
  Timestamp, deleteField
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { db, playerReady } from "./firebase.js";

const lobbiesRef = collection(db, "lobbies");
const SOLO_TIMEOUT_MS = 10 * 60 * 1000;

export async function getCurrentPlayerId() {
  const user = await playerReady;
  return user.uid;
}

function makePrivateCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function soloExpiry() {
  return Timestamp.fromDate(new Date(Date.now() + SOLO_TIMEOUT_MS));
}

export async function createLobby({ playerName, isPrivate }) {
  const user = await playerReady;
  const code = isPrivate ? makePrivateCode() : null;
  const lobbyRef = isPrivate ? doc(db, "lobbies", code) : doc(lobbiesRef);
  const lockRef = doc(db, "playerRooms", user.uid);

  const expiresAt = soloExpiry();
  const lobby = {
    hostUid: user.uid,
    hostName: playerName.trim().slice(0, 20),
    playerNames: { [user.uid]: playerName.trim().slice(0,20) },
    visibility: isPrivate ? "private" : "public",
    status: "waiting",
    playerCount: 1,
    maxPlayers: 8,
    playerUids: [user.uid],
    expiresAt,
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
    const now = Date.now();
    const lobbies = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter((lobby) => lobby.status === "waiting"
        && (!lobby.expiresAt || lobby.expiresAt.toMillis() > now))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    onChange(lobbies);
  }, onError);
}

export async function joinLobby(lobbyId, playerName) {
  const user = await playerReady;
  const cleanName=String(playerName||"").trim().replace(/\s+/g," ").slice(0,20);
  if(cleanName.length<2)throw new Error("Veuillez saisir un pseudo valide.");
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
    if (lobby.expiresAt && lobby.expiresAt.toMillis() <= Date.now()) {
      throw new Error("Ce salon a expiré car son hôte était seul depuis 10 minutes.");
    }
    if (playerUids.length >= 8) throw new Error("Ce salon est complet.");

    const nextPlayers = [...playerUids, user.uid];
    transaction.update(lobbyRef, {
      playerUids: nextPlayers,
      playerNames: { ...(lobby.playerNames||{}), [user.uid]: cleanName },
      playerCount: nextPlayers.length,
      expiresAt: deleteField(),
      updatedAt: serverTimestamp()
    });
    transaction.set(lockRef, {
      lobbyId,
      createdAt: serverTimestamp()
    });
  });
}

export async function startLobbyGame(lobbyId) {
  const user = await playerReady;
  const lobbyRef = doc(db, "lobbies", lobbyId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(lobbyRef);
    if (!snapshot.exists()) throw new Error("Ce salon n'existe plus.");

    const lobby = snapshot.data();
    if (lobby.hostUid !== user.uid) {
      throw new Error("Seul l'hôte peut démarrer la partie.");
    }
    if (lobby.status !== "waiting") {
      throw new Error("Cette partie a déjà été démarrée ou fermée.");
    }

    const playerUids = Array.isArray(lobby.playerUids) ? lobby.playerUids : [];
    if (playerUids.length < 3) {
      throw new Error("Il faut au minimum 3 joueurs pour démarrer.");
    }
    if (playerUids.length > 8) {
      throw new Error("Le salon dépasse le nombre maximal de joueurs.");
    }

    const selectedCreatureUid = playerUids[Math.floor(Math.random() * playerUids.length)];
    const gameCode=String(Math.floor(Math.random()*10000)).padStart(4,"0");
    transaction.update(lobbyRef, {
      status: "in_progress",
      creatureUid: selectedCreatureUid,
      gameCode,
      updatedAt: serverTimestamp()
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
      const remainingNames = { ...(lobby.playerNames || {}) };
      delete remainingNames[user.uid];
      const changes = {
        playerUids: remaining,
        playerNames: remainingNames,
        playerCount: remaining.length,
        updatedAt: serverTimestamp()
      };
      if (remaining.length === 1 && lobby.status === "waiting") {
        const expiresAt = soloExpiry();
        changes.expiresAt = expiresAt;
      } else {
        changes.expiresAt = deleteField();
      }
      transaction.update(lobbyRef, changes);
    }
    transaction.delete(lockRef);
  });
}

export async function deleteHostedLobby(lobbyId) {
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
    if (lobbySnapshot.data().hostUid !== user.uid) {
      throw new Error("Seul l'hôte peut supprimer ce salon.");
    }
    if (lockSnapshot.exists() && lockSnapshot.data().lobbyId === lobbyId) {
      transaction.delete(lockRef);
    }
    transaction.delete(lobbyRef);
  });
}

export async function expireSoloLobby(lobbyId, expectedExpiryMillis) {
  const user = await playerReady;
  const lobbyRef = doc(db, "lobbies", lobbyId);
  const lockRef = doc(db, "playerRooms", user.uid);

  await runTransaction(db, async (transaction) => {
    const [lobbySnapshot, lockSnapshot] = await Promise.all([
      transaction.get(lobbyRef),
      transaction.get(lockRef)
    ]);
    if (!lobbySnapshot.exists()) return;
    const lobby = lobbySnapshot.data();
    if (lobby.hostUid !== user.uid || lobby.status !== "waiting") return;
    if ((lobby.playerUids || []).length !== 1 || lobby.playerUids[0] !== user.uid) return;
    if (!lobby.expiresAt || lobby.expiresAt.toMillis() !== expectedExpiryMillis) return;
    if (lobby.expiresAt.toMillis() > Date.now()) return;

    if (lockSnapshot.exists() && lockSnapshot.data().lobbyId === lobbyId) {
      transaction.delete(lockRef);
    }
    transaction.delete(lobbyRef);
  });
}

export async function clearStalePlayerRoom() {
  const user = await playerReady;
  const lockRef = doc(db, "playerRooms", user.uid);
  const lockSnapshot = await getDoc(lockRef);
  if (!lockSnapshot.exists()) return;

  const lobbyId = lockSnapshot.data().lobbyId;
  const lobbySnapshot = await getDoc(doc(db, "lobbies", lobbyId));
  if (!lobbySnapshot.exists() || lobbySnapshot.data().status === "closed") {
    await runTransaction(db, async (transaction) => {
      const latestLock = await transaction.get(lockRef);
      if (latestLock.exists() && latestLock.data().lobbyId === lobbyId) {
        transaction.delete(lockRef);
      }
    });
    return;
  }

  const lobby = lobbySnapshot.data();
  if (lobby.hostUid === user.uid &&
      lobby.status === "waiting" &&
      Array.isArray(lobby.playerUids) &&
      lobby.playerUids.length === 1 &&
      lobby.expiresAt &&
      lobby.expiresAt.toMillis() <= Date.now()) {
    await expireSoloLobby(lobbyId, lobby.expiresAt.toMillis());
  }
}


// Nettoie l'appartenance au salon avant de supprimer l'identité Firebase.
export async function prepareAccountReset() {
  const user = await playerReady;
  const lockRef = doc(db, "playerRooms", user.uid);
  const lockSnapshot = await getDoc(lockRef);
  if (!lockSnapshot.exists()) return;
  const lobbyId = lockSnapshot.data().lobbyId;
  const lobbySnapshot = await getDoc(doc(db, "lobbies", lobbyId));
  if (!lobbySnapshot.exists()) {
    await runTransaction(db, async (transaction) => {
      const latest = await transaction.get(lockRef);
      if (latest.exists() && latest.data().lobbyId === lobbyId) transaction.delete(lockRef);
    });
    return;
  }
  // Utilise la même sortie sécurisée pour l'hôte et les invités.
  // L'hôte ferme le salon (au lieu de le supprimer directement),
  // ce qui respecte les règles Firestore même si la partie a commencé.
  await leaveLobby(lobbyId);
}


// Crée une revanche privée liée à la partie précédente, ou rejoint celle
// déjà créée par un autre ancien participant. Le verrou joueur est déplacé
// dans la même transaction pour éviter les doubles appartenances.
export async function createOrJoinReplayLobby(previousLobbyId) {
  const user = await playerReady;
  const previousRef = doc(db, "lobbies", previousLobbyId);
  const lockRef = doc(db, "playerRooms", user.uid);

  return await runTransaction(db, async (transaction) => {
    const [previousSnapshot, lockSnapshot] = await Promise.all([
      transaction.get(previousRef),
      transaction.get(lockRef)
    ]);
    if (!previousSnapshot.exists()) throw new Error("La partie précédente est introuvable.");
    const previous = previousSnapshot.data();
    const roster = Array.isArray(previous.playerUids) ? previous.playerUids : [];
    if (!roster.includes(user.uid)) throw new Error("Seuls les joueurs de la partie précédente peuvent créer ou rejoindre cette revanche.");
    const playerName = String(previous.playerNames?.[user.uid] || previous.hostName || "Joueur").trim().slice(0, 20);
    const lock = lockSnapshot.exists() ? lockSnapshot.data() : null;
    if (lock && lock.lobbyId !== previousLobbyId && lock.lobbyId !== previous.replayLobbyId) {
      throw new Error("Vous êtes déjà dans un autre salon. Quittez-le avant de rejouer.");
    }

    if (previous.replayLobbyId) {
      const replayRef = doc(db, "lobbies", previous.replayLobbyId);
      const replaySnapshot = await transaction.get(replayRef);
      if (!replaySnapshot.exists()) throw new Error("Le salon de revanche n'existe plus. Demandez à l'hôte de relancer une revanche.");
      const replay = replaySnapshot.data();
      if (replay.status !== "waiting") throw new Error("La revanche a déjà commencé. Demandez à l'hôte de créer une nouvelle partie.");
      const ids = Array.isArray(replay.playerUids) ? replay.playerUids : [];
      if (ids.length >= 8 && !ids.includes(user.uid)) throw new Error("Le salon de revanche est complet.");
      if (!ids.includes(user.uid)) {
        const nextIds = [...ids, user.uid];
        transaction.update(replayRef, {
          playerUids: nextIds,
          playerNames: { ...(replay.playerNames || {}), [user.uid]: playerName },
          playerCount: nextIds.length,
          expiresAt: deleteField(),
          updatedAt: serverTimestamp()
        });
      }
      if (!lockSnapshot.exists()) {
        transaction.set(lockRef, { lobbyId: replayRef.id, createdAt: serverTimestamp() });
      } else if (lock.lobbyId !== replayRef.id) {
        transaction.update(lockRef, { lobbyId: replayRef.id, createdAt: serverTimestamp() });
      }
      return { id: replayRef.id, accessCode: replayRef.id, reused: true };
    }

    const code = makePrivateCode();
    const replayRef = doc(db, "lobbies", code);
    const replayLobby = {
      hostUid: user.uid,
      hostName: playerName,
      playerNames: { [user.uid]: playerName },
      visibility: "private",
      status: "waiting",
      playerCount: 1,
      maxPlayers: 8,
      playerUids: [user.uid],
      replayFrom: previousLobbyId,
      replayRoster: roster,
      expiresAt: soloExpiry(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    transaction.set(replayRef, replayLobby);
    transaction.update(previousRef, { replayLobbyId: code, updatedAt: serverTimestamp() });
    if (!lockSnapshot.exists()) {
      transaction.set(lockRef, { lobbyId: code, createdAt: serverTimestamp() });
    } else {
      transaction.update(lockRef, { lobbyId: code, createdAt: serverTimestamp() });
    }
    return { id: code, accessCode: code, reused: false };
  });
}

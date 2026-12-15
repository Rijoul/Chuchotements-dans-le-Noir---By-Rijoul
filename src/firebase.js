import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  deleteUser
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyByVHFVzlgJqNOKin5MGuvxh0r_WjAQbWE",
  authDomain: "chuchotements-dans-le-noir.firebaseapp.com",
  projectId: "chuchotements-dans-le-noir",
  storageBucket: "chuchotements-dans-le-noir.firebasestorage.app",
  messagingSenderId: "538111272875",
  appId: "1:538111272875:web:c4b23a3f9b6a9f145cd4ee",
  measurementId: "G-FBW0W30YSL"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export const playerReady = new Promise((resolve, reject) => {
  const unsubscribe = onAuthStateChanged(auth, async (user) => {
    unsubscribe();
    if (user) {
      resolve(user);
      return;
    }

    try {
      const credential = await signInAnonymously(auth);
      resolve(credential.user);
    } catch (error) {
      reject(error);
    }
  }, reject);
});


// Supprime l'identité anonyme actuelle puis crée une nouvelle identité Firebase.
export async function recreateAnonymousAccount() {
  const currentUser = auth.currentUser;
  if (currentUser) await deleteUser(currentUser);
  const credential = await signInAnonymously(auth);
  return credential.user;
}

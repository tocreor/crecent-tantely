
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";

import {
  initializeFirestore,
  persistentLocalCache
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

import { getStorage } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDOtD_gYJsw2qUhaCRQBgSkX0zz9xBvYMo",
  authDomain: "crecent-tantely.firebaseapp.com",
  projectId: "crecent-tantely",
  storageBucket: "crecent-tantely.firebasestorage.app",
  messagingSenderId: "915358713126",
  appId: "1:915358713126:web:f245db2fbe18b883b02de7",
  measurementId: "G-DKN3Y34QH8"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

// Activation du mode hors ligne
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache()
});

export const storage = getStorage(app);

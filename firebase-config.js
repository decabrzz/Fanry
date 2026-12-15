import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDRctolanDda6AeUsO0ry8li8EeSB7AqRI",
  authDomain: "fanry-3a128.firebaseapp.com",
  projectId: "fanry-3a128",
  storageBucket: "fanry-3a128.firebasestorage.app",
  messagingSenderId: "125900374318",
  appId: "1:125900374318:web:c99caf9638c9bd075c3abf",
  measurementId: "G-QT5L4Q3KT9"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
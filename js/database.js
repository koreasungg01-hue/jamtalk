
import { initializeApp } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import { getAuth } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import { getFirestore } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBeB7t0ERtrFsfUPn05fY_aZQZ-9lqx5V4",
  authDomain: "jamtalk-f5331.firebaseapp.com",
  projectId: "jamtalk-f5331",
  storageBucket: "jamtalk-f5331.firebasestorage.app",
  messagingSenderId: "16470694945",
  appId: "1:16470694945:web:4eeb68bff1d5bcf04e1760",
  measurementId: "G-G8EFQBYZRK"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export default app;

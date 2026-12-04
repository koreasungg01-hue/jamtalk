import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getDatabase
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBeB7t0ERtrFsfUPn05fY_aZQZ-9lqx5V4",
  authDomain: "jamtalk-f5331.firebaseapp.com",
  databaseURL: "https://jamtalk-f5331-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "jamtalk-f5331",
  storageBucket: "jamtalk-f5331.firebasestorage.app",
  messagingSenderId: "16470694945",
  appId: "1:16470694945:web:4eeb68bff1d5bcf04e1760"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app);
export default app;

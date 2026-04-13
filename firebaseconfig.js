// firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCTvVZzNATGjMdOqsJ3MROn4ja7x4MJg5Y",
    authDomain: "sistem-abensi-sekolah.firebaseapp.com",
    projectId: "sistem-abensi-sekolah",
    storageBucket: "sistem-abensi-sekolah.firebasestorage.app",
    messagingSenderId: "985516757332",
    appId: "1:985516757332:web:84bccf2ebca9b21a09b8c1",
    measurementId: "G-JRNGS9GZMG"
  };

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
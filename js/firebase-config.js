// Configurazione del progetto Firebase "panettoni"
const firebaseConfig = {
  apiKey: "AIzaSyAvw6QTosLDHl7ZjQ2_7G1uWSsfpLJzuBM",
  authDomain: "panettoni-ed09c.firebaseapp.com",
  projectId: "panettoni-ed09c",
  storageBucket: "panettoni-ed09c.firebasestorage.app",
  messagingSenderId: "242028778920",
  appId: "1:242028778920:web:f52ff7ec704f97b134399d"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

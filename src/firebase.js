import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// TODO: Replace the following with your app's Firebase project configuration
// You can find this in the Firebase Console -> Project Settings -> General -> Your apps
const firebaseConfig = {
  apiKey: "AIzaSyDy3sTRAiiAp-ucst8r7B_eKxQEWTkKTtE",
  authDomain: "he-and-she-356f5.firebaseapp.com",
  databaseURL: "https://he-and-she-356f5-default-rtdb.firebaseio.com",
  projectId: "he-and-she-356f5",
  storageBucket: "he-and-she-356f5.firebasestorage.app",
  messagingSenderId: "473533416830",
  appId: "1:473533416830:web:3bc90767ed1e0f41dc9f2f"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export default app;

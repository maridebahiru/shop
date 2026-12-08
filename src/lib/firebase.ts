
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAGX6r69d9qmS7u3AK7OT2YF1j8L8y_y20",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "yenekal-dd655.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "yenekal-dd655",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "yenekal-dd655.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "147992804047",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:147992804047:web:068f439444d596be38d5ba",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-K51CY4YC5V"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Safely initialize analytics only when supported in the current browser context
let analytics: ReturnType<typeof getAnalytics> | null = null;
if (typeof window !== "undefined") {
  isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {});
}

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export default app;

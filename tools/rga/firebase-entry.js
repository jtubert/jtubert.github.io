// Bundled into rga/vendor/firebase.js by tools/rga/build.sh, so the page
// depends on no CDN at the party and the exact SDK is the one the rules were
// tested against.
export { initializeApp } from 'firebase/app';
export { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'firebase/auth';
export {
  getFirestore, connectFirestoreEmulator,
  doc, getDoc, setDoc, collection, query, where, orderBy, limit,
  onSnapshot, writeBatch, serverTimestamp, updateDoc, runTransaction,
  getCountFromServer, getAggregateFromServer, sum,
} from 'firebase/firestore';

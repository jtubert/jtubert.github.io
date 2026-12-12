// Firebase web config for the game. Paste the object from
// Firebase console > Project settings > General > Your apps > Web app > Config.
// These values are public by design (they identify the project, they do not
// grant access); tools/rga/firestore.rules is what protects the data.
export const firebaseConfig = null;
// export const firebaseConfig = {
//   apiKey: "...",
//   authDomain: "your-project.firebaseapp.com",
//   projectId: "your-project",
//   appId: "...",
// };

export const event = {
  name: 'R/GA Alumni',
  // R/GA was founded in 1977; the year pickers run from then to `thisYear`.
  firstYear: 1977,
  thisYear: 2026,
};

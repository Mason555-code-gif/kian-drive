# Turning on online accounts

Until this is done, accounts work, but each one stays on the device it was made on. After it, players can log in from any device and their garage follows them. It takes about five minutes, uses Firebase's free plan, and no payment card is needed.

## 1. Create the project

1. Open https://console.firebase.google.com and sign in with a Google account.
2. Choose **Create a project**, give it a name such as `kian-drive`, and finish the steps. Google Analytics is not needed.

## 2. Turn on passwords

1. In the menu on the left, open **Authentication** (it may be under **Build**) and choose **Get started**.
2. On **Sign-in method**, choose **Email/Password**, switch on the first option only, and save.

Players never type an email address. The game gives each account a random made-up one, because Firebase needs it.

## 3. Create the database

1. In the menu on the left, open **Firestore Database** and choose **Create database**.
2. Keep the database ID `(default)`, pick a location near your players, and choose **production mode**.
3. Open the **Rules** tab, delete what is there, paste everything from [`firestore.rules`](../firestore.rules), and choose **Publish**.

The rules are what protect the saves: each player can read and change only their own. Do not skip this step, and do not use test mode.

## 4. Connect the game

1. Choose the gear at the top left, then **Project settings**.
2. Under **Your apps**, choose the web icon `</>`, enter any nickname, and register the app. Firebase Hosting is not needed.
3. The page shows a block of settings. Copy `apiKey` and `projectId`.
4. Put them in [`src/game/firebase-config.js`](../src/game/firebase-config.js):

   ```js
   export const FIREBASE = { apiKey: 'AIza...', projectId: 'kian-drive-1234' };
   ```

These two values are meant to be public, so they are safe in this repository. Never add a service account key or a private key file.

## Good to know

- **Forgotten passwords cannot be reset**, because accounts have no real email address. In Firebase, **Authentication > Users** lets you delete an account.
- Someone who already made an account on their device keeps that garage. When they make an online account it moves in.
- The game works without a connection. Changes are kept on the device and sent when it is back.
- What is stored: username, cars with their mods, race times, distance and records. Firebase keeps the password in scrambled form; the game never stores it.

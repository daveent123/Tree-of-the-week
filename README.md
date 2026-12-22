# Tree of the Week

A small hobby web app. Each week features one tree. You go out, find one, photograph it and share the photo with your group.

Live site: https://daveent123.github.io/Tree-of-the-week/

GitHub hosts the pages. The groups and photos are on Netlify, so **don't delete the Netlify project**. Its old address, https://treeoftheweek.netlify.app, sends people to the live site, and old invite links still work.

## How it works

- Every group gets the same tree each week. Weeks start on Monday, and the first was 21 December 2026.
- Upcoming trees stay hidden. Previous weeks can be opened from the bottom of the tree page.
- Anyone can start a group and send round its invite link. Nobody needs an account. **Anyone with the link can see, add and remove photos**, so treat it like a password. If everyone loses the link, there is no way back into the group.
- A find counts once at least one other person in the group confirms it. A single "wrong" means it doesn't count. Votes can be taken back.
- The first finder is whoever added the earliest photo that counts. If an earlier photo is confirmed later, the mark moves to it.
- "3 of 5 of you" counts people with a find that counts, out of everyone who has opened the group in the last four weeks. It really counts phones and browsers: someone who uses two counts twice, unless they saved both with Google. Leaving a group takes you out of the count. Each browser leaves only a scrambled id and a date.
- Saving with Google is optional, and hidden until it is switched on (see below). It makes someone's groups and finds follow them to another phone.
- A share card is made on the phone from your own photo. It never carries the invite link, the group's name or anyone's name.

## What's in here

| File or folder | What it does |
| --- | --- |
| `docs/index.html` | The whole app that people see: layout, styling, tree text and page code |
| `docs/*.jpg` | Tree photos. Each tree has a main photo, a `-close` and a `-small` version |
| `netlify/functions/groups.mjs` | Starts, renames and leaves groups |
| `netlify/functions/photos.mjs` | Stores, lists and removes photos, handles confirmations, and works out group progress and the first finder |
| `netlify/functions/account.mjs` | Saves someone's groups and finds with Google, brings them back, or forgets them |
| `netlify/lib/google.mjs` | Checks that a Google sign-in is genuine |
| `netlify/lib/groups.mjs` | Shared code that checks which group someone belongs to and counts its members |
| `netlify/moved/index.html` | The page at the old Netlify address, which sends people to the live site |
| `netlify.toml` | Netlify settings |
| `package.json`, `package-lock.json` | The two libraries the app uses: `@netlify/blobs` for Netlify's storage and `jose` for checking Google sign-ins |

The photos people upload are stored on Netlify, not in this repository.

## Changing the trees

The trees are in the list called `T` in `docs/index.html`, in weekly order. There are ten so far, which lasts until 28 February 2027. After the last one the list starts again from holly, so add more trees before then. Always add to the end: changing the order would move trees that have already had their week.

Each tree needs three photos in `docs`, named after its `id`: `alder.jpg`, `alder-close.jpg` and `alder-small.jpg`. If its name has a capital in the middle of a sentence, such as London plane, give it a `low` as well.

## Looking at it on your own computer

With Python installed, run this from the main folder, then open http://localhost:8000:

    python3 -m http.server 8000 --directory docs

This shows the tree pages only. Groups and photo uploads need Netlify.

## GitHub Pages

GitHub publishes the `docs` folder of the `main` branch. In the repository, go to Settings, then Pages. Under "Build and deployment", set Source to "Deploy from a branch", then choose `main` and `/docs`. After that, every change merged into `main` updates the GitHub address by itself, at no cost in Netlify credits.

The pages find the gallery through the `API` line in `docs/index.html`. If the gallery ever moves off treeoftheweek.netlify.app, change it there.

Each browser remembers its groups separately for each address. Someone moving to a new address needs to open their invite link there once, and is treated as a new person there: their earlier photos no longer show as their own. Anyone who saved with Google can press "Get my finds back" instead.

## Netlify

To send visitors from the old address somewhere else, change the address in `netlify/moved/index.html`. To bring the full pages back there, set `publish` in `netlify.toml` to `docs`. Either one needs a Netlify update.

The settings are kept as environment variables on Netlify. Never put their values in this repository.

| Variable | What it does |
| --- | --- |
| `GROUP_CODE` | The secret for the very first group. Keep it, or that group's invite link stops working |
| `NEW_GROUPS` | Set to `off`, then redeploy, to stop anyone starting new groups. Existing groups carry on |
| `GOOGLE_CLIENT_ID` | Optional, and not a secret. Switches on saving with Google. Leave it out and the button doesn't appear |

Changing code here **does not** update the Netlify site or the gallery functions. This repository isn't connected to Netlify on purpose: each live update uses 15 of the free plan's 300 monthly credits, and the site goes offline if they run out. Make several changes, then update once.

## Saving with Google

The page asks Google who someone is, and the gallery checks Google's answer itself, so this doesn't depend on Netlify's own sign-in. Google's code only loads when someone opens the "Save my finds with Google" panel.

- **What is kept:** two small encrypted records in the `accounts` store, one for the person's browser id and one for their groups. They are filed under scrambled ids. No name, email or Google number is kept.
- **Second phone:** finds and confirmations made there before signing in are moved over to the person. If that means they had confirmed their own photo, that confirmation goes.
- **Stop saving** deletes both records. Photos and groups stay.
- **To switch it on:** in the Google Cloud console, create an OAuth client of type "Web application". Under "Authorised JavaScript origins", add the address of the pages without a path, such as `https://daveent123.github.io`. Set the client ID as `GOOGLE_CLIENT_ID` on Netlify and redeploy. A new address for the pages needs adding there too. The client secret isn't used.

## Pictures

No AI art, including artwork drawn in code. Use real photos with a licence that allows reuse.

The current photos are from iNaturalist, under CC BY 4.0 or CC0. The photographers are credited in the app, and those credits need to stay.

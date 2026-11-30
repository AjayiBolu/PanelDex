# Panel Dex — Setup Guide

## 1. Install the tools (WSL / Ubuntu)

```bash
sudo apt update
sudo apt install -y git
```

Install the GitHub CLI (`gh`), which lets Claude create and check repos for you:

```bash
type -p curl >/dev/null || sudo apt install -y curl
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
sudo chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null
sudo apt update && sudo apt install -y gh
```

Tell git who you are (use the same name/email as your GitHub account):

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

## 2. Log in to GitHub

1. Create a free account at https://github.com if you don't have one.
2. In the terminal:

```bash
gh auth login
```

Choose: GitHub.com → HTTPS → Yes (authenticate Git) → Login with a web browser. Copy the one-time code and paste it in the browser.

Check it worked:

```bash
gh auth status
```

## 3. Create the repo and push the project

From the project folder:

```bash
cd /mnt/c/Users/bolua/Downloads/letterboxd/PanelDex
git init -b main
git add .
git commit -m "Initial project setup"
gh repo create panel-dex --public --source=. --remote=origin --push
```

Use `--private` instead of `--public` if your class doesn't need the repo to be public. Your teacher may need access, so check the assignment.

After this, your code is at `https://github.com/<your-username>/panel-dex`.

## 4. Run the website on your computer

Panel Dex runs on **Node.js** with a **MySQL** database. Node.js and MySQL Server 8.0 are already installed on this PC.

1. **Make the database** (once). Open MySQL Workbench or the "MySQL 8.0 Command Line Client", sign in as `root`, and run:

   ```sql
   CREATE DATABASE paneldex;
   ```

2. **Fill in `.env`** in the PanelDex folder (it is private and never uploaded). Replace `YOUR_MYSQL_PASSWORD` with your MySQL root password:

   ```
   DATABASE_URL=mysql://root:YOUR_MYSQL_PASSWORD@127.0.0.1:3306/paneldex
   ```

   If the password has symbols like `@`, `:` or `/`, write them as `%40`, `%3A`, `%2F`.

3. **Start it** from VS Code's terminal in the PanelDex folder:

   ```
   npm install
   npm start
   ```

   `npm install` is only needed the first time. Then open http://localhost:8000 and keep the terminal open. Press Ctrl+C to stop.
   The tables are created automatically the first time.

Don't use VS Code's **Live Server** (port 5500). It only sends files, so signing in and saving posts won't work.

## 5. Start Claude Code in the project

```bash
cd /mnt/c/Users/bolua/Downloads/letterboxd/PanelDex
claude
```

Claude reads `CLAUDE.md` automatically at the start of every session, so you don't need to re-explain the project. Check it's loaded by asking: *"What are the grading rubric requirements?"*

Tips:
- Press **Shift+Tab** to switch to plan mode when you want Claude to plan before editing.
- Use `/clear` between unrelated tasks and `/compact` when a session gets long.
- Run `/init` only if you want Claude to regenerate `CLAUDE.md`. Ours is already written, so skip it.

## 6. Skills and tools worth knowing

| What | Why you need it |
|---|---|
| **Git** | Saves your history and lets you undo mistakes. |
| **GitHub CLI (`gh`)** | Creates the repo, opens pull requests, and lets Claude check them. |
| **Plan mode** (Shift+Tab) | Lets you review Claude's plan before any file changes. |
| **`npm start`** | Runs the site with its MySQL database so you can test login and CRUD. |
| **Browser DevTools** (F12) | Shows console errors and lets you inspect cookies and localStorage. |

Skills and plugins: check what is installed in your Claude app before you start. If a front-end or code-review skill is available, it can help with the CSS and the final review. Ask Claude to use it by name. Don't install anything you don't need.

## 7. Testing the rubric by hand

1. Open a private/incognito window, then go to `http://localhost:8000/feed.html`. You should be sent to `login.html`. Repeat for `new.html`, `post.html`, and `edit.html`.
2. Register and log in. Create a post, open it, edit it, and delete it.
3. Refresh the page after each step. Data should still be there.
4. Click **Logout** on every page. You should land on `login.html`, and the protected pages should be blocked again.

## 8. Everyday Git loop

```bash
git status
git add .
git commit -m "Describe the change"
git push
```

## 9. Turn on Google sign-in (optional)

1. Go to https://console.cloud.google.com and create a project (any name).
2. Open **APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name and your email, and under **Test users** add the Google accounts that will sign in. While the app is in "Testing", only test users can sign in.
3. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**. Choose **Web application**.
4. Under **Authorized redirect URIs**, add one line per address the site runs at:
   - `http://localhost:8000/auth/google/callback` (your computer)
   - `https://YOUR-PROJECT.vercel.app/auth/google/callback` (online, once you know the address)
5. Put the **Client ID** and **Client secret** in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and in Vercel's Environment Variables for the online site. Restart `npm start`.

Never share the secret or commit `.env`.

## 10. Put the site online (Vercel + MySQL)

Vercel runs the site for free; it needs a MySQL database that is online too (not the one on your PC).

1. **Make an online MySQL database.** Options:
   - **TiDB Cloud Starter** (free, MySQL-compatible): https://tidbcloud.com → create a Starter cluster → **Connect** → copy the connection details. Create a database named `paneldex` in its SQL editor (`CREATE DATABASE paneldex;`).
   - A paid MySQL host (Aiven, Railway, ...) also works. Aiven's free MySQL plan ends on 21 December 2026.
   Build the address as `mysql://USER:PASSWORD@HOST:PORT/paneldex` (TiDB's port is `4000`).
2. **Create the Vercel project:** https://vercel.com/new → import the `AjayiBolu/PanelDex` GitHub repo. Leave the framework as **Other** and the build settings empty (`vercel.json` sets them).
3. **Add Environment Variables** in that project (Settings → Environment Variables): `DATABASE_URL`, and for Google sign-in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. **Deploy.** Every push to `main` on GitHub then updates the site automatically.
5. Add `https://YOUR-PROJECT.vercel.app/auth/google/callback` to Google's redirect URIs (section 9).

Test it the same way as in section 7, on the `.vercel.app` address.

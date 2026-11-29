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

## 4. Run the website

```bash
cd /mnt/c/Users/bolua/Downloads/letterboxd/PanelDex
python3 server.py
```

Open http://localhost:8000 and keep the terminal open. Press Ctrl+C to stop.

From VS Code's normal (PowerShell) terminal, this does the same thing:

```
wsl python3 /mnt/c/Users/bolua/Downloads/letterboxd/PanelDex/server.py
```

Don't use VS Code's **Live Server** (port 5500) or `python3 -m http.server`. They only send files,
so creating an account or saving a post won't work.
Accounts and posts are saved in `data/panel-dex.db` (SQLite), so they are still there after a restart.
To start over with no accounts or posts, stop the server and delete the `data` folder.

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
| **`python3 server.py`** | Runs the site and its SQL database so you can test login and CRUD. |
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

The Google button on the sign-in page needs a Google OAuth client. Each person does this once.

1. Go to https://console.cloud.google.com and create a project (any name).
2. Open **APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name and your email, and under **Test users** add the Google account you'll sign in with. While the app is in "Testing", only test users can sign in.
3. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**. Choose **Web application**.
4. Under **Authorized redirect URIs**, add exactly:
   `http://localhost:8000/auth/google/callback`
5. Copy the **Client ID** and **Client secret**. Create the file `data/google-oauth.json` in the PanelDex folder:

```json
{
  "client_id": "PASTE_CLIENT_ID_HERE.apps.googleusercontent.com",
  "client_secret": "PASTE_CLIENT_SECRET_HERE"
}
```

6. Restart `server.py`. The Google button now works. Never share this file or commit it. The `data/` folder is git-ignored.

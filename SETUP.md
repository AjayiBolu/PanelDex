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
cd /home/bolua/dev/panel-dex
git init -b main
git add .
git commit -m "Initial project setup"
gh repo create panel-dex --public --source=. --remote=origin --push
```

Use `--private` instead of `--public` if your class doesn't need the repo to be public. Your teacher may need access, so check the assignment.

After this, your code is at `https://github.com/<your-username>/panel-dex`.

## 4. Start Claude Code in the project

```bash
cd /home/bolua/dev/panel-dex
claude
```

Claude reads `CLAUDE.md` automatically at the start of every session, so you don't need to re-explain the project. Check it's loaded by asking: *"What are the grading rubric requirements?"*

Tips:
- Press **Shift+Tab** to switch to plan mode when you want Claude to plan before editing.
- Use `/clear` between unrelated tasks and `/compact` when a session gets long.
- Run `/init` only if you want Claude to regenerate `CLAUDE.md`. Ours is already written, so skip it.

## 5. Skills and tools worth knowing

| What | Why you need it |
|---|---|
| **Git** | Saves your history and lets you undo mistakes. |
| **GitHub CLI (`gh`)** | Creates the repo, opens pull requests, and lets Claude check them. |
| **Plan mode** (Shift+Tab) | Lets you review Claude's plan before any file changes. |
| **Live Server / `python3 -m http.server`** | Runs the site locally so you can test login and CRUD. |
| **Browser DevTools** (F12) | Shows console errors and lets you clear localStorage to test the logged-out state. |

Skills and plugins: check what is installed in your Claude app before you start. If a front-end or code-review skill is available, it can help with the CSS and the final review. Ask Claude to use it by name. Don't install anything you don't need.

## 6. Testing the rubric by hand

1. Open a private/incognito window, then go to `http://localhost:8000/feed.html`. You should be sent to `login.html`. Repeat for `new.html`, `post.html`, and `edit.html`.
2. Register and log in. Create a post, open it, edit it, and delete it.
3. Refresh the page after each step. Data should still be there.
4. Click **Logout** on every page. You should land on `login.html`, and the protected pages should be blocked again.

## 7. Everyday Git loop

```bash
git status
git add .
git commit -m "Describe the change"
git push
```

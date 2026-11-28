// Login page: one form to sign in, one to create an account.
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");

// login.html shows the sign-in form; login.html#register shows the other one.
function showRightForm() {
  const registering = location.hash === "#register";
  loginForm.hidden = registering;
  registerForm.hidden = !registering;
}

function connectForm(form, action) {
  const message = form.querySelector(".form-error");
  const button = form.querySelector("button");

  form.addEventListener("submit", event => {
    event.preventDefault();
    message.textContent = "";
    button.disabled = true;

    const data = new FormData(form);
    action(data.get("username"), data.get("password"), data.get("remember") === "on")
      .then(() => location.replace(getNextPage()))
      .catch(error => {
        message.textContent = error.message;
        button.disabled = false;
      });
  });
}

if (getCurrentUser()) {
  location.replace(getNextPage());
} else {
  connectForm(loginForm, login);
  connectForm(registerForm, register);
  window.addEventListener("hashchange", showRightForm);
  showRightForm();

  // Warn straight away if the site isn't running on server.py, instead of after typing.
  serverIsRunning().then(running => {
    if (running) return;
    for (const form of [loginForm, registerForm]) {
      form.querySelector(".form-error").textContent = SERVER_HELP;
    }
  });
}

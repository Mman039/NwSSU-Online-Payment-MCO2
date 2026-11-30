// ================================================================
// FILE: login.js
// Purpose: This file collects login details, sends them to the server, and opens the correct role page.
// The comments below explain the main functions and browser actions.
// ================================================================

// Submits the login form to the server, shows a useful error when sign-in
// fails, and sends a signed-in user to the page for their role.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", function() {
    const loginForm = document.getElementById("loginForm");
    const message = document.getElementById("loginMessage");

    if (!loginForm) return;

    const passwordInput = document.getElementById("password");
    const togglePassword = document.getElementById("togglePassword");
    if (passwordInput && togglePassword) {
        togglePassword.addEventListener("click", function() {
            const showPassword = passwordInput.type === "password";
            passwordInput.type = showPassword ? "text" : "password";
            togglePassword.setAttribute("aria-pressed", String(showPassword));
            togglePassword.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
        });
    }

    loginForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const identifier = document.getElementById("username").value.trim().toLowerCase();
        const password = document.getElementById("password").value;
        const submitButton = loginForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        message.textContent = "";

        try {
            const response = await Api.request("/api/auth/login", {
                method: "POST",
                body: { username: identifier, password: password }
            });

            const destinations = {
                student: "student.html/student-homepage.html",
                cashier: "admin.html/admin-homepage.html",
                asbao: "admin2.html/admin2.html",
                admin: "admin.html/admin-homepage.html",
                admin2: "admin2.html/admin2.html"
            };
            const destination = destinations[response.user.role];
            if (!destination) throw new Error("This account has no assigned destination.");
            window.location.assign(destination);
        } catch (error) {
            message.style.color = "red";
            message.textContent = error.message || "Unable to sign in. Please try again.";
        } finally {
            submitButton.disabled = false;
        }
    });
});

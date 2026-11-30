// ================================================================
// FILE: role-session.js
// Purpose: This file checks account roles and protects cashier or administrator pages.
// The comments below explain the main functions and browser actions.
// ================================================================

// Checks the signed-in user's role before showing a protected page.
// Users without the required role are sent back to the correct entry page.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const requiredRole = document.body.dataset.requiredRole;

    try {
        const response = await Api.request("/api/auth/me");
        if (response.user.role !== requiredRole) {
            window.location.replace("../login.html");
            return;
        }

        const logoutLink = document.querySelector(
            '.navbar a[href="../login.html"], .tools-header a[href="../login.html"]'
        );
        if (logoutLink) {
            logoutLink.addEventListener("click", async function(event) {
                event.preventDefault();
                try {
                    await Api.request("/api/auth/logout", { method: "POST", body: {} });
                    window.location.replace("../login.html");
                } catch (error) {
                    window.alert(error.message);
                }
            });
        }
    } catch (error) {
        if (error.message.includes("sign in") || error.message.includes("session has expired")) {
            window.location.replace("../login.html");
            return;
        }
        console.error("Could not verify administrator session:", error);
        window.alert("Unable to validate your account. Make sure the payment server is running.");
    }
});

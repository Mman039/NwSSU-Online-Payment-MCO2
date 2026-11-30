// ================================================================
// FILE: student-session.js
// Purpose: This file checks that a student is signed in before a student page is shown.
// The comments below explain the main functions and browser actions.
// ================================================================

// Checks the session before the shared receipt is used, then adds account
// and logout controls to the page header.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    try {
        const response = await Api.request("/api/auth/me");
        const isReceiptViewer = window.location.pathname.endsWith(
            "/student.html/payment-receipt.html"
        ) && ["student", "cashier", "asbao"].includes(response.user.role);
        if (response.user.role !== "student" && !isReceiptViewer) {
            window.location.replace("../login.html");
            return;
        }

        const header = document.querySelector(".navbar");
        const nav = header?.querySelector("nav");
        if (!header || !nav || header.querySelector(".logout-button")) return;

        const navLinks = response.user.role === "student"
            ? [
                ["Dashboard", "student-dashboard.html"],
                ["Catalog", "payment-catalog.html"],
                ["Cart", "cart.html"]
            ]
            : [[
                "Dashboard",
                response.user.role === "cashier"
                    ? "../admin.html/admin-homepage.html"
                    : "../admin2.html/admin2.html"
            ]];
        nav.replaceChildren(...navLinks.map(function([label, href]) {
            const link = document.createElement("a");
            link.href = href;
            link.textContent = label;
            return link;
        }));

        const logoutButton = document.createElement("button");
        logoutButton.type = "button";
        logoutButton.className = "logout-button";
        logoutButton.textContent = "Log out";
        logoutButton.addEventListener("click", async function() {
            logoutButton.disabled = true;
            try {
                await Api.request("/api/auth/logout", { method: "POST", body: {} });
                sessionStorage.removeItem("paymentCart");
                window.location.replace("../login.html");
            } catch (error) {
                logoutButton.disabled = false;
                window.alert(error.message);
            }
        });
        header.appendChild(logoutButton);

        const activeLink = nav.querySelector("a.active");
        if (activeLink) {
            requestAnimationFrame(function() {
                const offset = activeLink.getBoundingClientRect().left -
                    nav.getBoundingClientRect().left + nav.scrollLeft;
                nav.scrollLeft = Math.max(0, offset - 8);
            });
        }
    } catch (error) {
        if (error.message.includes("sign in") || error.message.includes("session has expired")) {
            window.location.replace("../login.html");
            return;
        }
        console.error("Could not verify student session:", error);
        window.alert("Unable to validate your account. Make sure the payment server is running.");
    }
});

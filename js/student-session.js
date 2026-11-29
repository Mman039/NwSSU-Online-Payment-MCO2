// Checks the student's session before protected pages are used, then adds
// account and logout controls to the page header.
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

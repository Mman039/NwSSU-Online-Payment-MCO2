// Checks that a staff session is still valid, protects staff pages, and
// adds the signed-in account and logout controls to the page.
document.addEventListener("DOMContentLoaded", async function() {
    try {
        const response = await Api.request("/api/auth/me");
        const isReceiptViewer = window.location.pathname.endsWith(
            "/staff.html/staff-receipt.html"
        ) && ["admin", "admin2"].includes(response.user.role);
        if (response.user.role !== "staff" && !isReceiptViewer) {
            window.location.replace("../login.html");
            return;
        }

        const logoutButton = document.getElementById("logoutBtn");
        if (!logoutButton) return;

        logoutButton.addEventListener("click", async function(event) {
            event.preventDefault();
            logoutButton.disabled = true;
            try {
                await Api.request("/api/auth/logout", { method: "POST", body: {} });
                sessionStorage.removeItem("staffPaymentCart");
                window.location.replace("../login.html");
            } catch (error) {
                logoutButton.disabled = false;
                window.alert(error.message);
            }
        });
    } catch (error) {
        if (error.message.includes("sign in") || error.message.includes("session has expired")) {
            window.location.replace("../login.html");
            return;
        }
        console.error("Could not verify staff session:", error);
        window.alert("Unable to validate your account. Make sure the payment server is running.");
    }
});

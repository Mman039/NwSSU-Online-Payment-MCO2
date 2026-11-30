// ================================================================
// FILE: admin-data.js
// Purpose: This file loads cashier totals and places dashboard summary information on the page.
// The comments below explain the main functions and browser actions.
// ================================================================

// This function runs the 'formatDate' operation.
function formatDate(value) {
    if (!value) return "-";
    return new Date(value).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
    });
}

let currentNotificationFilter = "all";

// This function runs the 'updateNotificationVisibility' operation.
function updateNotificationVisibility() {
    const list = document.getElementById("notificationList");
    const noNotifications = document.getElementById("noNotifications");
    if (!list || !noNotifications) return;

    let visibleCount = 0;
    list.querySelectorAll(".notification-card").forEach((card) => {
        const shouldShow = currentNotificationFilter === "all" ||
            card.classList.contains("unread");
        card.style.display = shouldShow ? "flex" : "none";
        if (shouldShow) visibleCount += 1;
    });
    noNotifications.hidden = visibleCount > 0;
}

// This function runs the 'loadNotifications' operation.
async function loadNotifications() {
    const response = await Api.request("/api/notifications");
    const list = document.getElementById("notificationList");
    list.replaceChildren();
    let unreadCount = 0;

    response.notifications.forEach((notification) => {
        if (!notification.readAt) unreadCount += 1;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "notification-card" +
            (notification.readAt ? "" : " unread");
        card.dataset.notification = notification.kind;

        const details = document.createElement("span");
        details.className = "notification-details";
        const heading = document.createElement("span");
        heading.className = "notification-heading";
        heading.textContent = notification.title;
        const message = document.createElement("span");
        message.className = "notification-message";
        message.textContent = notification.message;
        const time = document.createElement("span");
        time.className = "notification-time";
        time.textContent = formatDate(notification.createdAt);
        details.append(heading, message, time);
        card.appendChild(details);

        card.addEventListener("click", async () => {
            await Api.request(
                "/api/notifications/" + encodeURIComponent(notification.id) + "/read",
                { method: "PATCH", body: {} }
            );
            await loadNotifications();
        });
        list.appendChild(card);
    });

    updateNotificationVisibility();
    const notificationBadge = document.getElementById("notificationBadge");
    const sidebarBadge = document.getElementById("sidebarNotificationBadge");
    const notificationButton = document.getElementById("notificationButton");
    const previousUnreadCount = loadNotifications.previousUnreadCount;
    const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

    [notificationBadge, sidebarBadge].forEach((badge) => {
        if (!badge) return;
        badge.textContent = badgeText;
        badge.hidden = unreadCount === 0;
    });

    if (notificationButton) {
        notificationButton.classList.toggle("has-unread", unreadCount > 0);
        notificationButton.setAttribute(
            "aria-label",
            unreadCount > 0
                ? `Open notifications, ${unreadCount} unread`
                : "Open notifications"
        );
        if (previousUnreadCount !== undefined && unreadCount > previousUnreadCount) {
            notificationButton.classList.remove("has-new-notification");
            void notificationButton.offsetWidth;
            notificationButton.classList.add("has-new-notification");
            window.setTimeout(
                () => notificationButton.classList.remove("has-new-notification"),
                1500
            );
        }
    }
    loadNotifications.previousUnreadCount = unreadCount;
}

// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async () => {
    document.querySelectorAll(".notification-filter").forEach((button) => {
        button.addEventListener("click", () => {
            currentNotificationFilter = button.dataset.filter;
            document.querySelectorAll(".notification-filter").forEach((filter) => {
                filter.classList.toggle("active", filter === button);
            });
            updateNotificationVisibility();
        });
    });

    try {
        await loadNotifications();
        const markAll = document.getElementById("markAllReadButton");
        if (markAll) {
            markAll.addEventListener("click", async () => {
                await Api.request("/api/notifications/read-all", {
                    method: "PATCH",
                    body: {}
                });
                await loadNotifications();
            });
        }

        window.setInterval(async () => {
            if (document.visibilityState !== "visible") return;
            try {
                await loadNotifications();
            } catch (error) {
                console.error("Could not refresh payment notifications:", error);
            }
        }, 15000);

        // Run this page setup after the HTML document has finished loading.
        document.addEventListener("visibilitychange", async () => {
            if (document.visibilityState !== "visible") return;
            try {
                await loadNotifications();
            } catch (error) {
                console.error("Could not refresh payment notifications:", error);
            }
        });
    } catch (error) {
        console.error("Could not load administrator notifications:", error);
        window.alert("Unable to load administrator notifications: " + error.message);
    }
});

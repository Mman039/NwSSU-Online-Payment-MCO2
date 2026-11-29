// Small display helpers shared by administrator pages. These format values
// for people to read; the server remains the source of saved transaction data.
function formatCurrency(amount) {
    return "₱" + Number(amount).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return "-";
    return new Date(value).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
    });
}

function statusLabel(status) {
    if (status === "approved" || status === "verified" || status === "claimed") {
        return { text: "Approved", className: "verified" };
    }
    if (status === "rejected" || status === "discrepancy") {
        return { text: "With Discrepancy", className: "discrepancy" };
    }
    if (status === "pending") {
        return { text: "Pending Review", className: "pending" };
    }
    return { text: status, className: "pending" };
}

function documentLinks(documents, baseUrl) {
    const fragment = document.createDocumentFragment();
    if (!documents.length) {
        const span = document.createElement("span");
        span.textContent = "No documents";
        fragment.appendChild(span);
        return fragment;
    }
    documents.forEach((entry, index) => {
        if (index) fragment.appendChild(document.createTextNode(", "));
        const link = document.createElement("a");
        link.href = baseUrl + "/" + encodeURIComponent(entry.id);
        link.textContent = entry.name;
        link.target = "_blank";
        fragment.appendChild(link);
    });
    return fragment;
}

async function loadBudgetRequests() {
    const response = await Api.request("/api/budget-requests");
    const tableBody = document.querySelector("#budgetTable tbody");
    tableBody.replaceChildren();

    response.requests.forEach(request => {
        const row = document.createElement("tr");
        row.dataset.status = request.status;

        const values = [
            formatDate(request.createdAt),
            request.id,
            request.requester,
            request.department,
            request.purpose,
            formatCurrency(request.requestedAmount),
            formatDate(request.neededDate)
        ];
        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const statusBadge = document.createElement("span");
        const label = statusLabel(request.status);
        statusBadge.className = "status " + label.className;
        statusBadge.textContent = request.status === "approved"
            ? "Approved"
            : request.status === "rejected"
                ? "Rejected"
                : "Pending Review";
        statusCell.appendChild(statusBadge);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        actionCell.appendChild(documentLinks(
            request.documents,
            "/api/budget-requests/" + encodeURIComponent(request.id) + "/documents"
        ));

        if (request.status === "pending") {
            const approveButton = document.createElement("button");
            approveButton.type = "button";
            approveButton.className = "view-button";
            approveButton.textContent = "Approve";
            approveButton.style.margin = "4px";
            approveButton.addEventListener("click", () =>
                updateBudgetRequest(request.id, "approved")
            );

            const rejectButton = document.createElement("button");
            rejectButton.type = "button";
            rejectButton.className = "view-button";
            rejectButton.textContent = "Reject";
            rejectButton.style.margin = "4px";
            rejectButton.addEventListener("click", () =>
                updateBudgetRequest(request.id, "rejected")
            );
            actionCell.append(approveButton, rejectButton);
        }
        row.appendChild(actionCell);
        tableBody.appendChild(row);
    });

    document.getElementById("noBudgetRequests").hidden = response.requests.length !== 0;
}

async function updateBudgetRequest(requestId, status) {
    try {
        await Api.request("/api/budget-requests/" + encodeURIComponent(requestId), {
            method: "PATCH",
            body: { status: status, note: "" }
        });
        await loadBudgetRequests();
        await loadNotifications();
    } catch (error) {
        window.alert(error.message);
    }
}

async function loadCashAdvances() {
    const response = await Api.request("/api/cash-advances");
    const tableBody = document.querySelector("#cashAdvanceTable tbody");
    tableBody.replaceChildren();

    response.advances.forEach(advance => {
        const row = document.createElement("tr");
        row.dataset.status = advance.status;
        const values = [
            formatDate(advance.receivedAt),
            advance.id,
            advance.submitter,
            advance.department,
            advance.purpose,
            formatCurrency(advance.originalAdvance),
            formatCurrency(advance.totalExpenses),
            formatCurrency(advance.cashReturned),
            formatCurrency(advance.originalAdvance)
        ];
        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const statusSelect = document.createElement("select");
        statusSelect.setAttribute("aria-label", "Status for cash advance " + advance.id);
        [
            ["pending", "Pending Verification"],
            ["verified", "Verified"],
            ["discrepancy", "With Discrepancy"]
        ].forEach(([value, label]) => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            statusSelect.appendChild(option);
        });
        statusSelect.value = advance.status;

        const saveStatusButton = document.createElement("button");
        saveStatusButton.type = "button";
        saveStatusButton.className = "view-button";
        saveStatusButton.textContent = "Save";
        saveStatusButton.disabled = true;
        statusSelect.addEventListener("change", () => {
            saveStatusButton.disabled = statusSelect.value === advance.status;
        });
        saveStatusButton.addEventListener("click", async () => {
            saveStatusButton.disabled = true;
            const saved = await updateCashAdvance(advance.id, statusSelect.value);
            if (!saved) saveStatusButton.disabled = false;
        });
        statusCell.append(statusSelect, saveStatusButton);
        row.appendChild(statusCell);

        const proofCell = document.createElement("td");
        proofCell.appendChild(documentLinks(
            advance.documents,
            "/api/cash-advances/" + encodeURIComponent(advance.id) + "/documents"
        ));
        row.appendChild(proofCell);
        tableBody.appendChild(row);
    });
    document.getElementById("noCashAdvance").hidden = response.advances.length !== 0;
}

async function updateCashAdvance(advanceId, status) {
    try {
        await Api.request("/api/cash-advances/" + encodeURIComponent(advanceId), {
            method: "PATCH",
            body: { status: status, note: "" }
        });
        await loadCashAdvances();
        await loadNotifications();
        return true;
    } catch (error) {
        window.alert(error.message);
        return false;
    }
}

async function loadNotifications() {
    const response = await Api.request("/api/notifications");
    const list = document.getElementById("notificationList");
    list.replaceChildren();
    let unreadCount = 0;
    response.notifications.forEach(notification => {
        if (!notification.readAt) unreadCount++;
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

    const noNotifications = document.getElementById("noNotifications");
    noNotifications.hidden = response.notifications.length !== 0;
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

document.addEventListener("DOMContentLoaded", async () => {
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
        document.addEventListener("visibilitychange", async () => {
            if (document.visibilityState !== "visible") return;
            try {
                await loadNotifications();
            } catch (error) {
                console.error("Could not refresh payment notifications:", error);
            }
        });
    } catch (error) {
        console.error("Could not load administrator records:", error);
        window.alert("Unable to load administrator records: " + error.message);
    }
});

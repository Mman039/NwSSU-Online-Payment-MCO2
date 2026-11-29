// Shared helpers for displaying transaction dates, amounts, and statuses
// in student, staff, and administrator views.
function formatTransactionDate(value) {
    return new Date(value).toLocaleDateString();
}

function transactionClaimState(transaction) {
    if (transaction.statusCode !== "paid") return "pending";
    const claimableItems = transaction.items.filter(function(item) {
        return item.claimStatus !== "not_required";
    });
    if (claimableItems.length === 0) return "not-required";
    return claimableItems.every(function(item) {
            return item.claimStatus === "claimed";
        })
        ? "claimed"
        : "pending";
}

document.addEventListener("DOMContentLoaded", async function() {
    try {
        const response = await Api.request("/api/transactions");
        const isStaffPage = window.location.pathname.includes("/staff.html/");
        const transactions = isStaffPage
            ? response.transactions.filter(function(transaction) {
                return transaction.role === "student";
            })
            : response.transactions;
        const adminTableBody = document.querySelector("#transactionTable tbody");

        if (adminTableBody) {
            adminTableBody.replaceChildren();
            const studentTransactions = transactions.filter(function(transaction) {
                return transaction.role === "student" && transaction.statusCode === "paid";
            });
            document.querySelector('[data-metric="student-count"]').textContent =
                new Set(studentTransactions.map(function(transaction) {
                    return transaction.username;
                })).size;
            document.querySelector('[data-metric="transaction-count"]').textContent =
                transactions.length;
            document.querySelector('[data-metric="receipt-count"]').textContent =
                transactions.filter(function(transaction) {
                    return transaction.statusCode === "paid";
                }).length;
            transactions.forEach(function(transaction) {
                const row = document.createElement("tr");
                const state = transactionClaimState(transaction);
                row.dataset.status = state;
                const values = [
                    formatTransactionDate(transaction.date),
                    transaction.transactionId,
                    transaction.username,
                    transaction.studentNo || transaction.username,
                    transaction.courseProgram || "",
                    transaction.items.map(function(item) {
                        return item.name + " × " + item.quantity;
                    }).join(", "),
                    "₱" + transaction.total.toFixed(2)
                ];
                values.forEach(function(value) {
                    const cell = document.createElement("td");
                    cell.textContent = value;
                    row.appendChild(cell);
                });
                const statusCell = document.createElement("td");
                const badge = document.createElement("span");
                badge.className = "status " + state;
                badge.textContent = transaction.statusCode !== "paid"
                    ? transaction.status
                    : state === "claimed" ? "Claimed"
                        : state === "not-required" ? "Not required" : "Pending";
                statusCell.appendChild(badge);
                const receiptCell = document.createElement("td");
                const receiptLink = document.createElement("a");
                receiptLink.href = transaction.role === "staff"
                    ? "../staff.html/staff-receipt.html?transactionId=" +
                        encodeURIComponent(transaction.transactionId)
                    : "../student.html/payment-receipt.html?transactionId=" +
                        encodeURIComponent(transaction.transactionId);
                receiptLink.textContent = "View Receipt";
                receiptCell.appendChild(receiptLink);
                row.append(statusCell, receiptCell);
                adminTableBody.appendChild(row);
            });

            const emptyMessage = document.getElementById("noTransactions");
            if (emptyMessage) emptyMessage.hidden = transactions.length > 0;
            document.dispatchEvent(new Event("transaction-data-updated"));
        }

        const staffTableBody = document.querySelector("#transactions .transaction-list tbody");
        if (staffTableBody) {
            staffTableBody.replaceChildren();
            transactions.forEach(function(transaction) {
                const row = document.createElement("tr");
                const date = document.createElement("td");
                date.textContent = formatTransactionDate(transaction.date);
                const id = document.createElement("td");
                id.textContent = transaction.transactionId;
                const itemCell = document.createElement("td");
                const itemList = document.createElement("div");
                itemList.className = "item-list";
                transaction.items.forEach(function(item) {
                    const label = document.createElement("span");
                    label.textContent = item.name + " × " + item.quantity;
                    itemList.appendChild(label);
                });
                itemCell.appendChild(itemList);
                const amount = document.createElement("td");
                amount.className = "amount";
                amount.textContent = "₱" + transaction.total.toFixed(2);
                const statusCell = document.createElement("td");
                const badge = document.createElement("span");
                const state = transactionClaimState(transaction);
                badge.className = "status " +
                    (state === "claimed" || state === "not-required" ? "claimed" : "unclaimed");
                badge.textContent = transaction.statusCode !== "paid"
                    ? transaction.status
                    : state === "claimed" ? "Claimed"
                        : state === "not-required" ? "Not required" : "Unclaimed";
                statusCell.appendChild(badge);
                const actionCell = document.createElement("td");
                const link = document.createElement("a");
                link.href = "staff-receipt.html?transactionId=" +
                    encodeURIComponent(transaction.transactionId);
                link.textContent = "View Receipt";
                actionCell.appendChild(link);
                row.append(date, id, itemCell, amount, statusCell, actionCell);
                staffTableBody.appendChild(row);
            });

            const total = document.querySelector("#transactions .total-transactions p");
            if (total) total.textContent = transactions.length;
        }
    } catch (error) {
        console.error("Could not load transaction records:", error);
        document.querySelectorAll("#transactionTable tbody, #transactions .transaction-list tbody")
            .forEach(function(body) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");
                cell.colSpan = body.closest("#transactionTable") ? 8 : 6;
                cell.textContent = "Unable to load transactions: " + error.message;
                row.replaceChildren(cell);
                body.replaceChildren(row);
            });
    }
});

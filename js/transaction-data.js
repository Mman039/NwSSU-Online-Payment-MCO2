// ================================================================
// FILE: transaction-data.js
// Purpose: This file loads transaction records and prepares cashier search and filter results.
// The comments below explain the main functions and browser actions.
// ================================================================

// Shared helpers for displaying transaction dates and amounts.
// This function runs the 'formatTransactionDate' operation.
function formatTransactionDate(value) {
    return new Date(value).toLocaleDateString();
}

// This function runs the 'transactionClaimState' operation.
function transactionClaimState(transaction) {
    if (transaction.statusCode !== "paid") return "unclaimed";
    const claimableItems = transaction.items.filter(function(item) {
        return item.claimStatus !== "not_required";
    });
    if (claimableItems.length === 0) return "not-required";
    return claimableItems.every(function(item) {
        return item.claimStatus === "claimed";
    }) ? "claimed" : "unclaimed";
}

// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    try {
        const response = await Api.request("/api/transactions");
        const transactions = response.transactions;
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
                const claimState = transactionClaimState(transaction);
                row.dataset.status = claimState;
                const values = [
                    formatTransactionDate(transaction.date),
                    transaction.transactionId,
                    transaction.orNo || "—",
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
                const statusBadge = document.createElement("span");
                statusBadge.className = "status " +
                    (claimState === "unclaimed" ? "pending" : claimState);
                statusBadge.textContent = claimState === "claimed"
                    ? "Claimed"
                    : claimState === "not-required" ? "Not required" : "Unclaimed";
                statusCell.appendChild(statusBadge);
                const receiptCell = document.createElement("td");
                const receiptLink = document.createElement("a");
                receiptLink.href = "../student.html/payment-receipt.html?transactionId=" +
                    encodeURIComponent(transaction.purchaseRef || transaction.transactionId);
                receiptLink.textContent = "View Receipt";
                receiptCell.appendChild(receiptLink);
                row.append(statusCell, receiptCell);
                adminTableBody.appendChild(row);
            });

            const emptyMessage = document.getElementById("noTransactions");
            if (emptyMessage) emptyMessage.hidden = transactions.length > 0;
            document.dispatchEvent(new Event("transaction-data-updated"));
        }

    } catch (error) {
        console.error("Could not load transaction records:", error);
        document.querySelectorAll("#transactionTable tbody")
            .forEach(function(body) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");
                cell.colSpan = body.closest("#transactionTable") ? 10 : 6;
                cell.textContent = "Unable to load transactions: " + error.message;
                row.replaceChildren(cell);
                body.replaceChildren(row);
            });
    }
});

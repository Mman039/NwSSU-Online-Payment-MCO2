// ================================================================
// FILE: transaction-history.js
// Purpose: This file loads and displays the signed-in student's transaction history.
// The comments below explain the main functions and browser actions.
// ================================================================

// Loads the signed-in student's transaction history from the API and
// creates the table rows using text-safe DOM updates.
// This function runs the 'formatHistoryAmount' operation.
function formatHistoryAmount(amount) {
    return "₱" + Number(amount).toFixed(2);
}

// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const tableBodies = [
        {
            element: document.getElementById("transactionHistoryBody"),
            total: document.getElementById("transactionHistoryTotal")
        },
        {
            element: document.getElementById("dashboardTransactionHistoryBody"),
            total: document.getElementById("dashboardTransactionTotal")
        }
    ].filter(function(table) {
        return table.element;
    });
    if (!tableBodies.length) return;

    try {
        const response = await Api.request("/api/transactions");
        tableBodies.forEach(function(table) {
            if (table.total) table.total.textContent = response.transactions.length;
            table.element.replaceChildren();

            if (response.transactions.length === 0) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");
                cell.colSpan = 5;
                cell.textContent = "No transactions yet.";
                row.appendChild(cell);
                table.element.appendChild(row);
                return;
            }

            response.transactions.forEach(function(transaction) {
                const row = document.createElement("tr");
                const date = document.createElement("td");
                date.textContent = new Date(transaction.date).toLocaleDateString();
                const id = document.createElement("td");
                id.textContent = transaction.transactionId;
                const itemsCell = document.createElement("td");
                const itemList = document.createElement("div");
                itemList.className = "item-list";
                transaction.items.forEach(function(item) {
                    const itemName = document.createElement("span");
                    itemName.textContent = item.name + " × " + item.quantity;
                    itemList.appendChild(itemName);
                });
                const itemCount = document.createElement("small");
                itemCount.textContent = transaction.items.length + " item" +
                    (transaction.items.length === 1 ? "" : "s");
                itemList.appendChild(itemCount);
                itemsCell.appendChild(itemList);
                const amount = document.createElement("td");
                amount.className = "amount";
                amount.textContent = formatHistoryAmount(transaction.total);
                row.append(date, id, itemsCell, amount);

                const receiptCell = document.createElement("td");
                const receiptLink = document.createElement("a");
                receiptLink.href = "payment-receipt.html?transactionId=" +
                    encodeURIComponent(transaction.purchaseRef || transaction.transactionId);
                receiptLink.textContent = "View";
                receiptCell.appendChild(receiptLink);
                row.append(receiptCell);
                table.element.appendChild(row);
            });
        });
    } catch (error) {
        console.error("Could not load transaction history:", error);
        tableBodies.forEach(function(table) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 5;
            cell.textContent = "Unable to load transactions: " + error.message;
            row.appendChild(cell);
            table.element.replaceChildren(row);
        });
    }
});

// Loads the signed-in student's transaction history from the API and
// creates the table rows using text-safe DOM updates.
document.addEventListener("DOMContentLoaded", async function() {
    const tableBody = document.querySelector(".transaction-list tbody");
    if (!tableBody) return;

    try {
        const response = await Api.request("/api/transactions");
        const total = document.querySelector(".total-transactions p");
        if (total) total.textContent = response.transactions.length;
        tableBody.replaceChildren();

        response.transactions.forEach(function(transaction) {
            const row = document.createElement("tr");
            const allClaimed = transaction.items.length > 0 &&
                transaction.items.every(function(item) {
                    return item.claimStatus === "claimed";
                });
            const claimStatus = transaction.statusCode !== "paid"
                ? transaction.status
                : allClaimed ? "Claimed" : "Unclaimed";
            const statusClass = transaction.statusCode === "paid" && allClaimed
                ? "paid"
                : "pending";
            const date = document.createElement("td");
            date.textContent = new Date(transaction.date).toLocaleDateString();
            const id = document.createElement("td");
            id.textContent = transaction.transactionId;
            const itemsCell = document.createElement("td");
            const itemList = document.createElement("div");
            itemList.className = "item-list";
            transaction.items.forEach(function(item) {
                const itemName = document.createElement("span");
                itemName.textContent = item.name;
                itemList.appendChild(itemName);
            });
            const itemCount = document.createElement("small");
            itemCount.textContent = transaction.items.length + " item" +
                (transaction.items.length === 1 ? "" : "s");
            itemList.appendChild(itemCount);
            itemsCell.appendChild(itemList);
            const amount = document.createElement("td");
            amount.className = "amount";
            amount.textContent = PaymentStore.formatPrice(transaction.total);
            const status = document.createElement("td");
            const badge = document.createElement("span");
            badge.className = "status " + statusClass;
            badge.textContent = claimStatus;
            status.appendChild(badge);
            const receiptCell = document.createElement("td");
            const receiptLink = document.createElement("a");
            receiptLink.href = "payment-receipt.html?transactionId=" +
                encodeURIComponent(transaction.transactionId);
            receiptLink.textContent = "View";
            receiptCell.appendChild(receiptLink);
            row.append(date, id, itemsCell, amount, status, receiptCell);
            tableBody.appendChild(row);
        });
    } catch (error) {
        console.error("Could not load transaction history:", error);
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 6;
        cell.textContent = "Unable to load transactions: " + error.message;
        row.appendChild(cell);
        tableBody.replaceChildren(row);
    }
});

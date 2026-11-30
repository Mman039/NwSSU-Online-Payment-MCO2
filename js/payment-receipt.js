// ================================================================
// FILE: payment-receipt.js
// Purpose: This file reads payment details and shows the final receipt.
// The comments below explain the main functions and browser actions.
// ================================================================

// Loads the transaction from the server. Pending payments are checked with
// Xendit before receipt details and purchased items are shown.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const transactionId = new URLSearchParams(window.location.search).get("transactionId");
    const receiptError = document.querySelector(".receipt-status");
    const errorHeading = receiptError.querySelector("h2");
    const errorMessage = receiptError.querySelector("p");

    if (!transactionId) {
        errorHeading.textContent = "Receipt unavailable";
        errorMessage.textContent = "No transaction was specified.";
        receiptError.hidden = false;
        return;
    }

    try {
        const response = await Api.request(
            "/api/transactions/" + encodeURIComponent(transactionId) + "/verify",
            { method: "POST", body: {} }
        );
        const receipt = response.transaction;
        if (receipt.statusCode === "paid") PaymentStore.saveCart([]);

        document.getElementById("transactionId").textContent =
            receipt.purchaseRef || receipt.transactionId;
        document.getElementById("orNumber").textContent =
            receipt.orNo || "Pending payment confirmation";
        document.getElementById("receiptNumber").textContent =
            receipt.receiptNo || "Pending payment confirmation";
        document.getElementById("studentName").textContent = receipt.username;
        document.getElementById("studentId").textContent =
            receipt.studentNo || "Not configured";
        document.getElementById("purchaseDate").textContent =
            new Date(receipt.date).toLocaleString();
        document.getElementById("paymentMethod").textContent = receipt.paymentMethod;
        document.getElementById("proofName").textContent = "Xendit Invoice";
        document.getElementById("receiptTotal").textContent =
            PaymentStore.formatPrice(receipt.total);

        const products = document.getElementById("purchasedProducts");
        receipt.items.forEach(function(item) {
            const row = document.createElement("div");
            row.className = "product-row";
            const name = document.createElement("span");
            name.textContent = item.name + " × " + item.quantity;
            const price = document.createElement("strong");
            price.textContent = PaymentStore.formatPrice(item.price * item.quantity);
            row.append(name, price);
            products.appendChild(row);
        });

        const officeContainer = document.getElementById("claimingOffices");
        const offices = [...new Set(receipt.items.map(function(item) {
            return item.claimOffice || "Confirm with the appropriate university office";
        }))];
        offices.forEach(function(office) {
            const row = document.createElement("p");
            row.className = "claim-office-row";
            row.textContent = office;
            officeContainer.appendChild(row);
        });

        document.getElementById("printButton").addEventListener("click", function() {
            window.print();
        });
    } catch (error) {
        console.error("Could not load payment receipt:", error);
        errorHeading.textContent = "Unable to load receipt";
        errorMessage.textContent = error.message;
        receiptError.hidden = false;
    }
});

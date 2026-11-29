// Loads and verifies the staff transaction, then fills in its receipt.
// The server and Xendit determine payment status; the page only displays it.
document.addEventListener("DOMContentLoaded", async function() {
    const transactionId = new URLSearchParams(window.location.search).get("transactionId");
    const statusHeading = document.querySelector(".receipt-status h2");
    const statusMessage = document.querySelector(".receipt-status p");

    if (!transactionId) {
        statusHeading.textContent = "No receipt selected";
        statusMessage.textContent = "Start a payment from the staff catalog to view its receipt.";
        document.getElementById("printButton").style.display = "none";
        return;
    }

    try {
        const response = await Api.request(
            "/api/transactions/" + encodeURIComponent(transactionId) + "/verify",
            { method: "POST", body: {} }
        );
        const receipt = response.transaction;
        if (receipt.statusCode === "paid") PaymentStore.saveCart([]);

        document.getElementById("transactionId").textContent = receipt.transactionId;
        document.getElementById("orNumber").textContent =
            receipt.orNo || "Pending payment confirmation";
        document.getElementById("receiptNumber").textContent =
            receipt.receiptNo || "Pending payment confirmation";
        document.getElementById("staffName").textContent = receipt.username;
        document.getElementById("purchaseDate").textContent =
            new Date(receipt.date).toLocaleString();
        document.getElementById("paymentMethod").textContent = receipt.paymentMethod;
        document.getElementById("receiptTotal").textContent =
            PaymentStore.formatPrice(receipt.total);

        statusHeading.textContent = receipt.status;
        statusMessage.textContent = receipt.statusCode === "paid"
            ? "Xendit has confirmed this payment."
            : "This order is saved. Payment confirmation will update here when Xendit verifies it.";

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
        console.error("Could not load staff receipt:", error);
        statusHeading.textContent = "Unable to load receipt";
        statusMessage.textContent = error.message;
    }
});

// Shows the staff order summary and requests a GCash-only Xendit invoice.
// On success it sends the browser to the secure Xendit checkout page.
document.addEventListener("DOMContentLoaded", function() {
    const itemsContainer = document.getElementById("orderItems");
    const totalElement = document.getElementById("orderTotal");
    const qrAmount = document.getElementById("qrAmount");
    const checkoutButton = document.getElementById("confirmPayment");
    const paymentError = document.getElementById("paymentError");
    const qrContainer = document.getElementById("gcashQR");
    const items = PaymentStore.getItems();

    if (items.length === 0) {
        window.location.replace("staff-cart.html");
        return;
    }

    const total = items.reduce(function(sum, item) {
        return sum + item.price * item.quantity;
    }, 0);

    items.forEach(function(item) {
        const row = document.createElement("div");
        row.className = "order-item";

        const name = document.createElement("span");
        name.textContent = item.name + " × " + item.quantity;

        const price = document.createElement("span");
        price.textContent = PaymentStore.formatPrice(item.price * item.quantity);

        row.append(name, price);
        itemsContainer.appendChild(row);
    });

    totalElement.textContent = PaymentStore.formatPrice(total);
    qrAmount.textContent = PaymentStore.formatPrice(total);
    qrContainer.textContent = "Continue to secure Xendit checkout to pay with GCash.";

    if (new URLSearchParams(window.location.search).has("cancelled")) {
        paymentError.textContent = "Checkout was cancelled. Your cart is still available.";
        paymentError.hidden = false;
    }

    checkoutButton.addEventListener("click", async function(event) {
        event.preventDefault();
        if (checkoutButton.getAttribute("aria-disabled") === "true") return;
        checkoutButton.setAttribute("aria-disabled", "true");
        checkoutButton.textContent = "Connecting to Xendit...";
        paymentError.hidden = true;

        try {
            const result = await Api.request("/api/checkout-sessions", {
                method: "POST",
                body: {
                    items: items.map(function(item) {
                        return { id: item.id, quantity: item.quantity };
                    })
                }
            });
            window.location.assign(result.checkoutUrl);
        } catch (error) {
            paymentError.textContent = error.message;
            paymentError.hidden = false;
            checkoutButton.removeAttribute("aria-disabled");
            checkoutButton.textContent = "Pay with GCash";
        }
    });
});

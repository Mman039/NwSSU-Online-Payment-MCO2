// ================================================================
// FILE: payment.js
// Purpose: This file creates the checkout summary and starts GCash payment with Xendit.
// The comments below explain the main functions and browser actions.
// ================================================================

// Shows the student's order summary and asks the server to create a
// Xendit invoice. The browser then redirects to Xendit's hosted checkout.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", async function() {
    const itemsContainer = document.getElementById("orderItems");
    const totalElement = document.getElementById("orderTotal");
    const qrAmount = document.getElementById("qrAmount");
    const checkoutButton = document.getElementById("confirmPayment");
    const paymentError = document.getElementById("paymentError");
    const qrContainer = document.getElementById("gcashQR");
    const search = new URLSearchParams(window.location.search);
    const assessmentId = search.get("assessmentId");
    let checkoutAssessment = null;
    let items = PaymentStore.getItems();

    if (assessmentId) {
        try {
            const result = await Api.request("/api/assessments/me");
            checkoutAssessment = result.assessments.find(function(assessment) {
                return String(assessment.id) === assessmentId && assessment.status === "unpaid";
            });
        } catch (error) {
            paymentError.textContent = error.message;
            paymentError.hidden = false;
        }
        if (!checkoutAssessment) {
            if (paymentError.hidden) {
                paymentError.textContent = "This assessment is not available for payment.";
                paymentError.hidden = false;
            }
            checkoutButton.hidden = true;
            return;
        }
        items = checkoutAssessment.items.map(function(item) {
            return {
                id: item.category,
                name: item.description,
                quantity: 1,
                price: item.amountCents / 100
            };
        });
        document.querySelector(".payment-container h1").textContent = "Pay Term Assessment";
        document.querySelector(".payment-container .subtitle").textContent =
            `${checkoutAssessment.academicYear} - ${checkoutAssessment.semester}`;
        document.querySelector(".back-button").href = "student-dashboard.html";
        document.querySelector(".back-button").textContent = "Back to assessments";
    } else if (items.length === 0) {
        window.location.replace("cart.html");
        return;
    }

    const total = checkoutAssessment
        ? Number(checkoutAssessment.totalCents) / 100
        : items.reduce(function(sum, item) {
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

    if (search.has("cancelled")) {
        paymentError.textContent = checkoutAssessment
            ? "Checkout was cancelled. Your assessment is still available to pay."
            : "Checkout was cancelled. Your cart is still available.";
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
                body: checkoutAssessment
                    ? { assessmentId: Number(assessmentId) }
                    : {
                    items: items.map(function(item) {
                        return {
                            id: item.id,
                            quantity: item.quantity,
                            semester: item.semester
                        };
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

// ================================================================
// FILE: payment-store.js
// Purpose: This file stores checkout choices so later payment pages use the same order.
// The comments below explain the main functions and browser actions.
// ================================================================

// Stores student cart choices in this browser and provides display helpers.
// The server checks product prices again before creating a real payment.
(function() {

    const products = [
        { id: "cor", name: "COR", description: "Certificate of Registration", price: 30, claimOffice: "Registrar" },
        { id: "cog", name: "COG", description: "Certificate of Grades (per semester)", price: 20, claimOffice: "Registrar" },
        { id: "medical-certificate", name: "Medical Certificate", description: "", price: 20 },
        { id: "transcript-of-record", name: "Transcript of Record", description: "", price: 55 },
        { id: "form-137", name: "Form 137", description: "", price: 20 },
        { id: "turn-it-in", name: "Turn it in", description: "", price: 1000 },
        { id: "chairs", name: "Chairs", description: "per day", price: 5 },
        { id: "id-replacement", name: "ID", description: "ID replacement", price: 60 },
        { id: "id-lace", name: "Student ID Lace", description: "Official university ID lace", price: 80, claimOffice: "ASBAO" },
        { id: "id-sling", name: "ID Sling", description: "Student", price: 60 },
        { id: "gym", name: "Gym", description: "For students", price: 40 },
        { id: "motorcycle-gate-pass", name: "Gate Pass - Motorcycle", description: "Motorcycle", price: 50 },
        { id: "car-gate-pass", name: "Gate Pass - Car", description: "Car", price: 75 },
        { id: "school-uniform", name: "School Uniform", description: "Student", price: 450 },
        { id: "pathfit-uniform", name: "Pathfit Uniform", description: "Student", price: 650 },
        { id: "test-booklet", name: "Test Booklet (Blue Book)", description: "Based on number of subjects and two terms", price: 4 }
    ];

    // This function runs the 'getCart' operation.
    function getCart() {
        const cart = JSON.parse(sessionStorage.getItem("paymentCart") || "[]");

        if (!Array.isArray(cart)) {
            throw new Error("Saved cart data is invalid.");
        }

        return cart;
    }

    // This function runs the 'saveCart' operation.
    function saveCart(cart) {
        sessionStorage.setItem("paymentCart", JSON.stringify(cart));
    }

    // This function runs the 'getItems' operation.
    function getItems() {
        const cart = getCart();

        return cart.map(function(entry) {

            const product = products.find(function(item) {
                return item.id === entry.id;
            });

            if (!product || !Number.isInteger(entry.quantity) || entry.quantity < 1) {
                throw new Error("Saved cart contains an invalid item.");
            }

            if (entry.id === "test-booklet") {
                const bookletQuantity = entry.quantity === entry.subjects
                    ? entry.subjects * 2
                    : entry.quantity;
                if (!Number.isInteger(entry.subjects) || entry.subjects < 1 ||
                    !["1st Semester", "2nd Semester"].includes(entry.semester) ||
                    bookletQuantity !== entry.subjects * 2) {
                    throw new Error("Saved booklet selection is invalid. Select your semester again.");
                }

                return {
                    ...product,
                    subjects: entry.subjects,
                    semester: entry.semester,
                    quantity: bookletQuantity
                };
            }

            return {
                ...product,
                quantity: entry.quantity
            };
        });
    }

    // This function runs the 'formatPrice' operation.
    function formatPrice(amount) {
        return "₱" + amount.toFixed(2);
    }

    window.PaymentStore = {
        products: products,
        getCart: getCart,
        saveCart: saveCart,
        getItems: getItems,
        formatPrice: formatPrice
    };

})();
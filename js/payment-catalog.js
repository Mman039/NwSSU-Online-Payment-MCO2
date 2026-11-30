// ================================================================
// FILE: payment-catalog.js
// Purpose: This file loads catalog products and lets a student add a product to the cart.
// The comments below explain the main functions and browser actions.
// ================================================================


// Builds the student catalog interactions after the page loads. Category
// controls filter products, while add buttons update the saved cart.
// WAIT FOR THE PAGE TO LOAD
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", function() {

    const buyButton = document.getElementById("buyButton");

    // BUY PRODUCT BUTTON
    buyButton.addEventListener("click", function() {
        window.location.href = "cart.html";
    });

    // CHECK IF CART HAS PRODUCTS
    buyButton.disabled = PaymentStore.getCart().length === 0;

    // CATEGORY BUTTONS
    const categoryButtons = document.querySelectorAll(".category-button");
    const productLists = document.querySelectorAll(".product-list");

    categoryButtons.forEach(function(button) {
        button.addEventListener("click", function() {

            categoryButtons.forEach(function(item) {
                item.classList.remove("active");
            });

            productLists.forEach(function(list) {
                list.classList.remove("active");
            });

            button.classList.add("active");

            const category = document.getElementById(
                button.dataset.category
            );

            if (category) {
                category.classList.add("active");
            }
        });
    });

    // BOOKLET PRICE CALCULATION
    const semesterSelect = document.getElementById("bookletSemester");
    const subjectSummary = document.getElementById("bookletSubjects");
    const bookletCalculation = document.getElementById("bookletCalculation");
    const addBookletButton = document.getElementById("addBookletButton");
    let subjectCount = 0;
    let bookletCount = 0;
    let subjectRequest = 0;

    semesterSelect.addEventListener("change", async function() {
        const requestId = ++subjectRequest;
        subjectCount = 0;
        bookletCount = 0;
        addBookletButton.disabled = true;
        subjectSummary.textContent = "Loading subjects...";
        bookletCalculation.textContent = "";
        if (!semesterSelect.value) {
            subjectSummary.textContent = "Select a semester to load your subjects.";
            return;
        }
        try {
            const result = await Api.request(
                `/api/subjects?semester=${encodeURIComponent(semesterSelect.value)}`
            );
            if (requestId !== subjectRequest) return;
            subjectCount = result.subjects.length;
            bookletCount = Number(result.bookletCount);
            if (!subjectCount) {
                subjectSummary.textContent =
                    "No booklets are available for your program and year level this semester.";
                return;
            }
            if (!Number.isInteger(bookletCount) || bookletCount !== subjectCount * 2) {
                subjectSummary.textContent = "The Cashier's booklet setup is invalid. Please contact the Cashier.";
                return;
            }
            subjectSummary.textContent = `${subjectCount} subject${subjectCount === 1 ? "" : "s"}: ` +
                result.subjects.map((subject) => subject.title).join(", ");
            bookletCalculation.textContent =
                `${bookletCount} booklets × ₱4.00 = ₱${(bookletCount * 4).toFixed(2)}`;
            addBookletButton.disabled = false;
        } catch (error) {
            if (requestId !== subjectRequest) return;
            subjectSummary.textContent = error.message;
        }
    });

    addBookletButton.addEventListener("click", function() {
        window.addBooklet(subjectCount, bookletCount, semesterSelect.value);
    });

});

// SELECT REGULAR PRODUCT
window.selectProduct = function(productName, price) {

    const message = document.getElementById("selection-message");

    const product = PaymentStore.products.find(function(item) {
        return item.name === productName && item.price === price;
    });

    if (!product) {
        message.textContent = "Product not found. Please check payment-store.js.";
        return;
    }

    const cart = PaymentStore.getCart();

    const existingItem = cart.find(function(item) {
        return item.id === product.id;
    });

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            id: product.id,
            quantity: 1
        });
    }

    PaymentStore.saveCart(cart);

    message.textContent = productName + " added to cart - " +
        PaymentStore.formatPrice(price);

    document.getElementById("buyButton").disabled = false;
};


// ADD BOOKLET
window.addBooklet = function(subjects, booklets, semester) {
    const message = document.getElementById("selection-message");

    if (!Number.isInteger(subjects) || subjects < 1 || !semester) {
        message.textContent = "Select a semester with configured subjects first.";
        return;
    }

    const product = PaymentStore.products.find(function(item) {
        return item.id === "test-booklet";
    });

    if (!product) {
        message.textContent = "Booklet product not found in payment-store.js.";
        return;
    }

    const total = booklets * product.price;

    const cart = PaymentStore.getCart();

    const existingItem = cart.find(function(item) {
        return item.id === "test-booklet" && item.semester === semester;
    });

    if (existingItem) {
        existingItem.subjects = subjects;
        existingItem.quantity = booklets;
        existingItem.semester = semester;
    } else {
        cart.push({
            id: "test-booklet",
            subjects: subjects,
            quantity: booklets,
            semester
        });
    }

    PaymentStore.saveCart(cart);

    message.textContent =
        booklets + " booklets added to cart. Total: " +
        PaymentStore.formatPrice(total);

    document.getElementById("buyButton").disabled = false;
};


// ADD GATE PASS
window.addGatePass = function() {

    const selectedType = document.getElementById("gatePassType").value;

    const product = PaymentStore.products.find(function(item) {
        return item.id === selectedType;
    });

    const message = document.getElementById("selection-message");

    if (!product) {
        message.textContent = "Selected gate pass is not available.";
        return;
    }

    const cart = PaymentStore.getCart();

    const existingItem = cart.find(function(item) {
        return item.id === product.id;
    });

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            id: product.id,
            quantity: 1
        });
    }

    PaymentStore.saveCart(cart);

    message.textContent = product.name + " added to cart - " +
        PaymentStore.formatPrice(product.price);

    document.getElementById("buyButton").disabled = false;
};

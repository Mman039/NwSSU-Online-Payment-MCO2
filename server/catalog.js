// These catalog entries are the server's trusted prices. Browser cart prices
// are only for display, so checkout uses these values to calculate the amount.
const studentProducts = [
    { id: "cor", name: "COR", priceCents: 3000, claimOffice: "Registrar" },
    { id: "cog", name: "COG", priceCents: 2000, claimOffice: "Registrar" },
    { id: "medical-certificate", name: "Medical Certificate", priceCents: 2000 },
    { id: "transcript-of-record", name: "Transcript of Record", priceCents: 5500 },
    { id: "form-137", name: "Form 137", priceCents: 2000 },
    { id: "turn-it-in", name: "Turn it in", priceCents: 100000 },
    { id: "chairs", name: "Chairs", priceCents: 500 },
    { id: "id-replacement", name: "ID", priceCents: 6000 },
    { id: "id-lace", name: "Student ID Lace", priceCents: 8000, claimOffice: "ASBAO" },
    { id: "id-sling", name: "ID Sling", priceCents: 6000 },
    { id: "gym", name: "Gym", priceCents: 4000 },
    { id: "motorcycle-gate-pass", name: "Gate Pass - Motorcycle", priceCents: 5000 },
    { id: "car-gate-pass", name: "Gate Pass - Car", priceCents: 7500 },
    { id: "school-uniform", name: "School Uniform", priceCents: 45000 },
    { id: "pathfit-uniform", name: "Pathfit Uniform", priceCents: 65000 },
    { id: "test-booklet", name: "Test Booklet (Blue Book)", priceCents: 400 }
];

const staffProducts = [
    { id: "id-replacement", name: "ID", priceCents: 6000 },
    { id: "id-lace", name: "Student ID Lace", priceCents: 8000, claimOffice: "ASBAO" },
    { id: "medical-certificate", name: "Medical Certificate", priceCents: 2000 },
    { id: "turn-it-in", name: "Turn it in", priceCents: 100000 },
    { id: "university-oval", name: "University Oval", priceCents: 300000 },
    { id: "bdc", name: "BDC", priceCents: 150000 },
    { id: "socio", name: "Socio", priceCents: 200000 },
    { id: "tables", name: "Tables", priceCents: 1000 },
    { id: "chairs", name: "Chairs", priceCents: 500 },
    { id: "gym", name: "Gym", priceCents: 4000 },
    { id: "motorcycle-gate-pass", name: "Gate Pass - Motorcycle", priceCents: 5000 },
    { id: "car-gate-pass", name: "Gate Pass - Car", priceCents: 7500 }
];

function getProductsForRole(role) {
    if (role === "student") return studentProducts;
    if (role === "staff") return staffProducts;
    return [];
}

function normalizeOrder(role, submittedItems) {
    if (!Array.isArray(submittedItems) || submittedItems.length === 0 || submittedItems.length > 50) {
        throw new Error("Your cart is empty or contains too many items.");
    }

    const products = getProductsForRole(role);
    const order = submittedItems.map((item) => {
        const product = products.find((candidate) => candidate.id === item?.id);
        const quantity = item?.quantity;

        if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
            throw new Error("Your cart contains an invalid item or quantity.");
        }

        return { ...product, quantity };
    });

    const totalCents = order.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
    if (!Number.isSafeInteger(totalCents) || totalCents < 1) {
        throw new Error("The order total is invalid.");
    }

    return { items: order, totalCents };
}

module.exports = { getProductsForRole, normalizeOrder };
